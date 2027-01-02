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
import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import { ValueConstraint } from './ValueConstraint';
import { ValueConstraintReference } from './ValueConstraintReference';
import { comparisonForm, sameIri } from './IriEquality';
import { numericValueEquals } from './ValueConstraintRules';
import { codedEntryListEquals, ValueConstraintCodedEntry, ValueConstraintCodedSnapshot } from './ValueConstraintComposition';
import {
  DEFAULT_MAX_DEPTH,
  ResolutionContext,
  ValueConstraintCodedProjection,
  ValueConstraintRegistry,
  ValueConstraintResolutionError,
  ValueConstraintResolutionOptions,
} from './ValueConstraintCodedProjection';

export { ValueConstraintResolutionError, DEFAULT_MAX_DEPENDENCIES } from './ValueConstraintCodedProjection';
export type {
  ValueConstraintRegistry,
  ValueConstraintResolutionOptions,
  ValueConstraintResolutionReason,
} from './ValueConstraintCodedProjection';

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
 * In-memory `ValueConstraintRegistry`. Each revision has an `id` of its own, so no two may share one, and
 * the `id` alone identifies the revision it answers with. Resolution then compares the version.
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
    if (id === null || definition.pav_version.getValue() === null) {
      throw new Error('Cannot register a value constraint without both id and version.');
    }
    const key = comparisonForm(id);
    const existing = this.entries.get(key);
    if (existing !== undefined && !existing.equals(definition)) {
      throw new Error(`Conflicting value constraints share the id ${id}.`);
    }
    this.entries.set(key, ModelCopies.snapshot(definition));
    return this;
  }

  public get(id: string, _version?: string): ValueConstraint | undefined {
    return this.entries.get(comparisonForm(id));
  }

  public get size(): number {
    return this.entries.size;
  }
}

/**
 * A registry that answers for the definition a call names explicitly, then for `rest`. The explicit
 * definition is the one being bound, so it needs no separate registration to be projected.
 */
class LayeredRegistry implements ValueConstraintRegistry {
  public constructor(
    private readonly definition: ValueConstraint,
    private readonly rest: ValueConstraintRegistry | undefined,
  ) {}

  public get(id: string, version: string): ValueConstraint | undefined {
    const ownId = this.definition.at_id.getValue();
    if (ownId !== null && sameIri(ownId, id) && this.definition.pav_version.getValue() === version) return this.definition;
    return this.rest?.get(id, version);
  }
}

