import { JsonSourcePolicy } from '../../../../src/org/metadatacenter/policy/JsonSourcePolicy';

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
    expect(outcome(() => JsonSourcePolicy.parse(source))).toBe(accepted ? 'accepted' : 'RangeError');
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
    expect(outcome(() => JsonSourcePolicy.parse(`{"n":${number}}`))).toBe(accepted ? 'accepted' : 'RangeError');
  });

  test('writes 1,000 containers one inside another and refuses 1,001', () => {
    expect(JsonSourcePolicy.stringify(nestedValue(999))).toBe(nested(999));
    expect(() => JsonSourcePolicy.stringify(nestedValue(1000))).toThrow(TypeError);
  });
});
