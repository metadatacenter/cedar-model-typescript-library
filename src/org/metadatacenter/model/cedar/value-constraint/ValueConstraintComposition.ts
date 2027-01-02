import { finishModel } from '../ModelCopies';
import { ControlledTermOntology } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { ControlledTermAbstractValueConstraint } from '../field/dynamic/controlled-term/value-constraint/ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../field/dynamic/controlled-term/value-constraint/ControlledTermVersion';
import { ConstraintLinks } from '../field/dynamic/controlled-term/value-constraint/ConstraintLinks';
import { ValueConstraintReference } from './ValueConstraintReference';

/** An operand that names one set of terms directly: an ontology, a class, a branch or a referenced definition. */
export type ValueConstraintAtomicCodedEntry =
  ControlledTermOntology | ControlledTermClass | ControlledTermBranch | ValueConstraintCodedReference;

/** One entry of a coded `values` or `exclude` list: an atomic operand or a one-level intersection of them. */
export type ValueConstraintCodedEntry = ValueConstraintAtomicCodedEntry | ValueConstraintCodedIntersection;

export interface ValueConstraintCodedSnapshotInit {
  includeInactive?: boolean;
  values: ReadonlyArray<ValueConstraintCodedEntry>;
  exclude?: ReadonlyArray<ValueConstraintCodedEntry>;
}

/**
 * The self-contained coded rules of one referenced revision, as a bound field's projection carries
 * them. Each reference inside it carries its own snapshot, so the projection needs no registry to read.
 */
export class ValueConstraintCodedSnapshot {
  public readonly className: string = 'ValueConstraintCodedSnapshot';
  /** Whether the referenced revision admits inactive terms. Each revision keeps its own setting. */
  public readonly includeInactive: boolean;
  public readonly values: ReadonlyArray<ValueConstraintCodedEntry>;
  public readonly exclude: ReadonlyArray<ValueConstraintCodedEntry>;

  public constructor(init: ValueConstraintCodedSnapshotInit) {
    if (init.includeInactive != null && typeof init.includeInactive !== 'boolean') throw new Error('includeInactive must be a boolean.');
    this.includeInactive = init.includeInactive ?? false;
    this.values = [...init.values];
    this.exclude = init.exclude ? [...init.exclude] : [];
    if (this.values.length === 0) throw new Error('A resolved snapshot requires a nonempty "values" list.');
    if (new.target === ValueConstraintCodedSnapshot) return finishModel(this);
  }

  public equals(other: unknown): boolean {
    return (
      other instanceof ValueConstraintCodedSnapshot &&
      this.includeInactive === other.includeInactive &&
      codedEntryListEquals(this.values, other.values) &&
      codedEntryListEquals(this.exclude, other.exclude)
    );
  }
}

/**
 * An operand naming the exact published revision `{ id, version }` of another standalone IRI value
 * constraint. The version is a scalar CEDAR version and is never `latest`.
 *
 * A standalone definition states the pair alone. A bound field's projection also carries `resolved`,
 * the referenced revision's own rules, so that a reader needs no registry to know the terms it admits.
 */
export class ValueConstraintCodedReference {
  public static readonly className: string = 'ValueConstraintCodedReference';
  public readonly className: string = 'ValueConstraintCodedReference';
  public readonly type = 'reference' as const;
  public readonly id: string;
  public readonly version: string;
  public readonly resolved: ValueConstraintCodedSnapshot | null;

  public constructor(id: string, version: string, resolved: ValueConstraintCodedSnapshot | null = null, location: string = 'reference') {
    if (version === 'latest') {
      throw new Error(`A reference pins an exact published version, never "latest", at "${location}/version".`);
    }
    const reference = ValueConstraintReference.of(id, version, location);
    this.id = reference.id.getValue()!;
    this.version = reference.version.getValue()!;
    if (resolved !== null && !(resolved instanceof ValueConstraintCodedSnapshot)) {
      throw new Error(`A resolved reference snapshot must be a ValueConstraintCodedSnapshot at "${location}/resolved".`);
    }
    this.resolved = resolved;
    if (new.target === ValueConstraintCodedReference) return finishModel(this);
  }

  /** The operand that names `reference`, without a resolved snapshot. */
  public static of(reference: ValueConstraintReference): ValueConstraintCodedReference {
    return new ValueConstraintCodedReference(reference.id.getValue()!, reference.version.getValue()!);
  }

  public toReference(): ValueConstraintReference {
    return ValueConstraintReference.of(this.id, this.version);
  }

  /** Canonical key for the exact `(id, version)` pair. */
  public key(): string {
    return `${this.id}@${this.version}`;
  }

  /** The same operand carrying `resolved`, or carrying none where `resolved` is null. */
  public withResolved(resolved: ValueConstraintCodedSnapshot | null): ValueConstraintCodedReference {
    return new ValueConstraintCodedReference(this.id, this.version, resolved);
  }
}

/**
 * An operand admitting only the terms every one of its operands admits. It has at least two operands,
 * and each is atomic: an intersection never contains another intersection.
 */
export class ValueConstraintCodedIntersection {
  public static readonly className: string = 'ValueConstraintCodedIntersection';
  public readonly className: string = 'ValueConstraintCodedIntersection';
  public readonly type = 'intersection' as const;
  public readonly of: ReadonlyArray<ValueConstraintAtomicCodedEntry>;

