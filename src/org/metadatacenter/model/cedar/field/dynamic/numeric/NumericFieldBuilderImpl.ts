import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { NumericInput, NumericValue, NumericPolicy } from '../../../../../policy/NumericPolicy';
import { NumericField } from './NumericField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { NumberType } from '../../../types/wrapped-types/NumberType';
import { NumericFieldBuilder } from './NumericFieldBuilder';
import { NumericFieldImpl } from './NumericFieldImpl';
import { NumericDefaultValueValidator } from './NumericDefaultValueValidator';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import { SchemaVersion } from '../../../types/wrapped-types/SchemaVersion';

export class NumericFieldBuilderImpl extends TemplateFieldBuilder implements NumericFieldBuilder {
  private numberType: NumberType = NumberType.DECIMAL;
  private numberTypeExplicit: boolean = false;
  private minValue: NumericValue | null = null;
  private maxValue: NumericValue | null = null;
  private decimalPlaces: number | null = null;
  private unitOfMeasure: string | null = null;
  private defaultValue: NumericValue | null = null;
  private valueConstraintRef: ValueConstraintReference | null = null;
  private boundDefinition: ValueConstraint | null = null;

  private constructor() {
    super();
  }

  public static create(): NumericFieldBuilder {
    return new NumericFieldBuilderImpl();
  }

  public withNumberType(numberType: NumberType): NumericFieldBuilder {
    this.numberType = numberType;
    this.numberTypeExplicit = true;
    return this;
  }

  public withMinValue(minValue: NumericInput | null): NumericFieldBuilder {
    this.minValue = minValue === null ? null : NumericPolicy.value(minValue);
    return this;
  }

  public withMaxValue(maxValue: NumericInput | null): NumericFieldBuilder {
    this.maxValue = maxValue === null ? null : NumericPolicy.value(maxValue);
    return this;
  }

  public withDecimalPlaces(decimalPlaces: number | null): NumericFieldBuilder {
    this.decimalPlaces = decimalPlaces;
    return this;
  }

  public withUnitOfMeasure(unitOfMeasure: string | null): NumericFieldBuilder {
    this.unitOfMeasure = unitOfMeasure;
    return this;
  }

  public withDefaultValue(defaultValue: NumericInput | null): NumericFieldBuilder {
    this.defaultValue = defaultValue === null ? null : NumericPolicy.value(defaultValue);
    return this;
  }

  public withValueConstraintRef(ref: ValueConstraintReference | null): NumericFieldBuilder {
    this.valueConstraintRef = ref;
    this.boundDefinition = null;
    return this;
  }

  public withBoundValueConstraint(definition: ValueConstraint): NumericFieldBuilder {
    if (!definition.isPublished()) {
      throw new Error('Only a published value constraint can be bound to a numeric field.');
    }
    if (!definition.rules.datatype.isNumeric()) {
      throw new Error(`Cannot bind a ${definition.rules.datatype.getValue()} value constraint to a numeric field.`);
    }
    this.boundDefinition = definition;
    this.valueConstraintRef = definition.toReference();
    return this;
  }

  public build(): NumericField {
    const hasInlineRules =
      this.numberTypeExplicit ||
      this.minValue !== null ||
      this.maxValue !== null ||
      this.decimalPlaces !== null ||
      this.unitOfMeasure !== null;
    if (this.valueConstraintRef !== null && hasInlineRules) {
      throw new Error('Cannot combine inline numeric rules with a value constraint reference.');
    }

    const effectiveNumberType = this.boundDefinition
      ? (this.boundDefinition.rules.datatype.toNumberType() ?? NumberType.DECIMAL)
      : this.numberType;
    const effectiveMinValue = this.boundDefinition ? this.boundDefinition.rules.minValue : this.minValue;
    const effectiveMaxValue = this.boundDefinition ? this.boundDefinition.rules.maxValue : this.maxValue;
    const effectiveDecimalPlaces = this.boundDefinition ? this.boundDefinition.rules.decimalPlaces : this.decimalPlaces;
    const effectiveUnit = this.boundDefinition ? this.boundDefinition.rules.unit : this.unitOfMeasure;

    if (this.valueConstraintRef === null || this.boundDefinition !== null) {
      NumericDefaultValueValidator.assertValid(effectiveNumberType, this.defaultValue, effectiveMinValue, effectiveMaxValue);
      FieldValuePolicy.assertConsistent({
        _ui: { inputType: 'numeric' },
        _valueConstraints: {
          numberType: effectiveNumberType.getValue(),
          defaultValue: this.defaultValue,
          minValue: effectiveMinValue,
          maxValue: effectiveMaxValue,
          decimalPlace: effectiveDecimalPlaces,
        },
      });
    }

    const numericField = ModelDrafts.create(() => NumericFieldImpl.buildEmpty());
    super.buildInternal(numericField);

    mutable(numericField.valueConstraints).numberType = effectiveNumberType;
    mutable(numericField.valueConstraints).minValue = effectiveMinValue;
    mutable(numericField.valueConstraints).maxValue = effectiveMaxValue;
    mutable(numericField.valueConstraints).decimalPlaces = effectiveDecimalPlaces;
    mutable(numericField.valueConstraints).unitOfMeasure = effectiveUnit;
    mutable(numericField.valueConstraints).defaultValue = this.defaultValue;

    if (this.valueConstraintRef !== null) {
      mutable(numericField).valueConstraintRef = this.valueConstraintRef;
      mutable(numericField).valueConstraintResolved = this.boundDefinition !== null;
      mutable(numericField).schema_schemaVersion = SchemaVersion.EXTENDED;
    }

    return ModelCopies.snapshot(numericField);
  }
}
