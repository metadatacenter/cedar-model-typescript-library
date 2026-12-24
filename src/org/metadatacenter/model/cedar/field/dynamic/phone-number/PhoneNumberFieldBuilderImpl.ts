import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { PhoneNumberField } from './PhoneNumberField';
import { PhoneNumberFieldBuilder } from './PhoneNumberFieldBuilder';
import { PhoneNumberFieldImpl } from './PhoneNumberFieldImpl';

export class PhoneNumberFieldBuilderImpl extends TemplateFieldBuilder implements PhoneNumberFieldBuilder {
  private defaultValue: string | null = null;
  private minLength: number | null = null;
  private maxLength: number | null = null;

  private constructor() {
    super();
  }

  public static create(): PhoneNumberFieldBuilder {
    return new PhoneNumberFieldBuilderImpl();
  }

  public withDefaultValue(defaultValue: string | null): PhoneNumberFieldBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public withMinLength(minLength: number | null): PhoneNumberFieldBuilder {
    this.minLength = minLength;
    return this;
  }

  public withMaxLength(maxLength: number | null): PhoneNumberFieldBuilder {
    this.maxLength = maxLength;
    return this;
  }

  public build(): PhoneNumberField {
    FieldValuePolicy.assertConsistent({
      _ui: { inputType: 'phone-number' },
      _valueConstraints: { defaultValue: this.defaultValue, minLength: this.minLength, maxLength: this.maxLength },
    });
    const phoneNumberField = ModelDrafts.create(() => PhoneNumberFieldImpl.buildEmpty());
    super.buildInternal(phoneNumberField);

    mutable(phoneNumberField.valueConstraints).defaultValue = this.defaultValue;
    mutable(phoneNumberField.valueConstraints).minLength = this.minLength;
    mutable(phoneNumberField.valueConstraints).maxLength = this.maxLength;

    return ModelCopies.snapshot(phoneNumberField);
  }
}
