import { parse, stringify } from 'yaml';
import { CedarReaders, CedarWriters } from '../../../../../src';

const yaml = CedarReaders.yaml().getStrictForCompact();
const jsonReader = CedarReaders.json().getStrict();
const jsonWriter = CedarWriters.json().getStrict();
const yamlWriter = CedarWriters.yaml().getStrict();

const entry = {
  type: 'term',
  termIri: 'urn:colour:red',
  termLabel: 'Red',
};
const action = {
  action: 'delete',
  termIri: 'urn:colour:blue',
  sourceServiceUri: 'https://example.org/colours',
};

const field = (source: string, overrides: object = {}, listed = true) =>
  yaml.getTemplateFieldReader().readFromString(
    stringify({
      type: 'controlled-term-field',
      name: 'Colour',
      datatype: 'iri',
      values: [{ ...entry, ...(listed ? { source } : { vocabulary: { system: 'bioportal', acronym: source } }), ...overrides }],
      actions: [
        listed
          ? { ...action, source }
          : {
              action: action.action,
              termIri: action.termIri,
              vocabulary: { system: 'bioportal', acronym: source, serviceUri: action.sourceServiceUri },
            },
      ],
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
        values: [{ type: 'ontology', vocabulary: { system: 'bioportal', acronym: 'COL', name: 'Colours' }, exclusions: list }],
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

describe('YAML list sources and vocabulary bindings', () => {
  test.each(['LOCAL', 'caDSR', 'CEDAR', 'Study protocol', 'OBI'])('preserves both JSON roles for %s', (source) => {
    for (const listed of [false, true]) {
      const model = field(source, {}, listed);
      const expected = listed ? 'Value' : 'OntologyClass';
      const json = JSON.parse(jsonWriter.getFieldWriterForField(model).getAsJsonString(model));
      expect(json._valueConstraints.classes[0]).toMatchObject({ type: expected, source });
      expect(json._valueConstraints.actions[0]).toMatchObject({ type: expected, source, sourceUri: action.sourceServiceUri });
      const restored = jsonReader.getTemplateFieldReader().readFromObject(json).field;
      for (const compact of [false, true]) {
        const text = yamlWriter.getFieldWriterForField(restored).getAsYamlString(restored, compact);
        expect(text).not.toContain('termType:');
        expect(text.includes('vocabulary:')).toBe(!listed);
        expect(text.includes('source:')).toBe(listed && source !== 'CEDAR');
        const back = yaml.getTemplateFieldReader().readFromString(text).field;
        expect(JSON.parse(jsonWriter.getFieldWriterForField(back).getAsJsonString(back))._valueConstraints).toEqual(json._valueConstraints);
      }
      const definition = yaml.getValueConstraintReader().readFromObject({
        type: 'value-constraint',
        name: 'Colour',
        datatype: 'iri',
        values: [{ ...entry, ...(listed ? { source } : { vocabulary: { system: 'bioportal', acronym: source } }) }],
      }).valueConstraint;
      const rule = JSON.parse(jsonWriter.getValueConstraintWriter().getAsJsonString(definition))._valueConstraints.values[0];
      expect(rule).toMatchObject({ type: 'class', termType: listed ? 'value' : 'class', sourceAcronym: source });
    }
  });

  test.each([{ version: { id: 'release' } }, { iri: 'urn:colours' }, { sourceSystem: 'bioportal' }])(
    'preserves Value metadata %j in JSON and refuses lossy YAML',
    (metadata) => {
      const model = field('LOCAL');
      const json = JSON.parse(jsonWriter.getFieldWriterForField(model).getAsJsonString(model));
      Object.assign(json._valueConstraints.classes[0], metadata);
      const back = jsonReader.getTemplateFieldReader().readFromObject(json).field;
      expect(JSON.parse(jsonWriter.getFieldWriterForField(back).getAsJsonString(back))._valueConstraints).toEqual(json._valueConstraints);
      for (const compact of [false, true])
        expect(() => yamlWriter.getFieldWriterForField(back).getAsYamlString(back, compact)).toThrow(/urn:colour:red/);
    },
  );

  test.each([
    { sourceAcronym: 'OBI' },
    { source: { name: 'OBI' } },
    { source: null },
    { source: '  ' },
    { vocabulary: { system: 'bioportal', acronym: 'OBI' } },
    { vocabulary: null },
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

test('term and branch identity precede the vocabulary in fields and standalone constraints', () => {
  const vocabulary = { acronym: 'COL', system: 'bioportal' };
  const doc = {
    type: 'controlled-term-field',
    name: 'Colour',
    datatype: 'iri',
    values: [
      { ...entry, vocabulary },
      { type: 'branch', vocabulary: { ...vocabulary, name: 'Colours' }, termBaseIri: 'urn:colour', termBaseLabel: 'Colour' },
    ],
  };
  const model = yaml.getTemplateFieldReader().readFromString(stringify(doc)).field;
  const rule = yaml.getValueConstraintReader().readFromObject({ ...doc, type: 'value-constraint' }).valueConstraint;
  for (const compact of [false, true]) {
    for (const text of [
      yamlWriter.getFieldWriterForField(model).getAsYamlString(model, compact),
      yamlWriter.getValueConstraintWriter().getAsYamlString(rule, compact),
    ]) {
      const { values } = parse(text);
      expect(values).toHaveLength(2);
      for (const item of values) {
        expect(Object.keys(item).slice(0, 4)).toEqual(
          item.type === 'term' ? ['type', 'termIri', 'termLabel', 'vocabulary'] : ['type', 'termBaseIri', 'termBaseLabel', 'vocabulary'],
        );
      }
    }
  }
});

test.each([undefined, null, '', '   ', 7, true, [], {}])('refuses a vocabulary system of %j on any binding', (system) => {
  const vocabulary = { acronym: 'COL', system };
  const header = { type: 'controlled-term-field', name: 'Colour', datatype: 'iri' };
  for (const item of [
    { ...entry, vocabulary },
    { type: 'ontology', vocabulary: { ...vocabulary, name: 'Colours' } },
    { type: 'branch', vocabulary: { ...vocabulary, name: 'Colours' }, termBaseIri: 'urn:root', termBaseLabel: 'Root' },
  ]) {
    const doc = { ...header, values: [item] };
    expect(() => yaml.getTemplateFieldReader().readFromString(stringify(doc))).toThrow(/system/);
    expect(() => yaml.getValueConstraintReader().readFromObject({ ...doc, type: 'value-constraint' })).toThrow(/system/);
  }
  const actions = [{ action: 'delete', termIri: 'urn:blue', vocabulary: { ...vocabulary, serviceUri: 'template' } }];
  expect(() => yaml.getTemplateFieldReader().readFromString(stringify({ ...header, values: [entry], actions }))).toThrow(/system/);
});

test('actions recover their field system without adding a JSON property', () => {
  const vocabulary = { acronym: 'COL', system: 'agroportal' };
  const doc = {
    type: 'controlled-term-field',
    name: 'Colour',
    datatype: 'iri',
    values: [{ ...entry, vocabulary }],
    actions: [{ action: 'delete', termIri: 'urn:blue', vocabulary: { ...vocabulary, serviceUri: 'template' } }],
  };
  const model = yaml.getTemplateFieldReader().readFromString(stringify(doc)).field;
  const json = JSON.parse(jsonWriter.getFieldWriterForField(model).getAsJsonString(model));
  expect(json._valueConstraints.actions[0]).not.toHaveProperty('sourceSystem');
  expect(json._valueConstraints.classes[0].sourceSystem).toBe('agroportal');
  const restored = jsonReader.getTemplateFieldReader().readFromObject(json).field;
  for (const compact of [false, true]) {
    const text = yamlWriter.getFieldWriterForField(restored).getAsYamlString(restored, compact);
    expect(text.match(/system: "agroportal"/g)).toHaveLength(2);
    yaml.getTemplateFieldReader().readFromString(text);
  }
  doc.actions[0].vocabulary.system = 'bioportal';
  expect(() => yaml.getTemplateFieldReader().readFromString(stringify(doc))).toThrow(/system/);
});
