import { DurationPolicy as policy } from '../src/org/metadatacenter/policy/DurationPolicy';

describe('Duration component arithmetic', () => {
  test('accepts multiple digits in every component and fractions only in seconds', () => {
    const parts = { years: '12', months: '11', days: '14', hours: '13', minutes: '25', seconds: '36' };
    const value = policy.fromComponents(parts);
    expect(value).toBe('P12Y11M14DT13H25M36S');
    expect(policy.parse(value)).toEqual({ months: 155n, seconds: 1257936n, scale: 1n });
    expect(policy.fromComponents({ seconds: '36.75' })).toBe('PT36.75S');
    for (const unit of ['years', 'months', 'weeks', 'days', 'hours', 'minutes']) {
      expect(() => policy.fromComponents({ [unit]: '1.5' })).toThrow('Invalid duration component: ' + unit);
    }
  });

  test.each(['P', 'PT', 'P2DT', 'xP2D', 'P2Dx', 'P1M2Y', 'P1.5D', 'PT.5M', 'PT.5H', 'PT.S', 'P1S', 'P12H', 'PT4M4M'])(
    'the parser rejects %p even outside the field builder',
    (value) => expect(() => policy.parse(value)).toThrow(/Invalid xsd:duration/),
  );

  test('a single sign applies to both calendar and elapsed amounts', () => {
    const value = policy.fromComponents({
      negative: true,
      years: '02',
      months: '3',
      weeks: '2',
      days: '3',
      hours: '4',
      minutes: '5',
      seconds: '6.007',
    });
    expect(value).toBe('-P2Y3M17DT4H5M6.007S');
    expect(policy.parse(value)).toEqual({ months: -27n, seconds: -1483506007n, scale: 1000n });
    expect(policy.parse('PT.9S')).toEqual({ months: 0n, seconds: 9n, scale: 10n });
    expect(policy.parse('PT.25S')).toEqual({ months: 0n, seconds: 25n, scale: 100n });
  });

  test('zero components do not add a sign, placeholder or clock', () => {
    expect(policy.fromComponents({ negative: true })).toBeNull();
    expect(policy.fromComponents({ years: '0', months: '0', weeks: '', seconds: '0.000' })).toBe('PT0S');
    expect(policy.fromComponents({ years: '9', days: '', minutes: '0', seconds: '0.000' })).toBe('P9Y');
    expect(policy.fromComponents({ minutes: '008', seconds: '.010' })).toBe('PT8M0.01S');
    expect(policy.fromComponents({ seconds: '01.500' })).toBe('PT1.5S');
    expect(policy.fromComponents({ seconds: '3.' })).toBe('PT3S');
    expect(policy.fromComponents({ minutes: '090', seconds: '00.00' })).toBe('PT90M');
    expect(policy.fromComponents({ negative: true, seconds: '.0000000000000000010' })).toBe('-PT0.000000000000000001S');
    expect(policy.fromComponents({ weeks: '9007199254740993', days: '3' })).toBe('P63050394783186954D');
  });

  test.each(['+3', ' 1', '0x10', '-0', '1e4', '8 ', '1.2.3', '.', '⁴', '\n1', '1\n', '1,5'])('rejects %p in every input', (input) => {
    for (const unit of ['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds']) {
      expect(() => policy.fromComponents({ [unit]: input })).toThrow(unit);
    }
  });
  test('does not coerce a number supplied by an untyped client', () => {
    expect(() => policy.fromComponents({ months: 12 as unknown as string })).toThrow('months');
    expect(() => policy.parse(['PT1S'])).toThrow(/duration/);
  });
});

