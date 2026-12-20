import { TemporalDefaultPolicy } from '../../../../src/org/metadatacenter/policy/TemporalDefaultPolicy';

/**
 * A temporal field's default may state fewer components than an instance value: a date default
 * without granularity may be a year or a year and month. Each granularity admits exactly its own
 * components, and every pattern is anchored at both ends.
 */
const accepts = (type: string | null, granularity: string | null, value: string | null) => {
  try {
    TemporalDefaultPolicy.assertValid(type, granularity, value);
    return true;
  } catch {
    return false;
  }
};

describe('an absent default', () => {
  test.each([null, ''])('%j needs no datatype', (value) => {
    expect(accepts(null, null, value)).toBe(true);
    expect(accepts('xsd:date', 'year', value)).toBe(true);
  });

  test('a stated default requires a datatype', () => {
    expect(() => TemporalDefaultPolicy.assertValid(null, null, '2020')).toThrow('Temporal default requires a temporal datatype.');
  });
});

describe('a date default', () => {
  test.each<[string | null, string, boolean]>([
    ['year', '2020', true],
    ['year', '12020', false],
    ['year', '2020-01', false],
    ['month', '2020-10', true],
    ['month', '2020-12', true],
    ['month', '2020-13', false],
    ['month', '12020-01', false],
    ['month', '2020-01x', false],
    ['day', '2020-01-30', true],
    ['day', '2020-01-31', true],
    ['day', '2020-01-32', false],
    ['day', '2020-01-01x', false],
    ['day', '12020-01-01', false],
    ['day', '2020', false],
    ['day', '2020-01', false],
    [null, '2020', true],
    [null, '2020-12', true],
    [null, '2020-01-05', true],
    [null, '2020-01-15', true],
    [null, '2020-01-31', true],
    [null, '2020-01-00', false],
    [null, '2020-01-32', false],
    [null, '2020-13', false],
    [null, '12020', false],
    [null, '2020-01-01x', false],
  ])('at %s granularity: %s is %s', (granularity, value, valid) => {
    expect(accepts('xsd:date', granularity, value)).toBe(valid);
  });

  test.each<[string, boolean]>([
    ['2000-02-29', true],
    ['2024-02-29', true],
    ['1900-02-29', false],
    ['2023-02-29', false],
    ['2023-04-31', false],
  ])('%s is a real calendar date: %s', (value, valid) => {
    expect(accepts('xsd:date', 'day', value)).toBe(valid);
  });
});

describe('a time default', () => {
  test.each<[string | null, string, boolean]>([
    ['hour', '12', true],
    ['hour', '12Z', true],
    ['hour', '12:30', false],
    ['minute', '12:30', true],
    ['minute', '12', false],
    ['minute', '12:30:15', false],
    ['second', '12:30:15', true],
    ['second', '12:30', false],
    ['second', '12:30:15.5', false],
    ['decimalSecond', '12:30:15.5', true],
    ['decimalSecond', '12:30:15', false],
    [null, '12', true],
    [null, '12:30:15.5-08:00', true],
    [null, '24', false],
    [null, '12+14:01', false],
  ])('at %s granularity: %s is %s', (granularity, value, valid) => {
    expect(accepts('xsd:time', granularity, value)).toBe(valid);
  });
});

describe('a date-time default', () => {
  test.each<[string | null, string, boolean]>([
    ['day', '2020-01-01', true],
    ['day', '2020-01-01T00:00', false],
    ['day', 'not a date', false],
    ['hour', '2020-01-01T12', true],
    ['hour', '2020-01-01T12:30', false],
    ['minute', '2020-01-01T12:30', true],
    ['minute', '2020-01-01T12:30:15', false],
    ['second', '2020-01-01T12:30:15', true],
    ['second', '2020-01-01T12:30:15.5', false],
    ['decimalSecond', '2020-01-01T12:30:15.5', true],
    ['decimalSecond', '2020-01-01T12:30:15', false],
    [null, '2020-01-01', true],
    [null, '2020-01-01T12:30:15.5Z', true],
    [null, '2020-01-01T', false],
    [null, '2020', false],
    [null, '1900-02-29T00:00', false],
  ])('at %s granularity: %s is %s', (granularity, value, valid) => {
    expect(accepts('xsd:dateTime', granularity, value)).toBe(valid);
  });
});

describe('a granularity the datatype cannot have', () => {
  test.each<[string, string, string]>([
    ['xsd:date', 'hour', '2020'],
    ['xsd:time', 'day', '12'],
    ['xsd:dateTime', 'year', '2020'],
    ['xsd:dateTime', 'month', '2020-01'],
  ])('%s at %s granularity refuses every default', (type, granularity, value) => {
    expect(() => TemporalDefaultPolicy.assertValid(type, granularity, value)).toThrow(
      `Temporal datatype ${type} is not compatible with ${granularity} granularity.`,
    );
  });
});

describe('temporal granularity lookup helpers', () => {
  test('returns ordered granularities and defaults per temporal datatype', () => {
    expect(TemporalDefaultPolicy.granularitiesFor('xsd:date')).toEqual(['year', 'month', 'day']);
    expect(TemporalDefaultPolicy.granularitiesFor('xsd:time')).toEqual(['hour', 'minute', 'second', 'decimalSecond']);
    expect(TemporalDefaultPolicy.granularitiesFor('xsd:dateTime')).toEqual(['day', 'hour', 'minute', 'second', 'decimalSecond']);
    expect(TemporalDefaultPolicy.defaultGranularityFor('xsd:date')).toBe('day');
    expect(TemporalDefaultPolicy.defaultGranularityFor('xsd:time')).toBe('second');
    expect(TemporalDefaultPolicy.defaultGranularityFor('xsd:dateTime')).toBe('minute');
  });
});
