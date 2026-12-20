import { finishModel, ModelCopies, ModelDrafts, mutable } from '../ModelCopies';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { AbstractArtifact } from '../AbstractArtifact';
import { CedarArtifactType } from '../types/cedar-types/CedarArtifactType';
import { CedarArtifactId } from '../types/cedar-types/CedarArtifactId';
import { CedarValueConstraintId } from '../types/cedar-types/CedarValueConstraintId';
import { SchemaVersion } from '../types/wrapped-types/SchemaVersion';
import { PavVersion } from '../types/wrapped-types/PavVersion';
import { BiboStatus } from '../types/wrapped-types/BiboStatus';
import { NullableString } from '../types/basic-types/NullableString';
import { Language } from '../types/wrapped-types/Language';
import { SchemaExtensions } from '../SchemaExtensions';
import { Annotations } from '../annotation/Annotations';
import { AnnotationAtId } from '../annotation/AnnotationAtId';
import { AnnotationAtValue } from '../annotation/AnnotationAtValue';
import { ValueConstraintRules } from './ValueConstraintRules';
import { ValueConstraintDatatype } from './ValueConstraintDatatype';
import { ValueConstraintReference } from './ValueConstraintReference';

function annotationsEqual(left: Annotations | null, right: Annotations | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  if (left.getSize() !== right.getSize()) return false;
  for (const name of left.getAnnotationNames()) {
    const l = left.get(name);
    const r = right.get(name);
    if (!l || !r) return false;
    if (l instanceof AnnotationAtId && r instanceof AnnotationAtId) {
      if (l.getAtId() !== r.getAtId()) return false;
    } else if (l instanceof AnnotationAtValue && r instanceof AnnotationAtValue) {
      if (l.getAtValue() !== r.getAtValue()) return false;
    } else {
      return false;
    }
  }
  return true;
}

function stringArraysEqual(left: ReadonlyArray<string> | null, right: ReadonlyArray<string> | null): boolean {
  const l = left ?? [];
  const r = right ?? [];
  if (l.length !== r.length) return false;
  return l.every((value, index) => value === r[index]);
}

/**
 * First-class standalone CEDAR value constraint artifact (`type: value-constraint`).
 *
 * Carries its own CEDAR identity, lifecycle (`bibo:status`, `pav:version`), provenance, and
 * authored `_valueConstraints` rules (with `datatype`). Never carries field-local properties
 * (`_ui`, `defaultValue`, `requiredValue`, `recommendedValue`, `multipleChoice`, `properties`,
 * or instance boilerplate).
 */
export class ValueConstraint extends AbstractArtifact {
  public readonly schema_schemaVersion: SchemaVersion = SchemaVersion.EXTENDED;
  public readonly pav_version: PavVersion = PavVersion.NULL;
  public readonly bibo_status: BiboStatus = BiboStatus.NULL;
  public readonly pav_previousVersion: CedarArtifactId = CedarArtifactId.NULL;
  public readonly schema_identifier: NullableString = null;
  public readonly skos_prefLabel: NullableString = null;
  public readonly skos_altLabel: ReadonlyArray<string> | null = null;
  public readonly language: Language = Language.NULL;
  public readonly extensions: SchemaExtensions = ModelDrafts.create(() => new SchemaExtensions());
  public readonly rules: ValueConstraintRules = ModelDrafts.create(
    () => new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING }),
  );

  private constructor() {
    super();
    mutable(this).cedarArtifactType = CedarArtifactType.VALUE_CONSTRAINT;
    if (new.target === ValueConstraint) return finishModel(this);
  }

  /** Internal empty draft factory for builders and readers. */
  public static buildEmpty(): ValueConstraint {
    return finishModel(ModelDrafts.create(() => new ValueConstraint()));
  }

  /** Standalone definitions allow extra namespaces, but their top-level property vocabulary is closed. */
  public static assertExtensions(extensions: SchemaExtensions): void {
    if (Object.keys(extensions.properties).length)
      throw new Error('A standalone definition permits context prefixes but no extension properties.');
    for (const [name, iri] of Object.entries(extensions.prefixes)) IdentifierPolicy.assertIdentifier(iri, name);
  }

  /** Typed value-constraint identity when `@id` is present, or `CedarValueConstraintId.NULL`. */
  public get valueConstraintId(): CedarValueConstraintId {
    return CedarValueConstraintId.forValue(this.at_id.getValue());
  }

  /** Whether this revision is published and eligible for exact field bindings. */
  public isPublished(): boolean {
    return this.bibo_status === BiboStatus.PUBLISHED;
  }

  /** Build a `ValueConstraintReference` pointing to this exact revision. */
  public toReference(): ValueConstraintReference {
    const id = this.at_id.getValue();
    const version = this.pav_version.getValue();
    if (id === null || version === null) {
      throw new Error('A value constraint must have both an id and a version to produce a reference.');
    }
    return ValueConstraintReference.of(id, version);
  }

  /** Deep immutable clone of this value constraint. */
  public clone(): ValueConstraint {
    return ModelCopies.snapshot(ModelDrafts.copyOf(this));
  }

  /** Structural value equality across metadata and rules. */
  public equals(other: unknown): boolean {
    if (!(other instanceof ValueConstraint)) return false;
    return (
      this.at_id.getValue() === other.at_id.getValue() &&
      this.cedarArtifactType === other.cedarArtifactType &&
      this.schema_name === other.schema_name &&
      this.schema_description === other.schema_description &&
      this.schema_schemaVersion.getValue() === other.schema_schemaVersion.getValue() &&
      this.pav_version.getValue() === other.pav_version.getValue() &&
      this.bibo_status === other.bibo_status &&
      this.pav_createdOn.getValue() === other.pav_createdOn.getValue() &&
      this.pav_createdBy.getValue() === other.pav_createdBy.getValue() &&
      this.pav_lastUpdatedOn.getValue() === other.pav_lastUpdatedOn.getValue() &&
      this.oslc_modifiedBy.getValue() === other.oslc_modifiedBy.getValue() &&
      this.pav_derivedFrom.getValue() === other.pav_derivedFrom.getValue() &&
      this.pav_previousVersion.getValue() === other.pav_previousVersion.getValue() &&
      this.schema_identifier === other.schema_identifier &&
      this.skos_prefLabel === other.skos_prefLabel &&
      stringArraysEqual(this.skos_altLabel, other.skos_altLabel) &&
      this.language.getValue() === other.language.getValue() &&
      annotationsEqual(this.annotations, other.annotations) &&
      JSON.stringify(this.extensions.prefixes) === JSON.stringify(other.extensions.prefixes) &&
      this.rules.equals(other.rules)
    );
  }
}
