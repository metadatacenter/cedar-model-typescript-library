import { finishModel } from '../../../ModelCopies';
import { ValueConstraints } from '../../ValueConstraints';

export class ValueConstraintsBooleanField extends ValueConstraints {
  readonly booleanType = 'xsd:boolean';
  /** The answer a new occurrence starts with. Null states no default; false is an explicit No. */
  readonly defaultValue: boolean | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsBooleanField) return finishModel(this);
  }
}
