import { ModelCopies, ModelDrafts, mutable } from '../ModelCopies';
import { CedarArtifactId } from '../types/cedar-types/CedarArtifactId';
import { CedarValueConstraintId } from '../types/cedar-types/CedarValueConstraintId';
import { IsoDate } from '../types/wrapped-types/IsoDate';
import { CedarUser } from '../types/cedar-types/CedarUser';
import { PavVersion } from '../types/wrapped-types/PavVersion';
import { BiboStatus } from '../types/wrapped-types/BiboStatus';
import { SchemaVersion, SchemaVersionValues } from '../types/wrapped-types/SchemaVersion';
import { Language } from '../types/wrapped-types/Language';
import { SchemaExtensions } from '../SchemaExtensions';
import { Annotations } from '../annotation/Annotations';
import { NumberType } from '../types/wrapped-types/NumberType';
import { TemporalType } from '../types/wrapped-types/TemporalType';
import { NumericInput, NumericPolicy, NumericValue } from '../../../policy/NumericPolicy';
import { JavaStrings } from '../util/JavaStrings';
import { ControlledTermOntology } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { ValueConstraintDatatype } from './ValueConstraintDatatype';
import { ValueConstraintCodedEntry, ValueConstraintRules } from './ValueConstraintRules';
import { ValueConstraint } from './ValueConstraint';
import { ValueConstraintReference } from './ValueConstraintReference';
import {
  ValueConstraintAtomicCodedEntry,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
} from './ValueConstraintComposition';

/**
 * Fluent builder for immutable standalone `ValueConstraint` artifacts.
 */
export class ValueConstraintBuilder {
  private at_id: CedarArtifactId = CedarArtifactId.NULL;
  private schema_schemaVersion: SchemaVersion = SchemaVersion.EXTENDED;
  private pav_createdOn: IsoDate = IsoDate.NULL;
  private pav_createdBy: CedarUser = CedarUser.NULL;
  private pav_lastUpdatedOn: IsoDate = IsoDate.NULL;
  private oslc_modifiedBy: CedarUser = CedarUser.NULL;
  private pav_version: PavVersion = PavVersion.DEFAULT;
  private bibo_status: BiboStatus = BiboStatus.DRAFT;
  private schema_name: string | null = null;
  private schema_description: string = '';
  private schema_identifier: string | null = null;
  private pav_derivedFrom: CedarArtifactId = CedarArtifactId.NULL;
  private pav_previousVersion: CedarArtifactId = CedarArtifactId.NULL;
  private skos_prefLabel: string | null = null;
  private skos_altLabel: Array<string> | null = null;
  private language: Language = Language.NULL;
  private extensions: SchemaExtensions = ModelDrafts.create(() => new SchemaExtensions());
  private annotations: Annotations | null = null;

