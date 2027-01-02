import { notOneOf } from '../util/NotOneOf';
import { TemporalGranularityValues } from '../types/wrapped-types/TemporalGranularity';

// The model and JSON retain decimalSecond. Only YAML uses a hyphenated unit.
export function yamlGranularity(value: string): string {
  return value === TemporalGranularityValues.DECIMAL_SECOND ? 'fractional-second' : value;
}

export function readYamlGranularity(value: string): string {
  const unit = Object.values(TemporalGranularityValues).find((known) => yamlGranularity(known) === value);
  if (unit === undefined) throw new Error(notOneOf('granularity', value, Object.values(TemporalGranularityValues).map(yamlGranularity)));
  return unit;
}

export function isGranularityKey(key: string): boolean {
  return key === 'granularity' || key === 'coarsestGranularity' || key === 'finestGranularity';
}
