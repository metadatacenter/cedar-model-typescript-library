import { DurationField } from './DurationField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';

export interface DurationFieldBuilder extends TemplateFieldBuilder {
  withMinValue(value: string | null): DurationFieldBuilder;
  withMaxValue(value: string | null): DurationFieldBuilder;
  withCoarsestGranularity(value: string | null): DurationFieldBuilder;
  withFinestGranularity(value: string | null): DurationFieldBuilder;
  withDefaultValue(defaultValue: string | null): DurationFieldBuilder;

  withValueConstraintRef(ref: ValueConstraintReference | null): DurationFieldBuilder;

  withBoundValueConstraint(definition: ValueConstraint): DurationFieldBuilder;

  build(): DurationField;
}
