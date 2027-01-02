import { AbstractDynamicChildDeploymentInfo, CedarBuilders, CedarReaders, CedarWriters, Template, YamlTemplateReader } from '../src';

// Both writers state the lower bound of every repeated child, zero included. A field or element
// marked multiple and built without a bound therefore holds zero, as a checkbox or a multiple-choice
// list does, and as the Java artifact library's records do. Otherwise the template that was built
// and the template read back from its own document would hold different bounds.

const jsonWriter = CedarWriters.json().getStrict().getTemplateWriter();
const yamlWriter = CedarWriters.yaml().getStrict().getTemplateWriter();

const boundsOf = (template: Template, name: string): { minItems: number | null; maxItems: number | null } => {
  const info = template.getChildInfo(name);
  if (!(info instanceof AbstractDynamicChildDeploymentInfo)) {
    throw new Error(`${name} is not a dynamic child`);
  }
  return { minItems: info.minItems, maxItems: info.maxItems };
};

const build = (): Template => {
  const text = CedarBuilders.textFieldBuilder().withSchemaName('Text').build();
  const single = CedarBuilders.textFieldBuilder().withSchemaName('Single').build();
  const inner = CedarBuilders.textFieldBuilder().withSchemaName('Inner').build();
  const element = CedarBuilders.templateElementBuilder()
    .withSchemaName('Section')
    .addChild(inner, inner.createDeploymentBuilder('Inner').withIri('https://example.org/properties/inner').withMultiInstance(true).build())
    .build();
  return CedarBuilders.templateBuilder()
    .withSchemaName('Template')
    .addChild(text, text.createDeploymentBuilder('Text').withIri('https://example.org/properties/text').withMultiInstance(true).build())
    .addChild(single, single.createDeploymentBuilder('Single').withIri('https://example.org/properties/single').build())
    .addChild(
      element,
      element.createDeploymentBuilder('Section').withIri('https://example.org/properties/section').withMultiInstance(true).build(),
    )
    .build();
};

test('a repeated field or element built without a bound holds zero', () => {
  const template = build();
  expect(boundsOf(template, 'Text')).toEqual({ minItems: 0, maxItems: null });
  expect(boundsOf(template, 'Section')).toEqual({ minItems: 0, maxItems: null });
});

test('a child that does not repeat holds no bound', () => {
  expect(boundsOf(build(), 'Single')).toEqual({ minItems: null, maxItems: null });
});

test('a stated bound stands', () => {
  const text = CedarBuilders.textFieldBuilder().withSchemaName('Text').build();
  const template = CedarBuilders.templateBuilder()
    .withSchemaName('Template')
    .addChild(text, text.createDeploymentBuilder('Text').withMultiInstance(true).withMinItems(2).withMaxItems(4).build())
    .build();
  expect(boundsOf(template, 'Text')).toEqual({ minItems: 2, maxItems: 4 });
});

test('the written document is unchanged and reads back with the bounds that were built', () => {
  const template = build();
  const written = JSON.parse(jsonWriter.getAsJsonString(template));
  expect(written.properties.Text.minItems).toBe(0);
  expect(written.properties.Section.minItems).toBe(0);
  expect(written.properties.Section.items.properties.Inner.minItems).toBe(0);
  expect(written.properties.Single).not.toHaveProperty('minItems');

  const fromJson = CedarReaders.json().getStrict().getTemplateReader().readFromObject(written).template;
  for (const name of ['Text', 'Single', 'Section']) {
    expect(boundsOf(fromJson, name)).toEqual(boundsOf(template, name));
  }
  expect(JSON.parse(jsonWriter.getAsJsonString(fromJson))).toEqual(written);

  for (const compact of [false, true]) {
    const reader = compact ? YamlTemplateReader.getStrictForCompact() : YamlTemplateReader.getStrict();
    const fromYaml = reader.readFromString(yamlWriter.getAsYamlString(template, compact)).template;
    for (const name of ['Text', 'Single', 'Section']) {
      expect(boundsOf(fromYaml, name)).toEqual(boundsOf(template, name));
    }
  }
});
