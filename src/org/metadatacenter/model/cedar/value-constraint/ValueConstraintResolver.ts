import { DurationFieldImpl } from '../field/dynamic/duration/DurationFieldImpl';
import { BooleanFieldImpl } from '../field/dynamic/boolean/BooleanFieldImpl';
import { durationKeys } from '../../../policy/DurationPolicy';
import { TemporalGranularity } from '../types/wrapped-types/TemporalGranularity';
import { ModelCopies, ModelDrafts, mutable } from '../ModelCopies';
import { Template } from '../template/Template';
import { TemplateElement } from '../element/TemplateElement';
import { AbstractContainerArtifact } from '../AbstractContainerArtifact';
import { TemplateField } from '../field/TemplateField';
import { TextFieldImpl } from '../field/dynamic/textfield/TextFieldImpl';
import { ValueConstraintsTextField } from '../field/dynamic/textfield/ValueConstraintsTextField';
import { NumericFieldImpl } from '../field/dynamic/numeric/NumericFieldImpl';
import { ValueConstraintsNumericField } from '../field/dynamic/numeric/ValueConstraintsNumericField';
import { NumericDefaultValueValidator } from '../field/dynamic/numeric/NumericDefaultValueValidator';
import { ControlledTermFieldImpl } from '../field/dynamic/controlled-term/ControlledTermFieldImpl';
import { ValueConstraintsControlledTermField } from '../field/dynamic/controlled-term/ValueConstraintsControlledTermField';
import { TemporalFieldImpl } from '../field/dynamic/temporal/TemporalFieldImpl';
import { ValueConstraintsTemporalField } from '../field/dynamic/temporal/ValueConstraintsTemporalField';
import { TemporalDefaultValueValidator } from '../field/dynamic/temporal/TemporalDefaultValueValidator';
import { NumberType } from '../types/wrapped-types/NumberType';
import { SchemaVersion } from '../types/wrapped-types/SchemaVersion';
import { TemporalDefaultPolicy } from '../../../policy/TemporalDefaultPolicy';
import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import { ValueConstraint } from './ValueConstraint';
import { ValueConstraintReference } from './ValueConstraintReference';
import { codedEntryEquals, numericValueEquals, ValueConstraintCodedEntry } from './ValueConstraintRules';

export type ValueConstraintResolutionReason =
  | 'UNKNOWN_REFERENCE'
  | 'NOT_PUBLISHED'
  | 'ID_MISMATCH'
  | 'VERSION_MISMATCH'
  | 'INCOMPATIBLE_DATATYPE'
  | 'UNSUPPORTED_FIELD_TYPE'
  | 'DEPENDENCY_LIMIT_EXCEEDED'
  | 'DEPTH_LIMIT_EXCEEDED'
  | 'INVALID_DEFAULT';

export class ValueConstraintResolutionError extends Error {
  public readonly reason: ValueConstraintResolutionReason;
  public readonly path: string;

  public constructor(reason: ValueConstraintResolutionReason, path: string, message: string) {
    super(message);
    this.name = 'ValueConstraintResolutionError';
    this.reason = reason;
    this.path = path;
  }
}

export class ValueConstraintVerificationError extends Error {
  public readonly path: string;

  public constructor(path: string, message: string) {
    super(message);
    this.name = 'ValueConstraintVerificationError';
    this.path = path;
  }
}

export class ValueConstraintUpdateError extends Error {
  public readonly path: string;

  public constructor(path: string, message: string) {
    super(message);
    this.name = 'ValueConstraintUpdateError';
    this.path = path;
  }
}

/**
 * Synchronous, offline lookup interface for exact `(id, version)` value constraint revisions.
 * Implementations never perform implicit network I/O.
 */
export interface ValueConstraintRegistry {
  get(id: string, version: string): ValueConstraint | undefined;
}

export interface ValueConstraintResolutionOptions {
  /** Maximum distinct `(id, version)` dependencies allowed in a single resolution call. Default: 256. */
  maxDependencies?: number;
  /** Maximum container nesting depth. Default: 32. */
  maxDepth?: number;
}

