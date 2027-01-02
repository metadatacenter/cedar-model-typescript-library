import { CedarBuilders, CedarReaders, CedarWriters, JsonNode } from '../../../../../../src';

// Both writers list every dynamic child of a template or element in its `required` list. The
// meta-schema fixes only the leading entries of that list, so a stored container may leave a child
// out, and the validator accepts it. The Java artifact library reads such a container, so the strict
// reader reads it too and records the omission as a warning.

const jsonWriter = CedarWriters.json().getStrict();
const strict = () => CedarReaders.json().getStrict();

const field = () => CedarBuilders.textFieldBuilder().withSchemaName('Text').build();

const templateJson = (): JsonNode => {
  const text = field();
  const template = CedarBuilders.templateBuilder()
    .withSchemaName('Template')
    .addChild(text, text.createDeploymentBuilder('Text').withIri('https://example.org/properties/text').build())
    .build();
  return JSON.parse(jsonWriter.getTemplateWriter().getAsJsonString(template));
};

const elementJson = (): JsonNode => {
  const text = field();
  const element = CedarBuilders.templateElementBuilder()
    .withSchemaName('Element')
    .addChild(text, text.createDeploymentBuilder('Text').withIri('https://example.org/properties/text').build())
    .build();
  return JSON.parse(jsonWriter.getTemplateElementWriter().getAsJsonString(element));
};

const withoutRequired = (source: JsonNode, name: string): JsonNode => {
  const copy = JSON.parse(JSON.stringify(source));
  copy.required = copy.required.filter((entry: string) => entry !== name);
  return copy;
};

describe('a child absent from the required list', () => {
  test('the written form lists the child', () => {
    expect(templateJson().required).toContain('Text');
    expect(elementJson().required).toContain('Text');
  });

  test('a template or element that leaves it out reads, with a warning', () => {
    for (const result of [
      strict().getTemplateReader().readFromObject(withoutRequired(templateJson(), 'Text')).parsingResult,
      strict().getTemplateElementReader().readFromObject(withoutRequired(elementJson(), 'Text')).parsingResult,
    ]) {
      expect(result.wasSuccessful()).toBe(true);
      expect(result.getBlueprintComparisonWarningCount()).toBe(1);
      expect(result.adheresToBlueprint()).toBe(false);
    }
  });

  test('the template reads back to the document the writer writes', () => {
    const written = templateJson();
    const template = strict().getTemplateReader().readFromObject(withoutRequired(written, 'Text')).template;
    expect(JSON.parse(jsonWriter.getTemplateWriter().getAsJsonString(template))).toEqual(written);
  });

  test('a required list that lacks a leading entry is still refused', () => {
    const result = strict().getTemplateReader().readFromObject(withoutRequired(templateJson(), 'schema:name')).parsingResult;
    expect(result.wasSuccessful()).toBe(false);
  });
});
