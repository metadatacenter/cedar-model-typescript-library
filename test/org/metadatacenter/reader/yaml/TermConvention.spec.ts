import { stringify } from 'yaml';
import { CedarReaders, CedarWriters } from '../../../../../src';

const yaml = CedarReaders.yaml().getStrictForCompact();
const jsonReader = CedarReaders.json().getStrict();
const jsonWriter = CedarWriters.json().getStrict();
const yamlWriter = CedarWriters.yaml().getStrict();

const entry = {
  type: 'term',
  sourceAcronym: 'LOCAL',
  termIri: 'urn:colour:red',
  termLabel: 'Red',
  sourceVersion: { id: 'release' },
};
const action = {
  action: 'delete',
  termIri: 'urn:colour:blue',
  sourceAcronym: 'LOCAL',
  sourceServiceUri: 'https://example.org/colours',
};

const field = (sourceAcronym: string, overrides: object = {}) =>
  yaml.getTemplateFieldReader().readFromString(
    stringify({
      type: 'controlled-term-field',
      name: 'Colour',
      datatype: 'iri',
      values: [{ ...entry, sourceAcronym, ...overrides }],
      actions: [{ ...action, sourceAcronym }],
    }),
  ).field;

test('inline exclusions stay with their ontology', () => {
  const exclusions = ['urn:colour:red', 'urn:colour:blue'];
  const read = (list: unknown) =>
    yaml.getTemplateFieldReader().readFromString(
      stringify({
        type: 'controlled-term-field',
        name: 'Colour',
        datatype: 'iri',
        values: [{ type: 'ontology', sourceAcronym: 'COL', sourceName: 'Colours', exclusions: list }],
      }),
    ).field;
  const original = read(exclusions);
  for (const compact of [false, true]) {
    const text = yamlWriter.getFieldWriterForField(original).getAsYamlString(original, compact);
    const restored = yaml.getTemplateFieldReader().readFromString(text).field;
    expect(
      JSON.parse(jsonWriter.getFieldWriterForField(restored).getAsJsonString(restored))._valueConstraints.ontologies[0].exclusions,
    ).toEqual(exclusions);
  }
  for (const invalid of ['red', [], ['relative'], [1], [...exclusions, exclusions[0]]]) expect(() => read(invalid)).toThrow();
});

describe('The YAML LOCAL convention', () => {
  test.each(['LOCAL', 'local', 'OBI'])('preserves the JSON type for %s in a field, action and definition', (sourceAcronym) => {
    const model = field(sourceAcronym);
    const expected = sourceAcronym === 'LOCAL' ? 'Value' : 'OntologyClass';
    const json = JSON.parse(jsonWriter.getFieldWriterForField(model).getAsJsonString(model));
    expect(json._valueConstraints.classes[0]).toMatchObject({ type: expected, version: entry.sourceVersion });
    expect(json._valueConstraints.actions[0]).toMatchObject({ type: expected, sourceUri: action.sourceServiceUri });
    const restored = jsonReader.getTemplateFieldReader().readFromObject(json).field;
    for (const compact of [false, true]) {
      const text = yamlWriter.getFieldWriterForField(restored).getAsYamlString(restored, compact);
      expect(text).toContain('type: term');
      expect(text).not.toContain('termType:');
      expect(text).toContain('sourceVersion:');
      expect(text).toContain('sourceServiceUri:');
    }
    const definition = yaml.getValueConstraintReader().readFromObject({
      type: 'value-constraint',
      name: 'Colour',
      datatype: 'iri',
      values: [{ ...entry, sourceAcronym }],
    }).valueConstraint;
    const rule = JSON.parse(jsonWriter.getValueConstraintWriter().getAsJsonString(definition))._valueConstraints.values[0];
    expect(rule).toMatchObject({ type: 'class', termType: sourceAcronym === 'LOCAL' ? 'value' : 'class', version: entry.sourceVersion });
  });

  test.each(['actions', 'classes'])('retains contradictory %s in JSON and refuses YAML export', (group) => {
    const model = field('LOCAL');
    const json = JSON.parse(jsonWriter.getFieldWriterForField(model).getAsJsonString(model));
    json._valueConstraints[group][0].type = 'OntologyClass';
    const restored = jsonReader.getTemplateFieldReader().readFromObject(json).field;
    const back = JSON.parse(jsonWriter.getFieldWriterForField(restored).getAsJsonString(restored));
    expect(back._valueConstraints[group][0].type).toBe('OntologyClass');
    expect(() => yamlWriter.getFieldWriterForField(restored).getAsYamlString(restored)).toThrow(/Cannot preserve JSON term type/);
  });

  test.each([
    { type: 'class' },
    { type: 'valueSet' },
    { type: 'value-set' },
    { termType: 'value' },
    { sourceUri: 'https://example.org' },
    { version: { id: 'release' } },
    { sourceVersion: 'typo' },
  ])('refuses %j on a YAML term', (overrides) => {
    expect(() => field('LOCAL', overrides)).toThrow();
  });
});
