import { StoredForm } from './template-instance/StoredForm';
import { StoredValueRequirements } from './StoredValueRequirements';
import { ExactDecimal } from '../../policy/NumericPolicy';

/**
 * Finished model graphs own their data. Builders and editor sessions may keep an explicit draft,
 * but publishing one takes a detached, immutable snapshot. Already published children are shared.
 */
export type ModelChanges<T> = Partial<{
  [K in keyof T as T[K] extends (...args: never[]) => unknown ? never : K]: T[K];
}>;

const snapshots = new WeakSet<object>();
const values = new WeakSet<object>();
const origins = new WeakMap<object, object>();
let draftConstruction = 0;

/** Internal constructor/factory boundary. Explicit draft construction is synchronous. */
export function finishModel<T>(value: T): T {
  return draftConstruction > 0 ? value : ModelCopies.snapshot(value);
}

/** Whether code is currently inside `ModelDrafts.create(...)`. */
export function isDraftConstruction(): boolean {
  return draftConstruction > 0;
}

/** For scalar value classes only; identity is significant for the model's enumerated values. */
export function immutableValue<T extends object>(value: T): T {
  values.add(value);
  snapshots.add(value);
  return Object.freeze(value);
}

/** Internal construction access. A published model can never be made writable by a cast. */
export function mutable<T extends object>(value: T): { -readonly [K in keyof T]: T[K] } {
  if (Object.isFrozen(value)) throw new TypeError('A finished CEDAR model is immutable; create a draft or a changed copy.');
  return value;
}

function recordOrigin(source: object, target: object): void {
  const root = origins.get(source) ?? source;
  origins.set(target, root);
}

/** Whether two artifacts share the same lineage (identity, copy, or withChanges derivation). */
export function sameModelOrigin(left: object, right: object): boolean {
  if (left === right) return true;
  return (origins.get(left) ?? left) === (origins.get(right) ?? right);
}

/** Internal: replacement roots retain the reader's validation evidence and stored ordering. */
export function copyModelMetadata(source: object, target: object): void {
  recordOrigin(source, target);
  StoredForm.copyRecords(source, target, (value) => value);
  StoredValueRequirements.copyRecords(source, target);
}

/** A real read-only collection: Object.freeze(new Map()) would still allow Map.set(). */
class FrozenMap<K, V> implements ReadonlyMap<K, V> {
  readonly #entries: Map<K, V>;
  constructor(entries: Map<K, V>) {
    this.#entries = entries;
    Object.freeze(this);
  }
  get [Symbol.toStringTag](): string {
    return 'FrozenMap';
  }
  get size(): number {
    return this.#entries.size;
  }
  get(key: K): V | undefined {
    return this.#entries.get(key);
  }
  has(key: K): boolean {
    return this.#entries.has(key);
  }
  entries(): MapIterator<[K, V]> {
    return this.#entries.entries();
  }
  keys(): MapIterator<K> {
    return this.#entries.keys();
  }
  values(): MapIterator<V> {
    return this.#entries.values();
  }
  [Symbol.iterator](): MapIterator<[K, V]> {
    return this.entries();
  }
  forEach(callback: (value: V, key: K, map: ReadonlyMap<K, V>) => void, thisArg?: unknown): void {
    this.#entries.forEach((value, key) => callback.call(thisArg, value, key, this));
  }
}

class FrozenSet<T> implements ReadonlySet<T> {
  readonly #entries: Set<T>;
  constructor(entries: Set<T>) {
    this.#entries = entries;
    Object.freeze(this);
  }
  get [Symbol.toStringTag](): string {
    return 'FrozenSet';
  }
  get size(): number {
    return this.#entries.size;
  }
  has(value: T): boolean {
    return this.#entries.has(value);
  }
  entries(): SetIterator<[T, T]> {
    return this.#entries.entries();
  }
  keys(): SetIterator<T> {
    return this.#entries.keys();
  }
  values(): SetIterator<T> {
    return this.#entries.values();
  }
  [Symbol.iterator](): SetIterator<T> {
    return this.values();
  }
  forEach(callback: (value: T, key: T, set: ReadonlySet<T>) => void, thisArg?: unknown): void {
    this.#entries.forEach((value) => callback.call(thisArg, value, value, this));
  }
}

function mapEntriesOf(source: object): MapIterator<[unknown, unknown]> | null {
  if (source instanceof FrozenMap) return source.entries();
  if (source instanceof Map) return source.entries();
  try {
    return Map.prototype.entries.call(source);
  } catch {
    return null;
  }
}

function setValuesOf(source: object): SetIterator<unknown> | null {
  if (source instanceof FrozenSet) return source.values();
  if (source instanceof Set) return source.values();
  try {
    return Set.prototype.values.call(source);
  } catch {
    return null;
  }
}

const UNSUPPORTED_BUILTINS = new Set([
  '[object Date]',
  '[object RegExp]',
  '[object ArrayBuffer]',
  '[object SharedArrayBuffer]',
  '[object DataView]',
  '[object URL]',
  '[object Error]',
  '[object Promise]',
  '[object WeakMap]',
  '[object WeakSet]',
]);

