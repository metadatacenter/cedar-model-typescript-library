import { ValidationFinding, ValidationPolicy } from './ValidationPolicy';
import { TemporalGranularityValues } from '../model/cedar/types/wrapped-types/TemporalGranularity';

const units: readonly string[] = Object.values(TemporalGranularityValues);
const literal = /^(-?)P(?=.)(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?(?:T(?=.)(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d*)?|\.\d+)S)?)?$/;
export const durationUnits = ['year', 'month', 'day', 'hour', 'minute', 'second', 'decimalSecond'] as const;
export type DurationUnit = (typeof durationUnits)[number];
export const durationComponentUnits = ['year', 'month', 'day', 'hour', 'minute', 'second'] as const;
export type DurationComponentUnit = (typeof durationComponentUnits)[number];
const componentFactors: Readonly<Record<DurationComponentUnit, bigint>> = {
  year: 12n,
  month: 1n,
  day: 86400n,
  hour: 3600n,
  minute: 60n,
  second: 1n,
};
export const durationKeys = ['minValue', 'maxValue', 'coarsestGranularity', 'finestGranularity'] as const;
export type DurationRules = Partial<Record<(typeof durationKeys)[number], string | null>>;

export interface DecomposedDuration {
  readonly negative: boolean;
  readonly parts: Partial<Record<DurationComponentUnit, string>>;
}

export interface DurationComponents {
  negative?: boolean;
  years?: string;
  months?: string;
  weeks?: string;
  days?: string;
  hours?: string;
  minutes?: string;
  seconds?: string;
}

export class DurationPolicy {
  /** Compose an edited answer from unsigned decimal strings. Empty inputs never manufacture zero. */
  static fromComponents(parts: DurationComponents): string | null {
    const keys = ['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds'] as const;
    let present = false;
    for (const key of keys) {
      const input = parts[key];
      if (input === undefined || input === '') continue;
      present = true;
      const valid = key === 'seconds' ? /^(?:\d+(?:\.\d*)?|\.\d+)$/ : /^\d+$/;
      if (typeof input !== 'string' || !valid.test(input)) throw new Error('Invalid duration component: ' + key);
    }
    if (!present) return null;
    const component = (digits: string | undefined, suffix: string) => (digits && BigInt(digits) !== 0n ? BigInt(digits) + suffix : '');
    const days = BigInt(parts.days || 0) + 7n * BigInt(parts.weeks || 0);
    const date = component(parts.years, 'Y') + component(parts.months, 'M') + component(String(days), 'D');
    let clock = component(parts.hours, 'H') + component(parts.minutes, 'M');
    if (parts.seconds && /[1-9]/.test(parts.seconds)) {
      // Keep the entered unit and precision without a floating-point conversion.
      const [whole, fraction = ''] = parts.seconds.split('.');
      const digits = fraction.replace(/0+$/, '');
      clock += BigInt(whole || '0') + (digits ? '.' + digits : '') + 'S';
    }
    if (!date && !clock) return 'PT0S';
    return (parts.negative ? '-P' : 'P') + date + (clock ? 'T' + clock : '');
  }

  /** Component input units permitted by coarsest/finest granularity endpoints. */
  static allowedComponentUnits(rules?: Pick<DurationRules, 'coarsestGranularity' | 'finestGranularity'>): readonly DurationComponentUnit[] {
    const index = (unit: string) => durationComponentUnits.findIndex((u) => u === (unit === 'decimalSecond' ? 'second' : unit));
    const start = index(rules?.coarsestGranularity ?? 'year');
    const end = index(rules?.finestGranularity ?? 'decimalSecond');
    if (start < 0 || end < start) return [];
    return durationComponentUnits.slice(start, end + 1);
  }

  /**
   * Decompose an exact xsd:duration literal into editable component buckets permitted by `rules`.
   * Returns `null` when the literal is invalid or cannot be represented exactly within `rules`.
   */
  static toComponents(value: string, rules?: Pick<DurationRules, 'coarsestGranularity' | 'finestGranularity'>): DecomposedDuration | null {
    const endpointRules = {
      coarsestGranularity: rules?.coarsestGranularity,
      finestGranularity: rules?.finestGranularity,
    };
    if (this.validate(value, endpointRules).length > 0) {
      return null;
    }
    const allowed = this.allowedComponentUnits(endpointRules);
    const amount = this.parse(value);
    const abs = (n: bigint) => (n < 0n ? -n : n);
    let months = abs(amount.months);
    let seconds = abs(amount.seconds);
    const parts: Partial<Record<DurationComponentUnit, string>> = {};
    for (const unit of allowed) {
      const calendar = unit === 'year' || unit === 'month';
      const factor = componentFactors[unit] * (calendar ? 1n : amount.scale);
      const count = (calendar ? months : seconds) / factor;
      if (calendar) months %= factor;
      else seconds %= factor;
      if (unit === 'second' && seconds) {
        parts[unit] = count + '.' + seconds.toString().padStart(String(amount.scale).length - 1, '0');
      } else if (count) {
        parts[unit] = String(count);
      }
    }
    if (!Object.keys(parts).length && allowed.length) {
      parts[allowed[allowed.length - 1]] = '0';
    }
    return { negative: value.startsWith('-'), parts };
  }

