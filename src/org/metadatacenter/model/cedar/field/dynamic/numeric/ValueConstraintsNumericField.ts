import { finishModel } from '../../../ModelCopies';
import { NumericValue } from '../../../../../policy/NumericPolicy';
import { ValueConstraints } from '../../ValueConstraints';
import { NumberType } from '../../../types/wrapped-types/NumberType';

export class ValueConstraintsNumericField extends ValueConstraints {
  readonly numberType: NumberType = NumberType.DECIMAL;
  readonly minValue: NumericValue | null = null;
  readonly maxValue: NumericValue | null = null;
  readonly decimalPlaces: number | null = null;
  readonly unitOfMeasure: string | null = null;
  readonly defaultValue: NumericValue | null = null;

  public constructor() {
    super();

    if (new.target === ValueConstraintsNumericField) return finishModel(this);
  }
}
