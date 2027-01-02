import { CedarBuilders, CedarReaders, CedarWriters } from '../src';

for (const kind of ['template', 'element'] as const) {
  test(`${kind}: attribute-value groups and static fields need no fixed property IRI`, () => {
    const builder = kind === 'template' ? CedarBuilders.templateBuilder() : CedarBuilders.templateElementBuilder();
    const attribute = CedarBuilders.attributeValueFieldBuilder().withSchemaName('attributes').build();
    const text = CedarBuilders.richTextFieldBuilder().withSchemaName('display').build();
    builder.withSchemaName('Test').addChild(attribute, attribute.createDeploymentBuilder('attributes').build());
    builder.addChild(text, text.createDeploymentBuilder('display').build());
    const parent = builder.build();
    const writers = CedarWriters.json().getStrict();
    const readers = CedarReaders.json().getStrict();
    const source =
      kind === 'template'
        ? writers.getTemplateWriter().getAsJsonNode(parent as any)
        : writers.getTemplateElementWriter().getAsJsonNode(parent as any);
    const read =
      kind === 'template' ? readers.getTemplateReader().readFromObject(source) : readers.getTemplateElementReader().readFromObject(source);
    expect(read.parsingResult.getBlueprintComparisonErrors().filter((e) => e.errorLocation === 'jtr06')).toEqual([]);
  });
}

test('ordinary child fields and elements require a property IRI in JSON and full YAML, while compact YAML omits it', () => {
  const field = CedarBuilders.textFieldBuilder().withSchemaName('value').build();
  const nested = CedarBuilders.templateElementBuilder()
    .withSchemaName('group')
    .addChild(field, field.createDeploymentBuilder('value').withIri('https://example.org/properties/value').build())
    .build();
  const templateMissingField = CedarBuilders.templateBuilder()
    .withSchemaName('Test')
    .addChild(field, field.createDeploymentBuilder('value').build())
    .build();
  const templateMissingElement = CedarBuilders.templateBuilder()
    .withSchemaName('Test')
    .addChild(nested, nested.createDeploymentBuilder('group').build())
    .build();

  const jsonWriter = CedarWriters.json().getStrict().getTemplateWriter();
  const jsonReader = CedarReaders.json().getStrict().getTemplateReader();
  const fullYamlWriter = CedarWriters.yaml().getStrict().getTemplateWriter();
  const fullYamlReader = CedarReaders.yaml().getStrict().getTemplateReader();
  const compactYamlReader = CedarReaders.yaml().getStrictForCompact().getTemplateReader();

  const fieldJson = jsonWriter.getAsJsonNode(templateMissingField);
  const fieldRead = jsonReader.readFromObject(fieldJson);
  expect(fieldRead.parsingResult.getBlueprintComparisonErrors().filter((e) => e.errorLocation === 'jtr06')).toHaveLength(1);
  expect((fieldRead.template.getChildInfo('value') as { iri?: string | null }).iri ?? null).toBeNull();

  const elementJson = jsonWriter.getAsJsonNode(templateMissingElement);
  const elementRead = jsonReader.readFromObject(elementJson);
  expect(elementRead.parsingResult.getBlueprintComparisonErrors().filter((e) => e.errorLocation === 'jtr06')).toHaveLength(1);

  expect(() => fullYamlReader.readFromString(fullYamlWriter.getAsYamlString(templateMissingField, false))).toThrow(
    /Missing propertyIri for child field "value"/,
  );
  expect(() => fullYamlReader.readFromString(fullYamlWriter.getAsYamlString(templateMissingElement, false))).toThrow(
    /Missing propertyIri for child element "group"/,
  );

  // Compact YAML omits propertyIri as a read-only display form.
  const validTemplate = CedarBuilders.templateBuilder()
    .withSchemaName('Test')
    .addChild(field, field.createDeploymentBuilder('value').withIri('https://example.org/properties/value').build())
    .addChild(nested, nested.createDeploymentBuilder('group').withIri('https://example.org/properties/group').build())
    .build();
  const compactYaml = fullYamlWriter.getAsYamlString(validTemplate, true);
  const fromCompact = compactYamlReader.readFromString(compactYaml).template;
  expect((fromCompact.getChildInfo('value') as { iri?: string | null }).iri ?? null).toBeNull();
  expect((fromCompact.getChildInfo('group') as { iri?: string | null }).iri ?? null).toBeNull();
});

test('explicit attribute-group mappings are preserved, and malformed declarations still report errors', () => {
  const field = CedarBuilders.attributeValueFieldBuilder().withSchemaName('attributes').build();
  const template = CedarBuilders.templateBuilder()
    .withSchemaName('Test')
    .addChild(field, field.createDeploymentBuilder('attributes').build())
    .build();
  const source: any = CedarWriters.json().getStrict().getTemplateWriter().getAsJsonNode(template);
  source.properties['@context'].properties.attributes = { enum: ['urn:explicit-group'] };
  const reader = CedarReaders.json().getStrict().getTemplateReader();
  const read = reader.readFromObject(source);
  expect(CedarWriters.yaml().getStrict().getTemplateWriter().getAsYamlString(read.template)).toContain('urn:explicit-group');
  source.properties['@context'].properties.attributes.enum = [];
  expect(
    reader
      .readFromObject(source)
      .parsingResult.getBlueprintComparisonErrors()
      .filter((e) => e.errorLocation === 'jtr06'),
  ).toHaveLength(1);
});
