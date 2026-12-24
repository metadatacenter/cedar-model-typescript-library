import { isDeepStrictEqual } from 'node:util';
import {
  CedarFieldType,
  CedarReaders,
  CedarWriters,
  JsonSourcePolicy,
  NumericPolicy,
  Template,
  TemplateElement,
  TemplateField,
} from '../src';
import { SchemaArtifactValidator } from '../src/schema';
import { Command, commands, checkHistory, historySeeds } from './support/seeded-history';
import { COMMAND_KINDS, Expectation, FIELD_TYPES, GeneratedArtifact, SameNumber, generateTemplate } from './support/schema-generator';
import type { JsonNode } from '../src/org/metadatacenter/model/cedar/types/basic-types/JsonNode';

const jsonWriters = CedarWriters.json().getStrict();
const jsonReaders = CedarReaders.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();
const yamlReaders = { full: CedarReaders.yaml().getStrict(), compact: CedarReaders.yaml().getStrictForCompact() };
type Artifact = Template | TemplateElement | TemplateField;
type Form = keyof typeof yamlReaders;

function toJson(artifact: Artifact): string {
  if (artifact instanceof Template) return jsonWriters.getTemplateWriter().getAsJsonString(artifact);
  if (artifact instanceof TemplateElement) return jsonWriters.getTemplateElementWriter().getAsJsonString(artifact);
  return jsonWriters.getFieldWriterForField(artifact).getAsJsonString(artifact);
}
function toYaml(artifact: Artifact, form: Form): string {
  const compact = form === 'compact';
  if (artifact instanceof Template) return yamlWriters.getTemplateWriter().getAsYamlString(artifact, compact);
  if (artifact instanceof TemplateElement) return yamlWriters.getTemplateElementWriter().getAsYamlString(artifact, compact);
  return yamlWriters.getFieldWriterForField(artifact).getAsYamlString(artifact, compact);
}
function read(like: Artifact, text: string, readers: typeof jsonReaders | (typeof yamlReaders)[Form]): Artifact {
  if (like instanceof Template) return readers.getTemplateReader().readFromString(text).template;
  if (like instanceof TemplateElement) return readers.getTemplateElementReader().readFromString(text).element;
  return readers.getTemplateFieldReader().readFromString(text).field;
}

/** Reads a document with every number that binary floating point would change kept as its own text. */
const parseExactly = JSON.parse as (
  text: string,
  revive: (key: string, value: unknown, context: { source?: string }) => unknown,
) => JsonNode;
function readDocument(text: string): JsonNode {
  return parseExactly(text, (_key, value, { source }) => (typeof value === 'number' && String(value) !== source ? source : value));
}

function at(document: unknown, path: string[]): unknown {
  return path.reduce<unknown>((node, key) => (node === undefined ? undefined : (node as JsonNode)[key]), document);
}

/** Each failure names its place in its first line, which is what keeps the reduction on one failure. */
function requireHeld(document: JsonNode, { path, value }: Expectation, artifact: string): void {
  const actual = at(document, path);
  const held =
    value instanceof SameNumber
      ? actual !== undefined && NumericPolicy.compare(String(actual), value.value) === 0
      : isDeepStrictEqual(actual, value);
  if (!held) {
    const wanted = value instanceof SameNumber ? value.value : JSON.stringify(value);
    throw new Error(`${artifact} holds ${JSON.stringify(actual)} at ${path.join(' / ')}, not ${wanted}`);
  }
}
function requireSame(what: string, expected: string, actual: string): void {
  if (expected === actual) return;
  const [before, after] = [expected.split('\n'), actual.split('\n')];
  const line = before.findIndex((text, index) => text !== after[index]);
  throw new Error(`${what} changed ${JSON.stringify(before[line])} to ${JSON.stringify(after[line])}\n${expected}`);
}

/** Every setting is where the generator said the document must hold it. */
function requireEverySetting(slot: JsonNode, parent: JsonNode | null, source: GeneratedArtifact): void {
  const own = parent !== null && slot['type'] === 'array' ? (slot['items'] as JsonNode) : slot;
  const places = { own, slot, parent: parent ?? own };
  for (const expectation of source.expected) requireHeld(places[expectation.place], expectation, source.type);
  for (const child of source.children ?? []) requireEverySetting(at(own, ['properties', child.key]) as JsonNode, own, child);
}

function requireValid(json: string, { artifact, type }: GeneratedArtifact): void {
  const kind = artifact instanceof Template ? 'template' : artifact instanceof TemplateElement ? 'element' : 'field';
  const { canSave, findings } = SchemaArtifactValidator.validate(JsonSourcePolicy.parse(json), kind);
  if (!canSave)
    throw new Error(`The validator refuses the ${type}: ${findings.map(({ path, message }) => `${path}: ${message}`).join('; ')}`);
}

function requireRoundTrips(source: GeneratedArtifact): void {
  const { artifact, type } = source;
  const json = toJson(artifact);
  requireValid(json, source);
  requireSame(`${type}: JSON`, json, toJson(read(artifact, json, jsonReaders)));
  const yaml = toYaml(artifact, 'full');
  const viaYaml = read(artifact, yaml, yamlReaders.full);
  requireSame(`${type}: YAML`, yaml, toYaml(viaYaml, 'full'));
  requireSame(`${type}: JSON carried by YAML`, json, toJson(viaYaml));
  const compact = toYaml(artifact, 'compact');
  requireSame(`${type}: compact YAML`, compact, toYaml(read(artifact, compact, yamlReaders.compact), 'compact'));
}

function everyArtifact(source: GeneratedArtifact): GeneratedArtifact[] {
  return [source, ...(source.children ?? []).flatMap(everyArtifact)];
}

function replay(history: Command[]): void {
  const source = generateTemplate(history);
  requireEverySetting(readDocument(toJson(source.artifact)), null, source);
  // A child is an artifact of its own, and its own document leaves out what its parent says of it.
  for (const artifact of everyArtifact(source)) requireRoundTrips(artifact);
}

describe('seeded nested schema serialization', () => {
  test.each(historySeeds(150))('seed %i', (seed) => checkHistory(seed, commands(seed, 40, COMMAND_KINDS), replay));

  test('the generator builds every field type', () => {
    const history = Object.keys(FIELD_TYPES).map((_, index): Command => ({ op: 1, a: 0, b: index, c: index }));
    const built = generateTemplate(history).children!.map(({ artifact }) => (artifact as TemplateField).cedarFieldType);
    expect(new Set(built)).toEqual(new Set(CedarFieldType.values()));
  });
});
