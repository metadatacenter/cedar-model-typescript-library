import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { BooleanField } from './BooleanField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { BooleanFieldBuilder } from './BooleanFieldBuilder';
import { BooleanFieldImpl } from './BooleanFieldImpl';
import { BooleanPolicy } from '../../../../../policy/BooleanPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import { SchemaVersion } from '../../../types/wrapped-types/SchemaVersion';

export class BooleanFieldBuilderImpl extends TemplateFieldBuilder implements BooleanFieldBuilder {
  private defaultValue: boolean | null = null;
  private valueConstraintRef: ValueConstraintReference | null = null;
  private boundDefinition: ValueConstraint | null = null;

  private constructor() {
    super();
  }

  public static create(): BooleanFieldBuilder {
    return new BooleanFieldBuilderImpl();
  }

  public withDefaultValue(defaultValue: boolean | null): BooleanFieldBuilder {
    BooleanPolicy.assertDefault(defaultValue);
    this.defaultValue = defaultValue ?? null;
    return this;
  }

  public withValueConstraintRef(ref: ValueConstraintReference | null): BooleanFieldBuilder {
    this.valueConstraintRef = ref;
    this.boundDefinition = null;
    return this;
  }

  public withBoundValueConstraint(definition: ValueConstraint): BooleanFieldBuilder {
    if (!definition.isPublished()) {
      throw new Error('Only a published value constraint can be bound to a Boolean field.');
    }
    if (!definition.rules.datatype.isBoolean()) {
      throw new Error(`Cannot bind a ${definition.rules.datatype.getValue()} value constraint to a Boolean field.`);
    }
    this.boundDefinition = definition;
    this.valueConstraintRef = definition.toReference();
    return this;
  }

  public build(): BooleanField {
    const booleanField = ModelDrafts.create(() => BooleanFieldImpl.buildEmpty());
    super.buildInternal(booleanField);
    mutable(booleanField.valueConstraints).defaultValue = this.defaultValue;
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'boolean' }, _valueConstraints: { ...booleanField.valueConstraints } });
    if (this.valueConstraintRef !== null) {
      mutable(booleanField).valueConstraintRef = this.valueConstraintRef;
      mutable(booleanField).valueConstraintResolved = this.boundDefinition !== null;
      mutable(booleanField).schema_schemaVersion = SchemaVersion.EXTENDED;
    }

    return ModelCopies.snapshot(booleanField);
  }
}
