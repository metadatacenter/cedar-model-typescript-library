import { DurationPolicy, DurationRules } from '../../../policy/DurationPolicy';
import { TemporalDefaultPolicy } from '../../../policy/TemporalDefaultPolicy';
import { finishModel, ModelCopies } from '../ModelCopies';
import { NumericPolicy, NumericValue } from '../../../policy/NumericPolicy';
import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import { ValidationPolicy } from '../../../policy/ValidationPolicy';
import { ControlledTermOntology } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { ControlledTermAbstractValueConstraint } from '../field/dynamic/controlled-term/value-constraint/ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../field/dynamic/controlled-term/value-constraint/ControlledTermVersion';
import { ConstraintLinks } from '../field/dynamic/controlled-term/value-constraint/ConstraintLinks';
import { ValueConstraintDatatype } from './ValueConstraintDatatype';

export type ValueConstraintCodedEntry = ControlledTermOntology | ControlledTermClass | ControlledTermBranch;

export interface ValueConstraintRulesInit {
  datatype: ValueConstraintDatatype;
  granularity?: string | null;
  timezoneEnabled?: boolean | null;
  coarsestGranularity?: string | null;
  finestGranularity?: string | null;
  minLength?: number | null;
  maxLength?: number | null;
  regex?: string | null;
  minValue?: NumericValue | string | null;
  maxValue?: NumericValue | string | null;
  decimalPlaces?: number | null;
  unit?: string | null;
  values?: ReadonlyArray<ValueConstraintCodedEntry>;
  includeInactive?: boolean | null;
}

const MAX_JAVA_INT = 2147483647;

function versionEquals(left: ControlledTermVersion | null, right: ControlledTermVersion | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  return left.id === right.id && left.effectiveDate === right.effectiveDate && left.declaredVersion === right.declaredVersion;
}

function linksEquals(left: ConstraintLinks | null, right: ConstraintLinks | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;
  return left.landingPage === right.landingPage && left.icon === right.icon;
}

function baseCodedEquals(left: ControlledTermAbstractValueConstraint, right: ControlledTermAbstractValueConstraint): boolean {
  const leftIri = left.iri === null || left.iri.isEmpty() ? null : left.iri.getValue();
  const rightIri = right.iri === null || right.iri.isEmpty() ? null : right.iri.getValue();
  return (
    leftIri === rightIri &&
    left.sourceSystem === right.sourceSystem &&
    versionEquals(left.version, right.version) &&
    linksEquals(left.links, right.links)
  );
}

function stringListEquals(left: ReadonlyArray<string>, right: ReadonlyArray<string>): boolean {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}

export function codedEntryEquals(left: ValueConstraintCodedEntry, right: ValueConstraintCodedEntry): boolean {
  if (left === right) return true;
  if (left.className !== right.className) return false;
  if (!baseCodedEquals(left, right)) return false;
  if (left instanceof ControlledTermOntology && right instanceof ControlledTermOntology) {
    return (
      left.acronym === right.acronym &&
      left.name === right.name &&
      left.numTerms === right.numTerms &&
      left.uri.getValue() === right.uri.getValue() &&
      stringListEquals(left.exclusions, right.exclusions)
    );
  }
  if (left instanceof ControlledTermClass && right instanceof ControlledTermClass) {
    return (
      left.label === right.label &&
      left.source === right.source &&
      left.type.getJsonValue() === right.type.getJsonValue() &&
      left.prefLabel === right.prefLabel &&
      left.uri.getValue() === right.uri.getValue()
    );
  }
  if (left instanceof ControlledTermBranch && right instanceof ControlledTermBranch) {
    return (
      left.source === right.source &&
      left.acronym === right.acronym &&
      left.name === right.name &&
      left.maxDepth === right.maxDepth &&
      left.operator === right.operator &&
      left.uri.getValue() === right.uri.getValue()
    );
  }
  return false;
}

export function numericValueEquals(left: NumericValue | null, right: NumericValue | null): boolean {
  if (left === right) return true;
  if (left === null || right === null) return false;

  return NumericPolicy.compare(left, right) === 0;
}

