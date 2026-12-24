import { finishModel } from '../ModelCopies';
import { ValueConstraintsLiteralField } from './ValueConstraintsLiteralField';

/** The constraints of an e-mail or phone-number field: a literal default and the least and greatest length. */
export class ValueConstraintsLengthField extends ValueConstraintsLiteralField {
  public readonly minLength: number | null = null;
  public readonly maxLength: number | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsLengthField) return finishModel(this);
  }
}
