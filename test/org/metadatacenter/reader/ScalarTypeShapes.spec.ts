import {
  AbstractDynamicChildDeploymentInfoBuilder,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  JsonNode,
  NumberType,
  TemplateField,
} from '../../../../src';

/**
 * The text and integer settings of schema artifacts, held to the types the Java readers require.
 *
 * Java reads names, descriptions, labels, headers, footers, patterns and units as strings, and
 * lengths and decimal places as Java integers, and refuses a value of any other type. These readers
 * took whatever was stated, so a document Java refuses was read here and written back as it came.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const named = (builder: any, id: string) =>
  builder.withAtId(`https://repo.metadatacenter.org/template-fields/${id}`).withSchemaName('Sample').withSchemaDescription('d');

const text: TemplateField = named(CedarBuilders.textFieldBuilder(), '00000000-0000-0000-0000-000000000001')
  .withMinLength(1)
  .withMaxLength(5)
  .withRegex('a+')
  .withPreferredLabel('Preferred')
  .withAlternateLabels(['Alternate'])
  .build();

const numeric: TemplateField = named(CedarBuilders.numericFieldBuilder(), '00000000-0000-0000-0000-000000000002')
  .withNumberType(NumberType.DECIMAL)
  .withDecimalPlaces(2)
  .withUnitOfMeasure('m')
  .build();

const template = CedarBuilders.templateBuilder()
  .withAtId('https://repo.metadatacenter.org/templates/00000000-0000-0000-0000-000000000000')
  .withSchemaName('Samples')
  .withSchemaDescription('d')
  .withHeader('Header')
  .withFooter('Footer')
  .addChild(
    text,
    (text.createDeploymentBuilder('sample') as AbstractDynamicChildDeploymentInfoBuilder)
      .withIri('https://example.org/properties/sample')
      .withLabel('Label')
      .withDescription('Description')
      .build(),
  )
  .build();

const fieldJson = (field: TemplateField): JsonNode => CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field);
const fieldYaml = (field: TemplateField): string => CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field);
const templateJson = (): JsonNode => JSON.parse(CedarWriters.json().getStrict().getTemplateWriter().getAsJsonString(template));
const templateYaml = CedarWriters.yaml().getStrict().getTemplateWriter().getAsYamlString(template);

const readField = (json: JsonNode) => CedarReaders.json().getStrict().getTemplateFieldReader().readFromString(JSON.stringify(json));
const readFieldYaml = (yaml: string) => CedarReaders.yaml().getStrict().getTemplateFieldReader().readFromString(yaml);
const readTemplate = (json: JsonNode) => CedarReaders.json().getStrict().getTemplateReader().readFromString(JSON.stringify(json));
const readTemplateYaml = (yaml: string) => CedarReaders.yaml().getStrict().getTemplateReader().readFromString(yaml);

/** A copy of `json` with the value at `path` replaced. */
function withValue(json: JsonNode, path: string[], value: unknown): JsonNode {
  const copy = JSON.parse(JSON.stringify(json));
  let node = copy;
  path.slice(0, -1).forEach((key) => (node = node[key]));
  node[path[path.length - 1]] = value;
  return copy;
}

const NOT_TEXT: ReadonlyArray<unknown> = [5, true, ['text']];

