import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { EmailField } from './EmailField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { EmailFieldImpl } from './EmailFieldImpl';
import { EmailFieldBuilder } from './EmailFieldBuilder';

export class EmailFieldBuilderImpl extends TemplateFieldBuilder implements EmailFieldBuilder {
  private defaultValue: string | null = null;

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

  public build(): EmailField {
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'email' }, _valueConstraints: { defaultValue: this.defaultValue } });
    const emailField = ModelDrafts.create(() => EmailFieldImpl.buildEmpty());
    super.buildInternal(emailField);

    mutable(emailField.valueConstraints).defaultValue = this.defaultValue;

    return ModelCopies.snapshot(emailField);
  }
}
