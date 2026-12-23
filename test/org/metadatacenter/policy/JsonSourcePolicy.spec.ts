import { JsonSourcePolicy } from '../../../../src/org/metadatacenter/policy/JsonSourcePolicy';
import { ExactDecimal, NumericPolicy } from '../../../../src/org/metadatacenter/policy/NumericPolicy';
import { JsonNode } from '../../../../src/org/metadatacenter/model/cedar/types/basic-types/JsonNode';

const isNode = (value: unknown): value is JsonNode => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A root object holding `count` arrays, one inside another, the innermost holding `inner`. */
const nested = (count: number, inner = ''): string => '{"a":' + '['.repeat(count) + inner + ']'.repeat(count) + '}';

/** The same shape built in memory, for the writer. */
const nestedValue = (count: number): Record<string, unknown> => {
  let value: unknown[] = [];
  for (let level = 1; level < count; level++) value = [value];
  return { a: value };
};

/** Whether an action completes, or else the name of the error it throws. */
const outcome = (action: () => unknown): string => {
  try {
    action();
    return 'accepted';
  } catch (error) {
    return error instanceof Error ? error.name : 'not an error';
  }
};

/**
 * The server reads and writes JSON under Jackson's default stream constraints. The cases below are
 * what Jackson 2.23 answers, measured: at most 1,000 containers one inside another, the root object
 * included, and at most 1,000 digits in a number, counting neither signs nor the point nor the
 * exponent marker.
 */
describe('the limits Jackson reads and writes JSON under', () => {
  test.each([
    ['999 arrays in the root object', true, nested(999)],
    ['999 arrays in the root object around a number', true, nested(999, '1')],
    ['1,000 arrays in the root object', false, nested(1000)],
    ['1,000 arrays in the root object around a number', false, nested(1000, '1')],
  ])('reading %s: accepted %s', (_name, accepted, source) => {
    expect(outcome(() => JsonSourcePolicy.parse(source))).toBe(accepted ? 'accepted' : 'SyntaxError');
  });

  test.each([
    ['1,000 integer digits', true, '1'.repeat(1000)],
    ['1,001 integer digits', false, '1'.repeat(1001)],
    ['a minus sign before 1,000 digits', true, '-' + '1'.repeat(1000)],
    ['1,000 digits about a point', true, '0.' + '1'.repeat(999)],
    ['1,001 digits about a point', false, '1.' + '1'.repeat(1000)],
    ['1,000 digits with a signed exponent', true, '1.' + '1'.repeat(997) + 'e+55'],
    ['1,001 digits with a signed exponent', false, '1.' + '1'.repeat(997) + 'e+555'],
  ])('reading a number of %s: accepted %s', (_name, accepted, number) => {
    expect(outcome(() => JsonSourcePolicy.parse(`{"n":${number}}`))).toBe(accepted ? 'accepted' : 'SyntaxError');
  });

  test('writes 1,000 containers one inside another and refuses 1,001', () => {
    expect(JsonSourcePolicy.stringify(nestedValue(999))).toBe(nested(999));
    expect(() => JsonSourcePolicy.stringify(nestedValue(1000))).toThrow(TypeError);
  });
});

