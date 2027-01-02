import { CedarBuilders, CedarReaders, CedarWriters, JsonNode, Template } from '../../../../src';

/**
 * The flags a template states about a child, and the labels and descriptions it gives each one, held
 * to the types the Java readers require. Java reads each flag as a boolean, and a stated null as
 * false, and refuses a string or a number. It reads `_ui.propertyLabels` and
 * `_ui.propertyDescriptions` as objects of strings, and refuses any other value. These readers took
 * whatever was stated, so a template Java refuses was read here, and a non-boolean reached the model.
 */

const field = CedarBuilders.textFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000001')
  .withSchemaName('Sample')
  .withSchemaDescription('The sample')
  .build();

const template: Template = CedarBuilders.templateBuilder()
  .withAtId('https://repo.metadatacenter.org/templates/00000000-0000-0000-0000-000000000000')
  .withSchemaName('Samples')
  .withSchemaDescription('d')
  .addChild(
    field,
    field
      .createDeploymentBuilder('sample')
      .withIri('https://example.org/properties/sample')
      .withMultiInstance(true)
      .withMinItems(1)
      .withMaxItems(3)
      .withRequiredValue(true)
      .withRecommendedValue(true)
      .withHidden(true)
      .withContinuePreviousLine(true)
      .withValueRecommendationEnabled(true)
      .build(),
  )
  .build();

const jsonOf = (): JsonNode => JSON.parse(CedarWriters.json().getStrict().getTemplateWriter().getAsJsonString(template));
const yaml = CedarWriters.yaml().getStrict().getTemplateWriter().getAsYamlString(template);

const readJson = (source: JsonNode) => CedarReaders.json().getStrict().getTemplateReader().readFromString(JSON.stringify(source)).template;
const readYaml = (source: string) => CedarReaders.yaml().getStrict().getTemplateReader().readFromString(source).template;

/** The child's schema inside the template's JSON, where its own flags are stated. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const childOf = (json: any): Record<string, JsonNode> => json.properties.sample.items;

describe("a child's flags in JSON", () => {
  test.each<[string, string]>([
    ['_ui', 'hidden'],
    ['_ui', 'continuePreviousLine'],
    ['_ui', 'valueRecommendationEnabled'],
    ['_valueConstraints', 'requiredValue'],
    ['_valueConstraints', 'recommendedValue'],
  ])('refuse %s.%s stated as a string or a number', (block, key) => {
    for (const value of ['true', 1]) {
      const json = jsonOf();
      childOf(json)[block][key] = value;
      expect(() => readJson(json)).toThrow(`Value at "${key}" must be a boolean.`);
    }
  });

  test('read a stated null as false', () => {
    const json = jsonOf();
    childOf(json)._ui.hidden = null;
    childOf(json)._valueConstraints.requiredValue = null;
    const child = readJson(json).getChildrenInfo().get('sample');
    expect(child?.hidden).toBe(false);
    expect(readJson(jsonOf()).getChildrenInfo().get('sample')?.hidden).toBe(true);
  });
});

describe("a child's flags in YAML", () => {
  test.each(['multiple', 'required', 'recommended', 'hidden', 'continuePreviousLine', 'valueRecommendation'])(
    'refuse %s stated as a string or a number',
    (key) => {
      expect(yaml).toContain(`      ${key}: true\n`);
      for (const value of ['"true"', '1']) {
        expect(() => readYaml(yaml.replace(`      ${key}: true\n`, `      ${key}: ${value}\n`))).toThrow(
          `Value at /children/sample/configuration/${key} must be a boolean.`,
        );
      }
    },
  );

  test('are read as stated', () => {
    const child = readYaml(yaml).getChildrenInfo().get('sample');
    expect(child?.hidden).toBe(true);
  });
});

describe("a container's labels and descriptions in JSON", () => {
  test.each(['propertyLabels', 'propertyDescriptions'])('refuse an entry of %s that is not a string', (key) => {
    for (const value of [5, true, null, {}]) {
      const json = jsonOf();
      ((json._ui as JsonNode)[key] as JsonNode).sample = value;
      expect(() => readJson(json)).toThrow(`Value at "${key}" must be an object of strings; "sample" is not one.`);
    }
  });

  test.each(['propertyLabels', 'propertyDescriptions'])('refuse %s stated as anything but an object', (key) => {
    for (const value of ['Sample', ['Sample'], 5]) {
      const json = jsonOf();
      (json._ui as JsonNode)[key] = value;
      expect(() => readJson(json)).toThrow(`Value at "${key}" must be an object.`);
    }
  });

  test('read a stated entry as the child label', () => {
    const json = jsonOf();
    ((json._ui as JsonNode).propertyLabels as JsonNode).sample = 'Sample label';
    expect(readJson(json).getChildrenInfo().get('sample')?.label).toBe('Sample label');
  });
});
