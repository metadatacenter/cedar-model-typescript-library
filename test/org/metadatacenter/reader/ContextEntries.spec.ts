import { CedarBuilders, CedarReaders, CedarWriters } from '../../../../src';

/**
 * A schema artifact's `@context` may hold entries beyond the ones this library writes. The meta-schemas
 * say which, and Java's reader takes those and drops them on a write, so the strict readers do too.
 */
const readers = CedarReaders.json().getStrict();
const writers = CedarWriters.json().getStrict();

const text = CedarBuilders.textFieldBuilder().withSchemaName('text').withSchemaDescription('text').build();
const heading = CedarBuilders.sectionBreakFieldBuilder().withSchemaName('heading').withSchemaDescription('heading').build();
const element = CedarBuilders.templateElementBuilder().withSchemaName('element').withSchemaDescription('element').build();
const template = CedarBuilders.templateBuilder().withSchemaName('template').withSchemaDescription('template').build();

type Document = Record<string, any>;
/** What a strict read says of a document, and what a write of the result states. */
type Reread = { successful: boolean; written: Document };
const rereadField = (document: Document): Reread => {
  const { field, parsingResult } = readers.getTemplateFieldReader().readFromObject(document);
  return { successful: parsingResult.wasSuccessful(), written: writers.getFieldWriterForField(field).getAsJsonNode(field) };
};
const kinds: Record<string, { source: Document; reread: (document: Document) => Reread }> = {
  template: {
    source: writers.getTemplateWriter().getAsJsonNode(template),
    reread: (document) => {
      const result = readers.getTemplateReader().readFromObject(document);
      return {
        successful: result.parsingResult.wasSuccessful(),
        written: writers.getTemplateWriter().getAsJsonNode(result.template),
      };
    },
  },
  element: {
    source: writers.getTemplateElementWriter().getAsJsonNode(element),
    reread: (document) => {
      const result = readers.getTemplateElementReader().readFromObject(document);
      return {
        successful: result.parsingResult.wasSuccessful(),
        written: writers.getTemplateElementWriter().getAsJsonNode(result.element),
      };
    },
  },
  field: { source: writers.getFieldWriterForField(text).getAsJsonNode(text), reread: rereadField },
  'static field': { source: writers.getFieldWriterForField(heading).getAsJsonNode(heading), reread: rereadField },
};
const withEntry = (source: Document, key: string, value: unknown): Document => ({
  ...source,
  '@context': { ...source['@context'], [key]: value },
});

const admitted: [string, string][] = [
  ['skos:prefLabel', 'http://www.w3.org/2004/02/skos/core#prefLabel'],
  ['skos:altLabel', 'http://www.w3.org/2004/02/skos/core#altLabel'],
  ['rdfs', 'http://www.w3.org/2000/01/rdf-schema#'],
  ['rdfs:label', 'http://www.w3.org/2000/01/rdf-schema#label'],
  ['Study Name', 'https://example.org/study'],
  ['1a', 'https://example.org/1'],
  ['foo:term', 'relative/path'],
  ['foo:bar', ''],
];

describe.each(Object.entries(kinds))('the context of a %s', (kind, { source, reread }) => {
  test.each(admitted.filter(([key]) => kind !== 'field' || !key.startsWith('skos:')))('may state %s, which a write drops', (key, value) => {
    expect(reread(withEntry(source, key, value))).toEqual({ successful: true, written: source });
  });

  test('may not state text that is no IRI', () => {
    expect(reread(withEntry(source, 'foo:bar', 'not an iri')).successful).toBe(false);
  });

  test.each([
    ['a.b', 'https://example.org/ab'],
    ['$x', 'https://example.org/x'],
    ['schema:foo', 'http://schema.org/foo'],
    ['foo:n', 5],
    ['foo:n', null],
    ['foo:n', { '@type': 'xsd:string' }],
  ])('states %s as %j only where its meta-schema leaves entries open', (key, value) => {
    expect(reread(withEntry(source, key, value)).successful).toBe(kind === 'static field');
  });
});

test('a field may state no further skos entry', () => {
  const { source, reread } = kinds.field;
  expect(reread(withEntry(source, 'skos:prefLabel', 'http://www.w3.org/2004/02/skos/core#prefLabel')).successful).toBe(false);
});

test('a container may state the skos prefix, which a field states as one value only', () => {
  const skos = 'http://www.w3.org/2004/02/skos/core#';
  for (const kind of ['template', 'element', 'static field']) {
    const { source, reread } = kinds[kind];
    expect(reread(withEntry(source, 'skos', skos))).toEqual({ successful: true, written: source });
  }
  expect(kinds.field.source['@context'].skos).toBe(skos);
  expect(kinds.field.reread(withEntry(kinds.field.source, 'skos', 'https://example.org/other#')).successful).toBe(false);
});
