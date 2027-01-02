import { CedarBuilders, CedarReaders, CedarWriters, NumberType, TemplateField } from '../../../../../src';

/**
 * Which of a field's own flags the YAML form of a field written on its own may state.
 *
 * `valueRecommendation` is retired across all field types. Whether a field is required or recommended
 * is what a parent says of a child, so a field written on its own states neither. Its display flags it
 * may state.
 */

const unknownKey = (key: string) => `Unknown key "${key}" at /${key}; it is not part of this artifact's YAML form.`;

const text: TemplateField = CedarBuilders.textFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000001')
  .withSchemaName('Text')
  .withSchemaDescription('d')
  .build();

const numeric: TemplateField = CedarBuilders.numericFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000002')
  .withSchemaName('Count')
  .withSchemaDescription('d')
  .withNumberType(NumberType.DECIMAL)
  .build();

const yamlOf = (field: TemplateField): string => CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field);
const read = (yaml: string) => CedarReaders.yaml().getStrict().getTemplateFieldReader().readFromString(yaml).field;

describe('a YAML field written on its own', () => {
  test('refuses retired valueRecommendation on text and numeric fields', () => {
    expect(() => read(yamlOf(text) + 'valueRecommendation: true\n')).toThrow(unknownKey('valueRecommendation'));
    expect(() => read(yamlOf(numeric) + 'valueRecommendation: true\n')).toThrow(unknownKey('valueRecommendation'));
  });

  test.each(['required', 'recommended'])('may not state that it is %s', (key) => {
    expect(() => read(yamlOf(text) + `${key}: true\n`)).toThrow(unknownKey(key));
  });

  test('may state that it is hidden', () => {
    const field = read(yamlOf(text) + 'hidden: true\n');
    expect(field.hidden).toBe(true);
    expect(field.requiredValue).toBe(false);
    expect(field.recommendedValue).toBe(false);
  });
});
