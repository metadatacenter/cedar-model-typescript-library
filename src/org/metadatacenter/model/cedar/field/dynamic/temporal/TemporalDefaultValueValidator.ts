import type { TemporalField } from './TemporalField';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';
import { TemporalDefaultPolicy } from '../../../../../policy/TemporalDefaultPolicy';

/** Compatibility facade for the shared default policy. */
export class TemporalDefaultValueValidator {
  static assertField(field: TemporalField): void {
    if (field.valueConstraints.temporalGranularity === TemporalGranularity.NULL) {
      this.assertValid(field.valueConstraints.temporalType, field.temporalGranularity, field.valueConstraints.defaultValue);
      return;
    }
    FieldValuePolicy.assertConsistent({
      _ui: { inputType: 'temporal' },
      _valueConstraints: {
        temporalType: field.valueConstraints.temporalType.getValue(),
        temporalGranularity: field.temporalGranularity.getValue(),
        timezoneEnabled: field.timezoneEnabled,
        defaultValue: field.valueConstraints.defaultValue,
      },
    });
  }
  static assertValid(type: TemporalType, granularity: TemporalGranularity, value: string | null): void {
    TemporalDefaultPolicy.assertValid(type.getValue(), granularity.getValue(), value);
  }
}
