import { NumericInput } from '../../../../../policy/NumericPolicy';
import { NumericField } from './NumericField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { NumberType } from '../../../types/wrapped-types/NumberType';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';

export interface NumericFieldBuilder extends TemplateFieldBuilder {
  withNumberType(numberType: NumberType): NumericFieldBuilder;

  withMinValue(minValue: NumericInput | null): NumericFieldBuilder;

  withMaxValue(maxValue: NumericInput | null): NumericFieldBuilder;

  withDecimalPlaces(decimalPlaces: number | null): NumericFieldBuilder;

  withUnitOfMeasure(unitOfMeasure: string | null): NumericFieldBuilder;

  withDefaultValue(defaultValue: NumericInput | null): NumericFieldBuilder;

  withValueConstraintRef(ref: ValueConstraintReference | null): NumericFieldBuilder;

  withBoundValueConstraint(definition: ValueConstraint): NumericFieldBuilder;

  build(): NumericField;
}
