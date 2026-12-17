import { BooleanField } from './BooleanField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';

export interface BooleanFieldBuilder extends TemplateFieldBuilder {
  /** Null states no default. True and false are the Designer's Yes and No defaults. */
  withDefaultValue(defaultValue: boolean | null): BooleanFieldBuilder;

  withValueConstraintRef(ref: ValueConstraintReference | null): BooleanFieldBuilder;

  withBoundValueConstraint(definition: ValueConstraint): BooleanFieldBuilder;

  build(): BooleanField;
}
