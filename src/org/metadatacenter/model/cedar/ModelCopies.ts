import { StoredForm } from './template-instance/StoredForm';
import { StoredValueRequirements } from './StoredValueRequirements';

/**
 * Finished model graphs own their data. Builders and editor sessions may keep an explicit draft,
 * but publishing one takes a detached, immutable snapshot. Already published children are shared.
 */
export type ModelChanges<T> = Partial<{
  [K in keyof T as T[K] extends (...args: never[]) => unknown ? never : K]: T[K];
}>;

const snapshots = new WeakSet<object>();
const values = new WeakSet<object>();
let draftConstruction = 0;

/** Internal constructor/factory boundary. Explicit draft construction is synchronous. */
export function finishModel<T>(value: T): T {
  return draftConstruction > 0 ? value : ModelCopies.snapshot(value);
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

/** Internal: replacement roots retain the reader's validation evidence and stored ordering. */
export function copyModelMetadata(source: object, target: object): void {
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

function copy<T>(source: T, freeze: boolean, seen: WeakMap<object, object>): T {
  if (source === null || typeof source !== 'object') return source;
  if (values.has(source) || (freeze && snapshots.has(source))) return source;
  const held = seen.get(source);
  if (held) return held as T;
  if (source instanceof Map || source instanceof FrozenMap) {
    const entries = new Map<unknown, unknown>();
    const result = freeze ? new FrozenMap(entries) : entries;
    seen.set(source, result);
    for (const [key, value] of source) entries.set(copy(key, freeze, seen), copy(value, freeze, seen));
    if (freeze) snapshots.add(result);
    return result as T;
  }
  if (source instanceof Set || source instanceof FrozenSet) {
    const entries = new Set<unknown>();
    const result = freeze ? new FrozenSet(entries) : entries;
    seen.set(source, result);
    for (const value of source) entries.add(copy(value, freeze, seen));
    if (freeze) snapshots.add(result);
    return result as T;
  }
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
    const next = Object.assign(Object.create(Object.getPrototypeOf(value)), value, changes) as T;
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
      return factory();
    } finally {
      draftConstruction--;
    }
  }
  /** Assign metadata on owned working state, never on a completed model. */
  static assign<T extends object>(draft: T, changes: ModelChanges<T>): T {
    mutable(draft);
    return Object.assign(draft, changes);
  }
  static copyOf<T>(value: T): T {
    return copy(value, false, new WeakMap());
  }
  static finish<T>(value: T): T {
    return ModelCopies.snapshot(value);
  }
}
