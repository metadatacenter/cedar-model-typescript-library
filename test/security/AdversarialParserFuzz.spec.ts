import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Lexer, stringify as yamlStringify } from 'yaml';
import {
  BiboStatus,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  ChildDeploymentInfoBuilder,
  InstanceInflater,
  InstanceValidator,
  JsonNode,
  JsonSourcePolicy,
  JsonTemplateInstanceReader,
  JsonTemplateReader,
  ReservedNames,
  SchemaVersion,
  Template,
  TemplateField,
  ValueConstraintDatatype,
  YamlSourcePolicy,
  resolveYamlSchema,
} from '../../src';
import { SimpleYamlSerializer } from '../../src/org/metadatacenter/io/writer/yaml/SimpleYamlSerializer';
import { Command, checkHistory, commands, historySeeds } from '../support/seeded-history';

/**
 * Adversarial and seeded property tests for the JSON and YAML readers, the writers and the schema
 * resolver. Every reader takes documents from users and from other systems, so none may crash on one.
 * A malformed document is refused with an error or read, and never ends in a TypeError, a RangeError,
 * a ReferenceError or an exhausted stack. No reader may write to a shared prototype, and none may take
 * longer than two seconds to answer. The YAML writers must write each author's string so that reading
 * it back yields that string and nothing else.
 *
 * `CEDAR_FUZZ_SEED` replays one seed and `CEDAR_FUZZ_RUNS` changes how many run, as in the other
 * seeded suites. A failing seed is reduced to the fewest mutations that still fail.
 */

const artifacts = join(__dirname, '..', '..', 'cedar-test-artifacts', 'artifacts');
const TIME_LIMIT_MS = 2000;

// ---------------------------------------------------------------------------------------------------
// Readers and the documents they start from
// ---------------------------------------------------------------------------------------------------

type Kind = 'field' | 'element' | 'template' | 'instance' | 'elementInstance' | 'valueConstraint';
type Format = 'json' | 'yaml' | 'compact';
type Read = (source: string) => unknown;

interface Lane {
  name: string;
  kind: Kind;
  format: Format;
  read: Read;
}

const json = { strict: CedarReaders.json().getStrict(), compatible: CedarReaders.json().getFebruary2024() };
const yaml = { strict: CedarReaders.yaml().getStrict(), compact: CedarReaders.yaml().getStrictForCompact() };
type AnyReaders = typeof json.strict | typeof yaml.strict;

function readerOf(readers: AnyReaders, kind: Kind): Read {
  switch (kind) {
    case 'field':
      return (source) => readers.getTemplateFieldReader().readFromString(source);
    case 'element':
      return (source) => readers.getTemplateElementReader().readFromString(source);
    case 'template':
      return (source) => readers.getTemplateReader().readFromString(source);
    case 'instance':
      return (source) => readers.getTemplateInstanceReader().readFromString(source);
    case 'elementInstance':
      return (source) => readers.getElementInstanceReader().readFromString(source);
    case 'valueConstraint':
      return (source) => readers.getValueConstraintReader().readFromString(source);
  }
}

const KINDS: Kind[] = ['field', 'element', 'template', 'instance', 'elementInstance', 'valueConstraint'];
const SCHEMA_KINDS: Kind[] = ['field', 'element', 'template', 'valueConstraint'];

const LANES: Lane[] = [
  ...KINDS.flatMap((kind) => [
    { name: `JSON strict ${kind}`, kind, format: 'json' as const, read: readerOf(json.strict, kind) },
    { name: `JSON compatibility ${kind}`, kind, format: 'json' as const, read: readerOf(json.compatible, kind) },
    { name: `YAML ${kind}`, kind, format: 'yaml' as const, read: readerOf(yaml.strict, kind) },
  ]),
  ...SCHEMA_KINDS.map((kind) => ({ name: `compact YAML ${kind}`, kind, format: 'compact' as const, read: readerOf(yaml.compact, kind) })),
];

const lanesFor = (kind: Kind, format: Format): Lane[] => LANES.filter((lane) => lane.kind === kind && lane.format === format);

/** The corpus documents this library generated, a few of each kind, in each form. */
function corpusSeeds(): Map<string, string[]> {
  const seeds = new Map<string, string[]>();
  const add = (kind: Kind, format: Format, text: string) =>
    seeds.set(`${kind}/${format}`, [...(seeds.get(`${kind}/${format}`) ?? []), text]);
  const take: [string, Kind, string, number][] = [
    ['fields', 'field', 'field', 8],
    ['elements', 'element', 'element', 4],
    ['templates', 'template', 'template', 3],
    ['instances', 'instance', 'instance', 4],
    ['element-instances', 'elementInstance', 'element-instance', 1],
  ];
  for (const [directory, kind, prefix, count] of take) {
    const numbers = readdirSync(join(artifacts, directory))
      .filter((name) => /^\d+$/.test(name))
      .sort()
      .slice(0, count);
    for (const number of numbers) {
      const base = join(artifacts, directory, number, `${prefix}-${number}-generated-ts-model-lib`);
      for (const [format, suffix] of [
        ['json', '.json'],
        ['yaml', '.yaml'],
        ['compact', '.compact.yaml'],
      ] as const) {
        if (format === 'compact' && !SCHEMA_KINDS.includes(kind)) continue;
        if (existsSync(base + suffix)) add(kind, format, readFileSync(base + suffix, 'utf8'));
      }
    }
  }
  const constraint = () =>
    CedarBuilders.valueConstraintBuilder()
      .withAtId('https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001')
      .withSchemaName('Specimen identifier')
      .withSchemaDescription('Study specimen codes.')
      .withStatus(BiboStatus.PUBLISHED)
      .withVersion('1.2.2');
  for (const definition of [
    constraint().withDatatype(ValueConstraintDatatype.STRING).withMinLength(6).withMaxLength(16).withRegex('^[A-Z]+$').build(),
    constraint().withDatatype(ValueConstraintDatatype.DECIMAL).withUnit('%').withMinValue(0).withMaxValue(100).withDecimalPlaces(1).build(),
  ]) {
    add('valueConstraint', 'json', CedarWriters.json().getStrict().getValueConstraintWriter().getAsJsonString(definition));
    add('valueConstraint', 'yaml', CedarWriters.yaml().getStrict().getValueConstraintWriter().getAsYamlString(definition));
  }
  return seeds;
}

