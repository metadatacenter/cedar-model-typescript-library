import { finishModel } from '../../../ModelCopies';
import { ValueConstraints } from '../../ValueConstraints';

export class ValueConstraintsDurationField extends ValueConstraints {
  readonly durationType = 'xsd:duration';
  readonly minValue: string | null = null;
  readonly maxValue: string | null = null;
  readonly coarsestGranularity: string | null = null;
  readonly finestGranularity: string | null = null;

  readonly defaultValue: string | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsDurationField) return finishModel(this);
  }
}
