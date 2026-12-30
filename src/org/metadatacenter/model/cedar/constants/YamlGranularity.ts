import { TemporalGranularityValues } from '../types/wrapped-types/TemporalGranularity';

// The model and JSON retain decimalSecond. Only YAML uses a hyphenated unit.
export function yamlGranularity(value: string): string {
  return value === TemporalGranularityValues.DECIMAL_SECOND ? 'fractional-second' : value;
}

export function readYamlGranularity(value: string): string {
  if (value === 'fractional-second') return TemporalGranularityValues.DECIMAL_SECOND;
  if (value === TemporalGranularityValues.DECIMAL_SECOND) throw new Error('Use fractional-second for YAML granularity.');
  return value;
}

export function isGranularityKey(key: string): boolean {
  return key === 'granularity' || key === 'coarsestGranularity' || key === 'finestGranularity';
}