const SEEDS = corpusSeeds();

/** Parse a seed document in its own form into a plain tree. */
function treeOf(format: Format, text: string): JsonNode {
  return format === 'json' ? JsonSourcePolicy.parse(text) : YamlSourcePolicy.parse(text);
}

/**
 * The text of `tree` in `format`. Plain JSON and the `yaml` package's writer carry an own `__proto__`
 * key as data, and neither consults a model, so a malformed tree is written as it is.
 */
function textOf(format: Format, tree: unknown): string {
  return format === 'json' ? JSON.stringify(tree) : yamlStringify(tree, { aliasDuplicateObjects: false });
}

// ---------------------------------------------------------------------------------------------------
// What counts as a crash, and the prototypes no read may touch
// ---------------------------------------------------------------------------------------------------

/** Whether an error is a defect in the code that threw it rather than a refusal of a document. */
function isCrash(error: unknown): boolean {
  return (
    !(error instanceof Error) ||
    error instanceof TypeError ||
    error instanceof RangeError ||
    error instanceof ReferenceError ||
    /Maximum call stack|too much recursion|out of memory/i.test(error.message)
  );
}

const PROTOTYPES: [string, object][] = [
  ['Object', Object.prototype],
  ['Array', Array.prototype],
  ['Function', Function.prototype],
  ['String', String.prototype],
];
const PROTOTYPE_KEYS = PROTOTYPES.map(([, prototype]) => Reflect.ownKeys(prototype).map(String).sort());

/** Fail if any shared prototype gained or lost a property, or a fresh object inherits a planted one. */
function expectPrototypesIntact(): void {
  PROTOTYPES.forEach(([name, prototype], index) => {
    expect([name, Reflect.ownKeys(prototype).map(String).sort()]).toEqual([name, PROTOTYPE_KEYS[index]]);
  });
  const fresh = {} as Record<string, unknown>;
  expect(fresh['polluted']).toBeUndefined();
  expect(fresh['isAdmin']).toBeUndefined();
}

type Outcome = { read: true; result: unknown } | { read: false; error: Error };

/** Run a read, fail on a crash or a slow answer, and report whether it read the document or refused it. */
function attempt(lane: string, read: () => unknown, source: string): Outcome {
  const started = performance.now();
  let outcome: Outcome;
  try {
    outcome = { read: true, result: read() };
  } catch (error) {
    if (isCrash(error)) {
      throw new Error(`${lane} crashed with ${String(error)} on ${JSON.stringify(source.slice(0, 400))}`, { cause: error });
    }
    outcome = { read: false, error: error as Error };
  }
  const elapsed = performance.now() - started;
  if (elapsed > TIME_LIMIT_MS) throw new Error(`${lane} took ${Math.round(elapsed)} ms on ${JSON.stringify(source.slice(0, 200))}`);
  return outcome;
}

/** Write what a reader read, in both forms, where a writer exists for it. A writer may refuse, but not crash. */
function writeBack(kind: Kind, result: unknown, source: string): void {
  const jw = CedarWriters.json().getStrict();
  const yw = CedarWriters.yaml().getStrict();
  const read = result as Record<string, never>;
  const writes: Record<Kind, (() => unknown)[]> = {
    template: [() => jw.getTemplateWriter().getAsJsonString(read.template), () => yw.getTemplateWriter().getAsYamlString(read.template)],
    element: [
      () => jw.getTemplateElementWriter().getAsJsonString(read.element),
      () => yw.getTemplateElementWriter().getAsYamlString(read.element),
    ],
    field: [
      () => jw.getFieldWriterForField(read.field as TemplateField).getAsJsonString(read.field),
      () => yw.getFieldWriterForField(read.field as TemplateField).getAsYamlString(read.field),
    ],
    instance: [
      () => jw.getTemplateInstanceWriter().getAsJsonString(read.instance),
      () => yw.getTemplateInstanceWriter().getAsYamlString(read.instance),
    ],
    elementInstance: [],
    valueConstraint: [
      () => jw.getValueConstraintWriter().getAsJsonString(read.valueConstraint),
      () => yw.getValueConstraintWriter().getAsYamlString(read.valueConstraint),
    ],
  };
  writes[kind].forEach((write, index) => attempt(`${kind} writer ${index}`, write, source));
}

/** Every object in a tree, with the path to it, the root first. */
function objectPaths(node: unknown, path: (string | number)[] = [], found: (string | number)[][] = []): (string | number)[][] {
  if (node !== null && typeof node === 'object') {
    if (!Array.isArray(node)) found.push(path);
    for (const [key, child] of Object.entries(node)) objectPaths(child, [...path, Array.isArray(node) ? Number(key) : key], found);
  }
  return found;
}

/** At most `count` entries of `items`, spread evenly across it, always including the first. */
function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, index) => items[Math.floor((index * items.length) / count)]);
}

function at(tree: unknown, path: (string | number)[]): Record<string, unknown> {
  return path.reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], tree) as Record<string, unknown>;
}

