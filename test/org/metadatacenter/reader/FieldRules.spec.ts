import { CedarBuilders, CedarReaders, CedarWriters, JsonNode, TemplateField, YamlSourcePolicy } from '../../../../src';

/**
 * Rules and defaults of a text or numeric field that Java's reader refuses, and near misses it reads. Each
 * verdict was taken from cedar-artifact-library, from JSON and from YAML.
 */
type Rules = Record<string, unknown>;
const builders: Record<string, () => { withSchemaName(name: string): { build(): TemplateField } }> = {
  text: () => CedarBuilders.textFieldBuilder(),
  'text area': () => CedarBuilders.textAreaBuilder(),
  email: () => CedarBuilders.emailFieldBuilder(),
  'phone number': () => CedarBuilders.phoneNumberFieldBuilder(),
  numeric: () => CedarBuilders.numericFieldBuilder(),
};
const YAML_KEYS: Record<string, string> = {
  defaultValue: 'default',
  decimalPlace: 'decimalPlaces',
  numberType: 'datatype',
};

function json(kind: string, rules: Rules): JsonNode {
  const field = builders[kind]().withSchemaName('F').build();
  const document = JSON.parse(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonString(field)) as JsonNode;
  Object.assign(document['_valueConstraints'] as JsonNode, rules);
  return document;
}

function yaml(kind: string, rules: Rules): string {
  const field = builders[kind]().withSchemaName('F').build();
  const document = YamlSourcePolicy.parse(CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field));
  Object.assign(document, Object.fromEntries(Object.entries(rules).map(([key, value]) => [YAML_KEYS[key] ?? key, value])));
  return JSON.stringify(document);
}

const readJson = (document: JsonNode) => CedarReaders.json().getStrict().getTemplateFieldReader().readFromObject(document).field;
const readYaml = (document: string) => CedarReaders.yaml().getStrict().getTemplateFieldReader().readFromString(document).field;

const lengths: [string, Rules, string | null][] = [
  ['a default shorter than the minimum', { defaultValue: 'abc', minLength: 5 }, 'Shorter than the minimum 5'],
  ['a default longer than the maximum', { defaultValue: 'abc', maxLength: 1 }, 'Longer than the maximum 1'],
  ['a default of exactly the stated length', { defaultValue: '123', minLength: 3, maxLength: 3 }, null],
  ['a default counted in characters, not code units', { defaultValue: '😀😀', maxLength: 1 }, 'Longer than the maximum 1'],
  ['a minimum above the maximum', { minLength: 5, maxLength: 2 }, 'Minimum length exceeds maximum length'],
  ['a negative minimum', { minLength: -1 }, 'minLength must be a nonnegative integer'],
  ['a negative maximum', { maxLength: -1 }, 'maxLength must be a nonnegative integer'],
  ['a minimum with no default', { minLength: 5 }, null],
];

describe.each(['text', 'text area', 'email', 'phone number'])('the length rules of a %s field', (kind) => {
  it.each(lengths)('%s', (_what, rules, refusal) => {
    for (const read of [() => readJson(json(kind, rules)), () => readYaml(yaml(kind, rules))])
      if (refusal === null) expect(read).not.toThrow();
      else expect(read).toThrow(refusal);
  });
});

const numbers: [string, Rules, string | null][] = [
  ['a default with too many decimal places', { decimalPlace: 1, defaultValue: 1.25 }, 'More than 1 decimal places'],
  ['a default in range of its decimal places', { decimalPlace: 2, defaultValue: 1.25 }, null],
  ['a small default written with an exponent', { decimalPlace: 3, defaultValue: 1.5e-7 }, 'More than 3 decimal places'],
  ['a negative number of decimal places', { decimalPlace: -1 }, 'decimalPlaces must be a nonnegative integer, at /'],
  ['a minimum with too many decimal places', { decimalPlace: 1, minValue: 1.25 }, 'The bound exceeds the declared decimal precision'],
  ['a maximum with too many decimal places', { decimalPlace: 1, maxValue: 1.25 }, 'The bound exceeds the declared decimal precision'],
  ['a fractional bound of an integer', { numberType: 'xsd:int', minValue: 1.5 }, 'The bound is outside its numeric datatype'],
  ['a bound outside its datatype', { numberType: 'xsd:byte', maxValue: 300 }, 'The bound is outside its numeric datatype'],
  ['a bound a float cannot hold', { numberType: 'xsd:float', maxValue: 1e39 }, 'The bound is outside its numeric datatype'],
];

describe('the rules of a numeric field', () => {
  it.each(numbers)('%s', (_what, rules, refusal) => {
    for (const read of [() => readJson(json('numeric', rules)), () => readYaml(yaml('numeric', rules))])
      if (refusal === null) expect(read).not.toThrow();
      else expect(read).toThrow(refusal);
  });
});

describe('the pattern of a text field', () => {
  it.each<[string, Rules, string | null]>([
    ['a default the pattern does not match', { regex: '[0-9]+', defaultValue: 'ab' }, 'The default value does not match the field pattern'],
    ['a default the pattern matches', { regex: '[0-9]+', defaultValue: '12' }, null],
    ['a pattern that is not one', { regex: '([' }, 'The field pattern is invalid'],
    ['an empty pattern', { regex: '', defaultValue: 'a' }, 'regex must not be blank'],
  ])('%s', (_what, rules, refusal) => {
    for (const read of [() => readJson(json('text', rules)), () => readYaml(yaml('text', rules))])
      if (refusal === null) expect(read).not.toThrow();
      else expect(read).toThrow(refusal);
  });

  it('refuses a field whose pattern takes too much work to check its default, and reads it without one', () => {
    const regex = '(a+)+b';
    for (const read of [(rules: Rules) => readJson(json('text', rules)), (rules: Rules) => readYaml(yaml('text', rules))]) {
      expect(() => read({ regex, defaultValue: 'a'.repeat(40) })).toThrow('The field pattern takes too much work to check');
      expect(() => read({ regex, defaultValue: 'aab' })).not.toThrow();
      expect(() => read({ regex })).not.toThrow();
      expect(() => read({ regex: 'a{99999999999}' })).not.toThrow();
    }
  });
});

describe('where the check applies', () => {
  it('holds a JSON field to every rule its block states, whatever its type', () => {
    expect(() => readJson(json('email', { regex: '[0-9]+', defaultValue: 'a@b.org' }))).toThrow('does not match the field pattern');
    expect(() => readJson(json('text', { literals: [{ label: 'A' }], defaultValue: 'B' }))).toThrow('Not one of the declared options');
  });

  it('names the field a template or element holds', () => {
    const template = CedarBuilders.templateBuilder().withSchemaName('T').build();
    const field = CedarBuilders.textFieldBuilder().withSchemaName('F').build();
    const written = CedarWriters.json()
      .getStrict()
      .getTemplateWriter()
      .getAsJsonNode(template.withChild(field, field.createDeploymentBuilder('F').build()));
    const document = JSON.parse(JSON.stringify(written));
    Object.assign(document.properties.F._valueConstraints, { minLength: 5, maxLength: 2 });
    expect(() => CedarReaders.json().getStrict().getTemplateReader().readFromObject(document)).toThrow('at /properties/F');
    // The compatibility reader opens it, so that an editor can show the rule and have it repaired.
    const opened = CedarReaders.json().getFebruary2024().getTemplateReader().readFromObject(document).template;
    expect(opened.getField('F')?.valueConstraints).toMatchObject({ minLength: 5, maxLength: 2 });
  });
});
