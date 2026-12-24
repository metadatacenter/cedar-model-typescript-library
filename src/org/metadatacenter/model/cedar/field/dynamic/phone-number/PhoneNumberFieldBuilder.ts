import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { PhoneNumberField } from './PhoneNumberField';

export interface PhoneNumberFieldBuilder extends TemplateFieldBuilder {
  withDefaultValue(defaultValue: string | null): PhoneNumberFieldBuilder;

  withMinLength(minLength: number | null): PhoneNumberFieldBuilder;

  withMaxLength(maxLength: number | null): PhoneNumberFieldBuilder;

  build(): PhoneNumberField;
}