function codedArrayEquals(left: ReadonlyArray<ValueConstraintCodedEntry>, right: ReadonlyArray<ValueConstraintCodedEntry>): boolean {
  return codedEntryListEquals(left, right);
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

  /**
   * Explicitly replace a pin, retaining local defaults and rechecking them against the new revision.
   * A composed coded definition also needs `registry` to hold every revision it references.
   */
  static rebindField<T extends TemplateField>(field: T, definition: ValueConstraint, registry?: ValueConstraintRegistry): T {
    if (field.valueConstraintRef?.equals(definition.toReference()) && !field.isUnresolvedValueConstraint()) {
      this.verifyFieldProjection(field, new LayeredRegistry(definition, registry));
      return field;
    }
    const detached = ModelCopies.withChanges(field, { valueConstraintRef: null, valueConstraintResolved: false } as never);
    return this.projectToField(detached, definition, '', registry);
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
    return this.projectWithContext(field, definition, '', ctx);
  }

  /**
   * The self-contained coded rules of a published IRI `definition`, with each reference it makes,
   * directly or through another reference, resolved from `registry`. This is the `resolved` snapshot a
   * bound field's projection carries for a reference to `definition`.
   */
  public static resolveCodedSnapshot(
    definition: ValueConstraint,
    registry?: ValueConstraintRegistry,
    options: ValueConstraintResolutionOptions = {},
  ): ValueConstraintCodedSnapshot {
    return ValueConstraintCodedProjection.snapshotOf(definition, this.createContext(new LayeredRegistry(definition, registry), options));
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
  public static projectToField<T extends TemplateField>(
    field: T,
    definition: ValueConstraint,
    path: string = '',
    registry?: ValueConstraintRegistry,
    options: ValueConstraintResolutionOptions = {},
  ): T {
    return this.projectWithContext(field, definition, path, this.createContext(new LayeredRegistry(definition, registry), options));
  }

  private static projectWithContext<T extends TemplateField>(
    field: T,
    definition: ValueConstraint,
    path: string,
    ctx: ResolutionContext,
  ): T {
    const refPath = `${path}/_valueConstraintRef`;
    const stated = field.valueConstraintRef;
    const definitionId = definition.at_id.getValue();
    if (stated && (definitionId === null || !sameIri(definitionId, stated.id.getValue()!))) {
      throw new ValueConstraintResolutionError(
        'ID_MISMATCH',
        `${refPath}/id`,
        `Resolved value constraint id "${definitionId}" does not match requested "${stated.id.getValue()}".`,
      );
    }
    if (stated && definition.pav_version.getValue() !== stated.version.getValue()) {
      throw new ValueConstraintResolutionError(
        'VERSION_MISMATCH',
        `${refPath}/version`,
        `Resolved value constraint version "${definition.pav_version.getValue()}" does not match requested "${stated.version.getValue()}".`,
      );
    }
    if (!definition.isPublished()) {
      throw new ValueConstraintResolutionError(
        'NOT_PUBLISHED',
        `${refPath}/id`,
        `Value constraint "${definitionId}" is not published (status: "${definition.bibo_status.getYamlValue() ?? 'none'}").`,
      );
    }
    const expectedRef = stated ?? definition.toReference();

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
      // Flat rules keep the legacy grouped arrays. Composed rules carry values and exclude, with each
      // reference resolved to a self-contained snapshot of the revision it names.
      const projection = ValueConstraintCodedProjection.projectField(definition, ctx, path);
      const nextVc = ModelDrafts.create(() => new ValueConstraintsControlledTermField());
      mutable(nextVc).defaultValue = field.valueConstraints.defaultValue;
      mutable(nextVc).ontologies = [...projection.ontologies];
      mutable(nextVc).classes = [...projection.classes];
      mutable(nextVc).branches = [...projection.branches];
      mutable(nextVc).actions = [];
      mutable(nextVc).values = [...projection.values];
      mutable(nextVc).exclude = [...projection.exclude];
      mutable(nextVc).includeInactive = projection.includeInactive;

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
      if (!BooleanPolicy.isDatatype(field.valueConstraints.booleanType))
        throw new ValueConstraintResolutionError('INCOMPATIBLE_DATATYPE', path + '/_valueConstraints/booleanType', 'Expected xsd:boolean.');
      // The definition supplies only the datatype. The field keeps its default, which is rechecked.
      try {
        FieldValuePolicy.assertConsistent({ _ui: { inputType: 'boolean' }, _valueConstraints: { ...field.valueConstraints } });
      } catch (e) {
        throw new ValueConstraintResolutionError(
          'INVALID_DEFAULT',
          path + '/_valueConstraints/defaultValue',
          e instanceof Error ? e.message : String(e),
        );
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
        throw new ValueConstraintResolutionError(
          'INVALID_DEFAULT',
          path + '/_valueConstraints/defaultValue',
          e instanceof Error ? e.message : String(e),
        );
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
      // New bindings and explicit revision changes inherit local precision only if compatible.
      // Resolving an existing datatype-only reference preserves its stored presentation.
      if (
        !shared &&
        field.valueConstraintRef === null &&
        !TemporalDefaultPolicy.isCompatibleGranularity(temporalType.getValue(), field.temporalGranularity.getValue())
      )
        throw new ValueConstraintResolutionError(
          'INCOMPATIBLE_DATATYPE',
          path + '/granularity',
          'The existing granularity is incompatible with the new datatype.',
        );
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
    const expected = this.projectWithContext(field, definition, path, ctx);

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
      if (!codedArrayEquals(actual.values, exp.values)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/values`,
          'Projected values, or a resolved reference snapshot within them, do not match the bound value constraint definition.',
        );
      }
      if (!codedArrayEquals(actual.exclude, exp.exclude)) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/exclude`,
          'Projected exclude, or a resolved reference snapshot within it, does not match the bound value constraint definition.',
        );
      }
      if (actual.includeInactive !== exp.includeInactive) {
        throw new ValueConstraintVerificationError(
          `${path}/_valueConstraints/includeInactive`,
          `Projected includeInactive (${String(actual.includeInactive)}) does not match definition (${String(exp.includeInactive)}).`,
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

    // Projection has already validated the Boolean datatype, the only shared rule.
    if (field instanceof BooleanFieldImpl) return;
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
    return ValueConstraintCodedProjection.createContext(registry, options);
  }

  private static lookupExact(ref: ValueConstraintReference, ctx: ResolutionContext, path: string): ValueConstraint {
    return ValueConstraintCodedProjection.lookupExact(ref, ctx, path);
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
          const resolvedField = this.projectWithContext(child, definition, childPath, ctx);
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
