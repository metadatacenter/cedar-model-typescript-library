import { CedarBuilders, CedarReaders, CedarWriters, JsonNode } from '../../../../../src';
import { SchemaArtifactValidator } from '../../../../../src/schema';

/**
 * The language a schema artifact's `@context` states, read as the Java library reads it.
 *
 * Java takes the context's entries that are text and passes over the rest, so a `@language` stated as
 * a number or an object is no language, and so is the empty string. These readers took whatever was
 * stated, and the writers wrote a number back as the artifact's language.
 */

const field = CedarBuilders.textFieldBuilder()
  .withAtId('https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-000000000001')
  .withSchemaName('Sample')
  .withSchemaDescription('d')
  .withDescription('Schema definition')
  .build();
const element = CedarBuilders.templateElementBuilder()
  .withAtId('https://repo.metadatacenter.org/template-elements/00000000-0000-0000-0000-000000000002')
  .withSchemaName('Group')
  .withSchemaDescription('d')
  .withDescription('Schema definition')
  .build();
const template = CedarBuilders.templateBuilder()
  .withAtId('https://repo.metadatacenter.org/templates/00000000-0000-0000-0000-000000000000')
  .withSchemaName('Samples')
  .withSchemaDescription('d')
  .withDescription('Schema definition')
  .build();

const json = CedarWriters.json().getStrict();
const reader = CedarReaders.json().getStrict();
const plain = (node: unknown): JsonNode => JSON.parse(JSON.stringify(node));

/** Each kind of schema artifact: its JSON, and the JSON written after reading a document back. */
const KINDS: Record<string, [() => JsonNode, (document: JsonNode) => JsonNode]> = {
  field: [
    () => plain(json.getFieldWriterForField(field).getAsJsonNode(field)),
    (document) => {
      const read = reader.getTemplateFieldReader().readFromObject(document).field;
      return plain(json.getFieldWriterForField(read).getAsJsonNode(read));
    },
  ],
  element: [
    () => plain(json.getTemplateElementWriter().getAsJsonNode(element)),
    (document) => plain(json.getTemplateElementWriter().getAsJsonNode(reader.getTemplateElementReader().readFromObject(document).element)),
  ],
  template: [
    () => plain(json.getTemplateWriter().getAsJsonNode(template)),
    (document) => plain(json.getTemplateWriter().getAsJsonNode(reader.getTemplateReader().readFromObject(document).template)),
  ],
};

const stating = (document: JsonNode, language: unknown): JsonNode => {
  const copy = plain(document);
  (copy['@context'] as JsonNode)['@language'] = language as JsonNode;
  return copy;
};

describe.each(Object.keys(KINDS))('a %s', (kind) => {
  const [write, readBack] = KINDS[kind];

  test('keeps a language stated as text', () => {
    expect((readBack(stating(write(), 'fr-CA'))['@context'] as JsonNode)['@language']).toBe('fr-CA');
  });

  test.each<[string, unknown]>([
    ['a number', 5],
    ['an object', {}],
    ['a list', ['en']],
    ['the empty string', ''],
    ['null', null],
  ])('reads a language stated as %s as none', (_what, language) => {
    expect(Object.hasOwn(readBack(stating(write(), language))['@context'] as JsonNode, '@language')).toBe(false);
  });

  test.each(['en', 'hu-HU', 'zh-Hans-CN', 'es-419'])('meta-schema accepts valid @context/@language %s', (language) => {
    const summary = SchemaArtifactValidator.validate(stating(write(), language));
    expect(summary).toMatchObject({ canSave: true, findings: [] });
  });

  test.each(['a b', '', '123', 'en_US', 'en-', '-en', 'http://example.org'])(
    'meta-schema refuses invalid @context/@language %s',
    (language) => {
      const summary = SchemaArtifactValidator.validate(stating(write(), language));
      expect(summary.canSave).toBe(false);
      expect(summary.findings.some((finding) => finding.path === '/@context/@language')).toBe(true);
    },
  );
});
