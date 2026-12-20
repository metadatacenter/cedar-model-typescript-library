import { TextField } from './TextField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';

export interface TextFieldBuilder extends TemplateFieldBuilder {
  withDefaultValue(defaultValue: string | null): TextFieldBuilder;

  withMinLength(minLength: number | null): TextFieldBuilder;

  withMaxLength(maxLength: number | null): TextFieldBuilder;

  withRegex(regex: string | null): TextFieldBuilder;

  withValueConstraintRef(ref: ValueConstraintReference | null): TextFieldBuilder;

  withBoundValueConstraint(definition: ValueConstraint): TextFieldBuilder;

  build(): TextField;
}