/** Define `key` as an own, enumerable data property, as a parser does, even where it is `__proto__`. */
function plant(target: Record<string, unknown>, key: string, value: unknown): void {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

afterEach(() => expectPrototypesIntact());

// ---------------------------------------------------------------------------------------------------
// Prototype pollution
// ---------------------------------------------------------------------------------------------------

describe('prototype pollution', () => {
  const PAYLOADS: [string, () => unknown][] = [
    ['__proto__', () => ({ polluted: 'yes', isAdmin: true })],
    ['constructor', () => ({ prototype: { polluted: 'yes', isAdmin: true } })],
    ['prototype', () => ({ polluted: 'yes', isAdmin: true })],
  ];

  test('the JSON source policy keeps a prototype-named key as data', () => {
    const parsed = JsonSourcePolicy.parse(
      '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"a":[{"__proto__":{"isAdmin":true}}]}',
    );
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.hasOwn(parsed, '__proto__')).toBe(true);
    expect(parsed['__proto__']).toEqual({ polluted: true });
    expect(Object.hasOwn((parsed['a'] as JsonNode[])[0], '__proto__')).toBe(true);
    const cloned = JsonSourcePolicy.clone(parsed);
    expect(Object.getPrototypeOf(cloned)).toBe(Object.prototype);
    expect(JsonSourcePolicy.parse(JsonSourcePolicy.stringify(cloned))).toEqual(parsed);
  });

  test('the YAML source policy keeps a prototype-named key as data and merges nothing', () => {
    const parsed = YamlSourcePolicy.parse(
      'base: &base {isAdmin: true}\n__proto__: {polluted: true}\nconstructor: {prototype: {polluted: true}}\nuser: {<<: *base}\n',
    );
    expect(Object.getPrototypeOf(parsed)).toBe(Object.prototype);
    expect(Object.hasOwn(parsed, '__proto__')).toBe(true);
    expect(parsed['__proto__']).toEqual({ polluted: true });
    // `<<` is a key like any other under YAML 1.2's core schema, not a merge.
    expect(parsed['user']).toEqual({ '<<': { isAdmin: true } });
    expect((parsed['user'] as JsonNode)['isAdmin']).toBeUndefined();
  });

  for (const lane of LANES) {
    test(`${lane.name} never writes a planted key to a prototype`, () => {
      for (const seed of SEEDS.get(`${lane.kind}/${lane.format}`) ?? []) {
        const tree = treeOf(lane.format, seed);
        for (const path of spread(objectPaths(tree), 60)) {
          for (const [key, payload] of PAYLOADS) {
            const mutated = JSON.parse(JSON.stringify(tree)) as JsonNode;
            plant(at(mutated, path), key, payload());
            const source = textOf(lane.format, mutated);
            const outcome = attempt(lane.name, () => lane.read(source), source);
            if (outcome.read) writeBack(lane.kind, outcome.result, source);
            expectPrototypesIntact();
          }
        }
      }
    });
  }

  test('resolving a YAML schema never writes a planted key to a prototype', async () => {
    const field = treeOf('yaml', SEEDS.get('field/yaml')![0]);
    plant(field, '__proto__', { polluted: 'yes' });
    const source = textOf('yaml', field);
    const definition = JSON.parse(SEEDS.get('valueConstraint/json')![0]) as JsonNode;
    plant(definition, '__proto__', { polluted: 'yes' });
    plant(definition, 'constructor', { prototype: { polluted: 'yes' } });
    await expect(resolveYamlSchema(source, async () => definition)).rejects.toThrow(/./);
    expectPrototypesIntact();
  });
});

// ---------------------------------------------------------------------------------------------------
// Alias bombs, cycles, nesting and size
// ---------------------------------------------------------------------------------------------------

/** The classic billion-laughs document: nine levels, each a list of nine aliases to the one before. */
function billionLaughs(collection: 'list' | 'map'): string {
  const lines = [
    collection === 'list'
      ? `l0: &l0 [${Array(9).fill('"lol"').join(', ')}]`
      : `l0: &l0 {${[...Array(9).keys()].map((i) => `k${i}: lol`).join(', ')}}`,
  ];
  for (let level = 1; level <= 8; level++) {
    const aliases = Array(9).fill(`*l${level - 1}`);
    lines.push(
      collection === 'list'
        ? `l${level}: &l${level} [${aliases.join(', ')}]`
        : `l${level}: &l${level} {${aliases.map((alias, i) => `k${i}: ${alias}`).join(', ')}}`,
    );
  }
  return lines.join('\n') + '\n';
}

const YAML_LANES = LANES.filter((lane) => lane.format !== 'json');
const JSON_LANES = LANES.filter((lane) => lane.format === 'json');

/** Refused by the YAML source policy, every YAML reader and the resolver, each within the time limit. */
async function expectYamlRefused(source: string, message?: string): Promise<void> {
  const outcome = attempt('YamlSourcePolicy', () => YamlSourcePolicy.parse(source), source);
  expect(outcome.read).toBe(false);
  if (message !== undefined && !outcome.read) expect(outcome.error.message).toContain(message);
  for (const lane of YAML_LANES) expect(attempt(lane.name, () => lane.read(source), source).read).toBe(false);
  const started = performance.now();
  const resolved = await resolveYamlSchema(source, async () => undefined).then(
    () => null,
    (error: unknown) => error,
  );
  expect(performance.now() - started).toBeLessThan(TIME_LIMIT_MS);
  expect(resolved).toBeInstanceOf(Error);
  expect(isCrash(resolved)).toBe(false);
}

describe('YAML alias bombs and cycles', () => {
  test.each(['list', 'map'] as const)('a billion-laughs %s is refused at once', async (collection) => {
    await expectYamlRefused(billionLaughs(collection), 'aliases to collections exceed the limit');
  });

  test('a long scalar aliased hundreds of times is refused before any writer can expand it', async () => {
    // Read, this document's expansion is two hundred references to one string. Written, it is half a gigabyte.
    const source = 's: &s "' + 'x'.repeat(2_500_000) + '"\n' + [...Array(200).keys()].map((i) => `f${i}: *s`).join('\n') + '\n';
    await expectYamlRefused(source, 'expands past the code point limit');
  });

  test.each([
    ['a list holding itself', 'a: &a [*a]\n'],
    ['a mapping holding itself', 'a: &a {b: *a}\n'],
    ['a cycle through a list in a mapping', 'a: &a {b: [x, {c: *a}]}\n'],
    ['an alias before its anchor', 'a: *b\nb: &b x\n'],
    ['an alias to no anchor', 'a: *nowhere\n'],
  ])('%s is refused', async (_name, source) => {
    await expectYamlRefused(source);
  });

  test('fifty aliases to a list of ten thousand entries read within the limits', () => {
    const source = 'a: &a [' + Array(10_000).fill('x').join(',') + ']\n' + [...Array(50).keys()].map((i) => `r${i}: *a`).join('\n') + '\n';
    const outcome = attempt('YamlSourcePolicy', () => YamlSourcePolicy.parse(source), source);
    expect(outcome.read).toBe(true);
    for (const lane of YAML_LANES) expect(attempt(lane.name, () => lane.read(source), source).read).toBe(false);
  });
});