  public constructor(of: ReadonlyArray<ValueConstraintAtomicCodedEntry>, location: string = 'intersection') {
    if (!Array.isArray(of) || of.length < 2) {
      throw new Error(`An intersection requires an "of" list of at least two operands at "${location}/of".`);
    }
    of.forEach((operand, index) => {
      if (operand instanceof ValueConstraintCodedIntersection) {
        throw new Error(`An intersection operand cannot itself be an intersection at "${location}/of/${index}".`);
      }
      if (!isAtomicCodedEntry(operand)) {
        throw new Error(`An intersection operand must be an ontology, class, branch or reference at "${location}/of/${index}".`);
      }
      if (of.slice(0, index).some((earlier) => codedEntryEquals(earlier, operand))) {
        throw new Error(`This entry repeats an earlier one at "${location}/of/${index}".`);
      }
    });
    this.of = [...of];
    if (new.target === ValueConstraintCodedIntersection) return finishModel(this);
  }
}

export function isAtomicCodedEntry(entry: unknown): entry is ValueConstraintAtomicCodedEntry {
  return (
    entry instanceof ControlledTermOntology ||
    entry instanceof ControlledTermClass ||
    entry instanceof ControlledTermBranch ||
    entry instanceof ValueConstraintCodedReference
  );
}

export function isCodedEntry(entry: unknown): entry is ValueConstraintCodedEntry {
  return isAtomicCodedEntry(entry) || entry instanceof ValueConstraintCodedIntersection;
}

/** Whether an entry composes: a reference to another definition, or an intersection. */
export function isComposedCodedEntry(entry: ValueConstraintCodedEntry): boolean {
  return entry instanceof ValueConstraintCodedReference || entry instanceof ValueConstraintCodedIntersection;
}

/**
 * Where a list of coded entries appears. A standalone definition names each reference by its exact
 * pair alone. A bound field's projection carries each reference's resolved snapshot.
 */
export type CodedEntryContext = 'definition' | 'snapshot';

const MAX_JAVA_INT = 2147483647;

/**
 * Check the structure of a coded `values` or `exclude` list at `path` (a JSON pointer to the list).
 * An ontology entry of a standalone rule takes no `exclusions`: the top-level `exclude` is their one
 * exclusion mechanism, so an ontology entry here never carries any.
 */
export function assertCodedEntries(entries: ReadonlyArray<ValueConstraintCodedEntry>, path: string, context: CodedEntryContext): void {
  entries.forEach((entry, index) => assertCodedEntry(entry, `${path}/${index}`, context, false));
}

function assertCodedEntry(entry: unknown, path: string, context: CodedEntryContext, operand: boolean): void {
  if (entry instanceof ValueConstraintCodedIntersection) {
    if (operand) throw new Error(`An intersection operand cannot itself be an intersection at ${path}.`);
    if (entry.of.length < 2) throw new Error(`An intersection requires an "of" list of at least two operands at ${path}/of.`);
    entry.of.forEach((child, index) => assertCodedEntry(child, `${path}/of/${index}`, context, true));
    return;
  }
  if (entry instanceof ValueConstraintCodedReference) {
    if (context === 'definition' && entry.resolved !== null) {
      throw new Error(
        `A standalone value constraint names a reference by its id and version alone, without "resolved", at ${path}/resolved.`,
      );
    }
    if (context === 'snapshot') {
      if (entry.resolved === null) throw new Error(`A projected reference must carry its resolved snapshot at ${path}/resolved.`);
      assertCodedEntries(entry.resolved.values, `${path}/resolved/values`, 'snapshot');
      assertCodedEntries(entry.resolved.exclude, `${path}/resolved/exclude`, 'snapshot');
    }
    return;
  }
  if (entry instanceof ControlledTermOntology) {
    if (entry.exclusions.length > 0) {
      throw new Error(
        `A standalone value constraint removes terms with "exclude", not with "exclusions" on an ontology entry, at ${path}/exclusions.`,
      );
    }
    return;
  }
  if (entry instanceof ControlledTermBranch) {
    if (!Number.isInteger(entry.maxDepth) || entry.maxDepth < 0 || entry.maxDepth > MAX_JAVA_INT) {
      throw new Error(`Branch termMaxDepth must be a nonnegative integer at ${path}/termMaxDepth.`);
    }
    return;
  }
  if (entry instanceof ControlledTermClass) return;
  throw new Error(`Unsupported value constraint operator at ${path}. Expected an ontology, class, branch, reference or intersection.`);
}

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

export function codedEntryListEquals(
  left: ReadonlyArray<ValueConstraintCodedEntry>,
  right: ReadonlyArray<ValueConstraintCodedEntry>,
): boolean {
  if (left.length !== right.length) return false;
  return left.every((entry, index) => codedEntryEquals(entry, right[index]));
}

/** Structural equality of two coded entries, including each reference's resolved snapshot. */
export function codedEntryEquals(left: ValueConstraintCodedEntry, right: ValueConstraintCodedEntry): boolean {
  if (left === right) return true;
  if (left.className !== right.className) return false;
  if (left instanceof ValueConstraintCodedReference && right instanceof ValueConstraintCodedReference) {
    if (left.id !== right.id || left.version !== right.version) return false;
    if (left.resolved === null || right.resolved === null) return left.resolved === right.resolved;
    return left.resolved.equals(right.resolved);
  }
  if (left instanceof ValueConstraintCodedIntersection && right instanceof ValueConstraintCodedIntersection) {
    return codedEntryListEquals(left.of, right.of);
  }
  if (left instanceof ValueConstraintCodedReference || right instanceof ValueConstraintCodedReference) return false;
  if (left instanceof ValueConstraintCodedIntersection || right instanceof ValueConstraintCodedIntersection) return false;
  if (!baseCodedEquals(left, right)) return false;
  if (left instanceof ControlledTermOntology && right instanceof ControlledTermOntology) {
    return (
      left.acronym === right.acronym &&
      left.name === right.name &&
      left.numTerms === right.numTerms &&
      (left.uri === null ? right.uri === null : right.uri !== null && left.uri.getValue() === right.uri.getValue()) &&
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
