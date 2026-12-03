import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CedarWriters,
  ChildDeploymentInfo,
  JsonNode,
  JsonTemplateElementReader,
  JsonTemplateFieldReader,
  JsonTemplateReader,
} from '../../../../../../src';

/**
 * A YAML writer called with the artifact alone writes the full form of a standalone artifact: its
 * identifier, status, version and provenance. Only a call that asks for the compact form leaves out all but
 * the identifier.
 */
const artifacts = join(__dirname, '..', '..', '..', '..', '..', '..', 'cedar-test-artifacts', 'artifacts');
const load = (dir: string, kind: string, number: string): JsonNode =>
  JSON.parse(readFileSync(join(artifacts, dir, number, `${kind}-${number}.json`), 'utf8'));

const writers = CedarWriters.yaml().getStrict();
const FULL = ['id', 'status', 'version', 'createdOn', 'createdBy', 'modifiedOn', 'modifiedBy'];
// A compact document keeps its root identifier and leaves out the rest.
const FULL_ONLY = FULL.slice(1);

function expectFullForm(alone: JsonNode, full: JsonNode, compact: JsonNode) {
  expect(alone).toEqual(full);
  expect(Object.keys(alone)).toEqual(expect.arrayContaining(FULL));
  for (const key of FULL_ONLY) expect(Object.keys(compact)).not.toContain(key);
}

describe('a YAML writer called with the artifact alone', () => {
  test('writes a template in full', () => {
    const template = JsonTemplateReader.getFebruary2024().readFromObject(load('templates', 'template', '002')).template;
    const writer = writers.getTemplateWriter();
    expectFullForm(writer.getYamlAsJsonNode(template), writer.getYamlAsJsonNode(template, false), writer.getYamlAsJsonNode(template, true));
  });

  test('writes an element in full', () => {
    const element = JsonTemplateElementReader.getFebruary2024().readFromObject(load('elements', 'element', '001')).element;
    const writer = writers.getTemplateElementWriter();
    expectFullForm(writer.getYamlAsJsonNode(element), writer.getYamlAsJsonNode(element, false), writer.getYamlAsJsonNode(element, true));
  });

  test.each([
    ['a dynamic field', '003'],
    ['a static field', '009'],
  ])('writes %s in full, with the flags of a standalone field', (_name, number) => {
    const field = JsonTemplateFieldReader.getFebruary2024().readFromObject(load('fields', 'field', number)).field;
    const writer = writers.getFieldWriterForField(field);
    const full = writer.getYamlAsJsonNode(field);
    expect(full).toEqual(writer.getYamlAsJsonNode(field, ChildDeploymentInfo.empty(), false, true));
    expect(Object.keys(full)).toEqual(expect.arrayContaining(FULL));
  });
});
