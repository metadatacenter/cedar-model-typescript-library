import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { TextField } from './TextField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { TextFieldBuilder } from './TextFieldBuilder';
import { TextFieldImpl } from './TextFieldImpl';

export class TextFieldBuilderImpl extends TemplateFieldBuilder implements TextFieldBuilder {
  private defaultValue: string | null = null;
  private minLength: number | null = null;
  private maxLength: number | null = null;
  private regex: string | null = null;

  private constructor() {
    super();
  }

  public static create(): TextFieldBuilder {
    return new TextFieldBuilderImpl();
  }

  public withDefaultValue(defaultValue: string | null): TextFieldBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public withMinLength(minLength: number | null): TextFieldBuilder {
    this.minLength = minLength;
    return this;
  }

  public withMaxLength(maxLength: number | null): TextFieldBuilder {
    this.maxLength = maxLength;
    return this;
  }

  public withRegex(regex: string | null): TextFieldBuilder {
    this.regex = regex;
    return this;
  }

  public build(): TextField {
    FieldValuePolicy.assertConsistent({
      _ui: { inputType: 'textfield' },
      _valueConstraints: { defaultValue: this.defaultValue, minLength: this.minLength, maxLength: this.maxLength, regex: this.regex },
    });
    const textField = ModelDrafts.create(() => TextFieldImpl.buildEmpty());
    super.buildInternal(textField);

    mutable(textField.valueConstraints).defaultValue = this.defaultValue;
    mutable(textField.valueConstraints).minLength = this.minLength;
    mutable(textField.valueConstraints).maxLength = this.maxLength;
    mutable(textField.valueConstraints).regex = this.regex;

    return ModelCopies.snapshot(textField);
  }
}
