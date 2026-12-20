import { durationKeys } from '../../../../../policy/DurationPolicy';
import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { DurationField } from './DurationField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { DurationFieldBuilder } from './DurationFieldBuilder';
import { DurationFieldImpl } from './DurationFieldImpl';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import { SchemaVersion } from '../../../types/wrapped-types/SchemaVersion';

export class DurationFieldBuilderImpl extends TemplateFieldBuilder implements DurationFieldBuilder {
  private minValue: string | null = null;
  private maxValue: string | null = null;
  private coarsestGranularity: string | null = null;
  private finestGranularity: string | null = null;
  private defaultValue: string | null = null;
  private valueConstraintRef: ValueConstraintReference | null = null;
  private boundDefinition: ValueConstraint | null = null;

  private constructor() {
    super();
  }

  public static create(): DurationFieldBuilder {
    return new DurationFieldBuilderImpl();
  }

  withMinValue(value: string | null): this {
    this.minValue = value;
    return this;
  }
  withMaxValue(value: string | null): this {
    this.maxValue = value;
    return this;
  }
  withCoarsestGranularity(value: string | null): this {
    this.coarsestGranularity = value;
    return this;
  }
  withFinestGranularity(value: string | null): this {
    this.finestGranularity = value;
    return this;
  }
  public withDefaultValue(defaultValue: string | null): DurationFieldBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public withValueConstraintRef(ref: ValueConstraintReference | null): DurationFieldBuilder {
    this.valueConstraintRef = ref;
    this.boundDefinition = null;
    return this;
  }

  public withBoundValueConstraint(definition: ValueConstraint): DurationFieldBuilder {
    if (!definition.isPublished()) {
      throw new Error('Only a published value constraint can be bound to a duration field.');
    }
    if (!definition.rules.datatype.isDuration()) {
      throw new Error(`Cannot bind a ${definition.rules.datatype.getValue()} value constraint to a duration field.`);
    }
    this.boundDefinition = definition;
    this.valueConstraintRef = definition.toReference();
    return this;
  }

  public build(): DurationField {
    if (this.valueConstraintRef && durationKeys.some((k) => this[k] != null))
      throw new Error('Cannot combine inline duration rules and a reference.');
    const durationField = ModelDrafts.create(() => DurationFieldImpl.buildEmpty());
    super.buildInternal(durationField);
    const rules = this.boundDefinition?.rules.durationRules();
    for (const k of durationKeys) mutable(durationField.valueConstraints)[k] = rules ? (rules[k] ?? null) : this[k];
    mutable(durationField.valueConstraints).defaultValue = this.defaultValue;
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'duration' }, _valueConstraints: { ...durationField.valueConstraints } });
    if (this.valueConstraintRef !== null) {
      mutable(durationField).valueConstraintRef = this.valueConstraintRef;
      mutable(durationField).valueConstraintResolved = this.boundDefinition !== null;
      mutable(durationField).schema_schemaVersion = SchemaVersion.EXTENDED;
    }

    return ModelCopies.snapshot(durationField);
  }
}
