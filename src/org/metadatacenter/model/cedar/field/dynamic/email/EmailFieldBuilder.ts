import { EmailField } from './EmailField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';

export interface EmailFieldBuilder extends TemplateFieldBuilder {
  withDefaultValue(defaultValue: string | null): EmailFieldBuilder;

  withMinLength(minLength: number | null): EmailFieldBuilder;

  withMaxLength(maxLength: number | null): EmailFieldBuilder;

  build(): EmailField;
}