export const DEFAULT_MAX_DEPENDENCIES = 256;
const DEFAULT_MAX_DEPTH = 32;

/**
 * In-memory `ValueConstraintRegistry` backed by an exact `(id, version)` map.
 */
export class MapValueConstraintRegistry implements ValueConstraintRegistry {
  private readonly entries: Map<string, ValueConstraint> = new Map();

  public constructor(definitions: Iterable<ValueConstraint> = []) {
    for (const def of definitions) {
      this.register(def);
    }
  }

  public register(definition: ValueConstraint): this {
    const id = definition.at_id.getValue();
    const version = definition.pav_version.getValue();
    if (id === null || version === null) {
      throw new Error('Cannot register a value constraint without both id and version.');
    }
    const key = `${id}@${version}`;
    const existing = this.entries.get(key);
    if (existing !== undefined && !existing.equals(definition)) {
      throw new Error(`Conflicting value constraint already registered for ${key}.`);
    }
    this.entries.set(key, ModelCopies.snapshot(definition));
    return this;
  }

  public get(id: string, version: string): ValueConstraint | undefined {
    return this.entries.get(`${id}@${version}`);
  }

  public get size(): number {
    return this.entries.size;
  }
}

function codedArrayEquals(left: ReadonlyArray<ValueConstraintCodedEntry>, right: ReadonlyArray<ValueConstraintCodedEntry>): boolean {
  if (left.length !== right.length) return false;
  return left.every((entry, idx) => codedEntryEquals(entry, right[idx]));
}

interface ResolutionContext {
  readonly registry: ValueConstraintRegistry;
  readonly cache: Map<string, ValueConstraint>;
  readonly maxDependencies: number;
  readonly maxDepth: number;
}

/**
 * Exact offline resolution, authoritative rule projection, snapshot verification, and
 * silent-detachment update guards for bound template fields and enclosing schemas.
 */
export class ValueConstraintResolver {
  public static registryFrom(definitions: Iterable<ValueConstraint>): MapValueConstraintRegistry {
    return new MapValueConstraintRegistry(definitions);
  }

  /** Collect deduplicated exact references used anywhere in a field, element, or template. */
  public static collectReferences(artifact: Template | TemplateElement | TemplateField): ValueConstraintReference[] {
    const seen = new Map<string, ValueConstraintReference>();
    const visit = (node: Template | TemplateElement | TemplateField): void => {
      if (node instanceof TemplateField) {
        if (node.valueConstraintRef !== null) {
          seen.set(node.valueConstraintRef.key(), node.valueConstraintRef);
        }
        return;
      }
      for (const name of node.getChildrenInfo().getChildrenNames()) {
        const child = node.getChild(name);
        if (child !== null) {
          visit(child);
        }
      }
    };
    visit(artifact);
    return [...seen.values()];
  }

  /** Explicitly replace a pin, retaining local defaults and rechecking them against the new revision. */
  static rebindField<T extends TemplateField>(field: T, definition: ValueConstraint): T {
    if (field.valueConstraintRef?.equals(definition.toReference()) && !field.isUnresolvedValueConstraint()) {
      this.verifyFieldProjection(field, this.registryFrom([definition]));
      return field;
    }
    // Check inherited precision only on an explicit revision change. Existing datatype-only
    // bindings keep their original field-local presentation when they are read.
    if (
      field instanceof TemporalFieldImpl &&
      field.valueConstraintRef !== null &&
      definition.rules.datatype.isTemporal() &&
      definition.rules.granularity === null &&
      !TemporalDefaultPolicy.isCompatibleGranularity(definition.rules.datatype.getValue(), field.temporalGranularity.getValue())
    )
      throw new ValueConstraintResolutionError(
        'INCOMPATIBLE_DATATYPE',
        '/granularity',
        'The existing granularity is incompatible with the new datatype.',
      );
    const detached = ModelCopies.withChanges(field, { valueConstraintRef: null, valueConstraintResolved: false } as never);
    return this.projectToField(detached, definition);
  }

