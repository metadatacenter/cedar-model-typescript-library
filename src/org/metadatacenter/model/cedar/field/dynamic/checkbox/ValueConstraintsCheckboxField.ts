import { finishModel } from '../../../ModelCopies';
import { ValueConstraintsLiteralField } from '../../ValueConstraintsLiteralField';
import { CheckboxOption } from './CheckboxOption';

export class ValueConstraintsCheckboxField extends ValueConstraintsLiteralField {
  public readonly literals: ReadonlyArray<CheckboxOption> = [];

  public constructor() {
    super();

    if (new.target === ValueConstraintsCheckboxField) return finishModel(this);
  }
}
