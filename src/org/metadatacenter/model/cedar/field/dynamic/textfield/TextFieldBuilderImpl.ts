import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { TextField } from './TextField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { TextFieldBuilder } from './TextFieldBuilder';
import { TextFieldImpl } from './TextFieldImpl';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import { SchemaVersion } from '../../../types/wrapped-types/SchemaVersion';

export class TextFieldBuilderImpl extends TemplateFieldBuilder implements TextFieldBuilder {
  private defaultValue: string | null = null;
  private minLength: number | null = null;
  private maxLength: number | null = null;
  private regex: string | null = null;
  private valueConstraintRef: ValueConstraintReference | null = null;
  private boundDefinition: ValueConstraint | null = null;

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

  public withValueConstraintRef(ref: ValueConstraintReference | null): TextFieldBuilder {
    this.valueConstraintRef = ref;
    this.boundDefinition = null;
    return this;
  }

  public withBoundValueConstraint(definition: ValueConstraint): TextFieldBuilder {
    if (!definition.isPublished()) {
      throw new Error('Only a published value constraint can be bound to a text field.');
    }
    if (!definition.rules.datatype.isText()) {
      throw new Error(`Cannot bind a ${definition.rules.datatype.getValue()} value constraint to a text field.`);
    }
    this.boundDefinition = definition;
    this.valueConstraintRef = definition.toReference();
    return this;
  }

  public build(): TextField {
    const hasInlineRules = this.minLength !== null || this.maxLength !== null || this.regex !== null;
    if (this.valueConstraintRef !== null && hasInlineRules) {
      throw new Error('Cannot combine inline text rules with a value constraint reference.');
    }

    const effectiveMinLength = this.boundDefinition ? this.boundDefinition.rules.minLength : this.minLength;
    const effectiveMaxLength = this.boundDefinition ? this.boundDefinition.rules.maxLength : this.maxLength;
    const effectiveRegex = this.boundDefinition ? this.boundDefinition.rules.regex : this.regex;

    if (this.valueConstraintRef === null || this.boundDefinition !== null) {
      FieldValuePolicy.assertConsistent({
        _ui: { inputType: 'textfield' },
        _valueConstraints: {
          defaultValue: this.defaultValue,
          minLength: effectiveMinLength,
          maxLength: effectiveMaxLength,
          regex: effectiveRegex,
        },
      });
    }

    const textField = ModelDrafts.create(() => TextFieldImpl.buildEmpty());
    super.buildInternal(textField);

    mutable(textField.valueConstraints).defaultValue = this.defaultValue;
    mutable(textField.valueConstraints).minLength = effectiveMinLength;
    mutable(textField.valueConstraints).maxLength = effectiveMaxLength;
    mutable(textField.valueConstraints).regex = effectiveRegex;

    if (this.valueConstraintRef !== null) {
      mutable(textField).valueConstraintRef = this.valueConstraintRef;
      mutable(textField).valueConstraintResolved = this.boundDefinition !== null;
      mutable(textField).schema_schemaVersion = SchemaVersion.EXTENDED;
    }

    return ModelCopies.snapshot(textField);
  }
}