  /** Resolve a single field against `registry`, returning a new immutable field with projected rules. */
  public static resolveField<T extends TemplateField>(
    field: T,
    registry: ValueConstraintRegistry,
    options: ValueConstraintResolutionOptions = {},
  ): T {
    if (field.valueConstraintRef === null) {
      return field;
    }
    const ctx = this.createContext(registry, options);
    const definition = this.lookupExact(field.valueConstraintRef, ctx, '/_valueConstraintRef');
    return this.projectToField(field, definition, '');
  }

  /** Recursively resolve all bound fields inside a `TemplateElement`, deduplicating lookups. */
  public static resolveTemplateElement(
    element: TemplateElement,
    registry: ValueConstraintRegistry,
    options: ValueConstraintResolutionOptions = {},
  ): TemplateElement {
    const ctx = this.createContext(registry, options);
    return this.resolveContainer(element, ctx, '', 0);
  }

  /** Recursively resolve all bound fields inside a `Template`, deduplicating lookups. */
  public static resolveTemplate(
    template: Template,
    registry: ValueConstraintRegistry,
    options: ValueConstraintResolutionOptions = {},
  ): Template {
    const ctx = this.createContext(registry, options);
    return this.resolveContainer(template, ctx, '', 0);
  }

  /**
   * Project a published `ValueConstraint` onto a compatible `TemplateField`, returning a new
   * immutable field that preserves all field-local metadata, flags, and defaultValue.
   */
  public static projectToField<T extends TemplateField>(field: T, definition: ValueConstraint, path: string = ''): T {
    const refPath = `${path}/_valueConstraintRef`;
    if (!definition.isPublished()) {
      throw new ValueConstraintResolutionError(
        'NOT_PUBLISHED',
        refPath,
        `Value constraint "${definition.at_id.getValue()}" is not published (status: "${definition.bibo_status.getYamlValue() ?? 'none'}").`,
      );
    }
    const expectedRef = field.valueConstraintRef ?? definition.toReference();
    if (definition.at_id.getValue() !== expectedRef.id.getValue()) {
      throw new ValueConstraintResolutionError(
        'ID_MISMATCH',
        `${refPath}/id`,
        `Resolved value constraint id "${definition.at_id.getValue()}" does not match requested "${expectedRef.id.getValue()}".`,
      );
    }
    if (definition.pav_version.getValue() !== expectedRef.version.getValue()) {
      throw new ValueConstraintResolutionError(
        'VERSION_MISMATCH',
        `${refPath}/version`,
        `Resolved value constraint version "${definition.pav_version.getValue()}" does not match requested "${expectedRef.version.getValue()}".`,
      );
    }

    if (field instanceof TextFieldImpl) {
      if (!definition.rules.datatype.isText()) {
        throw new ValueConstraintResolutionError(
          'INCOMPATIBLE_DATATYPE',
          refPath,
          `Text field cannot bind a ${definition.rules.datatype.getValue()} value constraint.`,
        );
      }
      const nextVc = ModelDrafts.create(() => new ValueConstraintsTextField());
      mutable(nextVc).defaultValue = field.valueConstraints.defaultValue;
      mutable(nextVc).minLength = definition.rules.minLength;
      mutable(nextVc).maxLength = definition.rules.maxLength;
      mutable(nextVc).regex = definition.rules.regex;

      try {
        FieldValuePolicy.assertConsistent({
          _ui: { inputType: 'textfield' },
          _valueConstraints: {
            defaultValue: nextVc.defaultValue,
            minLength: nextVc.minLength,
            maxLength: nextVc.maxLength,
            regex: nextVc.regex,
          },
        });
      } catch (error) {
        throw new ValueConstraintResolutionError(
          'INVALID_DEFAULT',
          `${path}/_valueConstraints/defaultValue`,
          error instanceof Error ? error.message : String(error),
        );
      }

      return ModelCopies.withChanges(field, {
        valueConstraints: ModelCopies.snapshot(nextVc),
        valueConstraintRef: expectedRef,
        valueConstraintResolved: true,
        schema_schemaVersion: SchemaVersion.EXTENDED,
      } as never);
    }

    if (field instanceof NumericFieldImpl) {
      if (!definition.rules.datatype.isNumeric()) {
        throw new ValueConstraintResolutionError(
          'INCOMPATIBLE_DATATYPE',
          refPath,
          `Numeric field cannot bind a ${definition.rules.datatype.getValue()} value constraint.`,
        );
      }
      const numberType = definition.rules.datatype.toNumberType() ?? NumberType.DECIMAL;
      const nextVc = ModelDrafts.create(() => new ValueConstraintsNumericField());
      mutable(nextVc).numberType = numberType;
      mutable(nextVc).minValue = definition.rules.minValue;
      mutable(nextVc).maxValue = definition.rules.maxValue;
      mutable(nextVc).decimalPlaces = definition.rules.decimalPlaces;
      mutable(nextVc).unitOfMeasure = definition.rules.unit;
      mutable(nextVc).defaultValue = field.valueConstraints.defaultValue;

      try {
        NumericDefaultValueValidator.assertValid(nextVc.numberType, nextVc.defaultValue, nextVc.minValue, nextVc.maxValue);
        FieldValuePolicy.assertConsistent({
          _ui: { inputType: 'numeric' },
          _valueConstraints: {
            numberType: nextVc.numberType.getValue(),
            defaultValue: nextVc.defaultValue,
            minValue: nextVc.minValue,
            maxValue: nextVc.maxValue,
            decimalPlace: nextVc.decimalPlaces,
          },
        });
      } catch (error) {
        throw new ValueConstraintResolutionError(
          'INVALID_DEFAULT',
          `${path}/_valueConstraints/defaultValue`,
          error instanceof Error ? error.message : String(error),
        );
      }

      return ModelCopies.withChanges(field, {
        valueConstraints: ModelCopies.snapshot(nextVc),
        valueConstraintRef: expectedRef,
        valueConstraintResolved: true,
        schema_schemaVersion: SchemaVersion.EXTENDED,
      } as never);
    }

    if (field instanceof ControlledTermFieldImpl) {
      if (!definition.rules.datatype.isIri()) {
        throw new ValueConstraintResolutionError(
          'INCOMPATIBLE_DATATYPE',
          refPath,
          `Controlled-term field cannot bind a ${definition.rules.datatype.getValue()} value constraint.`,
        );
      }
      const nextVc = ModelDrafts.create(() => new ValueConstraintsControlledTermField());
      mutable(nextVc).defaultValue = field.valueConstraints.defaultValue;
      mutable(nextVc).ontologies = [...definition.rules.ontologies];
      mutable(nextVc).classes = [...definition.rules.classes];
      mutable(nextVc).branches = [...definition.rules.branches];
      mutable(nextVc).valueSets = [];
      mutable(nextVc).actions = [];
      mutable(nextVc).includeInactive = definition.rules.includeInactive;

      return ModelCopies.withChanges(field, {
        valueConstraints: ModelCopies.snapshot(nextVc),
        valueConstraintRef: expectedRef,
        valueConstraintResolved: true,
        schema_schemaVersion: SchemaVersion.EXTENDED,
      } as never);
    }

    if (field instanceof BooleanFieldImpl) {
      if (!definition.rules.datatype.isBoolean())
        throw new ValueConstraintResolutionError(
          'INCOMPATIBLE_DATATYPE',
          refPath,
          `Boolean field cannot bind a ${definition.rules.datatype.getValue()} value constraint.`,
        );
      // The definition supplies only the datatype. The field keeps its default, which is rechecked.
      try {
        FieldValuePolicy.assertConsistent({ _ui: { inputType: 'boolean' }, _valueConstraints: { ...field.valueConstraints } });
      } catch (e) {
        throw new ValueConstraintResolutionError('INVALID_DEFAULT', path + '/_valueConstraints/defaultValue', String(e));
      }
      return ModelCopies.withChanges(field, {
        valueConstraintRef: expectedRef,
        valueConstraintResolved: true,
        schema_schemaVersion: SchemaVersion.EXTENDED,
      } as never);
    }
    if (field instanceof DurationFieldImpl) {
      if (!definition.rules.datatype.isDuration())
        throw new ValueConstraintResolutionError('INCOMPATIBLE_DATATYPE', refPath, 'Expected duration definition.');
      const nextVc = ModelCopies.withChanges(field.valueConstraints, definition.rules.durationRules());
      try {
        FieldValuePolicy.assertConsistent({ _ui: { inputType: 'duration' }, _valueConstraints: { ...nextVc } });
      } catch (e) {
        throw new ValueConstraintResolutionError('INVALID_DEFAULT', path + '/_valueConstraints/defaultValue', String(e));
      }
      return ModelCopies.withChanges(field, {
        valueConstraints: nextVc,
        valueConstraintRef: expectedRef,
        valueConstraintResolved: true,
        schema_schemaVersion: SchemaVersion.EXTENDED,
      } as never);
    }
    if (field instanceof TemporalFieldImpl) {
      const temporalType = definition.rules.datatype.toTemporalType();
      if (!definition.rules.datatype.isTemporal() || temporalType === null) {
        throw new ValueConstraintResolutionError(
          'INCOMPATIBLE_DATATYPE',
          refPath,
          `Temporal field cannot bind a ${definition.rules.datatype.getValue()} value constraint.`,
        );
      }
      const shared = definition.rules.granularity !== null;
      if (field.isUnresolvedValueConstraint() && shared === (field.temporalGranularity !== TemporalGranularity.NULL))
        throw new ValueConstraintResolutionError('INCOMPATIBLE_DATATYPE', refPath, 'Temporal rules must come from the pinned profile.');
      const precision = shared ? TemporalGranularity.forGranularity(definition.rules.granularity) : field.temporalGranularity;
      const zone = shared ? definition.rules.timezoneEnabled : field.timezoneEnabled;
      const nextVc = ModelDrafts.create(() => new ValueConstraintsTemporalField());
      mutable(nextVc).temporalType = temporalType;
      if (shared) {
        mutable(nextVc).temporalGranularity = precision;
        mutable(nextVc).timezoneEnabled = zone;
      }
      mutable(nextVc).defaultValue = field.valueConstraints.defaultValue;

      try {
        if (!shared) TemporalDefaultValueValidator.assertValid(nextVc.temporalType, precision, nextVc.defaultValue);
        FieldValuePolicy.assertConsistent({
          _ui: {
            inputType: 'temporal',
            ...(!shared ? { timezoneEnabled: zone ?? undefined, temporalGranularity: precision.getValue() } : {}),
          },
          _valueConstraints: {
            temporalType: nextVc.temporalType.getValue(),
            defaultValue: nextVc.defaultValue,
            ...(shared ? { temporalGranularity: precision.getValue(), timezoneEnabled: zone } : {}),
          },
        });
      } catch (error) {
        throw new ValueConstraintResolutionError(
          'INVALID_DEFAULT',
          `${path}/_valueConstraints/defaultValue`,
          error instanceof Error ? error.message : String(error),
        );
      }

      return ModelCopies.withChanges(field, {
        valueConstraints: ModelCopies.snapshot(nextVc),
        // A datatype-only revision owns no clock rules. Retain the effective settings locally on explicit rebind.
        ...(!shared ? { temporalGranularity: precision, timezoneEnabled: zone } : {}),
        valueConstraintRef: expectedRef,
        valueConstraintResolved: true,
        schema_schemaVersion: SchemaVersion.EXTENDED,
      } as never);
    }

    throw new ValueConstraintResolutionError(
      'UNSUPPORTED_FIELD_TYPE',
      refPath,
      `Field type "${field.cedarFieldType.getValue()}" does not support value constraint bindings.`,
    );
  }