  static isDatatype(type: unknown): boolean {
    return type === 'xsd:duration' || type === 'http://www.w3.org/2001/XMLSchema#duration';
  }
  /** The elapsed amount is seconds / scale. Both are integers to retain every decimal digit. */
  static parse(value: unknown) {
    const match = typeof value === 'string' && literal.exec(value);
    if (!match) throw new Error('Invalid xsd:duration literal.');
    const [, negative, y = '0', m = '0', d = '0', h = '0', minute = '0', s = '0'] = match;
    const sign = negative ? -1n : 1n;
    const [whole, fraction = ''] = s.split('.');
    const scale = 10n ** BigInt(fraction.length);
    const seconds = (((BigInt(d) * 24n + BigInt(h)) * 60n + BigInt(minute)) * 60n + BigInt(whole)) * scale + BigInt(fraction);
    return Object.freeze({ months: sign * (12n * BigInt(y) + BigInt(m)), seconds: sign * seconds, scale });
  }

  /** XSD comparison at four first-of-month anchors. Only a Gregorian cycle remainder enters Date.UTC. */
  static compare(left: string, right: string): -1 | 0 | 1 | null {
    const a = this.parse(left),
      b = this.parse(right);
    const scale = a.scale > b.scale ? a.scale : b.scale;
    const delta = a.seconds * (scale / a.scale) - b.seconds * (scale / b.scale);
    let order: -1 | 0 | 1 | undefined;
    for (const [year, month] of [
      [1696, 8],
      [1697, 1],
      [1903, 2],
      [1903, 6],
    ]) {
      const days = (months: bigint) => (months / 4800n) * 146097n + BigInt(Date.UTC(year, month + Number(months % 4800n), 1) / 86400000);
      const diff = (days(a.months) - days(b.months)) * 86400n * scale + delta;
      const result = diff < 0n ? -1 : diff > 0n ? 1 : 0;
      if (order !== undefined && order !== result) return null;
      order = result;
    }
    return order!;
  }

  static assertRules(rules: DurationRules): void {
    const { coarsestGranularity, finestGranularity, minValue, maxValue } = rules;
    const first = units.indexOf(coarsestGranularity ?? 'year'),
      last = units.indexOf(finestGranularity ?? 'decimalSecond');
    if (first < 0 || last < first) throw new Error('Unsupported or reversed duration granularity range.');
    if (minValue != null) this.parse(minValue);
    if (maxValue != null) this.parse(maxValue);
    if (minValue != null && maxValue != null) {
      const order = this.compare(minValue, maxValue);
      if (order === null) throw new Error('Duration bounds are incomparable.');
      if (order > 0) throw new Error('Duration minimum exceeds maximum.');
    }
  }

  static validate(value: unknown, rules: DurationRules = {}, path = ''): ValidationFinding[] {
    let amount;
    try {
      amount = this.parse(value);
    } catch {
      return [ValidationPolicy.finding('durationType', path, 'Invalid xsd:duration literal.')];
    }
    try {
      this.assertRules(rules);
    } catch (error) {
      return [ValidationPolicy.finding('templateConstraint', path, error instanceof Error ? error.message : String(error))];
    }
    const { months, seconds, scale } = amount;
    const first = units.indexOf(rules.coarsestGranularity ?? 'year'),
      last = units.indexOf(rules.finestGranularity ?? 'decimalSecond');
    const out: ValidationFinding[] = [];
    if (
      (months !== 0n && (first > 1 || (last === 0 && months % 12n !== 0n))) ||
      (seconds !== 0n && last !== 6 && (last < 2 || seconds % ([86400n, 3600n, 60n, 1n][last - 2] * scale) !== 0n))
    )
      out.push(
        ValidationPolicy.finding('durationGranularity', path, 'The permitted duration components cannot express this amount exactly.'),
      );
    for (const key of ['minValue', 'maxValue'] as const) {
      const bound = rules[key];
      if (bound == null) continue;
      const order = this.compare(value as string, bound);
      if (order === null)
        out.push(
          ValidationPolicy.finding(key, path, 'Cannot establish compliance with ' + key + ' because the durations are incomparable.'),
        );
      else if (order === (key === 'minValue' ? -1 : 1))
        out.push(ValidationPolicy.finding(key, path, key === 'minValue' ? 'Below the minimum.' : 'Above the maximum.'));
    }
    return out;
  }
}
