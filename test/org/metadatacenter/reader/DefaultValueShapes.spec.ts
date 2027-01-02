import {
  CedarBuilders,
  CedarWriters,
  ControlledTermDefaultValue,
  ControlledTermField,
  Iri,
  JsonTemplateFieldReader,
  TemplateField,
  TemporalField,
  TemporalGranularity,
  TemporalType,
  TextField,
  YamlTemplateFieldReader,
} from '../../../../src';

/**
 * The shapes a stated default can take, judged as the Java readers judge them.
 *
 * Java reads `_valueConstraints.defaultValue` before it knows what kind of field holds it. An object
 * names a controlled term, so it must state a `termUri`, and a list or a boolean is no default at all.
 * A field of a literal kind then takes only text, so a number or a term stated there is refused too.
 * A controlled-term field takes only a term, with a label that is not empty, and passes over a string
 * or a number. The YAML reader holds the same kinds to the same rules, and also refuses an empty
 * literal or temporal default, which neither YAML writer states.
 */

const ID = 'https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000000';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const named = (builder: any): TemplateField =>
  builder.withAtId(ID).withSchemaName('Default').withSchemaDescription('States a default').withDescription('States a default').build();

const LITERAL_KINDS: ReadonlyArray<[string, () => TemplateField]> = [
  ['text', () => named(CedarBuilders.textFieldBuilder())],
  ['paragraph', () => named(CedarBuilders.textAreaBuilder())],
  ['e-mail', () => named(CedarBuilders.emailFieldBuilder())],
  ['phone number', () => named(CedarBuilders.phoneNumberFieldBuilder())],
  ['radio', () => named(CedarBuilders.radioFieldBuilder())],
  ['checkbox', () => named(CedarBuilders.checkboxFieldBuilder())],
  ['single-select list', () => named(CedarBuilders.singleChoiceListFieldBuilder())],
  ['multi-select list', () => named(CedarBuilders.multipleChoiceListFieldBuilder())],
];

const NOT_TEXT: ReadonlyArray<[string, unknown]> = [
  ['a number', 5],
  ['a boolean', true],
  ['a list', ['Example']],
  ['an empty object', {}],
  ['a controlled term', { termUri: 'https://example.org/term', 'rdfs:label': 'Term' }],
];

function jsonOf(field: TemplateField): Record<string, unknown> {
  return JSON.parse(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonString(field));
}

function withJsonDefault(field: TemplateField, value: unknown): string {
  const json = jsonOf(field);
  const valueConstraints = (json._valueConstraints ?? {}) as Record<string, unknown>;
  return JSON.stringify({ ...json, _valueConstraints: { ...valueConstraints, defaultValue: value } });
}

function yamlOf(field: TemplateField): string {
  return CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field);
}

const readJson = (source: string) => JsonTemplateFieldReader.getStrict().readFromString(source).field;
const readYaml = (source: string) => YamlTemplateFieldReader.getStrict().readFromString(source).field;

describe('a literal default in JSON', () => {
  describe.each(LITERAL_KINDS)('on a %s field', (_kind, build) => {
    test.each(NOT_TEXT)('refuses %s', (_shape, value) => {
      expect(() => readJson(withJsonDefault(build(), value))).toThrow('A default value at "defaultValue" must be a string.');
    });

    test('reads a stated null as no default', () => {
      expect((readJson(withJsonDefault(build(), null)) as TextField).valueConstraints.defaultValue).toBeNull();
    });
  });

  test('reads text as the default, and the empty string as the empty string', () => {
    const field = () => named(CedarBuilders.textFieldBuilder());
    expect((readJson(withJsonDefault(field(), 'Example')) as TextField).valueConstraints.defaultValue).toBe('Example');
    expect((readJson(withJsonDefault(field(), '')) as TextField).valueConstraints.defaultValue).toBe('');
  });
});

describe('a literal default in YAML', () => {
  describe.each(LITERAL_KINDS)('on a %s field', (_kind, build) => {
    test.each<[string, string]>([
      ['a number', '5'],
      ['a boolean', 'true'],
      ['a list', '[Example]'],
    ])('refuses %s', (_shape, value) => {
      expect(() => readYaml(`${yamlOf(build())}default: ${value}\n`)).toThrow('A default value at /default must be a string.');
    });

    test('refuses the empty string', () => {
      expect(() => readYaml(`${yamlOf(build())}default: ""\n`)).toThrow(
        'A default value at /default must not be empty; leave the key out where there is none.',
      );
    });
  });

  test('reads text as the default', () => {
    const yaml = `${yamlOf(named(CedarBuilders.textFieldBuilder()))}default: Example\n`;
    expect((readYaml(yaml) as TextField).valueConstraints.defaultValue).toBe('Example');
  });
});

