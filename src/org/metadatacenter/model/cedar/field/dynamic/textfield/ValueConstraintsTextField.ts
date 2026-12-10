import { finishModel } from '../../../ModelCopies';
import { ValueConstraintsLiteralField } from '../../ValueConstraintsLiteralField';

export class ValueConstraintsTextField extends ValueConstraintsLiteralField {
  public readonly minLength: number | null = null;
  public readonly maxLength: number | null = null;
  public readonly regex: string | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsTextField) return finishModel(this);
  }
}
