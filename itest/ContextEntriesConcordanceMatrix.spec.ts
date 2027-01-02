import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { CedarReaders, JsonNode } from '../src';
import { SchemaArtifactValidator } from '../src/schema';

type Node = { [key: string]: Node };
type Case = {
  id: string;
  artifact: string;
  at: string;
  context?: Record<string, unknown>;
  omit?: string;
  replaced?: unknown;
  removed?: true;
  valid: boolean;
};
const bytes = readFileSync(join(__dirname, 'resources/concordance/context-entries.json'));
const corpus = JSON.parse(bytes.toString()) as { artifacts: Record<string, Node>; cases: Case[] };
const readers = CedarReaders.json().getStrict();
const read: Record<string, (source: JsonNode) => boolean> = {
  template: (source) => readers.getTemplateReader().readFromObject(source).parsingResult.wasSuccessful(),
  element: (source) => readers.getTemplateElementReader().readFromObject(source).parsingResult.wasSuccessful(),
  field: (source) => readers.getTemplateFieldReader().readFromObject(source).parsingResult.wasSuccessful(),
  staticField: (source) => readers.getTemplateFieldReader().readFromObject(source).parsingResult.wasSuccessful(),
  valueConstraint: (source) => readers.getValueConstraintReader().readFromObject(source).parsingResult.wasSuccessful(),
};
/** A reader refuses a document by throwing or by reporting a difference from what it expects. */
const reads = (kind: string, source: JsonNode): boolean => {
  try {
    return read[kind](source);
  } catch {
    return false;
  }
};

test('pins context entries to the normative Java cases', () => {
  const lock = JSON.parse(readFileSync(join(__dirname, 'resources/concordance/context-entries-lock.json'), 'utf8'));
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(lock.sha256);
  expect(corpus.cases).toHaveLength(lock.caseCount);
  expect(lock.javaCommit).toMatch(/^[a-f0-9]{40}$/);
});

test.each(corpus.cases)('$id', (row) => {
  const source = structuredClone(corpus.artifacts[row.artifact]);
  const artifact = row.at
    .split('/')
    .slice(1)
    .reduce((node, key) => node[key], source);
  if (row.removed) delete artifact['@context'];
  if ('replaced' in row) artifact['@context'] = row.replaced as Node;
  if (row.omit !== undefined) delete artifact['@context'][row.omit];
  if (row.context) Object.assign(artifact['@context'], row.context);

  expect(SchemaArtifactValidator.validate(source).canSave).toBe(row.valid);
  expect(reads(row.artifact, source as JsonNode)).toBe(row.valid);
});
