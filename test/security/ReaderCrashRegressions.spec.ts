import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CedarReaders,
  CedarWriters,
  JsonNode,
  JsonObjectComparator,
  JsonSourcePolicy,
  TemplateInstance,
  YamlObjectComparator,
  YamlSourcePolicy,
} from '../../src';
import { JsonArtifactParsingResult } from '../../src/org/metadatacenter/model/cedar/util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../src/org/metadatacenter/model/cedar/util/path/JsonPath';
import { JsonReaderBehavior } from '../../src/org/metadatacenter/behavior/JsonReaderBehavior';
import { SimpleYamlSerializer } from '../../src/org/metadatacenter/io/writer/yaml/SimpleYamlSerializer';

/**
 * One reproduction for each defect the adversarial suite found in the readers and writers. Each case
 * once made a reader or a writer throw a TypeError or a RangeError, read past a document Java refuses,
 * or let a prototype-named key through a strict comparison. A crash is not a refusal. A caller that
 * tells a malformed document from a defect by the error's class could not tell these apart. The cases
 * marked "as before" pin what the fixes leave unchanged.
 */

const artifacts = join(__dirname, '..', '..', 'cedar-test-artifacts', 'artifacts');
const corpus = (relative: string): JsonNode => JSON.parse(readFileSync(join(artifacts, relative), 'utf8')) as JsonNode;
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const textField = corpus('fields/004/field-004-generated-ts-model-lib.json');
const listField = corpus('fields/010/field-010-generated-ts-model-lib.json');
const element = corpus('elements/002/element-002-generated-ts-model-lib.json');
const template = corpus('templates/001/template-001-generated-ts-model-lib.json');

const strict = CedarReaders.json().getStrict();
const compatible = CedarReaders.json().getFebruary2024();

type Outcome = 'success' | 'reported' | `refused: ${string}` | `crashed: ${string}`;

/** What a read does: succeeds, reports a difference, refuses with an error, or crashes. */
function outcome(read: () => { parsingResult: { wasSuccessful(): boolean } }): Outcome {
  try {
    return read().parsingResult.wasSuccessful() ? 'success' : 'reported';
  } catch (error) {
    if (error instanceof TypeError || error instanceof RangeError || error instanceof ReferenceError || !(error instanceof Error)) {
      return `crashed: ${String(error)}`;
    }
    return `refused: ${error.message}`;
  }
}

/** Set `value` at `path` in a copy of `document`, as an own property even where the key is `__proto__`. */
function withValue(document: JsonNode, path: string[], value: unknown): JsonNode {
  const result = copy(document);
  let node = result as Record<string, unknown>;
  for (const key of path.slice(0, -1)) node = node[key] as Record<string, unknown>;
  Object.defineProperty(node, path[path.length - 1], { value, enumerable: true, writable: true, configurable: true });
  return result;
}

const readers = {
  template: (reader: typeof strict) => (document: JsonNode) => reader.getTemplateReader().readFromString(JSON.stringify(document)),
  element: (reader: typeof strict) => (document: JsonNode) => reader.getTemplateElementReader().readFromString(JSON.stringify(document)),
  field: (reader: typeof strict) => (document: JsonNode) => reader.getTemplateFieldReader().readFromString(JSON.stringify(document)),
};
const documents = { template, element, field: textField };