describe('reading', () => {
  test.each(['null', '1', '"text"', 'true', '[]'])('refuses %s as the document root', (source) => {
    expect(() => JsonSourcePolicy.parse(source)).toThrow(new SyntaxError('Expected a JSON object'));
  });

  test.each(['{"a":x,"b":1}', '{"a":"b', '{"a":"b\\'])('refuses the malformed source %s', (source) => {
    expect(() => JsonSourcePolicy.parse(source)).toThrow(SyntaxError);
  });

  test('records the spelling of a decimal number only for the member that holds it', () => {
    const parsed = JsonSourcePolicy.parse('{"object":{"inner":1.5},"list":[2.0],"number":3.0,"integer":4}');
    expect(JsonSourcePolicy.decimalSpelling(parsed, 'object')).toBeNull();
    expect(JsonSourcePolicy.decimalSpelling(parsed, 'list')).toBeNull();
    expect(JsonSourcePolicy.decimalSpelling(parsed, 'number')).toBe('3.0');
    expect(JsonSourcePolicy.decimalSpelling(parsed, 'integer')).toBeNull();
    const inner = parsed.object;
    expect(isNode(inner) && JsonSourcePolicy.decimalSpelling(inner, 'inner')).toBe('1.5');
  });

  test('keeps a number exact where Java would write the double it denotes with other digits', () => {
    // Java 17 writes the double nearest 5e-324 as 4.9E-324, so only the exact text keeps the value written.
    const parsed = JsonSourcePolicy.parse('{"n":5e-324}');
    expect(ExactDecimal.isExact(parsed.n)).toBe(true);
    expect(NumericPolicy.compare(String(JsonSourcePolicy.parse(JsonSourcePolicy.stringify(parsed)).n), '5e-324')).toBe(0);
  });

  test('gives every member the descriptor an assignment would', () => {
    const parsed = JsonSourcePolicy.parse('{"a":1}');
    expect(Object.getOwnPropertyDescriptor(parsed, 'a')).toEqual({ value: 1, enumerable: true, writable: true, configurable: true });
  });
});

describe('writing', () => {
  test('leaves out an undefined member and writes an undefined list entry as null, as JSON.stringify does', () => {
    const value = { a: undefined, b: [undefined, 1] };
    expect(JsonSourcePolicy.stringify(value)).toBe(JSON.stringify(value));
    expect(JsonSourcePolicy.stringify(value)).toBe('{"b":[null,1]}');
  });

  test('indents as JSON.stringify does', () => {
    const value = { a: [1, { b: 'c' }], d: {} };
    expect(JsonSourcePolicy.stringify(value, 2)).toBe(JSON.stringify(value, null, 2));
  });

  test('writes an object that two members share, and refuses one that contains itself', () => {
    const shared = { a: 1 };
    expect(JsonSourcePolicy.stringify({ first: shared, second: [shared] })).toBe('{"first":{"a":1},"second":[{"a":1}]}');
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(() => JsonSourcePolicy.stringify(cyclic)).toThrow(TypeError);
  });

  test.each([
    ['an undefined root', undefined],
    ['a function', { a: () => 1 }],
    ['a symbol', { a: Symbol('a') }],
    ['a big integer', { a: BigInt(1) }],
  ])('refuses %s', (_name, value) => {
    expect(() => JsonSourcePolicy.stringify(value)).toThrow(TypeError);
  });

  test('matches slow-path formatting for -0, ExactDecimal, floats, and toJSON properties', () => {
    expect(JsonSourcePolicy.stringify({ z: -0, i: 42, s: 'ok', b: true, n: null, u: undefined })).toBe(
      '{"z":0,"i":42,"s":"ok","b":true,"n":null}',
    );
    expect(JsonSourcePolicy.stringify({ exact: ExactDecimal.forValue('9007199254740993'), big: 1e23 })).toBe(
      '{"exact":9007199254740993,"big":99999999999999990000000}',
    );
    const objWithToJson = { a: 1, toJSON: () => 'custom' };
    expect(() => JsonSourcePolicy.stringify(objWithToJson)).toThrow(TypeError);
    const arrWithToJson = Object.assign([1, 2], { toJSON: () => 'custom' });
    expect(JsonSourcePolicy.stringify(arrWithToJson)).toBe('[1,2]');
  });
});

describe('cloning', () => {
  test('refuses a value that contains itself, as it refuses any value that is no JSON', () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = [cyclic];
    expect(() => JsonSourcePolicy.clone(cyclic)).toThrow(new TypeError('Expected acyclic JSON data'));
    expect(() => JsonSourcePolicy.clone({ a: () => 1 })).toThrow(TypeError);
  });

  test('preserves own __proto__ properties without mutating prototypes', () => {
    const input = JSON.parse('{"__proto__":{"polluted":true},"a":1}');
    const cloned = JsonSourcePolicy.clone(input);
    expect(Object.getPrototypeOf(cloned)).toBe(Object.prototype);
    expect(Object.hasOwn(cloned, '__proto__')).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(cloned.a).toBe(1);
  });
});
