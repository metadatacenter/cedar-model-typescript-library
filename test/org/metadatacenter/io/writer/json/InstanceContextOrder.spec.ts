import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CedarWriters, JsonNode, JsonTemplateInstanceReader } from '../../../../../../src';
import { JsonTemplateInstanceContent } from '../../../../../../src/org/metadatacenter/model/cedar/util/serialization/JsonTemplateInstanceContent';

/**
 * The Java reader keeps an instance's `@context` mappings in the order the document states them, and its
 * writer writes them back in that order. This library read the mappings of the children the data fills
 * first, so a written instance listed them in another order than the stored one and Java's.
 */
const corpus = join(__dirname, '..', '..', '..', '..', '..', '..', 'cedar-test-artifacts', 'artifacts', 'cee-suite', '044');

type Node = Record<string, unknown>;

const childMappings = (context: unknown): string[] =>
  Object.keys(context as Node).filter((key) => !Object.hasOwn(JsonTemplateInstanceContent.CONTEXT_VERBATIM, key));

function written(document: Node): Node {
  const instance = JsonTemplateInstanceReader.getFebruary2024().readFromObject(document as JsonNode).instance;
  return CedarWriters.json().getFebruary2024().getTemplateInstanceWriter().getAsJsonNode(instance) as unknown as Node;
}

describe("an instance's @context mappings", () => {
  test('are written in the order the stored document states them', () => {
    const stored = JSON.parse(readFileSync(join(corpus, 'instance-044.json'), 'utf8')) as Node;
    // The stored document states the last child's mapping first.
    expect(childMappings(stored['@context'])[0]).toBe('Collection DateTime');
    expect(
      Object.keys(stored)
        .filter((key) => childMappings(stored['@context']).includes(key))
        .at(-1),
    ).toBe('Collection DateTime');
    // The suite's instance names no template, and both writers refuse an instance that names none.
    stored['schema:isBasedOn'] = 'https://repo.metadatacenter.org/templates/30f40c2b-0fe2-4ad5-a130-d7329d0e6b50';

    expect(childMappings(written(stored)['@context'])).toEqual(childMappings(stored['@context']));
  });

  test('keep a child that carries no data and an attribute in their stated places', () => {
    const document: Node = {
      '@context': {
        ...(JsonTemplateInstanceContent.CONTEXT_VERBATIM as Node),
        Absent: 'https://example.org/absent',
        Colour: 'https://example.org/colour',
        Present: 'https://example.org/present',
        Attributes: 'https://example.org/attributes',
      },
      '@id': 'https://repo.metadatacenter.org/template-instances/1',
      'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/1',
      'schema:name': 'Order',
      'schema:description': '',
      Present: { '@value': 'here' },
      Attributes: ['Colour'],
      Colour: { '@value': 'blue' },
    };

    expect(childMappings(written(document)['@context'])).toEqual(['Absent', 'Colour', 'Present', 'Attributes']);
  });

  test('keep every IRI stated under a standard term, as Java keeps it', () => {
    const verbatim = JsonTemplateInstanceContent.CONTEXT_VERBATIM as Node;
    const document: Node = {
      '@context': { ...verbatim, xsd: 'https://example.org/xsd-child', Other: 'https://example.org/other' },
      '@id': 'https://repo.metadatacenter.org/template-instances/1',
      'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/1',
      'schema:name': 'Standard terms',
      'schema:description': '',
      Other: { '@value': 'value' },
    };
    const instance = JsonTemplateInstanceReader.getFebruary2024().readFromObject(document as JsonNode).instance;
    expect(instance.dataContainer.iris).toEqual({
      ...Object.fromEntries(Object.entries(verbatim).filter(([, value]) => typeof value === 'string')),
      xsd: 'https://example.org/xsd-child',
      Other: 'https://example.org/other',
    });
    const context = written(document)['@context'] as Node;
    expect(context.xsd).toBe('https://example.org/xsd-child');
    expect(Object.keys(context).indexOf('xsd')).toBe(Object.keys(verbatim).indexOf('xsd'));
  });
});

describe("an attribute-value field's attributes", () => {
  test('are written where the document placed them, as Java writes an instance it has read from JSON', () => {
    const document: Node = {
      '@context': {
        ...(JsonTemplateInstanceContent.CONTEXT_VERBATIM as Node),
        First: 'https://example.org/first',
        Attributes: 'https://example.org/attributes',
        Last: 'https://example.org/last',
        Colour: 'https://example.org/colour',
        Size: 'https://example.org/size',
      },
      '@id': 'https://repo.metadatacenter.org/template-instances/1',
      'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/1',
      'schema:name': 'Attributes',
      'schema:description': '',
      First: { '@value': 'first' },
      Attributes: ['Colour', 'Size'],
      Last: { '@value': 'last' },
      Size: { '@value': 'large' },
      Colour: { '@value': 'blue' },
    };

    const keys = Object.keys(written(document)).filter((key) => childMappings(document['@context']).includes(key));
    expect(keys).toEqual(['First', 'Attributes', 'Last', 'Size', 'Colour']);
  });
});
