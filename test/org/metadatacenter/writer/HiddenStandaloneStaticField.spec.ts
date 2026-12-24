import { CedarBuilders, CedarReaders, CedarWriters, TemplateField } from '../../../../src';

const jsonOf = (field: TemplateField) => JSON.parse(CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonString(field));
const yamlOf = (field: TemplateField) => CedarWriters.yaml().getStrict().getFieldWriterForField(field).getAsYamlString(field, true);

test.each([
  ['image', () => CedarBuilders.imageFieldBuilder()],
  ['rich text', () => CedarBuilders.richTextFieldBuilder()],
  ['section break', () => CedarBuilders.sectionBreakFieldBuilder()],
  ['page break', () => CedarBuilders.pageBreakFieldBuilder()],
  ['video', () => CedarBuilders.youtubeFieldBuilder()],
])('a hidden %s field written on its own stays hidden', (_kind, builder) => {
  const document = jsonOf(builder().withSchemaName('S').withDescription('S').build());
  document._ui.hidden = true;
  const { field } = CedarReaders.json().getStrict().getTemplateFieldReader().readFromString(JSON.stringify(document));
  expect(jsonOf(field)).toEqual(document);
  const { field: viaYaml } = CedarReaders.yaml().getStrictForCompact().getTemplateFieldReader().readFromString(yamlOf(field));
  expect(jsonOf(viaYaml)._ui).toEqual(document._ui);
});