describe('a schema artifact whose structural members are not objects', () => {
  const scalars: [string, unknown][] = [
    ['null', null],
    ['a string', 'x'],
    ['a number', 0],
    ['a boolean', true],
    ['a list', []],
  ];
  // The members Java's reader requires to be objects, by kind of artifact.
  const required: [keyof typeof documents, string, boolean][] = [
    ['template', '@context', false],
    ['template', '_ui', false],
    ['template', 'properties', false],
    ['element', '@context', false],
    ['element', '_ui', false],
    ['element', 'properties', false],
    ['field', '@context', false],
    ['field', '_ui', false],
    ['field', '_valueConstraints', true],
  ];
  for (const [kind, member, nullable] of required) {
    test.each(scalars.filter(([, value]) => !nullable || value !== null))(
      `is refused when its ${kind}'s ${member} is %s`,
      (_name, value) => {
        for (const reader of [strict, compatible]) {
          const result = outcome(() => readers[kind](reader)(withValue(documents[kind], [member], value)));
          expect(result).toMatch(new RegExp(`^refused: The ${member} at /${member} must be an object, not `));
        }
      },
    );
  }

  test.each(scalars)("reads a field whose properties is %s as before, since Java's reader reads no field's properties", (_name, value) => {
    expect(outcome(() => readers.field(strict)(withValue(textField, ['properties'], value)))).toBe('success');
  });

  test.each(scalars)('reads a container whose _valueConstraints is %s as before, since no container has one', (_name, value) => {
    expect(outcome(() => readers.template(strict)(withValue(template, ['_valueConstraints'], value)))).toBe('success');
    expect(outcome(() => readers.element(strict)(withValue(element, ['_valueConstraints'], value)))).toBe('success');
  });

  test('reads a null _valueConstraints as none, as Java does', () => {
    expect(outcome(() => readers.field(strict)(withValue(textField, ['_valueConstraints'], null)))).toBe('success');
    expect(outcome(() => readers.element(strict)(withValue(element, ['properties', 'Text field', '_valueConstraints'], null)))).toBe(
      'success',
    );
  });

  test('refuses a child whose _ui is null, wherever the child sits', () => {
    expect(outcome(() => readers.element(strict)(withValue(element, ['properties', 'Text field', '_ui'], null)))).toBe(
      'refused: The _ui at /properties/Text field/_ui must be an object, not null.',
    );
  });

  test.each<[string, string[], unknown]>([
    ['a null instance context schema', ['properties', '@context'], null],
    ['a null property map in the instance context schema', ['properties', '@context', 'properties'], null],
    ['a scalar property map in the instance context schema', ['properties', '@context', 'properties'], 'x'],
    ['a null instance type entry', ['properties', '@type', 'oneOf'], [null]],
    ['a null child declaration', ['properties', 'Text field'], null],
  ])('reports %s rather than crashing', (_name, path, value) => {
    expect(outcome(() => readers.element(strict)(withValue(element, path, value)))).toBe('reported');
    // The compatibility reader takes an instance context schema that differs from the blueprint, with a warning.
    expect(outcome(() => readers.element(compatible)(withValue(element, path, value)))).toMatch(/^(success|reported)$/);
  });

  test('reports a template whose instance context schema has a scalar property map', () => {
    expect(outcome(() => readers.template(strict)(withValue(template, ['properties', '@context', 'properties'], true)))).toBe('reported');
  });
});

describe('the options of a list, a checkbox or a radio field', () => {
  test.each<[string, unknown]>([
    ['null', null],
    ['a string', 'Option'],
    ['a list', [{ label: 'Option' }]],
  ])('refuse an entry that is %s, as Java does', (_name, entry) => {
    const document = withValue(listField, ['_valueConstraints', 'literals'], [{ label: 'Kept' }, entry]);
    for (const inputType of ['list', 'checkbox', 'radio']) {
      const typed = withValue(document, ['_ui', 'inputType'], inputType);
      expect(outcome(() => readers.field(strict)(typed))).toBe(
        'refused: Value in array must be an object at /_valueConstraints/literals/1.',
      );
    }
  });
});

