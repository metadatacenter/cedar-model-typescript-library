import { CedarBuilders, CedarReaders, CedarWriters, JsonNode, TemplateChild } from '../../../../../../src';

// The meta-schema allows two values for `additionalProperties` in the `@context` schema of a template
// or element: `false`, and the URI-only schema. It allows either whatever children the container
// holds, and the validator accepts either. Both writers state the URI-only schema exactly when the
// container holds an attribute-value field. Stored templates exist that state the other value, and
// the Java artifact library reads them, so the strict reader reads them too and records a warning.

const uriOnly = { type: 'string', format: 'uri' };
const jsonWriter = CedarWriters.json().getStrict();
const strict = () => CedarReaders.json().getStrict();

const textField = () => CedarBuilders.textFieldBuilder().withSchemaName('Text').build();
const attributeValueField = () => CedarBuilders.attributeValueFieldBuilder().withSchemaName('Attributes').build();

const templateJson = (child: TemplateChild): JsonNode => {
  const name = child.schema_name ?? 'Child';
  const deployment = child.createDeploymentBuilder(name);
  if (name === 'Text' && 'withIri' in deployment) (deployment as { withIri(iri: string): unknown }).withIri('https://example.org/properties/text');
  const template = CedarBuilders.templateBuilder()
    .withSchemaName('Template')
    .addChild(child, deployment.build())
    .build();
  return JSON.parse(jsonWriter.getTemplateWriter().getAsJsonString(template));
};

const elementJson = (child: TemplateChild): JsonNode => {
  const name = child.schema_name ?? 'Child';
  const deployment = child.createDeploymentBuilder(name);
  if (name === 'Text' && 'withIri' in deployment) (deployment as { withIri(iri: string): unknown }).withIri('https://example.org/properties/text');
  const element = CedarBuilders.templateElementBuilder()
    .withSchemaName('Element')
    .addChild(child, deployment.build())
    .build();
  return JSON.parse(jsonWriter.getTemplateElementWriter().getAsJsonString(element));
};

const withContextAdditionalProperties = (source: JsonNode, value: unknown): JsonNode => {
  const copy = JSON.parse(JSON.stringify(source));
  copy.properties['@context'].additionalProperties = value;
  return copy;
};

const readTemplate = (source: JsonNode) => strict().getTemplateReader().readFromObject(source).parsingResult;
const readElement = (source: JsonNode) => strict().getTemplateElementReader().readFromObject(source).parsingResult;

describe('the @context additionalProperties of a container', () => {
  test('the written form reads without a warning', () => {
    for (const result of [readTemplate(templateJson(textField())), readTemplate(templateJson(attributeValueField()))]) {
      expect(result.wasSuccessful()).toBe(true);
      expect(result.getBlueprintComparisonWarningCount()).toBe(0);
    }
  });

  test('the URI-only schema without an attribute-value child reads, with a warning', () => {
    const written = templateJson(textField());
    expect(written.properties).toMatchObject({ '@context': { additionalProperties: false } });
    for (const result of [
      readTemplate(withContextAdditionalProperties(written, uriOnly)),
      readElement(withContextAdditionalProperties(elementJson(textField()), uriOnly)),
    ]) {
      expect(result.wasSuccessful()).toBe(true);
      expect(result.getBlueprintComparisonWarningCount()).toBe(1);
      expect(result.adheresToBlueprint()).toBe(false);
    }
  });

  test('false with an attribute-value child reads, with a warning', () => {
    const written = templateJson(attributeValueField());
    expect(written.properties).toMatchObject({ '@context': { additionalProperties: uriOnly } });
    for (const result of [
      readTemplate(withContextAdditionalProperties(written, false)),
      readElement(withContextAdditionalProperties(elementJson(attributeValueField()), false)),
    ]) {
      expect(result.wasSuccessful()).toBe(true);
      expect(result.getBlueprintComparisonWarningCount()).toBe(1);
    }
  });

  test('the template reads back to the document the writer writes', () => {
    const written = templateJson(textField());
    const template = strict().getTemplateReader().readFromObject(withContextAdditionalProperties(written, uriOnly)).template;
    expect(JSON.parse(jsonWriter.getTemplateWriter().getAsJsonString(template))).toEqual(written);
  });

  test('a value the meta-schema does not allow is refused', () => {
    const written = templateJson(textField());
    // Each object differs from the URI-only schema in one respect: a key short, a key extra, a key
    // replaced, or a value changed.
    const nearMisses = [
      { type: 'string' },
      { type: 'string', format: 'uri', pattern: '.*' },
      { type: 'string', pattern: 'uri' },
      { type: 'number', format: 'uri' },
      { type: 'string', format: 'url' },
    ];
    for (const value of [true, null, 'uri', [uriOnly], ...nearMisses]) {
      const result = readTemplate(withContextAdditionalProperties(written, value));
      expect(result.wasSuccessful()).toBe(false);
      // The warning says a document states the other allowed value. A value that is not allowed is
      // refused, and is not also reported as that.
      expect(result.getBlueprintComparisonWarningCount()).toBe(0);
    }
  });
});
