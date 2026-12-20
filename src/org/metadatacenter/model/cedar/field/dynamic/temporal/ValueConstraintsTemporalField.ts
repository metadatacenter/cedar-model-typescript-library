import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { finishModel } from '../../../ModelCopies';
import { ValueConstraints } from '../../ValueConstraints';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';

export class ValueConstraintsTemporalField extends ValueConstraints {
  /** NULL identifies legacy fields whose presentation owns the rules. */
  readonly temporalGranularity = TemporalGranularity.NULL;
  readonly timezoneEnabled: boolean | null = null;
  readonly temporalType: TemporalType = TemporalType.DATETIME;
  readonly defaultValue: string | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsTemporalField) return finishModel(this);
  }
}