  private granularity: string | null = null;
  private timezoneEnabled: boolean | null = null;
  private coarsestGranularity: string | null = null;
  private finestGranularity: string | null = null;
  withGranularity(value: string | null): this {
    this.granularity = value;
    return this;
  }
  withTimezoneEnabled(value: boolean | null): this {
    this.timezoneEnabled = value;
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
  private datatype: ValueConstraintDatatype | null = null;
  private minLength: number | null = null;
  private maxLength: number | null = null;
  private regex: string | null = null;
  private minValue: NumericValue | string | null = null;
  private maxValue: NumericValue | string | null = null;
  private decimalPlaces: number | null = null;
  private unit: string | null = null;
  private values: Array<ValueConstraintCodedEntry> = [];
  private exclude: Array<ValueConstraintCodedEntry> = [];
  private includeInactive: boolean = false;

  private constructor() {}

  public static create(): ValueConstraintBuilder {
    return new ValueConstraintBuilder();
  }

  public withAtId(at_id: CedarValueConstraintId | CedarArtifactId | string | null): this {
    if (at_id === null) {
      this.at_id = CedarArtifactId.NULL;
    } else if (at_id instanceof CedarValueConstraintId) {
      this.at_id = at_id.toArtifactId();
    } else if (at_id instanceof CedarArtifactId) {
      const raw = at_id.getValue();
      this.at_id = raw === null ? CedarArtifactId.NULL : CedarValueConstraintId.forValue(raw, '@id').toArtifactId();
    } else {
      this.at_id = CedarValueConstraintId.forValue(at_id, '@id').toArtifactId();
    }
    return this;
  }

  public withSchemaName(schema_name: string | null): this {
    this.schema_name = schema_name;
    return this;
  }

  public withSchemaDescription(schema_description: string | null): this {
    this.schema_description = schema_description ?? '';
    return this;
  }

  public withSchemaVersion(schemaVersion: SchemaVersion): this {
    this.schema_schemaVersion = schemaVersion;
    return this;
  }

  public withVersion(version: PavVersion | string): this {
    this.pav_version = version instanceof PavVersion ? version : PavVersion.forValue(version);
    return this;
  }

  public withStatus(status: BiboStatus | string): this {
    if (status instanceof BiboStatus) {
      this.bibo_status = status;
    } else {
      const byYaml = BiboStatus.forYamlValue(status);
      this.bibo_status = byYaml !== BiboStatus.NULL ? byYaml : BiboStatus.forJsonStatus(status);
    }
    return this;
  }

  public withCreatedOn(createdOn: IsoDate | string | null): this {
    this.pav_createdOn = createdOn instanceof IsoDate ? createdOn : IsoDate.forValue(createdOn);
    return this;
  }

  public withCreatedBy(createdBy: CedarUser | string | null): this {
    this.pav_createdBy = createdBy instanceof CedarUser ? createdBy : CedarUser.forValue(createdBy);
    return this;
  }

  public withLastUpdatedOn(lastUpdatedOn: IsoDate | string | null): this {
    this.pav_lastUpdatedOn = lastUpdatedOn instanceof IsoDate ? lastUpdatedOn : IsoDate.forValue(lastUpdatedOn);
    return this;
  }

  public withModifiedBy(modifiedBy: CedarUser | string | null): this {
    this.oslc_modifiedBy = modifiedBy instanceof CedarUser ? modifiedBy : CedarUser.forValue(modifiedBy);
    return this;
  }

  public withDerivedFrom(derivedFrom: CedarArtifactId | CedarValueConstraintId | string | null): this {
    if (derivedFrom === null) {
      this.pav_derivedFrom = CedarArtifactId.NULL;
    } else if (derivedFrom instanceof CedarValueConstraintId) {
      this.pav_derivedFrom = derivedFrom.toArtifactId();
    } else if (derivedFrom instanceof CedarArtifactId) {
      this.pav_derivedFrom = derivedFrom;
    } else {
      this.pav_derivedFrom = CedarArtifactId.forValue(derivedFrom);
    }
    return this;
  }

  public withPreviousVersion(previousVersion: CedarArtifactId | CedarValueConstraintId | string | null): this {
    if (previousVersion === null) {
      this.pav_previousVersion = CedarArtifactId.NULL;
    } else if (previousVersion instanceof CedarValueConstraintId) {
      this.pav_previousVersion = previousVersion.toArtifactId();
    } else if (previousVersion instanceof CedarArtifactId) {
      this.pav_previousVersion = previousVersion;
    } else {
      this.pav_previousVersion = CedarArtifactId.forValue(previousVersion);
    }
    return this;
  }

  public withSchemaIdentifier(schema_identifier: string | null): this {
    this.schema_identifier = schema_identifier;
    return this;
  }

  public withPreferredLabel(prefLabel: string | null): this {
    this.skos_prefLabel = prefLabel;
    return this;
  }

  public withAlternateLabels(altLabels: readonly string[] | null): this {
    this.skos_altLabel = altLabels === null ? null : [...altLabels];
    return this;
  }

  public addAlternateLabel(label: string): this {
    if (this.skos_altLabel === null) {
      this.skos_altLabel = [];
    }
    this.skos_altLabel.push(label);
    return this;
  }

  public withLanguage(language: Language | string | null): this {
    this.language = language instanceof Language ? language : Language.forValue(language);
    return this;
  }

  public withExtensions(extensions: SchemaExtensions): this {
    ValueConstraint.assertExtensions(extensions);
    this.extensions = ModelCopies.snapshot(extensions);
    return this;
  }

  public withAnnotations(annotations: Annotations | null): this {
    this.annotations = annotations === null ? null : ModelCopies.snapshot(annotations);
    return this;
  }

  public withDatatype(datatype: ValueConstraintDatatype | NumberType | TemporalType | string): this {
    if (datatype instanceof ValueConstraintDatatype) {
      this.datatype = datatype;
    } else if (datatype instanceof NumberType) {
      this.datatype = ValueConstraintDatatype.fromNumberType(datatype);
    } else if (datatype instanceof TemporalType) {
      this.datatype = ValueConstraintDatatype.fromTemporalType(datatype);
    } else {
      this.datatype = ValueConstraintDatatype.forValue(datatype);
    }
    return this;
  }

  public withMinLength(minLength: number | null): this {
    this.minLength = minLength;
    return this;
  }

  public withMaxLength(maxLength: number | null): this {
    this.maxLength = maxLength;
    return this;
  }

  public withRegex(regex: string | null): this {
    this.regex = regex;
    return this;
  }

  public withMinValue(minValue: NumericInput | null): this {
    this.minValue =
      minValue === null ? null : typeof minValue === 'string' && /^-?P/.test(minValue) ? minValue : NumericPolicy.value(minValue);
    return this;
  }

  public withMaxValue(maxValue: NumericInput | null): this {
    this.maxValue =
      maxValue === null ? null : typeof maxValue === 'string' && /^-?P/.test(maxValue) ? maxValue : NumericPolicy.value(maxValue);
    return this;
  }

  public withDecimalPlaces(decimalPlaces: number | null): this {
    this.decimalPlaces = decimalPlaces;
    return this;
  }

  public withUnit(unit: string | null): this {
    this.unit = unit;
    return this;
  }

  /** Whether an IRI constraint admits inactive (obsolete or retired) terms. Defaults to false. */
  public withIncludeInactive(includeInactive: boolean): this {
    this.includeInactive = includeInactive;
    return this;
  }

  public addOntology(ontology: ControlledTermOntology): this {
    this.values.push(ModelCopies.snapshot(ontology));
    return this;
  }

  public addClass(cls: ControlledTermClass): this {
    this.values.push(ModelCopies.snapshot(cls));
    return this;
  }

  public addBranch(branch: ControlledTermBranch): this {
    this.values.push(ModelCopies.snapshot(branch));
    return this;
  }

  public addValue(entry: ValueConstraintCodedEntry): this {
    this.values.push(ModelCopies.snapshot(entry));
    return this;
  }

  /**
   * Admit every term the exact published revision admits. Accepts a reference, the definition itself,
   * or its `id` and scalar `version`.
   */
  public addReference(target: ValueConstraintReference | ValueConstraint | string, version?: string): this {
    this.values.push(ValueConstraintBuilder.reference(target, version));
    return this;
  }

  /** Admit only the terms every operand admits. An intersection needs at least two atomic operands. */
  public addIntersection(...operands: ValueConstraintAtomicCodedEntry[]): this {
    this.values.push(new ValueConstraintCodedIntersection(operands.map((operand) => ModelCopies.snapshot(operand))));
    return this;
  }

  /** Remove from everything `values` admits the terms `entry` admits. IRI constraints only. */
  public addExclude(entry: ValueConstraintCodedEntry): this {
    this.exclude.push(ModelCopies.snapshot(entry));
    return this;
  }

  /** Remove every term the exact published revision admits. */
  public addExcludeReference(target: ValueConstraintReference | ValueConstraint | string, version?: string): this {
    this.exclude.push(ValueConstraintBuilder.reference(target, version));
    return this;
  }

  /** Replace the field-wide `exclude` list. */
  public withExclude(entries: ReadonlyArray<ValueConstraintCodedEntry>): this {
    this.exclude = entries.map((entry) => ModelCopies.snapshot(entry));
    return this;
  }

  private static reference(target: ValueConstraintReference | ValueConstraint | string, version?: string): ValueConstraintCodedReference {
    if (target instanceof ValueConstraintReference) return ValueConstraintCodedReference.of(target);
    if (target instanceof ValueConstraint) return ValueConstraintCodedReference.of(target.toReference());
    if (version === undefined) throw new Error('A reference requires an exact scalar version.');
    return new ValueConstraintCodedReference(target, version);
  }

  public build(): ValueConstraint {
    if (this.schema_name !== null && this.schema_name !== '' && JavaStrings.isBlank(this.schema_name)) {
      throw new Error(
        `The name ${JSON.stringify(this.schema_name)} is made only of whitespace, so a value constraint cannot be built with it.`,
      );
    }
    if (this.schema_schemaVersion.getValue() !== SchemaVersionValues.EXTENDED) {
      throw new Error(
        `A value constraint requires model version "${SchemaVersionValues.EXTENDED}", got "${String(this.schema_schemaVersion.getValue())}".`,
      );
    }
    if (this.datatype === null) {
      throw new Error('A value constraint requires a datatype.');
    }
    const rules = ModelDrafts.create(
      () =>
        new ValueConstraintRules({
          datatype: this.datatype!,
          granularity: this.granularity,
          timezoneEnabled:
            this.timezoneEnabled ??
            (this.granularity && ['hour', 'minute', 'second', 'decimalSecond'].includes(this.granularity) ? false : null),
          coarsestGranularity: this.coarsestGranularity,
          finestGranularity: this.finestGranularity,
          minLength: this.minLength,
          maxLength: this.maxLength,
          regex: this.regex,
          minValue: this.minValue,
          maxValue: this.maxValue,
          decimalPlaces: this.decimalPlaces,
          unit: this.unit,
          values: this.values,
          exclude: this.exclude,
          includeInactive: this.includeInactive,
        }),
    );

    const artifact = ModelDrafts.create(() => ValueConstraint.buildEmpty());
    const m = mutable(artifact);
    m.at_id = this.at_id;
    m.schema_name = this.schema_name;
    m.schema_description = this.schema_description;
    m.schema_schemaVersion = this.schema_schemaVersion;
    m.pav_createdOn = this.pav_createdOn;
    m.pav_createdBy = this.pav_createdBy;
    m.pav_lastUpdatedOn = this.pav_lastUpdatedOn;
    m.oslc_modifiedBy = this.oslc_modifiedBy;
    m.pav_version = this.pav_version;
    m.bibo_status = this.bibo_status;
    m.pav_derivedFrom = this.pav_derivedFrom;
    m.pav_previousVersion = this.pav_previousVersion;
    m.schema_identifier = this.schema_identifier;
    m.skos_prefLabel = this.skos_prefLabel;
    m.skos_altLabel = this.skos_altLabel;
    m.language = this.language;
    m.extensions = this.extensions;
    m.annotations = this.annotations;
    m.rules = rules;

    return ModelCopies.snapshot(artifact);
  }
}
