import { ControlledTermOntology } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { comparisonForm, sameIri } from './IriEquality';
import { ValueConstraint } from './ValueConstraint';
import { ValueConstraintReference } from './ValueConstraintReference';
import {
  ValueConstraintAtomicCodedEntry,
  ValueConstraintCodedEntry,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
  ValueConstraintCodedSnapshot,
} from './ValueConstraintComposition';

export type ValueConstraintResolutionReason =
  | 'UNKNOWN_REFERENCE'
  | 'NOT_PUBLISHED'
  | 'ID_MISMATCH'
  | 'VERSION_MISMATCH'
  | 'INCOMPATIBLE_DATATYPE'
  | 'UNSUPPORTED_FIELD_TYPE'
  | 'DEPENDENCY_LIMIT_EXCEEDED'
  | 'DEPTH_LIMIT_EXCEEDED'
  | 'CYCLIC_REFERENCE'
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

/**
 * Synchronous, offline lookup interface for value constraint revisions. Each revision has an `id` of its
 * own. A registry that holds the revision under another version returns it, and resolution then refuses
 * the version the reference states. Implementations never perform implicit network I/O.
 */
export interface ValueConstraintRegistry {
  get(id: string, version: string): ValueConstraint | undefined;
}

export interface ValueConstraintResolutionOptions {
  /** Maximum distinct `(id, version)` dependencies allowed in a single resolution call. Default: 256. */
  maxDependencies?: number;
  /** Maximum container nesting depth, and maximum depth of references between definitions. Default: 32. */
  maxDepth?: number;
}

export const DEFAULT_MAX_DEPENDENCIES = 256;
export const DEFAULT_MAX_DEPTH = 32;

/** The state one resolution call shares: the exact revisions found so far and the snapshots built from them. */
export interface ResolutionContext {
  readonly registry: ValueConstraintRegistry;
  readonly cache: Map<string, ValueConstraint>;
  readonly snapshots: Map<string, ValueConstraintCodedSnapshot>;
  readonly maxDependencies: number;
  readonly maxDepth: number;
}

/** A registry holding nothing, for a projection given no dependencies. */
const EMPTY_REGISTRY: ValueConstraintRegistry = { get: () => undefined };

/** Maximum reference nesting depth contained inside a resolved snapshot (0 when leaf). */
const SNAPSHOT_DEPTHS = new WeakMap<ValueConstraintCodedSnapshot, number>();

function entryReferenceDepth(entry: ValueConstraintCodedEntry): number {
  if (entry instanceof ValueConstraintCodedReference) {
    return 1 + (entry.resolved ? snapshotReferenceDepth(entry.resolved) : 0);
  }
  if (entry instanceof ValueConstraintCodedIntersection) {
    let deepest = 0;
    for (const operand of entry.of) {
      const depth = entryReferenceDepth(operand);
      if (depth > deepest) deepest = depth;
    }
    return deepest;
  }
  return 0;
}

function snapshotReferenceDepth(snapshot: ValueConstraintCodedSnapshot): number {
  const cached = SNAPSHOT_DEPTHS.get(snapshot);
  if (cached !== undefined) return cached;
  let deepest = 0;
  for (const entry of snapshot.values) {
    const depth = entryReferenceDepth(entry);
    if (depth > deepest) deepest = depth;
  }
  for (const entry of snapshot.exclude) {
    const depth = entryReferenceDepth(entry);
    if (depth > deepest) deepest = depth;
  }
  SNAPSHOT_DEPTHS.set(snapshot, deepest);
  return deepest;
}

/**
 * The coded rules a bound controlled-term field carries for one definition. A flat definition
 * projects onto the legacy grouped arrays, exactly as before composition existed. A composed
 * definition projects as `values` and `exclude`, each reference carrying its resolved snapshot.
 */
export interface CodedFieldProjection {
  readonly composed: boolean;
  readonly ontologies: ReadonlyArray<ControlledTermOntology>;
  readonly classes: ReadonlyArray<ControlledTermClass>;
  readonly branches: ReadonlyArray<ControlledTermBranch>;
  readonly values: ReadonlyArray<ValueConstraintCodedEntry>;
  readonly exclude: ReadonlyArray<ValueConstraintCodedEntry>;
  readonly includeInactive: boolean;
}