/**
 * Immutable authored rules carried inside a standalone `ValueConstraint`'s `_valueConstraints`.
 * Holds exactly one datatype and its family's rule keys — never field-local flags or defaults.
 */
export class ValueConstraintRules {
  public readonly datatype: ValueConstraintDatatype;
  readonly granularity: string | null;
  readonly timezoneEnabled: boolean | null;
  readonly coarsestGranularity: string | null;
  readonly finestGranularity: string | null;
  public readonly minLength: number | null;
  public readonly maxLength: number | null;
  public readonly regex: string | null;
  readonly durationMinValue: string | null;
  public readonly minValue: NumericValue | null;
  readonly durationMaxValue: string | null;
  public readonly maxValue: NumericValue | null;
  public readonly decimalPlaces: number | null;
  public readonly unit: string | null;
  public readonly values: ReadonlyArray<ValueConstraintCodedEntry>;
  /** Whether an IRI constraint admits inactive (obsolete or retired) terms. False for every other datatype. */
  public readonly includeInactive: boolean;

  public constructor(init: ValueConstraintRulesInit) {
    this.datatype = init.datatype;
    this.granularity = init.granularity ?? null;
    this.timezoneEnabled = init.timezoneEnabled ?? null;
    this.coarsestGranularity = init.coarsestGranularity ?? null;
    this.finestGranularity = init.finestGranularity ?? null;
    this.minLength = init.minLength ?? null;
    this.maxLength = init.maxLength ?? null;
    this.regex = init.regex ?? null;
    if (init.minValue != null && this.datatype.isDuration() !== (typeof init.minValue === 'string'))
      throw new Error('Wrong bound datatype for minValue.');
    this.durationMinValue = typeof init.minValue === 'string' ? init.minValue : null;
    this.minValue = typeof init.minValue === 'string' ? null : (init.minValue ?? null);
    if (init.maxValue != null && this.datatype.isDuration() !== (typeof init.maxValue === 'string'))
      throw new Error('Wrong bound datatype for maxValue.');
    this.durationMaxValue = typeof init.maxValue === 'string' ? init.maxValue : null;
    this.maxValue = typeof init.maxValue === 'string' ? null : (init.maxValue ?? null);
    this.decimalPlaces = init.decimalPlaces ?? null;
    this.unit = init.unit ?? null;
    this.values = init.values ? [...init.values] : [];
    if (init.includeInactive != null && typeof init.includeInactive !== 'boolean') throw new Error('includeInactive must be a boolean.');
    this.includeInactive = init.includeInactive ?? false;

    ValueConstraintRules.assertValid(this);
    if (new.target === ValueConstraintRules) return finishModel(this);
  }

  public get ontologies(): ReadonlyArray<ControlledTermOntology> {
    return this.values.filter((entry): entry is ControlledTermOntology => entry instanceof ControlledTermOntology);
  }

  public get classes(): ReadonlyArray<ControlledTermClass> {
    return this.values.filter((entry): entry is ControlledTermClass => entry instanceof ControlledTermClass);
  }

  public get branches(): ReadonlyArray<ControlledTermBranch> {
    return this.values.filter((entry): entry is ControlledTermBranch => entry instanceof ControlledTermBranch);
  }

  durationRules(): DurationRules {
    if (!this.datatype.isDuration()) throw new Error('Expected xsd:duration.');
    return {
      minValue: this.durationMinValue,
      maxValue: this.durationMaxValue,
      coarsestGranularity: this.coarsestGranularity,
      finestGranularity: this.finestGranularity,
    };
  }
  public clone(): ValueConstraintRules {
    return ModelCopies.snapshot(
      new ValueConstraintRules({
        datatype: this.datatype,
        granularity: this.granularity,
        timezoneEnabled: this.timezoneEnabled,
        coarsestGranularity: this.coarsestGranularity,
        finestGranularity: this.finestGranularity,
        minLength: this.minLength,
        maxLength: this.maxLength,
        regex: this.regex,
        minValue: this.durationMinValue ?? this.minValue,
        maxValue: this.durationMaxValue ?? this.maxValue,
        decimalPlaces: this.decimalPlaces,
        unit: this.unit,
        values: this.values,
        includeInactive: this.includeInactive,
      }),
    );
  }

