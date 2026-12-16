import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { TemporalField } from './TemporalField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';
import { TemporalFieldBuilder } from './TemporalFieldBuilder';
import { TemporalFieldImpl } from './TemporalFieldImpl';
import { TemporalDefaultValueValidator } from './TemporalDefaultValueValidator';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import { SchemaVersion } from '../../../types/wrapped-types/SchemaVersion';

export class TemporalFieldBuilderImpl extends TemplateFieldBuilder implements TemporalFieldBuilder {
  private timezoneEnabled: boolean = false;
  private inputTimeFormat: TimeFormat = TimeFormat.NULL;
  private temporalGranularity: TemporalGranularity = TemporalGranularity.NULL;
  private temporalType: TemporalType = TemporalType.DATETIME;
  private temporalTypeExplicit: boolean = false;
  private defaultValue: string | null = null;
  private valueConstraintRef: ValueConstraintReference | null = null;
  private boundDefinition: ValueConstraint | null = null;

  private constructor() {
    super();
  }

  public static create(): TemporalFieldBuilder {
    return new TemporalFieldBuilderImpl();
  }

  public withTimezoneEnabled(timezoneEnabled: boolean): TemporalFieldBuilder {
    this.timezoneEnabled = timezoneEnabled;
    return this;
  }

  public withInputTimeFormat(inputTimeFormat: TimeFormat): TemporalFieldBuilder {
    this.inputTimeFormat = inputTimeFormat;
    return this;
  }

  public withTemporalGranularity(temporalGranularity: TemporalGranularity): TemporalFieldBuilder {
    this.temporalGranularity = temporalGranularity;
    return this;
  }

  public withTemporalType(temporalType: TemporalType): TemporalFieldBuilder {
    this.temporalType = temporalType;
    this.temporalTypeExplicit = true;
    return this;
  }

  public withDefaultValue(defaultValue: string | null): TemporalFieldBuilder {
    this.defaultValue = defaultValue;
    return this;
  }

  public withValueConstraintRef(ref: ValueConstraintReference | null): TemporalFieldBuilder {
    this.valueConstraintRef = ref;
    this.boundDefinition = null;
    return this;
  }

  public withBoundValueConstraint(definition: ValueConstraint): TemporalFieldBuilder {
    if (!definition.isPublished()) {
      throw new Error('Only a published value constraint can be bound to a temporal field.');
    }
    if (!definition.rules.datatype.isTemporal()) {
      throw new Error(`Cannot bind a ${definition.rules.datatype.getValue()} value constraint to a temporal field.`);
    }
    this.boundDefinition = definition;
    this.valueConstraintRef = definition.toReference();
    return this;
  }

  public build(): TemporalField {
    if (this.valueConstraintRef !== null && this.temporalTypeExplicit) {
      throw new Error('Cannot combine an inline temporal datatype with a value constraint reference.');
    }

    const effectiveTemporalType = this.boundDefinition
      ? (this.boundDefinition.rules.datatype.toTemporalType() ?? this.temporalType)
      : this.temporalType;

    if (this.valueConstraintRef === null || this.boundDefinition !== null) {
      TemporalDefaultValueValidator.assertValid(effectiveTemporalType, this.temporalGranularity, this.defaultValue);
      FieldValuePolicy.assertConsistent({
        _ui: { inputType: 'temporal', timezoneEnabled: this.timezoneEnabled, temporalGranularity: this.temporalGranularity.getValue() },
        _valueConstraints: { temporalType: effectiveTemporalType.getValue(), defaultValue: this.defaultValue },
      });
    }
    const temporalField = ModelDrafts.create(() => TemporalFieldImpl.buildEmpty());
    super.buildInternal(temporalField);

    temporalField.timezoneEnabled = this.timezoneEnabled;
    temporalField.inputTimeFormat = this.inputTimeFormat;
    temporalField.temporalGranularity = this.temporalGranularity;
    mutable(temporalField.valueConstraints).temporalType = effectiveTemporalType;
    mutable(temporalField.valueConstraints).defaultValue = this.defaultValue;

    if (this.valueConstraintRef !== null) {
      mutable(temporalField).valueConstraintRef = this.valueConstraintRef;
      mutable(temporalField).valueConstraintResolved = this.boundDefinition !== null;
      mutable(temporalField).schema_schemaVersion = SchemaVersion.EXTENDED;
    }

    return ModelCopies.snapshot(temporalField);
  }
}