describe('a datatype stated as an object with a toString key', () => {
  const trap = JSON.parse('{"toString":1}') as unknown;

  test('is refused by the JSON readers, naming the value as JSON', () => {
    const document = withValue(element, ['properties', 'Numeric', '_valueConstraints', 'numberType'], trap);
    expect(outcome(() => readers.element(strict)(document))).toBe(
      'refused: Invalid numeric datatype {"toString":1}; it is one of xsd:decimal, xsd:int, xsd:long, xsd:byte, xsd:short, xsd:float, xsd:double at /properties/Numeric/_valueConstraints/numberType.',
    );
  });

  const yamlOf = (relative: string): JsonNode => YamlSourcePolicy.parse(readFileSync(join(artifacts, relative), 'utf8'));
  const yamlReaders = CedarReaders.yaml().getStrict();

  test('is refused by the YAML reader of a numeric field', () => {
    const document = yamlOf('elements/002/element-002-generated-ts-model-lib.yaml');
    (document['children'] as JsonNode[])[2]['datatype'] = trap as JsonNode;
    const source = SimpleYamlSerializer.serialize(document);
    expect(outcome(() => yamlReaders.getTemplateElementReader().readFromString(source))).toMatch(/^refused: .*\{"toString":1\}/);
  });

  test.each([
    ['temporal', '003'],
    ['controlled-term', '021'],
  ])('is refused by the YAML reader of a %s field', (_kind, number) => {
    const document = yamlOf(`fields/${number}/field-${number}-generated-ts-model-lib.yaml`);
    const source = SimpleYamlSerializer.serialize({ ...document, datatype: trap } as JsonNode);
    expect(outcome(() => yamlReaders.getTemplateFieldReader().readFromString(source))).toMatch(/^refused: .*\{"toString":1\}/);
  });

  test("is refused as a value constraint's model version", () => {
    const constraint = JsonSourcePolicy.parse(
      JSON.stringify({
        '@id': 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001',
        '@type': 'https://schema.metadatacenter.org/core/ValueConstraint',
        '@context': {},
        'schema:schemaVersion': { toString: 1 },
        'schema:name': 'n',
        'schema:description': 'd',
        _valueConstraints: { datatype: 'xsd:string' },
      }),
    );
    expect(outcome(() => strict.getValueConstraintReader().readFromObject(constraint))).toMatch(
      /^refused: A value constraint requires model version 1\.7\.0, got \{"toString":1\}/,
    );
  });
});

describe("a value constraint's @context", () => {
  const document = (context: unknown): JsonNode => ({
    '@id': 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001',
    '@type': 'https://schema.metadatacenter.org/core/ValueConstraint',
    '@context': context as JsonNode,
    'schema:schemaVersion': '1.7.0',
    'schema:name': 'n',
    'schema:description': 'd',
    _valueConstraints: { datatype: 'xsd:string' },
  });

  test.each<[string, unknown]>([
    ['null', null],
    ['a string', 'x'],
    ['a list', []],
  ])('is refused when it is %s, as Java refuses it', (_name, context) => {
    for (const reader of [strict, compatible]) {
      expect(outcome(() => reader.getValueConstraintReader().readFromObject(document(context)))).toBe(
        'refused: A value constraint has a JSON-LD @context object at /@context.',
      );
    }
  });
});

describe('the blueprint comparators', () => {
  const comparisonErrors = (real: unknown, blueprint: JsonNode = { a: 1 }) => {
    const result = new JsonArtifactParsingResult();
    JsonObjectComparator.compareBothWays(result, blueprint, real as JsonNode, new JsonPath(), JsonReaderBehavior.STRICT);
    return result.getBlueprintComparisonErrors().map((error) => `${error.errorLocation} ${error.errorPath.toString()}`);
  };

  test.each<[string, unknown]>([
    ['null', null],
    ['a string', 'x'],
    ['a number', 0],
    ['a boolean', false],
  ])('report a document that holds %s where the blueprint holds an object', (_name, real) => {
    expect(comparisonErrors(real)).toEqual(['oco03 /']);
    const left = new JsonArtifactParsingResult();
    JsonObjectComparator.compareToLeft(left, { a: 1 }, real as JsonNode, new JsonPath(), JsonReaderBehavior.STRICT);
    expect(left.getBlueprintComparisonErrors().map((error) => error.errorLocation)).toEqual(['olo02']);
    expect(
      YamlObjectComparator.compare({ a: 1 }, real as JsonNode)
        .getComparisonErrors()
        .map((error) => error.errorLocation),
    ).toEqual(['oco03']);
  });

  test('report an own __proto__ key, which the prototype chain once answered for', () => {
    const real = JSON.parse('{"a":1,"__proto__":{}}') as JsonNode;
    expect(comparisonErrors(real)).toEqual(['oco01 /__proto__/']);
    expect(YamlObjectComparator.compare({ a: 1 }, real).areEqual()).toBe(false);
    expect(YamlObjectComparator.compare(real, { a: 1 }).areEqual()).toBe(false);
  });

  test('report a key the blueprint states and the document only inherits', () => {
    const blueprint = JSON.parse('{"toString":"x","constructor":"y"}') as JsonNode;
    expect(comparisonErrors({}, blueprint)).toEqual(['oco02 /toString/', 'oco02 /constructor/']);
  });

  test('report an own __proto__ key in a field @context through the strict reader', () => {
    const document = withValue(textField, ['@context', '__proto__'], {});
    expect(outcome(() => readers.field(strict)(document))).toBe('reported');
  });
});

