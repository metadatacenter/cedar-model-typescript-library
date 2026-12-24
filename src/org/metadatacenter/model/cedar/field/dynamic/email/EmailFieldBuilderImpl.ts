import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { EmailField } from './EmailField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { EmailFieldImpl } from './EmailFieldImpl';
import { EmailFieldBuilder } from './EmailFieldBuilder';

export class EmailFieldBuilderImpl extends TemplateFieldBuilder implements EmailFieldBuilder {
  private defaultValue: string | null = null;
  private minLength: number | null = null;
  private maxLength: number | null = null;

  private constructor() {
    super();
  }

  public static create(): EmailFieldBuilder {
    return new EmailFieldBuilderImpl();
  }

  public withDefaultValue(defaultValue: string | null): EmailFieldBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public withMinLength(minLength: number | null): EmailFieldBuilder {
    this.minLength = minLength;
    return this;
  }

  public withMaxLength(maxLength: number | null): EmailFieldBuilder {
    this.maxLength = maxLength;
    return this;
  }

  public build(): EmailField {
    FieldValuePolicy.assertConsistent({
      _ui: { inputType: 'email' },
      _valueConstraints: { defaultValue: this.defaultValue, minLength: this.minLength, maxLength: this.maxLength },
    });
    const emailField = ModelDrafts.create(() => EmailFieldImpl.buildEmpty());
    super.buildInternal(emailField);

    mutable(emailField.valueConstraints).defaultValue = this.defaultValue;
    mutable(emailField.valueConstraints).minLength = this.minLength;
    mutable(emailField.valueConstraints).maxLength = this.maxLength;

    return ModelCopies.snapshot(emailField);
  }
}
