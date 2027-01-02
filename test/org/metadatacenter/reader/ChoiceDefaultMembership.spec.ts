import { CedarBuilders, CedarReaders, CedarWriters, TemplateField } from '../../../../src';

/**
 * A choice field's stored default is one of its options, by exact label, wherever it has options. Java's
 * readers refuse any other, so each reader here does. An empty default is none, and a field that has no
 * options yet constrains nothing.
 */
const option = (label: string, selectedByDefault = false) => ({ label, ...(selectedByDefault ? { selectedByDefault } : {}) });
const build = {
  radio: () => CedarBuilders.radioFieldBuilder().withSchemaName('c').withSchemaDescription('c').build(),
  checkbox: () => CedarBuilders.checkboxFieldBuilder().withSchemaName('c').withSchemaDescription('c').build(),
  'single-choice list': () => CedarBuilders.singleChoiceListFieldBuilder().withSchemaName('c').withSchemaDescription('c').build(),
  'multiple-choice list': () => CedarBuilders.multipleChoiceListFieldBuilder().withSchemaName('c').withSchemaDescription('c').build(),
};
type Defaulted = { valueConstraints: { defaultValue: string | null } };
const defaultOf = (field: TemplateField) => (field as unknown as Defaulted).valueConstraints.defaultValue;

const json = (field: TemplateField, literals: object[], defaultValue: string) => {
  const source = CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field) as any;
  return { ...source, _valueConstraints: { ...source._valueConstraints, literals, defaultValue } };
};
const yaml = (field: TemplateField, literals: { label: string; selectedByDefault?: boolean }[], defaultValue: string) => {
  const text = CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field);
  const values = literals.map((l) => `  - label: ${l.label}\n${l.selectedByDefault ? '    selected: true\n' : ''}`).join('');
  const base = text.replace(/^values:.*\n/m, '');
  return `${base.trimEnd()}\n${values ? `values:\n${values}` : ''}default: ${JSON.stringify(defaultValue)}\n`;
};

describe.each(Object.entries(build))('the default of a %s', (kind, builder) => {
  const readers = {
    'strict JSON': (literals: object[], value: string) =>
      CedarReaders.json()
        .getStrict()
        .getTemplateFieldReader()
        .readFromObject(json(builder(), literals, value)).field,
    'compatibility JSON': (literals: object[], value: string) =>
      CedarReaders.json()
        .getFebruary2024()
        .getTemplateFieldReader()
        .readFromObject(json(builder(), literals, value)).field,
    'strict YAML': (literals: any[], value: string) =>
      CedarReaders.yaml()
        .getStrict()
        .getTemplateFieldReader()
        .readFromString(yaml(builder(), literals, value)).field,
  };
  describe.each(Object.entries(readers))('in %s', (form, read) => {
    const options = [option('A'), option('B')];

    test('is read when it is one of the options', () => {
      expect(defaultOf(read(options, 'B'))).toBe('B');
      expect(defaultOf(read([option('A'), option('B', true)], 'B'))).toBe('B');
    });

    test('differs from the selected option only in JSON, where validation refuses it', () => {
      const other = () => read([option('A', true), option('B')], 'B');
      if (form === 'strict YAML' && ['radio', 'single-choice list'].includes(kind))
        expect(other).toThrow('The default of a single-choice field must be its selected option at /default.');
      else expect(defaultOf(other())).toBe('B');
    });

    test.each(['Z', 'a', 'A '])('is refused as %j, which is none of the options', (value) => {
      expect(() => read(options, value)).toThrow('Not one of the permitted choices');
    });

    test('is unconstrained while the field has no options', () => {
      expect(defaultOf(read([], 'Z'))).toBe('Z');
    });

    test('may be empty in JSON, where YAML leaves the key out', () => {
      if (form === 'strict YAML') expect(() => read(options, '')).toThrow('must not be empty');
      else expect(() => read(options, '')).not.toThrow();
    });
  });
});
