import { mutable } from './ModelCopies';

/**
 * The keys each child field's stored value schema lists as required, by child name.
 *
 * A field's value schema is the object its template declares for the field's value in an instance (the
 * `items` of a repeated field), and its `required` list names the keys a value must carry. The model
 * does not keep that list, because the writer derives it from the field's kind. A stored template can
 * still require more, such as an `rdfs:label` the instance states as null, and the server judges an
 * instance against the template as stored. `InstanceInflater` reads these lists to keep a stated null
 * the stored template requires.
 *
 * The reader records them, keyed by the container it builds, which leaves the model, its equality and
 * its serializations as they were. A container built or copied in code carries none. Mirrors the Java
 * library's `StoredValueRequirements`.
 */
export class StoredValueRequirements {
  private static readonly required = new WeakMap<object, Map<string, readonly string[]>>();

  private constructor() {}

  /** Publishing a model must not discard the requirements read from its stored schema. */
  static copyRecords(source: object, target: object): void {
    const requirements = StoredValueRequirements.required.get(source);
    if (requirements !== undefined) {
      StoredValueRequirements.required.set(target, new Map([...requirements].map(([key, names]) => [key, Object.freeze([...names])])));
    }
  }

  static record(container: object, childName: string, keys: readonly string[]): void {
    mutable(container);
    let byChild = StoredValueRequirements.required.get(container);
    if (byChild === undefined) {
      byChild = new Map();
      StoredValueRequirements.required.set(container, byChild);
    }
    byChild.set(childName, [...keys]);
  }

  static delete(container: object, childName: string): void {
    mutable(container);
    StoredValueRequirements.required.get(container)?.delete(childName);
  }

  /**
   * The property names a JSON Schema `required` list states, read as the server's validator reads them.
   * Draft-04 requires each entry to be a string, and the meta-schemas refuse a stored template that holds
   * another value. The validator still reads such an entry, as the text Jackson gives it: a number as its
   * digits, a boolean or null as its literal, and an object or a list as the empty name. A number the
   * source spelled with an exponent, or an integer beyond the range a JavaScript number holds exactly,
   * can read differently, since its spelling does not survive parsing. Anything but a list states none.
   */
  static requiredNames(required: unknown): string[] {
    if (!Array.isArray(required)) return [];
    return required.map((entry: unknown) =>
      typeof entry === 'string' ? entry : typeof entry === 'number' || typeof entry === 'boolean' || entry === null ? String(entry) : '',
    );
  }

  /** The keys the stored value schema of the child field requires, or none where none were recorded. */
  static of(container: object, childName: string): readonly string[] {
    return StoredValueRequirements.required.get(container)?.get(childName) ?? [];
  }
}
