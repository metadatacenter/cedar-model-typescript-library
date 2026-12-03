import * as fs from 'node:fs';
import * as path from 'node:path';
import { CedarReaders, InstanceDataAtomType, InstanceValidator, JsonNode, JsonTemplateInstanceWriter } from '../../../../../../src';

/**
 * Value shapes the readers once refused or wrote differently from Java, judged against a stored template.
 * Java's validator accepts a list of types on an IRI or a label, and refuses a preferred label or a language
 * a link field does not declare. The verdicts here are the ones Java's validator reaches on the same shapes.
 */
const CASE = path.join(__dirname, '..', '..', '..', '..', '..', '..', 'cedar-test-artifacts', 'artifacts', 'cee-suite', '020');
const FIRST = 'https://example.org/classes/First';
const SECOND = 'https://example.org/classes/Second';

const stored = (): JsonNode => JSON.parse(fs.readFileSync(path.join(CASE, 'template-020.json'), 'utf8')) as JsonNode;

const judged = (value: JsonNode) => {
  const document = JSON.parse(fs.readFileSync(path.join(CASE, 'instance-020.json'), 'utf8')) as JsonNode;
  (document['Link Field'] as JsonNode[])[0] = value;
  const template = CedarReaders.json().getFebruary2024().getTemplateReader().readFromObject(stored()).template;
  const instance = CedarReaders.json().getFebruary2024().getTemplateInstanceReader().readFromObject(document).instance;
  const report = InstanceValidator.validateReport(instance, template, stored());
  const atoms = instance.dataContainer.values['Link Field'] as InstanceDataAtomType[];
  return { report, written: JsonTemplateInstanceWriter.writeValueNode(atoms[0]) };
};

describe('a link value judged against its stored template', () => {
  const plain = judged({ '@id': 'https://metadatacenter.org' }).report;

  test.each([
    [{ '@id': 'https://metadatacenter.org', '@type': [FIRST, SECOND] }],
    [{ '@id': 'https://metadatacenter.org', 'rdfs:label': 'CEDAR', '@type': [FIRST, SECOND] }],
  ])('%j is saved as an IRI alone is, and written back', (value) => {
    const { report, written } = judged(value);
    expect(report.canSave).toBe(plain.canSave);
    expect(report.findings).toEqual(plain.findings);
    expect(written).toEqual(value);
  });

  test('a label with a list of types and no IRI is valid on a link field that is no controlled term', () => {
    const value = { 'rdfs:label': 'CEDAR', '@type': [FIRST, SECOND] };
    const { report, written } = judged(value);
    expect(report.findings.filter((f) => f.path.startsWith('/Link Field/0'))).toEqual([]);
    expect(written).toEqual(value);
  });

  test.each([[{ 'skos:prefLabel': 'CEDAR' }], [{ '@language': 'en' }]])('%j is refused as undeclared, and written back', (value) => {
    const { report, written } = judged(value);
    expect(report.canSave).toBe(false);
    expect(report.findings.filter((f) => f.path.startsWith('/Link Field/0')).map((f) => f.code)).toEqual(['valueShape']);
    expect(written).toEqual(value);
  });
});
