import { finishModel } from '../../../ModelCopies';
import { ValueConstraintsLiteralField } from '../../ValueConstraintsLiteralField';
import { RadioOption } from './RadioOption';

export class ValueConstraintsRadioField extends ValueConstraintsLiteralField {
  public readonly literals: ReadonlyArray<RadioOption> = [];

  public constructor() {
    super();

    if (new.target === ValueConstraintsRadioField) return finishModel(this);
  }
}
