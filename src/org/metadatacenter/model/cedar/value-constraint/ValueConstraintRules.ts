import { DurationPolicy, DurationRules } from '../../../policy/DurationPolicy';
import { TemporalDefaultPolicy } from '../../../policy/TemporalDefaultPolicy';
import { finishModel, ModelCopies } from '../ModelCopies';
import { NumericPolicy, NumericValue } from '../../../policy/NumericPolicy';
import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import { ValidationPolicy } from '../../../policy/ValidationPolicy';
import { ControlledTermOntology } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { ValueConstraintDatatype } from './ValueConstraintDatatype';
import { JsonPath } from '../util/path/JsonPath';
import { sameIri } from './IriEquality';
import {
  assertCodedEntries,
  codedEntryListEquals,
  isComposedCodedEntry,
  ValueConstraintCodedEntry,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
} from './ValueConstraintComposition';

export { codedEntryEquals } from './ValueConstraintComposition';
export type { ValueConstraintAtomicCodedEntry, ValueConstraintCodedEntry } from './ValueConstraintComposition';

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
  /** Entries whose terms an IRI constraint removes from everything `values` admits. */
  exclude?: ReadonlyArray<ValueConstraintCodedEntry>;
  includeInactive?: boolean | null;
}

const MAX_JAVA_INT = 2147483647;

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
  /** Entries whose terms an IRI constraint removes from everything `values` admits. Empty for every other datatype. */
  public readonly exclude: ReadonlyArray<ValueConstraintCodedEntry>;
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
    this.exclude = init.exclude ? [...init.exclude] : [];
    if (init.includeInactive != null && typeof init.includeInactive !== 'boolean') throw new Error('includeInactive must be a boolean.');
    this.includeInactive = init.includeInactive ?? false;

    ValueConstraintRules.assertValid(this);
    if (new.target === ValueConstraintRules) return finishModel(this);
  }

  /**
   * Whether the rules compose: a field-wide `exclude`, or a `values` entry that references another
   * definition or intersects operands. Flat rules project onto a field's grouped arrays; composed
   * rules project as `values` and `exclude`.
   */
  public get isComposed(): boolean {
    return this.exclude.length > 0 || this.values.some(isComposedCodedEntry);
  }

  /** The top-level ontology entries of `values`. */
  public get ontologies(): ReadonlyArray<ControlledTermOntology> {
    return this.values.filter((entry): entry is ControlledTermOntology => entry instanceof ControlledTermOntology);
  }

  /** The top-level class entries of `values`. */
  public get classes(): ReadonlyArray<ControlledTermClass> {
    return this.values.filter((entry): entry is ControlledTermClass => entry instanceof ControlledTermClass);
  }

  /** The top-level branch entries of `values`. */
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
        exclude: this.exclude,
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
    return codedEntryListEquals(this.values, other.values) && codedEntryListEquals(this.exclude, other.exclude);
  }

  /**
   * Refuse a value constraint whose rules refer to the constraint `id` itself, at any version. `path` is
   * where `values` and `exclude` sit in the document.
   */
  public static assertNoSelfReference(rules: ValueConstraintRules, id: string | null, path: JsonPath = new JsonPath()): void {
    if (id === null) return;
    for (const [key, entries] of [
      ['values', rules.values],
      ['exclude', rules.exclude],
    ] as const) {
      entries.forEach((entry, index) => {
        const operands = entry instanceof ValueConstraintCodedIntersection ? entry.of : [entry];
        operands.forEach((operand, position) => {
          if (!(operand instanceof ValueConstraintCodedReference) || !sameIri(operand.id, id)) return;
          const at = operand === entry ? path.add(key, index) : path.add(key, index, 'of', position);
          throw new Error(`A value constraint cannot refer to itself at ${at.add('id').toPointer()}.`);
        });
      });
    }
  }

  /** Validate rule coherence for a standalone value constraint (schema & rule stages). */
  public static assertValid(rules: ValueConstraintRules, path: string = ''): void {
    const dt = rules.datatype;
    const prefix = path ? `${path}/` : '';
    // A rules shape built before composition carries no exclude list, which means none.
    const exclude = rules.exclude ?? [];

    // Only a coded constraint selects terms, so only a coded constraint can admit inactive ones.
    if (rules.includeInactive && !dt.isIri()) {
      throw new Error(`includeInactive is permitted only on an IRI value constraint at ${prefix}_valueConstraints/includeInactive.`);
    }
    // Only a coded constraint selects terms, so only a coded constraint can remove some of them.
    if (exclude.length > 0 && !dt.isIri()) {
      throw new Error(`"exclude" is permitted only on an IRI value constraint at ${prefix}_valueConstraints/exclude.`);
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
        const failure = FieldValuePolicy.patternFailure(rules.regex);
        if (failure !== null) {
          throw new Error(`Invalid regex "${rules.regex}" at ${prefix}_valueConstraints/regex: ${failure.message}`);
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
    assertCodedEntries(rules.values, `${prefix}_valueConstraints/values`, 'definition');
    assertCodedEntries(exclude, `${prefix}_valueConstraints/exclude`, 'definition');
  }
}