/**
 * Exact, offline materialization of coded value constraints: each reference is looked up at its exact
 * published revision and replaced by a self-contained snapshot of that revision's rules, recursively.
 * A missing, draft, non-IRI or cyclic dependency is refused rather than silently omitted, since an
 * omitted operand would admit terms the definition removes or remove terms it admits.
 */
export class ValueConstraintCodedProjection {
  public static createContext(
    registry: ValueConstraintRegistry | null | undefined,
    options: ValueConstraintResolutionOptions = {},
  ): ResolutionContext {
    return {
      registry: registry ?? EMPTY_REGISTRY,
      cache: new Map(),
      snapshots: new Map(),
      maxDependencies: options.maxDependencies ?? DEFAULT_MAX_DEPENDENCIES,
      maxDepth: options.maxDepth ?? DEFAULT_MAX_DEPTH,
    };
  }

  /** Look up the exact published revision `ref` names, counting it against the dependency limit. */
  public static lookupExact(ref: ValueConstraintReference, ctx: ResolutionContext, path: string): ValueConstraint {
    const key = this.identity(ref.id.getValue(), ref.version.getValue());
    const cached = ctx.cache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    if (ctx.cache.size >= ctx.maxDependencies) {
      throw new ValueConstraintResolutionError(
        'DEPENDENCY_LIMIT_EXCEEDED',
        path,
        `Value constraint dependency limit (${ctx.maxDependencies}) exceeded while resolving ${ref.key()}.`,
      );
    }
    const id = ref.id.getValue()!;
    const version = ref.version.getValue()!;
    const definition = ctx.registry.get(id, version);
    if (definition === undefined) {
      throw new ValueConstraintResolutionError(
        'UNKNOWN_REFERENCE',
        `${path}/id`,
        `Value constraint reference "${id}" at version "${version}" could not be resolved.`,
      );
    }
    const definitionId = definition.at_id.getValue();
    if (definitionId === null || !sameIri(definitionId, id)) {
      throw new ValueConstraintResolutionError(
        'ID_MISMATCH',
        `${path}/id`,
        `Resolved value constraint id "${definitionId}" does not match requested "${id}".`,
      );
    }
    if (definition.pav_version.getValue() !== version) {
      throw new ValueConstraintResolutionError(
        'VERSION_MISMATCH',
        `${path}/version`,
        `Resolved value constraint version "${definition.pav_version.getValue()}" does not match requested "${version}".`,
      );
    }
    if (!definition.isPublished()) {
      throw new ValueConstraintResolutionError(
        'NOT_PUBLISHED',
        `${path}/id`,
        `Value constraint "${id}" at version "${version}" is not published.`,
      );
    }
    ctx.cache.set(key, definition);
    return definition;
  }

  /**
   * Project the coded rules of an IRI `definition` onto a bound field at `path`. References are
   * resolved through `ctx`, so a flat definition needs no registry and a composed one needs each
   * revision it references, directly or through another reference.
   */
  public static projectField(definition: ValueConstraint, ctx: ResolutionContext, path: string): CodedFieldProjection {
    const rules = definition.rules;
    if (!rules.isComposed) {
      return {
        composed: false,
        ontologies: [...rules.ontologies],
        classes: [...rules.classes],
        branches: [...rules.branches],
        values: [],
        exclude: [],
        includeInactive: rules.includeInactive,
      };
    }
    const stack = [this.keyOf(definition)];
    const base = `${path}/_valueConstraints`;
    return {
      composed: true,
      ontologies: [],
      classes: [],
      branches: [],
      values: rules.values.map((entry, index) => this.resolveEntry(entry, ctx, stack, `${base}/values/${index}`)),
      exclude: rules.exclude.map((entry, index) => this.resolveEntry(entry, ctx, stack, `${base}/exclude/${index}`)),
      includeInactive: rules.includeInactive,
    };
  }