describe('a container property named for an object internal', () => {
  test.each(['__proto__', 'constructor', 'prototype'])('"%s" is refused rather than passed over', (name) => {
    for (const reader of [strict, compatible]) {
      for (const value of [{}, { type: 'object' }]) {
        expect(outcome(() => readers.template(reader)(withValue(template, ['properties', name], value)))).toBe(
          `refused: A child may not be named "${name}" at /properties/${name}/`,
        );
        expect(outcome(() => readers.element(reader)(withValue(element, ['properties', name], value)))).toBe(
          `refused: A child may not be named "${name}" at /properties/${name}/`,
        );
      }
    }
    expect(Object.getOwnPropertyNames(Object.prototype)).not.toContain('type');
  });
});

describe('the JSON source limits', () => {
  test('refuse a document nested past the limit with a SyntaxError, not a RangeError', () => {
    for (const depth of [1000, 100_000]) {
      const source = '{"a":' + '['.repeat(depth) + ']'.repeat(depth) + '}';
      expect(() => JsonSourcePolicy.parse(source)).toThrow(SyntaxError);
      expect(() => strict.getTemplateInstanceReader().readFromString(source)).toThrow(SyntaxError);
    }
  });

  test('refuse a number of too many digits with a SyntaxError', () => {
    expect(() => JsonSourcePolicy.parse(`{"n":${'9'.repeat(1001)}}`)).toThrow(SyntaxError);
  });
});

describe('the YAML writer', () => {
  /** An instance whose data holds `depth` element occurrences, one inside another. */
  function nestedInstance(depth: number): TemplateInstance {
    let node: JsonNode = { '@context': { leaf: 'https://example.org/leaf' }, leaf: { '@value': 'x' } };
    for (let level = 0; level < depth; level++) node = { '@context': { e: 'https://example.org/e' }, e: node };
    const document = { ...node, '@id': 'https://example.org/i', 'schema:isBasedOn': 'https://example.org/t', 'schema:name': 'n' };
    return strict.getTemplateInstanceReader().readFromString(JSON.stringify(document)).instance;
  }

  test('refuses an instance nested deeper than a YAML reader reads, where it once exhausted the stack', () => {
    for (const depth of [30, 400, 990]) {
      const instance = nestedInstance(depth);
      expect(CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(instance).length).toBeGreaterThan(0);
      const writer = CedarWriters.yaml().getStrict().getTemplateInstanceWriter();
      if (depth > 50) {
        // Refuse during tree construction, before the emitter is reached.
        expect(() => writer.getYamlAsJsonNode(instance)).toThrow('A YAML document nests at most 50 levels deep');
      }
      expect(() => writer.getAsYamlString(instance)).toThrow('A YAML document nests at most 50 levels deep');
    }
  });

  test('writes what a YAML reader reads, and nothing deeper', () => {
    const nested = (depth: number): JsonNode => {
      let node: unknown = 'leaf';
      for (let level = 0; level < depth; level++) node = { k: node };
      return node as JsonNode;
    };
    // The root is at depth 0 and the leaf at depth `depth`, as the reader counts them.
    expect(YamlSourcePolicy.parse(SimpleYamlSerializer.serialize(nested(50)))).toEqual(nested(50));
    expect(() => SimpleYamlSerializer.serialize(nested(51))).toThrow('nests at most 50 levels deep');
    expect(() => YamlSourcePolicy.parse(SimpleYamlSerializer.serialize(nested(50)).replace('"leaf"', '{k: leaf}'))).toThrow(
      'YAML nesting limit',
    );
  });

  test('writes an object the tree holds twice in full, never as an anchor and aliases', () => {
    const shared = { x: 1 };
    const tree: JsonNode = {};
    for (let index = 0; index < 60; index++) tree[`k${index}`] = shared;
    const yaml = SimpleYamlSerializer.serialize(tree);
    expect(yaml).not.toMatch(/[&*]a\d/);
    expect(Object.keys(YamlSourcePolicy.parse(yaml))).toHaveLength(60);
  });
});