  /**
   * Verify that a bound field's persisted `_valueConstraints` rule snapshot matches the
   * authoritative projection from `registry` (ignoring field-local flags and defaultValue).
   */
  public static verifyFieldProjection(field: TemplateField, registry: ValueConstraintRegistry, path: string = ''): void {
    if (field.valueConstraintRef === null) {
      return;
    }
    if (field.isUnresolvedValueConstraint()) {
      throw new ValueConstraintVerificationError(
        `${path}/_valueConstraints`,
        `Bound field at "${path || '/'}" is unresolved and carries no verified rule projection.`,
      );
    }
    const ctx = this.createContext(registry, {});
    const definition = this.lookupExact(field.valueConstraintRef, ctx, `${path}/_valueConstraintRef`);
    const expected = this.projectToField(field, definition, path);

    if (field instanceof TextFieldImpl && expected instanceof TextFieldImpl) {
      const actual = field.valueConstraints;
      const exp = expected.valueConstraints;
      if (actual.minLength !== exp.minLength) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/minLength`,
          `Projected minLength (${String(actual.minLength)}) does not match definition (${String(exp.minLength)}).`,
        );
      }
      if (actual.maxLength !== exp.maxLength) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/maxLength`,
          `Projected maxLength (${String(actual.maxLength)}) does not match definition (${String(exp.maxLength)}).`,
        );
      }
      if (actual.regex !== exp.regex) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/regex`,
          `Projected regex (${String(actual.regex)}) does not match definition (${String(exp.regex)}).`,
        );
      }
      return;
    }

    if (field instanceof NumericFieldImpl && expected instanceof NumericFieldImpl) {
      const actual = field.valueConstraints;
      const exp = expected.valueConstraints;
      if (actual.numberType !== exp.numberType) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/numberType`,
          `Projected numberType (${String(actual.numberType.getValue())}) does not match definition (${String(exp.numberType.getValue())}).`,
        );
      }
      if (!numericValueEquals(actual.minValue, exp.minValue)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/minValue`,
          `Projected minValue (${String(actual.minValue)}) does not match definition (${String(exp.minValue)}).`,
        );
      }
      if (!numericValueEquals(actual.maxValue, exp.maxValue)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/maxValue`,
          `Projected maxValue (${String(actual.maxValue)}) does not match definition (${String(exp.maxValue)}).`,
        );
      }
      if (actual.decimalPlaces !== exp.decimalPlaces) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/decimalPlace`,
          `Projected decimalPlace (${String(actual.decimalPlaces)}) does not match definition (${String(exp.decimalPlaces)}).`,
        );
      }
      if (actual.unitOfMeasure !== exp.unitOfMeasure) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/unitOfMeasure`,
          `Projected unitOfMeasure (${String(actual.unitOfMeasure)}) does not match definition (${String(exp.unitOfMeasure)}).`,
        );
      }
      return;
    }

    if (field instanceof ControlledTermFieldImpl && expected instanceof ControlledTermFieldImpl) {
      const actual = field.valueConstraints;
      const exp = expected.valueConstraints;
      if (!codedArrayEquals(actual.ontologies, exp.ontologies)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/ontologies`,
          'Projected ontologies do not match the bound value constraint definition.',
        );
      }
      if (!codedArrayEquals(actual.classes, exp.classes)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/classes`,
          'Projected classes do not match the bound value constraint definition.',
        );
      }
      if (!codedArrayEquals(actual.branches, exp.branches)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/branches`,
          'Projected branches do not match the bound value constraint definition.',
        );
      }
      if (actual.includeInactive !== exp.includeInactive) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/includeInactive`,
          `Projected includeInactive (${String(actual.includeInactive)}) does not match definition (${String(exp.includeInactive)}).`,
        );
      }
      if (actual.valueSets.length > 0) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/valueSets`,
          'Projected valueSets do not match the bound value constraint definition.',
        );
      }
      if (actual.actions.length > 0) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/actions`,
          'Bound controlled-term fields may not carry legacy actions.',
        );
      }
      return;
    }

    // A Boolean projection carries only its datatype, which the field type fixes as xsd:boolean.
    if (field instanceof BooleanFieldImpl && expected instanceof BooleanFieldImpl) {
      if (field.valueConstraints.booleanType !== expected.valueConstraints.booleanType)
        throw new ValueConstraintVerificationError(path + '/_valueConstraints/booleanType', 'Mismatched Boolean datatype.');
      return;
    }
    if (field instanceof DurationFieldImpl && expected instanceof DurationFieldImpl) {
      for (const k of durationKeys)
        if (field.valueConstraints[k] !== expected.valueConstraints[k])
          throw new ValueConstraintVerificationError(path + '/_valueConstraints/' + k, 'Mismatched duration rule ' + k);
      return;
    }
    if (field instanceof TemporalFieldImpl && expected instanceof TemporalFieldImpl) {
      for (const k of ['temporalGranularity', 'timezoneEnabled'] as const)
        if (field.valueConstraints[k] !== expected.valueConstraints[k])
          throw new ValueConstraintVerificationError(path + '/_valueConstraints/' + k, 'Mismatched temporal rule ' + k);
      const actual = field.valueConstraints.temporalType;
      const exp = expected.valueConstraints.temporalType;
      if (actual !== exp) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/temporalType`,
          `Projected temporalType (${String(actual.getValue())}) does not match definition (${String(exp.getValue())}).`,
        );
      }
      return;
    }

    throw new ValueConstraintVerificationError(
      `${path}/_valueConstraintRef`,
      `Unsupported field type "${field.cedarFieldType.getValue()}" for value constraint verification.`,
    );
  }

  /** Recursively verify all bound field projections in a field, element, or template. */
  public static verifyArtifactProjections(
    artifact: Template | TemplateElement | TemplateField,
    registry: ValueConstraintRegistry,
    options: ValueConstraintResolutionOptions = {},
  ): void {
    const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
    const visit = (node: Template | TemplateElement | TemplateField, path: string, depth: number): void => {
      if (depth > maxDepth) {
        throw new ValueConstraintResolutionError('DEPTH_LIMIT_EXCEEDED', path, `Schema nesting depth exceeded limit ${maxDepth}.`);
      }
      if (node instanceof TemplateField) {
        this.verifyFieldProjection(node, registry, path);
        return;
      }
      for (const name of node.getChildrenInfo().getChildrenNames()) {
        const child = node.getChild(name);
        if (child !== null) {
          visit(child, `${path}/properties/${name}`, depth + 1);
        }
      }
    };
    visit(artifact, '', 0);
  }

  /**
   * Guard against silent detachment of `_valueConstraintRef` on updates to a retained field
   * (e.g. an older client stripping `_valueConstraintRef` during a PUT/PATCH round trip).
   */
  public static assertBindingsPreserved(
    previous: Template | TemplateElement | TemplateField,
    next: Template | TemplateElement | TemplateField,
    path: string = '',
  ): void {
    // Reserve unchanged locations first. Two uses of the same field can have different bindings.
    const before = this.occurrences(previous, path);
    const after = this.occurrences(next, path);
    const unmatched = new Map<string, TemplateField>();
    const ambiguous = new Set<string>();
    for (const [key, old] of before) {
      const current = after.get(key);
      const id = old.at_id.getValue();
      const currentId = current?.at_id.getValue();
      if (current && (!id || !currentId || id === currentId)) {
        this.requireBinding(old, current, key);
        after.delete(key);
      } else if (id) {
        const other = unmatched.get(id);
        if (!other) {
          unmatched.set(id, old);
        } else if (other.valueConstraintRef || old.valueConstraintRef) {
          ambiguous.add(id);
        }
      }
    }
    for (const [key, current] of after) {
      const id = current.at_id.getValue();
      if (!id) continue;
      if (ambiguous.has(id)) {
        throw new ValueConstraintUpdateError(key + '/_valueConstraintRef', 'Multiple prior occurrences could own the renamed binding.');
      }
      const old = unmatched.get(id);
      if (old) this.requireBinding(old, current, key);
    }
  }

  private static requireBinding(old: TemplateField, current: TemplateField, path: string): void {
    if (old.valueConstraintRef !== null && current.valueConstraintRef === null) {
      throw new ValueConstraintUpdateError(
        path + '/_valueConstraintRef',
        'Silent detachment of value constraint reference (' + old.valueConstraintRef.key() + ') is not permitted on a retained field.',
      );
    }
  }

  private static occurrences(artifact: Template | TemplateElement | TemplateField, path: string): Map<string, TemplateField> {
    const result = new Map<string, TemplateField>();
    const visit = (node: Template | TemplateElement | TemplateField, location: string): void => {
      if (node instanceof TemplateField) {
        result.set(location, node);
        return;
      }
      for (const name of node.getChildrenInfo().getChildrenNames()) {
        const child = node.getChild(name);
        const key = name.replace(/~/g, '~0').replace(/\//g, '~1');
        if (child !== null) visit(child, location + '/properties/' + key);
      }
    };
    visit(artifact, path);
    return result;
  }

  private static createContext(registry: ValueConstraintRegistry, options: ValueConstraintResolutionOptions): ResolutionContext {
    return {
      registry,
      cache: new Map(),
      maxDependencies: options.maxDependencies ?? DEFAULT_MAX_DEPENDENCIES,
      maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
    };
  }

  private static lookupExact(ref: ValueConstraintReference, ctx: ResolutionContext, path: string): ValueConstraint {
    const key = ref.key();
    const cached = ctx.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    if (ctx.cache.size >= ctx.maxDependencies) {
      throw new ValueConstraintResolutionError(
        'DEPENDENCY_LIMIT_EXCEEDED',
        path,
        `Value constraint dependency limit (${ctx.maxDependencies}) exceeded while resolving ${key}.`,
      );
    }
    const id = ref.id.getValue()!;
    const version = ref.version.getValue()!;
    const definition = ctx.registry.get(id, version);
    if (definition === undefined) {
      throw new ValueConstraintResolutionError(
        'UNKNOWN_REFERENCE',
        path,
        `Value constraint reference "${id}" at version "${version}" could not be resolved.`,
      );
    }
    if (!definition.isPublished()) {
      throw new ValueConstraintResolutionError('NOT_PUBLISHED', path, `Value constraint "${id}" at version "${version}" is not published.`);
    }
    if (definition.at_id.getValue() !== id) {
      throw new ValueConstraintResolutionError(
        'ID_MISMATCH',
        `${path}/id`,
        `Resolved value constraint id "${definition.at_id.getValue()}" does not match requested "${id}".`,
      );
    }
    if (definition.pav_version.getValue() !== version) {
      throw new ValueConstraintResolutionError(
        'VERSION_MISMATCH',
        `${path}/version`,
        `Resolved value constraint version "${definition.pav_version.getValue()}" does not match requested "${version}".`,
      );
    }
    ctx.cache.set(key, definition);
    return definition;
  }

  private static resolveContainer<T extends AbstractContainerArtifact>(
    container: T,
    ctx: ResolutionContext,
    path: string,
    depth: number,
  ): T {
    if (depth > ctx.maxDepth) {
      throw new ValueConstraintResolutionError('DEPTH_LIMIT_EXCEEDED', path || '/', `Schema nesting depth exceeded limit ${ctx.maxDepth}.`);
    }
    let current: T = container;
    let hasBoundDescendant = false;
    for (const name of container.getChildrenInfo().getChildrenNames()) {
      const child = container.getChild(name);
      const childInfo = container.getChildInfo(name);
      if (child === null || childInfo === null) continue;
      const childPath = `${path}/properties/${name}`;
      if (child instanceof TemplateField) {
        if (child.valueConstraintRef !== null) {
          hasBoundDescendant = true;
          const definition = this.lookupExact(child.valueConstraintRef, ctx, `${childPath}/_valueConstraintRef`);
          const resolvedField = this.projectToField(child, definition, childPath);
          current = current.withChild(resolvedField, childInfo);
        }
      } else {
        const resolvedElement = this.resolveContainer(child, ctx, childPath, depth + 1);
        if (resolvedElement.requiresExtendedModelVersion()) {
          hasBoundDescendant = true;
        }
        if (resolvedElement !== child) {
          current = current.withChild(resolvedElement, childInfo);
        }
      }
    }
    if (hasBoundDescendant && current.schema_schemaVersion !== SchemaVersion.EXTENDED) {
      current = current.withChanges({ schema_schemaVersion: SchemaVersion.EXTENDED } as never);
    }
    return current;
  }
}
