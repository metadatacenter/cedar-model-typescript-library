import { TemporalDefaultPolicy } from '../../../../../policy/TemporalDefaultPolicy';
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
  private migrated = false;
  private zoneExplicit = false;
  withConstraintRules(enabled = true): this {
    this.migrated = enabled;
    return this;
  }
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

  public withTimezoneEnabled(timezoneEnabled: boolean | null): TemporalFieldBuilder {
    this.zoneExplicit = timezoneEnabled !== null;
    this.timezoneEnabled = timezoneEnabled ?? false;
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

    if (this.valueConstraintRef && this.temporalGranularity === TemporalGranularity.NULL && this.zoneExplicit)
      throw new Error('A local zone requires legacy granularity.');
    const shared = this.boundDefinition?.rules.granularity != null;
    if (
      (this.valueConstraintRef && this.migrated) ||
      (shared && (this.zoneExplicit || this.temporalGranularity !== TemporalGranularity.NULL))
    )
      throw new Error('Cannot override referenced temporal rules.');
    const precision = shared ? TemporalGranularity.forGranularity(this.boundDefinition!.rules.granularity) : this.temporalGranularity;
    const zone = shared ? this.boundDefinition!.rules.timezoneEnabled : this.timezoneEnabled;
    const migrated = shared || this.migrated;
    if (
      this.boundDefinition &&
      !shared &&
      !TemporalDefaultPolicy.isCompatibleGranularity(effectiveTemporalType.getValue(), precision.getValue())
    )
      throw new Error('The existing granularity is incompatible with the new datatype.');
    if (migrated)
      TemporalDefaultPolicy.assertRules(
        effectiveTemporalType.getValue() ?? '',
        precision.getValue(),
        shared || this.zoneExplicit || TemporalGranularity.hasTime(precision) ? zone : null,
      );
    if (this.valueConstraintRef === null || this.boundDefinition !== null) {
      if (!migrated) TemporalDefaultValueValidator.assertValid(effectiveTemporalType, precision, this.defaultValue);
      FieldValuePolicy.assertConsistent({
        _ui: {
          inputType: 'temporal',
          ...(!migrated ? { timezoneEnabled: zone ?? undefined, temporalGranularity: precision.getValue() } : {}),
        },
        _valueConstraints: {
          temporalType: effectiveTemporalType.getValue(),
          defaultValue: this.defaultValue,
          ...(migrated
            ? { temporalGranularity: precision.getValue(), timezoneEnabled: TemporalGranularity.hasTime(precision) ? zone : null }
            : {}),
        },
      });
    }
    const temporalField = ModelDrafts.create(() => TemporalFieldImpl.buildEmpty());
    super.buildInternal(temporalField);

    if (migrated) {
      mutable(temporalField.valueConstraints).temporalGranularity = precision;
      mutable(temporalField.valueConstraints).timezoneEnabled = TemporalGranularity.hasTime(precision) ? zone : null;
    } else {
      temporalField.timezoneEnabled = this.timezoneEnabled;
      temporalField.temporalGranularity = precision;
    }
    temporalField.inputTimeFormat = this.inputTimeFormat;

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