function assertCopyableObject(source: object, tag: string): void {
  if (ArrayBuffer.isView(source)) {
    throw new TypeError('Model state does not support typed arrays or DataView objects.');
  }
  if (UNSUPPORTED_BUILTINS.has(tag)) {
    throw new TypeError(`Model state does not support built-in ${tag} objects.`);
  }
}

function copyOwnDataProperties(source: object, target: object): void {
  for (const key of Reflect.ownKeys(source)) {
    const descriptor = Object.getOwnPropertyDescriptor(source, key);
    if (!descriptor || !descriptor.enumerable) continue;
    Object.defineProperty(target, key, {
      value: (source as Record<PropertyKey, unknown>)[key],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
}

function assignChanges(target: object, changes: object): void {
  for (const key of Reflect.ownKeys(changes)) {
    const descriptor = Object.getOwnPropertyDescriptor(changes, key);
    if (!descriptor || !descriptor.enumerable) continue;
    const value = (changes as Record<PropertyKey, unknown>)[key];
    if (key === '__proto__') {
      Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
    } else {
      (target as Record<PropertyKey, unknown>)[key] = value;
    }
  }
}

function copy<T>(source: T, freeze: boolean, seen: WeakMap<object, object>): T {
  if (source === null || typeof source !== 'object') return source;
  if (ExactDecimal.isExact(source)) {
    return (Object.isFrozen(source) ? source : ExactDecimal.forValue(String(source))) as T;
  }
  if (values.has(source) || (freeze && snapshots.has(source))) return source;
  const held = seen.get(source);
  if (held) return held as T;
  // Only a Map or Set, of this realm or another, takes the brand check: a check that throws for
  // every other object made each snapshot of a large template several times slower.
  const tag = Object.prototype.toString.call(source);
  const mapEntries = source instanceof FrozenMap || source instanceof Map || tag === '[object Map]' ? mapEntriesOf(source) : null;
  if (mapEntries !== null) {
    const entries = new Map<unknown, unknown>();
    const result = freeze ? new FrozenMap(entries) : entries;
    seen.set(source, result);
    for (const [key, value] of mapEntries) entries.set(copy(key, freeze, seen), copy(value, freeze, seen));
    if (freeze) snapshots.add(result);
    return result as T;
  }
  const setValues = source instanceof FrozenSet || source instanceof Set || tag === '[object Set]' ? setValuesOf(source) : null;
  if (setValues !== null) {
    const entries = new Set<unknown>();
    const result = freeze ? new FrozenSet(entries) : entries;
    seen.set(source, result);
    for (const value of setValues) entries.add(copy(value, freeze, seen));
    if (freeze) snapshots.add(result);
    return result as T;
  }
  assertCopyableObject(source, tag);
  const result = (Array.isArray(source) ? [] : Object.create(Object.getPrototypeOf(source))) as Record<PropertyKey, unknown>;
  seen.set(source, result);
  for (const key of Reflect.ownKeys(source)) {
    if (Array.isArray(source) && key === 'length') continue;
    const descriptor = Object.getOwnPropertyDescriptor(source, key)!;
    if (!('value' in descriptor)) throw new TypeError('Model state must contain data properties, not accessors.');
    Object.defineProperty(result, key, {
      value: copy(descriptor.value, freeze, seen),
      enumerable: descriptor.enumerable,
      writable: true,
      configurable: true,
    });
  }
  if (Array.isArray(source)) (result as unknown as unknown[]).length = source.length;
  recordOrigin(source, result);
  StoredForm.copyRecords(source, result, (value) => copy(value, freeze, seen));
  StoredValueRequirements.copyRecords(source, result);
  if (freeze) {
    Object.freeze(result);
    snapshots.add(result);
  }
  return result as T;
}

export class ModelCopies {
  /** Share immutable subtrees and detach every mutable input, without freezing caller-owned data. */
  static snapshot<T>(value: T): T {
    return copy(value, true, new WeakMap());
  }

  /** Change a completed model without changing its children or any previously published version. */
  static withChanges<T extends object>(value: T, changes: ModelChanges<T>): T {
    const next = Object.create(Object.getPrototypeOf(value)) as T;
    copyOwnDataProperties(value, next);
    assignChanges(next, changes);
    copyModelMetadata(value, next);
    return ModelCopies.snapshot(next);
  }
}

/** Explicitly mutable working data for builders and editor sessions; never share it as an artifact. */
export class ModelDrafts {
  /** Construct working state explicitly; ordinary constructors and factories publish snapshots. */
  static create<T>(factory: () => T): T {
    draftConstruction++;
    try {
      const result = factory();
      if (
        result !== null &&
        (typeof result === 'object' || typeof result === 'function') &&
        typeof (result as unknown as PromiseLike<unknown>).then === 'function'
      ) {
        throw new TypeError('ModelDrafts.create() requires a synchronous factory.');
      }
      return result;
    } finally {
      draftConstruction--;
    }
  }
  /** Assign metadata on owned working state, never on a completed model. */
  static assign<T extends object>(draft: T, changes: ModelChanges<T>): T {
    mutable(draft);
    assignChanges(draft, changes);
    return draft;
  }
  static copyOf<T>(value: T): T {
    return copy(value, false, new WeakMap());
  }
  static finish<T>(value: T): T {
    return ModelCopies.snapshot(value);
  }
}
