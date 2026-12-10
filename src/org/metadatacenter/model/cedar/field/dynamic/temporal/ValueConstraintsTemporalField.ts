import { finishModel } from '../../../ModelCopies';
import { ValueConstraints } from '../../ValueConstraints';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';

export class ValueConstraintsTemporalField extends ValueConstraints {
  readonly temporalType: TemporalType = TemporalType.DATETIME;
  readonly defaultValue: string | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsTemporalField) return finishModel(this);
  }
}