/** A date field states its granularity in `_ui`, or in `_valueConstraints` as the newer form does. */
describe.each([
  ['_ui', false],
  ['_valueConstraints', true],
])('a temporal default in JSON, with the granularity in %s', (_place, inConstraints) => {
  const withDefault = (value: unknown): string => {
    const field = named(
      CedarBuilders.temporalFieldBuilder().withTemporalType(TemporalType.DATE).withTemporalGranularity(TemporalGranularity.DAY),
    );
    const json = JSON.parse(withJsonDefault(field, value));
    if (inConstraints) {
      json._valueConstraints.temporalGranularity = json._ui.temporalGranularity;
      delete json._ui.temporalGranularity;
    }
    return JSON.stringify(json);
  };

  test.each(NOT_TEXT)('refuses %s', (_shape, value) => {
    expect(() => readJson(withDefault(value))).toThrow('A default value at "defaultValue" must be a string.');
  });

  test('reads a stated null as no default', () => {
    expect((readJson(withDefault(null)) as TemporalField).valueConstraints.defaultValue).toBeNull();
  });

  test('reads a date', () => {
    expect((readJson(withDefault('2024-05-06')) as TemporalField).valueConstraints.defaultValue).toBe('2024-05-06');
  });
});

describe('a temporal default in YAML', () => {
  const temporal = () =>
    named(CedarBuilders.temporalFieldBuilder().withTemporalType(TemporalType.DATE).withTemporalGranularity(TemporalGranularity.DAY));

  test('refuses the empty string', () => {
    expect(() => readYaml(`${yamlOf(temporal())}default: ""\n`)).toThrow(
      'A default value at /default must not be empty; leave the key out where there is none.',
    );
  });

  test('reads a date', () => {
    expect((readYaml(`${yamlOf(temporal())}default: "2020-01-02"\n`) as TemporalField).valueConstraints.defaultValue).toBe('2020-01-02');
  });
});

describe('a controlled-term default in JSON', () => {
  const controlledTerm = () => named(CedarBuilders.controlledTermFieldBuilder());
  const defaultOf = (value: unknown) =>
    (readJson(withJsonDefault(controlledTerm(), value)) as ControlledTermField).valueConstraints.defaultValue;

  test('reads a term and its label', () => {
    const value = defaultOf({ termUri: 'https://example.org/term', 'rdfs:label': 'Term' });
    expect(value?.termUri.getValue()).toBe('https://example.org/term');
    expect(value?.rdfsLabel).toBe('Term');
  });

  test.each<[string, unknown]>([
    ['a string', 'Example'],
    ['the empty string', ''],
    ['a number', 5],
    ['null', null],
  ])('reads %s as no default', (_shape, value) => {
    expect(defaultOf(value)).toBeNull();
  });

  test.each<[string, unknown]>([
    ['a boolean', true],
    ['a list', []],
  ])('refuses %s', (_shape, value) => {
    expect(() => defaultOf(value)).toThrow('A controlled-term default must be an object stating termUri and rdfs:label.');
  });

  test('refuses an object that states no termUri', () => {
    expect(() => defaultOf({})).toThrow('An empty string is not a URI at "termUri"');
    expect(() => defaultOf({ 'rdfs:label': 'Term' })).toThrow('An empty string is not a URI at "termUri"');
  });

  test.each<[string, Record<string, unknown>]>([
    ['no label', { termUri: 'https://example.org/term' }],
    ['a null label', { termUri: 'https://example.org/term', 'rdfs:label': null }],
    ['an empty label', { termUri: 'https://example.org/term', 'rdfs:label': '' }],
  ])('refuses a term with %s', (_shape, value) => {
    expect(() => defaultOf(value)).toThrow('A controlled-term default must state a rdfs:label that is not empty.');
  });

  test('refuses a label that is not a string', () => {
    expect(() => defaultOf({ termUri: 'https://example.org/term', 'rdfs:label': 5 })).toThrow(
      'The rdfs:label of a controlled-term default must be a string.',
    );
  });
});

describe('a controlled-term default in YAML', () => {
  const field = named(
    CedarBuilders.controlledTermFieldBuilder().withDefaultValue(
      new ControlledTermDefaultValue(new Iri('https://example.org/term'), 'Term'),
    ),
  );
  const yaml = yamlOf(field);
  const stated = '  label: "Term"\n';

  test('reads a term and its label', () => {
    expect(yaml).toContain(stated);
    const value = (readYaml(yaml) as ControlledTermField).valueConstraints.defaultValue;
    expect(value?.termUri.getValue()).toBe('https://example.org/term');
    expect(value?.rdfsLabel).toBe('Term');
  });

  test.each<[string, string, string]>([
    ['no label', '', 'Missing required key'],
    ['an empty label', '  label: ""\n', 'Expected a nonempty string'],
    ['a label that is not a string', '  label: 5\n', 'Expected a string, not a number'],
  ])('refuses a term with %s', (_shape, replacement, refusal) => {
    expect(() => readYaml(yaml.replace(stated, replacement))).toThrow(`${refusal} at /default/label.`);
  });
});
