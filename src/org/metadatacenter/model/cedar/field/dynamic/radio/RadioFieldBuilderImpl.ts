import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { RadioOption } from './RadioOption';
import { RadioField } from './RadioField';
import { RadioFieldBuilder } from './RadioFieldBuilder';
import { RadioFieldImpl } from './RadioFieldImpl';

export class RadioFieldBuilderImpl extends TemplateFieldBuilder implements RadioFieldBuilder {
  private defaultValue: string | null = null;

  private literals: Array<RadioOption> = [];

  private constructor() {
    super();
  }

  public static create(): RadioFieldBuilder {
    return new RadioFieldBuilderImpl();
  }

  public addRadioOption(label: string, selectedByDefault?: boolean): RadioFieldBuilder {
    // The caller stating nothing is not the caller stating `false`: only a stated selection is
    // written back, so that an option written both ways stays two entries where a source had two.
    this.literals.push(ModelDrafts.create(() => new RadioOption(label, selectedByDefault ?? false, selectedByDefault !== undefined)));
    return this;
  }

  public withDefaultValue(defaultValue: string | null): RadioFieldBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public build(): RadioField {
    if (this.defaultValue === '') {
      throw new Error('defaultValue must not be empty; omit it when there is no default. (/_valueConstraints/defaultValue)');
    }
    const radioField = ModelDrafts.create(() => RadioFieldImpl.buildEmpty());
    super.buildInternal(radioField);

    mutable(radioField.valueConstraints).defaultValue = this.defaultValue;

    let lastSelectedIndex = -1;
    for (let i = this.literals.length - 1; i >= 0; i--) {
      if (this.literals[i].selectedByDefault) {
        lastSelectedIndex = i;
        break;
      }
    }

    if (lastSelectedIndex !== -1) {
      this.literals.forEach((option, index) => {
        mutable(option).selectedByDefault = index === lastSelectedIndex;
        // The unselected ones are the builder's inference rather than the caller's statement, so
        // they stay unstated and unwritten, as they were before a stated selection was kept.
        mutable(option).statesSelectedByDefault = option.selectedByDefault;
      });
    }

    mutable(radioField.valueConstraints).literals = this.literals;

    return ModelCopies.snapshot(radioField);
  }
}