describe('text in JSON', () => {
  test.each<[string, string[]]>([
    ['a field name', ['schema:name']],
    ['a field description', ['schema:description']],
    ['a field title', ['title']],
    ['a JSON Schema description', ['description']],
    ['a preferred label', ['skos:prefLabel']],
    ['a pattern', ['_valueConstraints', 'regex']],
  ])('refuses %s that is not a string', (_what, path) => {
    for (const value of NOT_TEXT) {
      expect(() => readField(withValue(fieldJson(text), path, value))).toThrow(`Value at "${path[path.length - 1]}" must be a string.`);
    }
  });

  test('refuses a unit of measure that is not a string', () => {
    for (const value of [true, 1.5]) {
      expect(() => readField(withValue(fieldJson(numeric), ['_valueConstraints', 'unitOfMeasure'], value))).toThrow(
        'Value at "unitOfMeasure" must be a string.',
      );
    }
  });

  test('refuses an alternate label that is not a string', () => {
    expect(() => readField(withValue(fieldJson(text), ['skos:altLabel'], ['Alternate', 5]))).toThrow(
      'Value in the skos:altLabel list at index 1 must be a string.',
    );
  });

  test.each(['header', 'footer'])("refuses a template's %s that is not a string", (key) => {
    for (const value of NOT_TEXT) {
      expect(() => readTemplate(withValue(templateJson(), ['_ui', key], value))).toThrow(`Value at "${key}" must be a string.`);
    }
  });

  test('reads each as stated', () => {
    const field = readField(fieldJson(text)).field;
    expect(field.schema_name).toBe('Sample');
    expect(field.skos_prefLabel).toBe('Preferred');
    expect(field.skos_altLabel).toStrictEqual(['Alternate']);
    expect(readTemplate(templateJson()).template.header).toBe('Header');
  });
});

describe('integers in JSON', () => {
  test.each<[string, TemplateField, string]>([
    ['a minimum length', text, 'minLength'],
    ['a maximum length', text, 'maxLength'],
    ['a number of decimal places', numeric, 'decimalPlace'],
  ])('refuse %s that is not an integer', (_what, field, key) => {
    for (const value of ['2', true, 1.5]) {
      expect(() => readField(withValue(fieldJson(field), ['_valueConstraints', key], value))).toThrow(
        new RegExp(`^Invalid ${key} .* at /_valueConstraints/${key}\\. Expected an integer from -2147483648 to 2147483647\\.$`),
      );
    }
  });

  test('read each as stated', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const constraints = (readField(fieldJson(text)).field as any).valueConstraints;
    expect(constraints.minLength).toBe(1);
    expect(constraints.maxLength).toBe(5);
  });
});

describe('YAML', () => {
  test.each<[string, TemplateField, string, string]>([
    ['a minimum length', text, 'minLength: 1', 'minLength'],
    ['a maximum length', text, 'maxLength: 5', 'maxLength'],
    ['a number of decimal places', numeric, 'decimalPlaces: 2', 'decimalPlaces'],
  ])('refuses %s that is not an integer', (_what, field, stated, key) => {
    const yaml = fieldYaml(field);
    expect(yaml).toContain(stated);
    for (const value of ['"2"', 'true', '1.5']) {
      expect(() => readFieldYaml(yaml.replace(stated, `${key}: ${value}`))).toThrow(new RegExp(`^Invalid ${key} `));
    }
  });

  test.each<[string, TemplateField, string, string]>([
    ['a pattern', text, 'regex: "a+"', 'regex'],
    ['a unit', numeric, 'unit: "m"', 'unit'],
  ])('refuses %s that is not a string', (_what, field, stated, key) => {
    const yaml = fieldYaml(field);
    expect(yaml).toContain(stated);
    for (const value of ['5', 'true', '[a]']) {
      expect(() => readFieldYaml(yaml.replace(stated, `${key}: ${value}`))).toThrow(`Value at /${key} must be a string.`);
    }
  });

  test.each<[string, string]>([
    ['overrideLabel: "Label"', 'overrideLabel'],
    ['overrideDescription: "Description"', 'overrideDescription'],
  ])("refuses a container's %s that is not a string", (stated, key) => {
    expect(templateYaml).toContain(stated);
    for (const value of ['5', 'true', '[a]']) {
      expect(() => readTemplateYaml(templateYaml.replace(stated, `${key}: ${value}`))).toThrow(
        new RegExp(`^Value at /children/[^/]+/configuration/${key} must be a string\\.$`),
      );
    }
  });

  test('reads each as stated', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const constraints = (readFieldYaml(fieldYaml(text)).field as any).valueConstraints;
    expect(constraints.minLength).toBe(1);
    expect(constraints.regex).toBe('a+');
    expect(readTemplateYaml(templateYaml).template.getChildrenInfo().get('sample')?.label).toBe('Label');
  });
});
