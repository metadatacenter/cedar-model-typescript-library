import { CedarReaders, JsonNode, JsonTemplateInstanceReader } from '../../../../../../src';
import { InstanceDataEmptyNode } from '../../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataEmptyNode';
import { InstanceDataAttributeValueFieldName } from '../../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataAttributeValueFieldName';
import { InstanceDataContainer } from '../../../../../../src/org/metadatacenter/model/cedar/template-instance/InstanceDataContainer';

/**
 * The shapes an instance's data may take, and what the JSON instance readers say of each.
 *
 * A list whose entries carry `@context` repeats an element, and the Java library refuses an entry
 * there that is not an element occurrence. An element occurrence's `@id` may be null while the
 * repository has yet to assign one; the empty string CEDAR once wrote instead is read by the
 * compatibility reader as that null and refused by the strict one, as Java refuses it. A link or a
 * controlled term with no IRI is read but reported. Nothing held the readers to these.
 */

const ENVELOPE = {
  '@context': { schema: 'http://schema.org/' },
  '@id': 'https://repo.metadatacenter.org/template-instances/00000000-0000-0000-0000-000000000009',
  'schema:isBasedOn': 'https://repo.metadatacenter.org/templates/00000000-0000-0000-0000-000000000000',
  'schema:name': 'An instance',
  'schema:description': '',
  'pav:createdOn': '2026-01-01T00:00:00-07:00',
  'pav:createdBy': 'https://metadatacenter.org/users/1',
  'pav:lastUpdatedOn': '2026-01-01T00:00:00-07:00',
  'oslc:modifiedBy': 'https://metadatacenter.org/users/1',
};

const occurrence = (id: string | null) => ({ '@context': { inner: 'https://example.org/inner' }, '@id': id, inner: { '@value': 'x' } });

const strict = (source: object) =>
  CedarReaders.json()
    .getStrict()
    .getTemplateInstanceReader()
    .readFromObject({ ...ENVELOPE, ...source } as unknown as JsonNode, undefined as never);

const compatible = (source: object) =>
  CedarReaders.json()
    .getFebruary2024()
    .getTemplateInstanceReader()
    .readFromObject({ ...ENVELOPE, ...source } as unknown as JsonNode, undefined as never);

const pointers = (errors: ReadonlyArray<{ errorPath: { toPointer(): string } }>) => errors.map((error) => error.errorPath.toPointer());

describe('a list repeating an element', () => {
  // Java refuses a null member of any list before asking what the list holds.
  test('refuses an entry that is null, as Java refuses it', () => {
    const element = [occurrence('https://example.org/e/1'), null];
    for (const read of [strict, compatible]) {
      expect(() => read({ element })).toThrow(
        'Expecting field or element instance or attribute-value field name in array, got null at /element/1',
      );
    }
  });

  test.each<[string, unknown]>([
    ['a number', 5],
    ['a list', [1]],
    ['a field value', { '@value': 'v' }],
  ])('refuses an entry that is %s', (_what, entry) => {
    const element = [occurrence('https://example.org/e/1'), entry];
    for (const read of [strict, compatible]) {
      expect(() => read({ element })).toThrow('Cannot mix fields and element instances in array "element" at index 1');
    }
  });

  test('reads every occurrence', () => {
    const element = [occurrence('https://example.org/e/1'), occurrence('https://example.org/e/2')];
    const list = strict({ element }).instance.dataContainer.values.element;
    expect(Array.isArray(list)).toBe(true);
    expect((list as InstanceDataContainer[]).map((entry) => entry.id)).toStrictEqual([
      'https://example.org/e/1',
      'https://example.org/e/2',
    ]);
  });
});

describe("an element occurrence's @id", () => {
  test('stated as the empty string is refused by the strict reader', () => {
    expect(() => strict({ element: occurrence('') })).toThrow(
      'An empty string is not a URI at "@id"; write null or leave the key out where there is no value.',
    );
  });

  test('stated as the empty string is read by the compatibility reader and reported', () => {
    const result = compatible({ element: occurrence('') });
    expect(result.parsingResult.wasSuccessful()).toBe(true);
    expect(pointers(result.parsingResult.getBlueprintComparisonWarnings())).toContain('/element/@id');
  });

  test('stated as null is read as awaiting assignment, with nothing reported', () => {
    const result = strict({ element: occurrence(null) });
    expect(result.parsingResult.wasSuccessful()).toBe(true);
    expect(pointers(result.parsingResult.getBlueprintComparisonWarnings())).toStrictEqual([]);
    expect((result.instance.dataContainer.values.element as InstanceDataContainer).id).toBeNull();
  });
});

describe('a value with no IRI', () => {
  test('is read and reported where a link or a controlled term states @id as null', () => {
    const result = strict({ link: { '@id': null }, term: { '@id': null, 'rdfs:label': 'Term' } });
    expect(result.parsingResult.wasSuccessful()).toBe(false);
    expect(pointers(result.parsingResult.getBlueprintComparisonErrors()).sort()).toStrictEqual(['/link/@id', '/term/@id']);
  });

  test('is not reported where the value states its IRI or a literal', () => {
    const result = strict({
      link: { '@id': 'https://example.org/l' },
      term: { '@id': 'https://example.org/t', 'rdfs:label': 'Term' },
      text: { '@value': 'x' },
    });
    expect(result.parsingResult.wasSuccessful()).toBe(true);
    expect(result.parsingResult.getBlueprintComparisonErrors()).toStrictEqual([]);
  });
});

describe('a value node on its own', () => {
  test('null is no value', () => {
    expect(JsonTemplateInstanceReader.isValueNode(null)).toBe(false);
    expect(JsonTemplateInstanceReader.readValueNode(null)).toBeInstanceOf(InstanceDataEmptyNode);
  });

  test("a string is an attribute-value field's attribute name", () => {
    expect(JsonTemplateInstanceReader.isValueNode('name')).toBe(true);
    const node = JsonTemplateInstanceReader.readValueNode('name');
    expect(node).toBeInstanceOf(InstanceDataAttributeValueFieldName);
    expect((node as InstanceDataAttributeValueFieldName).name).toBe('name');
  });

  test('an element is no value', () => {
    expect(JsonTemplateInstanceReader.isValueNode({ '@context': {}, '@id': 'https://example.org/e/1' })).toBe(false);
    expect(JsonTemplateInstanceReader.readValueNode({ '@context': {} })).toBeInstanceOf(InstanceDataEmptyNode);
  });
});
