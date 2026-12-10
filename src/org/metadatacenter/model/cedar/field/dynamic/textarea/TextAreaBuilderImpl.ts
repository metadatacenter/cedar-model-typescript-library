import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { TextArea } from './TextArea';
import { TextAreaImpl } from './TextAreaImpl';
import { TextAreaBuilder } from './TextAreaBuilder';

export class TextAreaBuilderImpl extends TemplateFieldBuilder implements TextAreaBuilder {
  private defaultValue: string | null = null;
  private minLength: number | null = null;
  private maxLength: number | null = null;

  private constructor() {
    super();
  }

  public static create(): TextAreaBuilder {
    return new TextAreaBuilderImpl();
  }

  public withDefaultValue(defaultValue: string | null): TextAreaBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public withMinLength(minLength: number | null): TextAreaBuilder {
    this.minLength = minLength;
    return this;
  }

  public withMaxLength(maxLength: number | null): TextAreaBuilder {
    this.maxLength = maxLength;
    return this;
  }

  public build(): TextArea {
    FieldValuePolicy.assertConsistent({
      _ui: { inputType: 'textarea' },
      _valueConstraints: { defaultValue: this.defaultValue, minLength: this.minLength, maxLength: this.maxLength },
    });
    const textArea = ModelDrafts.create(() => TextAreaImpl.buildEmpty());
    super.buildInternal(textArea);

    mutable(textArea.valueConstraints).defaultValue = this.defaultValue;
    mutable(textArea.valueConstraints).minLength = this.minLength;
    mutable(textArea.valueConstraints).maxLength = this.maxLength;

    return ModelCopies.snapshot(textArea);
  }
}