  public equals(other: unknown): boolean {
    if (!(other instanceof ValueConstraintRules)) return false;
    if (
      this.granularity !== other.granularity ||
      this.timezoneEnabled !== other.timezoneEnabled ||
      this.coarsestGranularity !== other.coarsestGranularity ||
      this.finestGranularity !== other.finestGranularity
    )
      return false;
    if (!this.datatype.equals(other.datatype)) return false;
    if (this.minLength !== other.minLength || this.maxLength !== other.maxLength || this.regex !== other.regex) return false;
    if (
      this.durationMinValue !== other.durationMinValue ||
      !numericValueEquals(this.minValue, other.minValue) ||
      this.durationMaxValue !== other.durationMaxValue ||
      !numericValueEquals(this.maxValue, other.maxValue) ||
      this.decimalPlaces !== other.decimalPlaces ||
      this.unit !== other.unit
    ) {
      return false;
    }
    if (this.includeInactive !== other.includeInactive) return false;
    if (this.values.length !== other.values.length) return false;
    return this.values.every((entry, idx) => codedEntryEquals(entry, other.values[idx]));
  }

  /** Validate rule coherence for a standalone value constraint (schema & rule stages). */
  public static assertValid(rules: ValueConstraintRules, path: string = ''): void {
    const dt = rules.datatype;
    const prefix = path ? `${path}/` : '';

    // Only a coded constraint selects terms, so only a coded constraint can admit inactive ones.
    if (rules.includeInactive && !dt.isIri()) {
      throw new Error(`includeInactive is permitted only on an IRI value constraint at ${prefix}_valueConstraints/includeInactive.`);
    }

    if (rules.granularity != null || rules.timezoneEnabled != null) {
      if (!dt.isTemporal()) throw new Error('Temporal rules require a temporal datatype.');
      TemporalDefaultPolicy.assertRules(dt.getValue(), rules.granularity, rules.timezoneEnabled);
    }
    if (dt.isDuration()) {
      if (
        rules.minLength !== null ||
        rules.maxLength !== null ||
        rules.regex !== null ||
        rules.unit !== null ||
        rules.decimalPlaces !== null ||
        rules.values.length
      )
        throw new Error('Unexpected rule for duration.');
      DurationPolicy.assertRules(rules.durationRules());
      return;
    }
    if (rules.coarsestGranularity != null || rules.finestGranularity != null) throw new Error('Duration endpoints require xsd:duration.');
    // A Boolean definition states its datatype alone. Default, labels and requiredness belong to each field.
    if (dt.isBoolean()) {
      if (
        rules.minLength !== null ||
        rules.maxLength !== null ||
        rules.regex !== null ||
        rules.minValue !== null ||
        rules.maxValue !== null ||
        rules.decimalPlaces !== null ||
        rules.unit !== null ||
        rules.values.length > 0
      ) {
        throw new Error(`A Boolean value constraint states its datatype alone at ${prefix}_valueConstraints.`);
      }
      return;
    }
    if (dt.isText()) {
      if (rules.minValue !== null || rules.maxValue !== null || rules.decimalPlaces !== null || rules.unit !== null) {
        throw new Error(`Numeric rule keys are not permitted on a string value constraint at ${prefix}_valueConstraints.`);
      }
      if (rules.values.length > 0) {
        throw new Error(`Coded "values" are not permitted on a string value constraint at ${prefix}_valueConstraints.`);
      }
      if (rules.minLength !== null && (!Number.isInteger(rules.minLength) || rules.minLength < 0 || rules.minLength > MAX_JAVA_INT)) {
        throw new Error(`minLength must be a nonnegative integer at ${prefix}_valueConstraints/minLength.`);
      }
      if (rules.maxLength !== null && (!Number.isInteger(rules.maxLength) || rules.maxLength < 0 || rules.maxLength > MAX_JAVA_INT)) {
        throw new Error(`maxLength must be a nonnegative integer at ${prefix}_valueConstraints/maxLength.`);
      }
      if (rules.minLength !== null && rules.maxLength !== null && rules.minLength > rules.maxLength) {
        throw new Error(`Minimum length exceeds maximum length at ${prefix}_valueConstraints/maxLength.`);
      }
      if (rules.regex !== null && rules.regex !== '') {
        const findings = FieldValuePolicy.validateConfiguration({
          _ui: { inputType: 'textfield' },
          _valueConstraints: { regex: rules.regex },
        });
        const blocking = findings.find((finding) => ValidationPolicy.blocksSave(finding, 'template'));
        if (blocking !== undefined) {
          throw new Error(`Invalid regex "${rules.regex}" at ${prefix}_valueConstraints/regex: ${blocking.message}`);
        }
      }
      return;
    }

    if (dt.isNumeric()) {
      if (rules.minLength !== null || rules.maxLength !== null || rules.regex !== null) {
        throw new Error(`Text rule keys are not permitted on a numeric value constraint at ${prefix}_valueConstraints.`);
      }
      if (rules.values.length > 0) {
        throw new Error(`Coded "values" are not permitted on a numeric value constraint at ${prefix}_valueConstraints.`);
      }
      if (
        rules.decimalPlaces !== null &&
        (!Number.isInteger(rules.decimalPlaces) || rules.decimalPlaces < 0 || rules.decimalPlaces > MAX_JAVA_INT)
      ) {
        throw new Error(`decimalPlaces must be a nonnegative integer at ${prefix}_valueConstraints/decimalPlaces.`);
      }
      const vc: Record<string, unknown> = { numberType: dt.getValue() };
      if (rules.minValue !== null) vc.minValue = rules.minValue;
      if (rules.maxValue !== null) vc.maxValue = rules.maxValue;
      if (rules.decimalPlaces !== null) vc.decimalPlace = rules.decimalPlaces;
      const findings = FieldValuePolicy.validateConfiguration({
        _ui: { inputType: 'numeric' },
        _valueConstraints: vc,
      });
      const blocking = findings.find((finding) => ValidationPolicy.blocksSave(finding, 'template'));
      if (blocking !== undefined) {
        throw new Error(`${blocking.message} at ${blocking.path}.`);
      }
      return;
    }

    if (dt.isTemporal()) {
      if (
        rules.minLength !== null ||
        rules.maxLength !== null ||
        rules.regex !== null ||
        rules.minValue !== null ||
        rules.maxValue !== null ||
        rules.decimalPlaces !== null ||
        rules.unit !== null
      ) {
        throw new Error(`Text or numeric rule keys are not permitted on a temporal value constraint at ${prefix}_valueConstraints.`);
      }
      if (rules.values.length > 0) {
        throw new Error(`Coded "values" are not permitted on a temporal value constraint at ${prefix}_valueConstraints.`);
      }
      return;
    }

    // Coded (`iri`) family
    if (
      rules.minLength !== null ||
      rules.maxLength !== null ||
      rules.regex !== null ||
      rules.minValue !== null ||
      rules.maxValue !== null ||
      rules.decimalPlaces !== null ||
      rules.unit !== null
    ) {
      throw new Error(`Text or numeric rule keys are not permitted on an IRI value constraint at ${prefix}_valueConstraints.`);
    }
    if (rules.values.length === 0) {
      throw new Error(`An IRI value constraint requires a nonempty "values" list at ${prefix}_valueConstraints/values.`);
    }
    rules.values.forEach((entry, index) => {
      if (entry instanceof ControlledTermBranch) {
        if (!Number.isInteger(entry.maxDepth) || entry.maxDepth < 0 || entry.maxDepth > MAX_JAVA_INT) {
          throw new Error(`Branch termMaxDepth must be a nonnegative integer at ${prefix}_valueConstraints/values/${index}/termMaxDepth.`);
        }
      }
    });
  }
}
