import { CedarBuilders, CedarReaders, CedarWriters, IdentifierPolicy, JsonNode, JsonValueConstraintReader } from '../../../../../src';
import { SchemaArtifactValidator } from '../../../../../src/schema';

/**
 * The language a schema artifact's `@context` states, read as the Java library reads it.
 *
 * Java takes the context's entries that are text and passes over the rest, so a `@language` stated as
 * a number or an object is no language, and so is the empty string. These readers took whatever was
 * stated, and the writers wrote a number back as the artifact's language.
 *
 * Java reads each text entry of a context as an IRI, so it refuses a language no IRI can hold, such as
 * one with a space. A value constraint's reader takes a language tag and refuses the rest, as validation does.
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
    expect(IdentifierPolicy.isRefusedSchemaLanguage(language)).toBe(false);
    expect(Object.hasOwn(readBack(stating(write(), language))['@context'] as JsonNode, '@language')).toBe(false);
  });

  // What Java's readers answer for each, measured.
  test.each(['english language', ' ', '\u00a0', 'en\n', '<en>', '[en]', 'a%zz', 'a#b#c', '1:2', ':'])(
    'refuses a language stated as %j, naming where it is',
    (language) => {
      expect(IdentifierPolicy.isRefusedSchemaLanguage(language)).toBe(true);
      expect(() => readBack(stating(write(), language))).toThrow(
        `Invalid language "${language}" at /@context/@language; a language is a tag such as "en".`,
      );
    },
  );

  test.each(['en_US', '%20', '\u00e9', 'a#b', 'a:b', 'http://x'])('reads %j, which validation then refuses', (language) => {
    const document = stating(write(), language);
    expect(IdentifierPolicy.isRefusedSchemaLanguage(language)).toBe(false);
    expect((readBack(document)['@context'] as JsonNode)['@language']).toBe(language);
    expect(SchemaArtifactValidator.validate(document).canSave).toBe(false);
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

test('a child that states a malformed language is refused at its own path', () => {
  const parent = CedarBuilders.templateBuilder()
    .withSchemaName('Samples')
    .addChild(field, field.createDeploymentBuilder('Sample').withIri('https://example.org/properties/sample').build())
    .build();
  const document = plain(json.getTemplateWriter().getAsJsonNode(parent));
  const properties = document.properties as Record<string, JsonNode>;
  properties.Sample = stating(properties.Sample, 'english language');
  expect(() => reader.getTemplateReader().readFromObject(document)).toThrow(
    'Invalid language "english language" at /properties/Sample/@context/@language; a language is a tag such as "en".',
  );
});

describe('a value constraint', () => {
  const constraint = (language?: unknown): JsonNode => {
    const built = CedarBuilders.valueConstraintBuilder().withSchemaName('Short text').withDatatype('xsd:string').withMaxLength(20).build();
    const document = plain(json.getValueConstraintWriter().getAsJsonNode(built));
    return language === undefined ? document : stating(document, language);
  };
  const read = (document: JsonNode) => JsonValueConstraintReader.getStrict().readFromObject(document).valueConstraint.language.getValue();

  test.each(['en', 'hu-HU', 'zh-Hans-CN', 'es-419'])('reads the tag %j', (language) => {
    expect(read(constraint(language))).toBe(language);
    expect(SchemaArtifactValidator.validate(constraint(language)).canSave).toBe(true);
  });

  test('reads no key as no language', () => {
    expect(read(constraint())).toBeNull();
  });

  const malformed = ['', ' ', 'english language', 'en_US', 'en-', '123', null, 5, true, {}, ['en']];
  test.each(malformed)('refuses a language stated as %j, as validation does', (language) => {
    expect(SchemaArtifactValidator.validate(constraint(language)).canSave).toBe(false);
    expect(() => read(constraint(language))).toThrow(
      `Invalid language ${JSON.stringify(language)} at /@context/@language; a language is a tag such as "en".`,
    );
  });
});
