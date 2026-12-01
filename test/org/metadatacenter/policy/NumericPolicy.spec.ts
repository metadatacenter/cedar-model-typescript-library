import { ExactDecimal, NumericPolicy } from '../../../../src/org/metadatacenter/policy/NumericPolicy';

describe('an exact decimal', () => {
  // CED and CEE may bundle separate copies of this library, so an exact decimal is known by its shape.
  const toJSON = (): number => 1.5;
  test.each<[string, boolean, unknown]>([
    ['one made here', true, ExactDecimal.forValue('1.5')],
    ['one with the marker and a JSON serialization', true, { cedarExactDecimal: true, toJSON }],
    ['one with the marker alone', false, { cedarExactDecimal: true }],
    ['one with a serialization alone', false, { toJSON }],
    ['one whose marker is no boolean', false, { cedarExactDecimal: 'true', toJSON }],
    ['null', false, null],
  ])('recognizes %s: %s', (_name, exact, value) => {
    expect(ExactDecimal.isExact(value)).toBe(exact);
  });

  test('cannot be changed', () => {
    expect(Object.isFrozen(ExactDecimal.forValue('9007199254740993'))).toBe(true);
  });
});

/** Java parses each of these with BigDecimal, whose scale is a 32-bit integer; the answers are measured. */
describe('the decimal grammar and range Java reads', () => {
  test('reads a fraction without an integer part', () => {
    expect(NumericPolicy.canonical('.25')).toBe('0.25');
    expect(NumericPolicy.compare('.25', '0.25')).toBe(0);
  });

  test.each([
    ['1e-2147483647', true],
    ['1.5e-2147483647', false],
    ['15e-2147483648', false],
    ['1.5e2147483647', true],
  ])('%s: accepted %s', (value, accepted) => {
    let read: boolean;
    try {
      NumericPolicy.value(value);
      read = true;
    } catch {
      read = false;
    }
    expect(read).toBe(accepted);
  });

  test('refuses text that is no decimal number', () => {
    expect(() => NumericPolicy.value(' 1')).toThrow('Expected a finite decimal number without surrounding whitespace.');
  });
});

describe('a value read from text', () => {
  test('is a number only where every integer near it is a number too', () => {
    expect(NumericPolicy.value('9007199254740991')).toBe(9007199254740991);
    expect(ExactDecimal.isExact(NumericPolicy.value('9007199254740992'))).toBe(true);
    expect(ExactDecimal.isExact(NumericPolicy.value('1e300'))).toBe(true);
  });
});
