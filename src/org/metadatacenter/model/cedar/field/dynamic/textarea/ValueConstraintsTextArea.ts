import { finishModel } from '../../../ModelCopies';
import { ValueConstraintsLiteralField } from '../../ValueConstraintsLiteralField';

/** Paragraph length constraints follow Java TextAreaField; regex is not a builder option. */
export class ValueConstraintsTextArea extends ValueConstraintsLiteralField {
  public readonly minLength: number | null = null;
  public readonly maxLength: number | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsTextArea) return finishModel(this);
  }
}