  /**
   * The self-contained snapshot of one IRI definition's rules, with every reference inside it
   * resolved. Equals the `resolved` a projection carries for a reference to `definition`.
   */
  public static snapshotOf(definition: ValueConstraint, ctx: ResolutionContext, path: string = ''): ValueConstraintCodedSnapshot {
    if (!definition.rules.datatype.isIri()) {
      throw new ValueConstraintResolutionError(
        'INCOMPATIBLE_DATATYPE',
        path,
        `Only an IRI value constraint has coded rules, not a ${definition.rules.datatype.getValue()} one.`,
      );
    }
    return this.buildSnapshot(definition, ctx, [this.keyOf(definition)], path);
  }

  private static keyOf(definition: ValueConstraint): string {
    return this.identity(definition.at_id.getValue(), definition.pav_version.getValue());
  }

  /** One key for every spelling of a revision's id, so a cycle is found and a revision counted whichever is used. */
  private static identity(id: string | null, version: string | null): string {
    return `${id === null ? id : comparisonForm(id)}@${version}`;
  }

  private static resolveEntry(
    entry: ValueConstraintCodedEntry,
    ctx: ResolutionContext,
    stack: string[],
    path: string,
  ): ValueConstraintCodedEntry {
    if (entry instanceof ValueConstraintCodedIntersection) {
      const of = entry.of.map(
        (operand, index) => this.resolveEntry(operand, ctx, stack, `${path}/of/${index}`) as ValueConstraintAtomicCodedEntry,
      );
      return new ValueConstraintCodedIntersection(of, path);
    }
    if (!(entry instanceof ValueConstraintCodedReference)) {
      return entry;
    }
    const key = this.identity(entry.id, entry.version);
    if (stack.includes(key)) {
      throw new ValueConstraintResolutionError(
        'CYCLIC_REFERENCE',
        `${path}/id`,
        `Value constraint reference ${entry.key()} is cyclic: ${[...stack, key].join(' -> ')}.`,
      );
    }
    if (stack.length > ctx.maxDepth) {
      throw new ValueConstraintResolutionError(
        'DEPTH_LIMIT_EXCEEDED',
        path,
        `Value constraint reference depth exceeded limit ${ctx.maxDepth}.`,
      );
    }
    const definition = this.lookupExact(entry.toReference(), ctx, path);
    if (!definition.rules.datatype.isIri()) {
      throw new ValueConstraintResolutionError(
        'INCOMPATIBLE_DATATYPE',
        path,
        `A coded rule cannot reference the ${definition.rules.datatype.getValue()} value constraint ${entry.key()}.`,
      );
    }
    const cachedSnapshot = ctx.snapshots.get(key);
    if (cachedSnapshot !== undefined) {
      if (stack.length + snapshotReferenceDepth(cachedSnapshot) > ctx.maxDepth) {
        throw new ValueConstraintResolutionError(
          'DEPTH_LIMIT_EXCEEDED',
          path,
          `Value constraint reference depth exceeded limit ${ctx.maxDepth}.`,
        );
      }
      return new ValueConstraintCodedReference(entry.id, entry.version, cachedSnapshot, path);
    }
    const snapshot = this.buildSnapshot(definition, ctx, [...stack, key], `${path}/resolved`);
    return new ValueConstraintCodedReference(entry.id, entry.version, snapshot, path);
  }

  private static buildSnapshot(
    definition: ValueConstraint,
    ctx: ResolutionContext,
    stack: string[],
    path: string,
  ): ValueConstraintCodedSnapshot {
    const key = stack[stack.length - 1];
    const cached = ctx.snapshots.get(key);
    if (cached !== undefined) return cached;
    const rules = definition.rules;
    const values = rules.values.map((entry, index) => this.resolveEntry(entry, ctx, stack, `${path}/values/${index}`));
    const exclude = rules.exclude.map((entry, index) => this.resolveEntry(entry, ctx, stack, `${path}/exclude/${index}`));
    const snapshot = new ValueConstraintCodedSnapshot({ includeInactive: rules.includeInactive, values, exclude });
    ctx.snapshots.set(key, snapshot);
    return snapshot;
  }
}