describe('Duration limits', () => {
  test.each([
    ['P1M', 'P28D', null],
    ['P1M', 'P31D', null],
    ['P1M', 'P27DT23H59M59.999S', 1],
    ['P1M', 'P31DT0.0001S', -1],
    ['P400Y1M', 'P146127D', null],
    ['-P400Y', '-P146097D', 0],
    ['-P400Y1M', '-P146127D', null],
    ['PT60.00000000000000000000001S', 'PT1M', 1],
    ['-PT1M', '-PT60.00S', 0],
  ] as const)('compares %s with %s in both directions', (a, b, order) => {
    expect(policy.compare(a, b)).toBe(order);
    expect(policy.compare(b, a)).toBe(order === null || order === 0 ? order : -order);
  });

  test.each([
    ['year', 'P24M', 'P13M'],
    ['month', 'P1Y', 'P1D'],
    ['day', 'PT1440M', 'P1M'],
    ['hour', 'PT3600.0S', 'PT59M'],
    ['minute', 'P1D', 'PT60.1S'],
    ['second', 'PT1.0S', 'PT0.1S'],
    ['decimalSecond', 'PT0.1S', 'P1Y'],
  ])('%s-only accepts exact equivalents and rejects precision loss', (unit, valid, invalid) => {
    const rules = { coarsestGranularity: unit, finestGranularity: unit };
    for (const sign of ['', '-']) {
      expect(policy.validate(sign + valid, rules)).toEqual([]);
      expect(policy.validate(sign + 'P0Y0DT0.0S', rules)).toEqual([]);
      expect(policy.validate(sign + invalid, rules, '/offset')).toEqual([
        expect.objectContaining({
          code: 'durationGranularity',
          path: '/offset',
          category: 'constraint',
          message: expect.stringMatching(/exactly/),
        }),
      ]);
    }
  });

  test('identifies invalid rules separately from bad answers or bound violations', () => {
    const rules = { minValue: 'PT1M', maxValue: 'PT60.00S' };
    expect(policy.validate('PT60S', rules)).toEqual([]);
    expect(policy.validate('PT59S', rules)[0]).toMatchObject({ code: 'minValue', message: expect.stringMatching(/minimum/) });
    expect(policy.validate('PT61S', rules)[0]).toMatchObject({ code: 'maxValue', message: expect.stringMatching(/maximum/) });
    expect(policy.validate('PT', rules)[0]).toMatchObject({
      code: 'durationType',
      category: 'structural',
      message: expect.stringMatching(/duration/),
    });
    for (const bad of [{ minValue: 'P' }, { maxValue: 'PT' }, { coarsestGranularity: 'week' }, { minValue: 'P1Y', maxValue: 'P1M' }])
      expect(policy.validate('PT0S', bad)[0]).toMatchObject({ code: 'templateConstraint', category: 'structural' });
    expect(() => policy.assertRules({ minValue: 'P1M', maxValue: 'P31D' })).toThrow(/incomparable/);
    expect(() => policy.assertRules({ minValue: 'P32D', maxValue: 'P1M' })).toThrow(/minimum/);
    expect(() => policy.assertRules({ coarsestGranularity: 'hour', finestGranularity: 'day' })).toThrow(/reversed/);
    expect(policy.validate('P30D', { minValue: 'P1M' })).toEqual([
      expect.objectContaining({ path: '', code: 'minValue', message: expect.stringMatching(/incomparable/) }),
    ]);
  });
});

describe('Duration component decomposition', () => {
  test('returns permitted component units for granularity endpoints', () => {
    expect(policy.allowedComponentUnits()).toEqual(['year', 'month', 'day', 'hour', 'minute', 'second']);
    expect(policy.allowedComponentUnits({ coarsestGranularity: 'day', finestGranularity: 'minute' })).toEqual(['day', 'hour', 'minute']);
    expect(policy.allowedComponentUnits({ coarsestGranularity: 'second', finestGranularity: 'decimalSecond' })).toEqual(['second']);
    expect(policy.allowedComponentUnits({ coarsestGranularity: 'hour', finestGranularity: 'day' })).toEqual([]);
  });

  test('decomposes exact literals into permitted buckets and preserves fractional seconds', () => {
    expect(policy.toComponents('P2Y3M4DT5H6M7.05S')).toEqual({
      negative: false,
      parts: { year: '2', month: '3', day: '4', hour: '5', minute: '6', second: '7.05' },
    });
    expect(policy.toComponents('-PT90M', { coarsestGranularity: 'hour', finestGranularity: 'minute' })).toEqual({
      negative: true,
      parts: { hour: '1', minute: '30' },
    });
    expect(policy.toComponents('PT0S', { coarsestGranularity: 'day', finestGranularity: 'hour' })).toEqual({
      negative: false,
      parts: { hour: '0' },
    });
    expect(policy.toComponents('P24M', { coarsestGranularity: 'year', finestGranularity: 'year' })).toEqual({
      negative: false,
      parts: { year: '2' },
    });
  });

  test('returns null when literal is invalid or inexact for endpoints', () => {
    expect(policy.toComponents('not-a-duration')).toBeNull();
    expect(policy.toComponents('PT0.5S', { coarsestGranularity: 'hour', finestGranularity: 'second' })).toBeNull();
    expect(policy.toComponents('P13M', { coarsestGranularity: 'year', finestGranularity: 'year' })).toBeNull();
  });
});