describe('deeply nested and oversized documents', () => {
  const MAX = 3 * 1024 * 1024 - 16;

  test.each<[string, (depth: number) => string]>([
    ['flow lists', (depth) => 'a: ' + '['.repeat(depth) + ']'.repeat(depth) + '\n'],
    ['unclosed flow lists', (depth) => 'a: ' + '['.repeat(depth) + '\n'],
    ['flow mappings', (depth) => 'a: ' + '{a: '.repeat(depth) + 'x' + '}'.repeat(depth) + '\n'],
    ['compact block lists', (depth) => 'a:\n  ' + '- '.repeat(depth) + 'x\n'],
    ['explicit keys', (depth) => 'a:\n  ' + '? '.repeat(depth) + 'x\n'],
    [
      'indented block mappings',
      (depth) => 'a:\n' + [...Array(Math.min(depth, 2000)).keys()].map((i) => ' '.repeat(i + 1) + `k${i}:`).join('\n') + ' x\n',
    ],
  ])('YAML %s nested 60 to millions of levels deep are refused quickly', async (_name, nested) => {
    for (const depth of [60, 500, 5_000, 100_000]) await expectYamlRefused(nested(depth));
  });

  test('YAML nested to the size limit is refused within the time limit', async () => {
    await expectYamlRefused('a: ' + '['.repeat(MAX) + '\n', 'nesting limit');
    await expectYamlRefused('a: ' + '{a: '.repeat(MAX / 4) + '\n', 'nesting limit');
    await expectYamlRefused('a:\n  ' + '- '.repeat(MAX / 2) + '\n', 'nesting limit');
  });

  test('YAML past the code point limit is refused before it is parsed', async () => {
    await expectYamlRefused('a: "' + 'x'.repeat(MAX + 32) + '"\n', 'code point limit');
  });

  test('JSON nested 999 levels reads as JSON, and every JSON reader answers it without crashing', () => {
    for (const lane of JSON_LANES) {
      const tree = treeOf('json', SEEDS.get(`${lane.kind}/json`)![0]);
      for (const path of spread(objectPaths(tree), 12)) {
        let value: unknown = 'leaf';
        for (let level = path.length + 1; level < 999; level++) value = level % 2 ? [value] : { k: value };
        const mutated = JSON.parse(JSON.stringify(tree)) as JsonNode;
        plant(at(mutated, path), 'deep', value);
        const source = JSON.stringify(mutated);
        expect(() => JsonSourcePolicy.parse(source)).not.toThrow();
        const outcome = attempt(lane.name, () => lane.read(source), source);
        if (outcome.read) writeBack(lane.kind, outcome.result, source);
      }
    }
  });

  test('JSON nested past the limit, up to the size limit, is refused with a SyntaxError', () => {
    for (const depth of [1000, 100_000, MAX]) {
      for (const source of ['{"a":' + '['.repeat(depth) + ']'.repeat(depth) + '}', '{"a":' + '{"a":'.repeat(depth)]) {
        for (const lane of JSON_LANES) {
          const outcome = attempt(lane.name, () => lane.read(source), source);
          expect(outcome.read).toBe(false);
          if (!outcome.read) expect(outcome.error).toBeInstanceOf(SyntaxError);
        }
      }
    }
  });

  test('a JSON number past the digit limit or the numeric range is refused', () => {
    for (const number of ['9'.repeat(1001), '1e' + '9'.repeat(999), '-0.' + '0'.repeat(999) + '1']) {
      const source = `{"@context":{},"n":${number}}`;
      for (const lane of JSON_LANES) expect(attempt(lane.name, () => lane.read(source), source).read).toBe(false);
    }
  });

  test('an instance nested hundreds of elements deep reads, writes as JSON, and is refused as YAML', () => {
    for (const depth of [60, 990]) {
      let node: JsonNode = { '@context': { leaf: 'https://example.org/leaf' }, leaf: { '@value': 'x' } };
      for (let level = 0; level < depth; level++) node = { '@context': { e: 'https://example.org/e' }, e: node };
      const source = JSON.stringify({ ...node, '@id': 'https://example.org/i', 'schema:isBasedOn': 'https://example.org/t' });
      const outcome = attempt('JSON instance', () => json.strict.getTemplateInstanceReader().readFromString(source), source);
      expect(outcome.read).toBe(true);
      const instance = (outcome as { result: { instance: never } }).result.instance;
      expect(
        attempt('JSON writer', () => CedarWriters.json().getStrict().getTemplateInstanceWriter().getAsJsonString(instance), source).read,
      ).toBe(true);
      const written = attempt(
        'YAML writer',
        () => CedarWriters.yaml().getStrict().getTemplateInstanceWriter().getAsYamlString(instance),
        source,
      );
      expect(written.read).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------------------------------
// Seeded mutation fuzzing
// ---------------------------------------------------------------------------------------------------

/** Values a document can hold where a reader expects something else. */
const HOSTILE: (() => unknown)[] = [
  () => null,
  () => true,
  () => 0,
  () => -1.5,
  () => 2147483648,
  () => 1e300,
  () => '',
  () => ' ',
  () => 'x',
  () => 'https://example.org/x',
  () => '__proto__',
  () => [],
  () => [null],
  () => [[]],
  () => ['a', 1, null, {}],
  () => ({}),
  () => ({ '@value': null }),
  () => ({ '@value': [] }),
  () => ({ '@value': {} }),
  () => ({ '@id': 5 }),
  () => ({ '@id': null }),
  () => ({ '@type': [] }),
  () => ({ '@context': null }),
  () => ({ '@context': [] }),
  () => ({ toString: 1, valueOf: 1 }),
  () => ({ length: 3 }),
  () => JSON.parse('{"__proto__":{"polluted":"yes"}}'),
  () => JSON.parse('{"constructor":{"prototype":{"polluted":"yes"}}}'),
];

/** Keys a reader looks for, and keys an object holds by inheritance. */
const KEYS = [
  '__proto__',
  'constructor',
  'prototype',
  'toString',
  'hasOwnProperty',
  'valueOf',
  '@context',
  '@id',
  '@type',
  '@value',
  '@language',
  'rdfs:label',
  'skos:notation',
  '0',
  'length',
  'properties',
  'required',
  'items',
  '_ui',
  '_valueConstraints',
  'order',
  'propertyLabels',
  'literals',
  'type',
  'name',
  'children',
  'values',
  'datatype',
  'configuration',
  'key',
  'value',
];

/** Text YAML or JSON gives meaning to, for the mutations made to a document's text. */
const TOKENS = [
  '{',
  '}',
  '[',
  ']',
  ':',
  ',',
  '"',
  "'",
  '\n',
  '- ',
  '&a ',
  '*a',
  '!!str ',
  '? ',
  '# ',
  '\t',
  '\u0000',
  '---\n',
  '...\n',
  '|',
  '>',
  '%',
  '\\',
  '\ufeff',
];

const pick = <T>(items: readonly T[], index: number): T => items[index % items.length];

/** One mutation of a tree, chosen and placed by the command's numbers. */
function mutateTree(tree: JsonNode, command: Command): void {
  const objects = objectPaths(tree);
  const containerPaths = [...objects, ...listPaths(tree)];
  const target = at(tree, pick(containerPaths, command.a)) as Record<string, unknown> | unknown[];
  if (Array.isArray(target)) {
    if (command.op % 3 === 0 && target.length > 0) target.splice(command.b % target.length, 1);
    else if (command.op % 3 === 1 && target.length > 0) target[command.b % target.length] = pick(HOSTILE, command.c)();
    else target.push(pick(HOSTILE, command.c)());
    return;
  }
  const keys = Object.keys(target);
  const key = keys.length > 0 ? pick(keys, command.b) : 'x';
  switch (command.op) {
    case 0:
      delete target[key];
      break;
    case 1:
    case 2:
      target[key] = pick(HOSTILE, command.c)();
      break;
    case 3:
      plant(target, pick(KEYS, command.c), pick(HOSTILE, command.b)());
      break;
    case 4:
      target[key] = [target[key]];
      break;
    case 5:
      target[key] = Array.isArray(target[key]) ? (target[key] as unknown[])[0] : typeof target[key] === 'string' ? 7 : String(target[key]);
      break;
    case 6:
      target[key] = JSON.parse(JSON.stringify(at(tree, pick(objects, command.c))));
      break;
    default: {
      const renamed = pick(KEYS, command.c);
      const value = target[key];
      delete target[key];
      plant(target, renamed, value);
    }
  }
}

function listPaths(node: unknown, path: (string | number)[] = [], found: (string | number)[][] = []): (string | number)[][] {
  if (node !== null && typeof node === 'object') {
    if (Array.isArray(node)) found.push(path);
    for (const [key, child] of Object.entries(node)) listPaths(child, [...path, Array.isArray(node) ? Number(key) : key], found);
  }
  return found;
}

/** One mutation of a document's text: a cut, an inserted token, a deletion or a repeated span. */
function mutateText(text: string, command: Command): string {
  const position = command.a % (text.length + 1);
  switch (command.op % 4) {
    case 0:
      return text.slice(0, position);
    case 1:
      return text.slice(0, position) + pick(TOKENS, command.b) + text.slice(position);
    case 2:
      return text.slice(0, position) + text.slice(position + 1 + (command.b % 24));
    default: {
      const from = command.b % (text.length + 1);
      return text.slice(0, position) + text.slice(from, from + 48) + text.slice(position);
    }
  }
}

const TREE_OPERATIONS = 8;
const TEXT_OPERATIONS = 4;
const FORMS: [Kind, Format][] = [...SEEDS.keys()].map((key) => key.split('/') as [Kind, Format]);

/** The document a seed's commands make of one corpus document: tree mutations, then text mutations. */
function mutatedSource(kind: Kind, format: Format, seed: number, history: Command[]): string {
  const documents = SEEDS.get(`${kind}/${format}`)!;
  const tree = treeOf(format, documents[seed % documents.length]);
  for (const command of history.filter((c) => c.op < TREE_OPERATIONS)) mutateTree(tree, command);
  let text = textOf(format, tree);
  for (const command of history.filter((c) => c.op >= TREE_OPERATIONS))
    text = mutateText(text, { ...command, op: command.op - TREE_OPERATIONS });
  return text;
}

describe('seeded mutation fuzzing of every reader', () => {
  test.each(historySeeds(150))('seed %i', (seed) => {
    for (const [kind, format] of FORMS) {
      checkHistory(seed, commands(seed * 31 + KINDS.indexOf(kind), 5, TREE_OPERATIONS + TEXT_OPERATIONS), (history) => {
        const source = mutatedSource(kind, format, seed, history);
        for (const lane of lanesFor(kind, format)) {
          const outcome = attempt(lane.name, () => lane.read(source), source);
          if (outcome.read) writeBack(kind, outcome.result, source);
        }
        expectPrototypesIntact();
      });
    }
  });

  test('covers at least five hundred mutated JSON documents and five hundred YAML documents', () => {
    const runs = historySeeds(150).length;
    const jsonForms = FORMS.filter(([, format]) => format === 'json').length;
    const yamlForms = FORMS.filter(([, format]) => format !== 'json').length;
    if (process.env['CEDAR_FUZZ_SEED'] === undefined) {
      expect(runs * jsonForms).toBeGreaterThanOrEqual(500);
      expect(runs * yamlForms).toBeGreaterThanOrEqual(500);
    }
    expect(new Set(FORMS.map(([kind]) => kind))).toEqual(new Set(KINDS));
  });

  test.each(historySeeds(40))('resolving a mutated YAML schema with a mutated definition, seed %i', async (seed) => {
    const kinds: Kind[] = ['template', 'element', 'field'];
    const kind = kinds[seed % kinds.length];
    const source = mutatedSource(kind, 'yaml', seed, commands(seed, 3, TREE_OPERATIONS + TEXT_OPERATIONS));
    const definition = mutatedSource('valueConstraint', 'json', seed, commands(seed + 7, 3, TREE_OPERATIONS));
    const started = performance.now();
    const outcome = await resolveYamlSchema(source, async () => (seed % 2 ? definition : JsonSourcePolicy.parse(definition))).then(
      (resolved) => ({ resolved }),
      (error: unknown) => ({ error }),
    );
    expect(performance.now() - started).toBeLessThan(TIME_LIMIT_MS);
    if ('error' in outcome) expect([isCrash(outcome.error), String(outcome.error)]).toEqual([false, String(outcome.error)]);
    else expect(typeof outcome.resolved).toBe('object');
  });
});

// ---------------------------------------------------------------------------------------------------
// YAML serialization round trip of hostile strings
// ---------------------------------------------------------------------------------------------------

/** Strings an author might type that mean something to YAML, to JSON or to a terminal. */
const INJECTIONS: string[] = [
  'a: b',
  'key: value\ninjected: true',
  'name: "x"\ntype: template',
  '- item',
  '&anchor value',
  '*alias',
  '<<: *a',
  '--- \nfoo: bar',
  '---',
  '...',
  '... \n--- !!python/object/apply:os.system ["id"]',
  '# comment',
  'value # trailing comment',
  '? complex key',
  '%YAML 1.1',
  '|\n  block',
  '> folded',
  '!!binary aGVsbG8=',
  '!tag value',
  "'single'",
  '"double"',
  '"\\"',
  '\\',
  '{a: 1}',
  '[1, 2]',
  'null',
  '~',
  'true',
  'yes',
  'on',
  'NO',
  '0x1F',
  '0o17',
  '1e3',
  '.inf',
  '.nan',
  '007',
  '2026-12-23',
  '12:30:45',
  ' leading space',
  'trailing space ',
  'multi\nline\n',
  'tab\there',
  'carriage\rreturn',
  'nul\u0000x',
  'bell\u0007',
  'escape\u001b[31mred',
  'delete\u007f',
  'next line\u0085',
  'no-break\u00a0space',
  'line\u2028para\u2029',
  'byte order\ufeff',
  'emoji 😀 é Δ 中文',
  'right-to-left \u202e override',
  'lone \ud800 surrogate',
  '@context',
  '__proto__',
  'children',
  "'; DROP TABLE templates; --",
  '${jndi:ldap://example.org/a}',
  '{{template}}',
  'x'.repeat(300),
];

/** Fail if YAML text holds an anchor, an alias, a tag, a directive, a document marker or a comment outside a quoted scalar. */
function expectNoYamlStructureInjected(text: string): void {
  const tokens = [...new Lexer().lex(text)];
  const structural = tokens.filter((token) => /^[&*!%#]/.test(token) || token === '---' || token === '...');
  expect(structural).toEqual([]);
}

function yamlOf(write: () => string): { text: string; tree: JsonNode } {
  const text = write();
  expectNoYamlStructureInjected(text);
  return { text, tree: YamlSourcePolicy.parse(text) };
}

const jw = CedarWriters.json().getStrict();
const yw = CedarWriters.yaml().getStrict();

function fieldWith(change: (builder: ReturnType<typeof CedarBuilders.textFieldBuilder>) => void): TemplateField {
  const builder = CedarBuilders.textFieldBuilder()
    .withAtId('https://example.org/field')
    .withSchemaName('Field')
    .withSchemaDescription('Help');
  change(builder);
  return builder.build();
}

function templateWith(childKey: string, label: string): Template {
  const field = fieldWith(() => undefined);
  const deployment = (field.createDeploymentBuilder(childKey) as ChildDeploymentInfoBuilder)
    .withIri('https://example.org/property')
    .withLabel(label)
    .withDescription(label)
    .build();
  return CedarBuilders.templateBuilder()
    .withAtId('https://example.org/template')
    .withSchemaName('Template')
    .withSchemaDescription('Help')
    .withSchemaVersion(SchemaVersion.CURRENT)
    .withStatus(BiboStatus.DRAFT)
    .addChild(field, deployment)
    .build();
}

/** Whether a text is a pattern at all, since a strict reader refuses a field whose pattern is not one. */
function isPattern(text: string): boolean {
  try {
    return new RegExp(`^(?:${text})$`) !== null;
  } catch {
    return false;
  }
}

/** Write a field as YAML, read it back, and require the same field and the same YAML. */
function fieldRoundTrip(field: TemplateField): TemplateField {
  const plain = yamlOf(() => yw.getFieldWriterForField(fieldWith(() => undefined)).getAsYamlString(fieldWith(() => undefined)));
  const { text, tree } = yamlOf(() => yw.getFieldWriterForField(field).getAsYamlString(field));
  for (const key of Object.keys(tree))
    expect(Object.keys(plain.tree).concat(['prefLabel', 'altLabels', 'default', 'regex', 'values'])).toContain(key);
  const back = yaml.strict.getTemplateFieldReader().readFromString(text).field;
  expect(yw.getFieldWriterForField(back).getAsYamlString(back)).toBe(text);
  const written = jw.getFieldWriterForField(back).getAsJsonNode(back);
  const again = json.strict.getTemplateFieldReader().readFromString(JSON.stringify(written));
  expect(again.parsingResult.wasSuccessful()).toBe(true);
  expect(jw.getFieldWriterForField(again.field).getAsJsonNode(again.field)).toEqual(written);
  return back;
}

describe('YAML serialization of hostile strings', () => {
  const nonBlank = INJECTIONS.filter((text) => text.trim() !== '');

  test.each(nonBlank.map((text) => [JSON.stringify(text).slice(0, 40), text]))(
    'field text %s round-trips without injecting YAML',
    (_label, text) => {
      expect(fieldRoundTrip(fieldWith((builder) => builder.withSchemaName(text))).schema_name).toBe(text);
      expect(fieldRoundTrip(fieldWith((builder) => builder.withSchemaDescription(text))).schema_description).toBe(text);
      expect(fieldRoundTrip(fieldWith((builder) => builder.withPreferredLabel(text))).skos_prefLabel).toBe(text);
      expect(fieldRoundTrip(fieldWith((builder) => builder.addAlternateLabel(text).addAlternateLabel('second'))).skos_altLabel).toEqual([
        text,
        'second',
      ]);
      const withDefault = fieldRoundTrip(fieldWith((builder) => builder.withDefaultValue(text)));
      expect(jw.getFieldWriterForField(withDefault).getAsJsonNode(withDefault)['_valueConstraints']).toMatchObject({ defaultValue: text });
      const patterned = () => fieldWith((builder) => builder.withRegex(text));
      if (isPattern(text)) {
        const withRegex = fieldRoundTrip(patterned());
        expect(jw.getFieldWriterForField(withRegex).getAsJsonNode(withRegex)['_valueConstraints']).toMatchObject({ regex: text });
      } else expect(patterned).toThrow('The field pattern is invalid');
      const list = CedarBuilders.singleChoiceListFieldBuilder()
        .withAtId('https://example.org/field')
        .withSchemaName('List')
        .withSchemaDescription('Help')
        .addListOption(text)
        .addListOption('other')
        .build();
      const listBack = fieldRoundTrip(list);
      expect((jw.getFieldWriterForField(listBack).getAsJsonNode(listBack)['_valueConstraints'] as JsonNode)['literals']).toEqual([
        { label: text },
        { label: 'other' },
      ]);
    },
  );

  test.each(nonBlank.map((text) => [JSON.stringify(text).slice(0, 40), text]))(
    'a template child key and label %s round-trip without injecting YAML',
    (_label, text) => {
      // A reserved name, such as a JSON-LD keyword or an object internal, is refused as a child's key.
      if (ReservedNames.isReservedName(text)) expect(() => templateWith(text, 'Label')).toThrow('reserved');
      const templates = ReservedNames.isReservedName(text)
        ? [templateWith('key', text)]
        : [templateWith(text, 'Label'), templateWith('key', text)];
      for (const template of templates) {
        const { text: written, tree } = yamlOf(() => yw.getTemplateWriter().getAsYamlString(template));
        expect(Object.keys(tree)).toEqual(
          Object.keys(yamlOf(() => yw.getTemplateWriter().getAsYamlString(templateWith('key', 'Label'))).tree),
        );
        expect((tree['children'] as JsonNode[]).length).toBe(1);
        const back = yaml.strict.getTemplateReader().readFromString(written).template;
        expect(yw.getTemplateWriter().getAsYamlString(back)).toBe(written);
        expect(back.getChildrenInfo().children.map((child) => [child.name, child.label, child.description])).toEqual(
          template.getChildrenInfo().children.map((child) => [child.name, child.label, child.description]),
        );
        const asJson = jw.getTemplateWriter().getAsJsonNode(back);
        const viaJson = json.strict.getTemplateReader().readFromString(JSON.stringify(asJson));
        expect(viaJson.parsingResult.wasSuccessful()).toBe(true);
        expect(jw.getTemplateWriter().getAsJsonNode(viaJson.template)).toEqual(asJson);
      }
    },
  );

  test.each(nonBlank.map((text) => [JSON.stringify(text).slice(0, 40), text]))(
    'an instance name, child name and value %s round-trip without injecting YAML',
    (_label, text) => {
      // A reserved name is no child's: the reader takes it as instance metadata or refuses it.
      const child = ReservedNames.isReservedName(text) ? 'hostile' : text;
      const document = {
        '@context': { plain: 'https://example.org/plain', [child]: 'https://example.org/hostile' },
        '@id': 'https://example.org/instance',
        'schema:isBasedOn': 'https://example.org/template',
        'schema:name': text,
        'schema:description': text,
        plain: { '@value': text },
        [child]: { '@value': text, '@language': 'en' },
      };
      const instance = json.strict.getTemplateInstanceReader().readFromString(JSON.stringify(document)).instance;
      const { text: written, tree } = yamlOf(() => yw.getTemplateInstanceWriter().getAsYamlString(instance));
      expect(Object.keys(tree)).toEqual(['type', 'name', 'description', 'id', 'isBasedOn', 'children']);
      expect(Object.keys(tree['children'] as JsonNode).sort()).toEqual(['plain', child].sort());
      const back = yaml.strict.getTemplateInstanceReader().readFromString(written).instance;
      expect(yw.getTemplateInstanceWriter().getAsYamlString(back)).toBe(written);
      const asJson = jw.getTemplateInstanceWriter().getAsJsonNode(back) as Record<string, JsonNode>;
      expect(asJson['schema:name']).toBe(text);
      expect(asJson['plain']).toEqual({ '@value': text });
      expect(asJson[child]).toEqual({ '@value': text, '@language': 'en' });
    },
  );

  test.each(nonBlank.map((text) => [JSON.stringify(text).slice(0, 40), text]))(
    'a value constraint name, description and regex %s round-trip without injecting YAML',
    (_label, text) => {
      const build = (regex: string) =>
        CedarBuilders.valueConstraintBuilder()
          .withAtId('https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001')
          .withSchemaName(text)
          .withSchemaDescription(text)
          .withStatus(BiboStatus.PUBLISHED)
          .withVersion('1.0.0')
          .withDatatype(ValueConstraintDatatype.STRING)
          .withRegex(regex)
          .build();
      if (!isPattern(text)) expect(() => build(text)).toThrow('The field pattern is invalid');
      const definition = build(isPattern(text) ? text : 'a+');
      const { text: written } = yamlOf(() => yw.getValueConstraintWriter().getAsYamlString(definition));
      const back = yaml.strict.getValueConstraintReader().readFromString(written).valueConstraint;
      expect(yw.getValueConstraintWriter().getAsYamlString(back)).toBe(written);
      expect(jw.getValueConstraintWriter().getAsJsonNode(back)).toEqual(jw.getValueConstraintWriter().getAsJsonNode(definition));
    },
  );

  test('a blank name is refused with an error, never written as YAML no reader reads', () => {
    for (const text of ['', ' ', '\n', '\t']) {
      const outcome = attempt(
        'blank name',
        () => {
          const field = fieldWith((builder) => builder.withSchemaName(text));
          return yw.getFieldWriterForField(field).getAsYamlString(field);
        },
        text,
      );
      expect(outcome.read).toBe(false);
    }
  });

  test('the serializer quotes every key a reader could take for structure', () => {
    const tree: JsonNode = {};
    for (const text of INJECTIONS) tree[text] = text;
    const { tree: back } = yamlOf(() => SimpleYamlSerializer.serialize(tree));
    expect(back).toEqual(tree);
  });
});

// ---------------------------------------------------------------------------------------------------
// The save decision on malformed instances
// ---------------------------------------------------------------------------------------------------

interface Pair {
  name: string;
  stored: JsonNode;
  template: Template;
  instance: JsonNode;
}

/** Template and instance pairs from the editor suite that the compatibility reader opens. */
function editorPairs(count: number): Pair[] {
  const root = join(artifacts, 'cee-suite');
  const pairs: Pair[] = [];
  for (const name of readdirSync(root).sort()) {
    const templateFile = join(root, name, `template-${name}.json`);
    const instanceFile = join(root, name, `instance-${name}.json`);
    if (!existsSync(templateFile) || !existsSync(instanceFile)) continue;
    try {
      const stored = JsonSourcePolicy.parse(readFileSync(templateFile, 'utf8'));
      const template = JsonTemplateReader.getFebruary2024().readFromObject(stored).template;
      pairs.push({ name, stored, template, instance: JsonSourcePolicy.parse(readFileSync(instanceFile, 'utf8')) });
    } catch {
      continue;
    }
    if (pairs.length === count) break;
  }
  return pairs;
}

/** Open, judge and write an instance as the editor does, and return each save decision, or null where a reader refuses it. */
function saveDecisions(pair: Pair, document: unknown): boolean[] | null {
  const source = JSON.stringify(document);
  const decisions: boolean[] = [];
  let opened = false;
  for (const reader of [JsonTemplateInstanceReader.getFebruary2024(), JsonTemplateInstanceReader.getStrict()]) {
    const outcome = attempt(`instance reader ${pair.name}`, () => reader.readFromString(source).instance, source);
    if (!outcome.read) continue;
    opened = true;
    const instance = outcome.result as ReturnType<typeof reader.readFromString>['instance'];
    for (const options of [{}, { asWritten: true }, { verbatim: true }]) {
      const report = attempt(
        `validator ${pair.name}`,
        () => InstanceValidator.validateReport(instance, pair.template, pair.stored, options),
        source,
      );
      expect(report.read).toBe(true);
      const summary = (report as { result: ReturnType<typeof InstanceValidator.validateReport> }).result;
      expect(typeof summary.canSave).toBe('boolean');
      expect(summary.canSave && !summary.structurallyValid).toBe(false);
      expect(summary.isValid && !summary.canSave).toBe(false);
      decisions.push(summary.canSave);
    }
    attempt(
      `editor write ${pair.name}`,
      () =>
        CedarWriters.json()
          .getFebruary2024()
          .getTemplateInstanceWriter()
          .getAsJsonNode(InstanceInflater.inflate(instance, pair.template, 'empty')),
      source,
    );
  }
  return opened ? decisions : null;
}

describe('the save decision on malformed instances', () => {
  const MALFORMED: (() => unknown)[] = [
    () => null,
    () => [],
    () => ({}),
    () => 'x',
    () => 5,
    () => true,
    () => [null],
    () => [[]],
    () => ({ '@value': 5 }),
    () => ({ '@value': false }),
    () => ({ '@value': [] }),
    () => ({ '@value': {} }),
    () => ({ '@id': 5 }),
    () => ({ '@id': null, '@value': 'x' }),
    () => ({ '@value': 'x', '@language': 5 }),
    () => ({ '@context': null }),
    () => ({ '@context': [] }),
    () => JSON.parse('{"__proto__":{"polluted":"yes"}}'),
    () => ({ toString: 1 }),
  ];

  test.each(editorPairs(6).map((pair) => [pair.name, pair]))('pair %s is judged without crashing, however malformed', (_name, pair) => {
    for (const path of spread(objectPaths(pair.instance).concat(listPaths(pair.instance)), 40)) {
      const container = at(pair.instance, path);
      for (const key of Array.isArray(container) ? [0] : Object.keys(container).slice(0, 6)) {
        for (const malformed of MALFORMED) {
          const document = JSON.parse(JSON.stringify(pair.instance)) as JsonNode;
          plant(at(document, path), String(key), malformed());
          saveDecisions(pair, document);
        }
        const without = JSON.parse(JSON.stringify(pair.instance)) as JsonNode;
        delete at(without, path)[String(key)];
        saveDecisions(pair, without);
      }
    }
  });

  test('a saveable instance stops being saveable when a value takes the wrong shape or the context goes', () => {
    const pair = editorPairs(1)[0];
    expect(saveDecisions(pair, pair.instance)).toEqual([true, true, true, true, true, true]);
    const field = Object.keys(pair.instance).find((key) => {
      const value = pair.instance[key] as JsonNode;
      return !key.startsWith('@') && !key.includes(':') && value !== null && typeof value === 'object' && Object.hasOwn(value, '@value');
    })!;
    const cases: ((document: JsonNode) => void)[] = [
      (document) => (document[field] = { '@value': 5 }),
      (document) => (document[field] = { '@value': true }),
      (document) => (document[field] = { '@value': ['a'] }),
      (document) => (document[field] = [{ '@value': 'a' }, { '@value': 'b' }]),
      (document) => (document[field] = 'x'),
      (document) => (document[field] = 5),
      (document) => (document[field] = { '@id': 5 }),
      (document) => (document['@context'] = null),
      (document) => (document['@context'] = []),
      (document) => (document['an undeclared child'] = { '@value': 'x' }),
    ];
    for (const change of cases) {
      const document = JSON.parse(JSON.stringify(pair.instance)) as JsonNode;
      change(document);
      const decisions = saveDecisions(pair, document);
      expect([String(change), decisions?.every((decision) => !decision) ?? true]).toEqual([String(change), true]);
    }
    // Judged as stored, an instance without its @context cannot be saved. Judged as the editor writes it,
    // it can. The write supplies the standard terms and maps each child to its template's property IRI.
    const withoutContext = JSON.parse(JSON.stringify(pair.instance)) as JsonNode;
    delete withoutContext['@context'];
    const [stored, written, verbatim] = saveDecisions(pair, withoutContext)!;
    expect([stored, written, verbatim]).toEqual([false, true, false]);
  });
});
