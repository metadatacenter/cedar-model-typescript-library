import { ExactDecimal, NumericPolicy, NumericValue } from '../../policy/NumericPolicy';
import { IdentifierPolicy } from '../../policy/IdentifierPolicy';
import { StandaloneIriPolicy } from '../../policy/StandaloneIriPolicy';
import { JsonNode } from '../../model/cedar/types/basic-types/JsonNode';
import { Iri } from '../../model/cedar/types/wrapped-types/Iri';
import { NullableNumber } from '../../model/cedar/types/basic-types/NullableNumber';
import { JsonPath } from '../../model/cedar/util/path/JsonPath';
import { JsonSchema } from '../../model/cedar/constants/JsonSchema';
import { JsonSourcePolicy } from '../../policy/JsonSourcePolicy';

export abstract class ReaderUtil {
  public static assertIdentifierCharacters = IdentifierPolicy.assertIdentifierCharacters.bind(IdentifierPolicy);
  public static assertFieldIri = IdentifierPolicy.assertFieldIri.bind(IdentifierPolicy);
  public static assertIri = IdentifierPolicy.assertIri.bind(IdentifierPolicy);
  public static assertIdentifier = IdentifierPolicy.assertIdentifier.bind(IdentifierPolicy);
  public static assertStandaloneIri = StandaloneIriPolicy.assertStandalone.bind(StandaloneIriPolicy);
  public static assertStandaloneReference = StandaloneIriPolicy.assertStandaloneReference.bind(StandaloneIriPolicy);

  /**
   * Whether `node` states `key` itself. A document can hold null, a string or a number where a reader
   * expects an object, and such a node states no keys. A key only the prototype chain supplies, such as
   * `toString` or `__proto__`, is not stated either.
   */
  public static states(node: unknown, key: string): boolean {
    return node !== null && typeof node === 'object' && Object.hasOwn(node, key);
  }

  /** The string at `key`, held to `assertIri`. */
  public static getIri(node: JsonNode, key: string): string | null {
    const raw = ReaderUtil.states(node, key) ? (node[key] as string | null) : null;
    this.assertIri(raw, key);
    return raw;
  }

  /** The string at `key`, held to `assertIdentifier`. */
  public static getIdentifier(node: JsonNode, key: string): string | null {
    const raw = ReaderUtil.states(node, key) ? (node[key] as string | null) : null;
    this.assertIdentifier(raw, key);
    return raw;
  }

  /** The string at `key`, held to `assertStandaloneIri`. */
  public static getStandaloneIri(node: JsonNode, key: string): string | null {
    const raw = this.getIdentifier(node, key);
    this.assertStandaloneIri(raw, key);
    return raw;
  }

  /**
   * An artifact's identifier as a reader's behavior holds it. A strict reader holds the Java rule,
   * `assertIdentifier`. A compatibility reader takes what it always has, `assertIri`: older documents
   * carry relative references here, such as a draft's placeholder, and an empty string where there
   * was none, which `CedarArtifactId` makes absence of so the writer omits the key. The server
   * refuses either on a write.
   */
  public static getArtifactIdentifier(node: JsonNode, key: string, lenient: boolean): string | null {
    if (lenient) return this.getIri(node, key);
    return this.getStandaloneIri(node, key);
  }

  public static getString(node: JsonNode, key: string): string | null {
    if (ReaderUtil.states(node, key)) {
      const value: unknown = node[key];
      return typeof value === 'string' ? value : null;
    } else {
      return null;
    }
  }

  /**
   * A field value's `@type`, which is at most one IRI.
   *
   * A lone IRI may arrive as a string or as a one-element list, and an empty list means none, as in
   * Java's reader. A longer list is refused: the model has one slot for it, and keeping the first
   * entry would discard the rest.
   */
  public static getSingleType(node: JsonNode, key: string): string | null {
    if (!ReaderUtil.states(node, key)) {
      return null;
    }
    const type: unknown = node[key];
    if (!Array.isArray(type)) {
      return typeof type === 'string' ? type : null;
    }
    if (type.length > 1) {
      throw new Error(`A field value can have at most one ${key}.`);
    }
    return type.length === 1 && typeof type[0] === 'string' ? type[0] : null;
  }

  /**
   * A field value's types under `key`, in order. A lone IRI may arrive as a string or as a one-element
   * list, and an empty list means none. A longer list is kept whole: JSON-LD, the value schema and the
   * validator allow it, and Java's reader keeps it. Each entry of a list must be text, as in Java's reader.
   */
  public static getTypes(node: JsonNode, key: string): string[] {
    const stated: unknown = ReaderUtil.states(node, key) ? node[key] : null;
    if (!Array.isArray(stated)) {
      const single = ReaderUtil.getSingleType(node, key);
      return single === null ? [] : [single];
    }
    return stated.map((entry: unknown, index) => {
      if (typeof entry !== 'string') throw new Error(`Value in the ${key} list at index ${index} must be text.`);
      return entry;
    });
  }

  /**
   * The text at `key`, or null where the node states none or states null, as Java's readers read an
   * optional string. Any other value is refused.
   */
  public static getText(node: JsonNode, key: string): string | null {
    const value: unknown = ReaderUtil.states(node, key) ? node[key] : null;
    if (value === null || value === undefined) return null;
    if (typeof value !== 'string') throw new Error(`Value at "${key}" must be a string.`);
    return value;
  }

  /** As `getText`, for a key whose value is never the empty string. */
  public static getNonemptyText(node: JsonNode, key: string, path: JsonPath): string | null {
    const value = ReaderUtil.getText(node, key);
    if (value === '') throw new Error(`Expected a nonempty string at ${path.add(key).toPointer()}.`);
    return value;
  }

  /**
   * The text a JSON-LD context states at `key`, or null. Java reads a context's entries as text and
   * passes over any that is not, so a number or an object stated there is no value rather than an
   * error.
   */
  public static getContextText(context: JsonNode, key: string): string | null {
    const value: unknown = ReaderUtil.states(context, key) ? context[key] : null;
    return typeof value === 'string' ? value : null;
  }

  /**
   * The language a template, element or field states in its context, where
   * `IdentifierPolicy.isRefusedSchemaLanguage` does not refuse it.
   */
  public static getSchemaLanguage(context: JsonNode, path: JsonPath): string | null {
    const language = ReaderUtil.getContextText(context, JsonSchema.atLanguage);
    if (IdentifierPolicy.isRefusedSchemaLanguage(language)) {
      const at = path.add(JsonSchema.atContext, JsonSchema.atLanguage).toPointer();
      throw new Error(`Invalid language "${language}" at ${at}; a language is a tag such as "en".`);
    }
    return language;
  }

  /**
   * The strings at `key`, leaving out empty ones, as Java's readers read a list of labels. A list
   * holds them, and an entry that is not a string is refused. A single string stated in place of
   * the list is its one entry. Any other value is refused.
   */
  public static getFilteredTextList(node: JsonNode, key: string): Array<string> {
    const stated: unknown = ReaderUtil.states(node, key) ? node[key] : null;
    if (!Array.isArray(stated)) {
      const single = ReaderUtil.getText(node, key);
      return single === null || single === '' ? [] : [single];
    }
    return stated.filter((entry: unknown, index): entry is string => {
      if (typeof entry !== 'string') throw new Error(`Value in the ${key} list at index ${index} must be a string.`);
      return entry !== '';
    });
  }

  public static getStringOrEmpty(node: JsonNode, key: string): string {
    if (ReaderUtil.states(node, key) && typeof node[key] === 'string') {
      return node[key];
    } else {
      return '';
    }
  }

  /**
   * The boolean at `key`, as Java's readers read one: false where the node states none or states
   * null. Any other value is refused, since a string or a number stated there is not a boolean.
   */
  public static getBoolean(node: JsonNode, key: string): boolean {
    const value: unknown = ReaderUtil.states(node, key) ? node[key] : null;
    if (value === null || value === undefined) return false;
    if (typeof value !== 'boolean') throw new Error(`Value at "${key}" must be a boolean.`);
    return value;
  }

  public static getBooleanOrNullOrUndefined(node: JsonNode, key: string): boolean | null | undefined {
    if (ReaderUtil.states(node, key)) {
      if (node[key] === null) {
        return null;
      } else {
        return node[key] as boolean;
      }
    } else {
      return undefined;
    }
  }

  public static getBooleanOrNull(node: JsonNode, key: string): boolean | null {
    if (ReaderUtil.states(node, key)) {
      if (node[key] === null) {
        return null;
      } else {
        return node[key] as boolean;
      }
    } else {
      return null;
    }
  }

  static getNumber(node: JsonNode, key: string): NullableNumber {
    if (ReaderUtil.states(node, key)) {
      return node[key] as number;
    } else {
      return null;
    }
  }

  /**
   * Read a numeric default from either of CEDAR's supported encodings.
   *
   * JSON writes numeric defaults as strings to satisfy the CEDAR field schema,
   * while YAML normally uses a numeric scalar. Older JSON documents may also
   * contain a bare number, so readers accept both and retain an exact numeric value.
   */
  public static getNumericDefault(node: JsonNode, key: string): NumericValue | null {
    const raw: unknown = ReaderUtil.states(node, key) ? node[key] : undefined;
    if (raw === null || raw === undefined) return null;
    if (raw === '') throw new Error(`A default value at "${key}" must not be empty; leave the key out where there is none.`);
    if (typeof raw === 'number' || typeof raw === 'string' || ExactDecimal.isExact(raw)) {
      try {
        return NumericPolicy.value(raw);
      } catch (cause) {
        throw new Error('Numeric default must be a finite decimal number without surrounding whitespace.', { cause });
      }
    }
    throw new Error(`Numeric default at "${key}" must be a number or numeric string.`);
  }

  public static getExactNumber(node: JsonNode, key: string): NumericValue | null {
    const raw: unknown = ReaderUtil.states(node, key) ? node[key] : undefined;
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number' || ExactDecimal.isExact(raw)) return NumericPolicy.value(raw);
    throw new Error(`Numeric bound at "${key}" must be a number.`);
  }

  /**
   * The integer at `key`, or null where the node states none or states null, as Java's readers hold an
   * optional Java `int`. `spelling` is how the source wrote the value, where that is known. Any other
   * value is judged as `javaInt` judges it.
   */
  static getJavaIntOrNull(node: JsonNode, key: string, path: JsonPath, spelling: { text: string; integer: boolean } | null): number | null {
    const value: unknown = ReaderUtil.states(node, key) ? node[key] : undefined;
    return value === undefined || value === null ? null : this.javaInt(value, key, path, spelling);
  }

  /** `getJavaIntOrNull` for a node parsed from JSON text, where a number written as a decimal is not an integer. */
  static getJsonJavaIntOrNull(node: JsonNode, key: string, path: JsonPath): number | null {
    return this.getJavaIntOrNull(node, key, path, this.jsonSpelling(node, key));
  }

  /**
   * The integer at `key` in a node parsed from JSON text, as Java's `readRequiredInt` reads one. The
   * node must state it, so an absent key is refused with an error that names the key and the path. A
   * stated null is refused, and any other value is judged as `javaInt` judges it.
   */
  static getRequiredJsonJavaInt(node: JsonNode, key: string, path: JsonPath): number {
    const value: unknown = ReaderUtil.states(node, key) ? node[key] : undefined;
    if (value === undefined) {
      throw new Error(`Missing ${key} at ${path.add(key).toPointer()}. Expected an integer from -2147483648 to 2147483647.`);
    }
    return this.javaInt(value, key, path, this.jsonSpelling(node, key));
  }

  /**
   * `value`, the value stated at `key`, as a Java `int`: a number the source typed as an integer, from
   * -2147483648 to 2147483647. `spelling` is how the source wrote the value, where that is known, and
   * says whether the source typed it as an integer. A value of no known spelling is judged by its value
   * alone. Any other value is refused with an error that names the key and the path. A null, a
   * fraction, a number written as a decimal, a number past that range, a string, a boolean, a list and a
   * mapping are all refused.
   */
  private static javaInt(value: unknown, key: string, path: JsonPath, spelling: { text: string; integer: boolean } | null): number {
    if (
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= -2147483648 &&
      value <= 2147483647 &&
      spelling?.integer !== false
    ) {
      // Java reads `-0` as the integer 0.
      return value === 0 ? 0 : value;
    }
    const shown = spelling?.text ?? JsonSourcePolicy.stringify(value);
    throw new Error(`Invalid ${key} ${shown} at ${path.add(key).toPointer()}. Expected an integer from -2147483648 to 2147483647.`);
  }

  /** How JSON text spelled the number at `key`, where it wrote one as a decimal, which no Java `int` reads. */
  private static jsonSpelling(node: JsonNode, key: string): { text: string; integer: boolean } | null {
    const decimal = JsonSourcePolicy.decimalSpelling(node, key);
    return decimal === null ? null : { text: decimal, integer: false };
  }

  public static getNode(node: JsonNode, key: string): JsonNode {
    if (ReaderUtil.states(node, key)) {
      return node[key] as JsonNode;
    } else {
      return JsonNode.getEmpty();
    }
  }

  public static getNodeOrNull(node: JsonNode, key: string): JsonNode | null {
    if (ReaderUtil.states(node, key)) {
      return node[key] as JsonNode;
    } else {
      return null;
    }
  }

  public static getStringList(node: JsonNode, key: string): Array<string> {
    if (ReaderUtil.states(node, key) && Array.isArray(node[key])) {
      return node[key] as Array<string>;
    } else {
      return [];
    }
  }

  public static getFilteredStringList(node: JsonNode, key: string): Array<string> {
    if (ReaderUtil.states(node, key) && Array.isArray(node[key])) {
      return (node[key] as Array<string>).filter((str) => str !== '');
    } else {
      return [];
    }
  }

  /**
   * The object at `key` as a map of strings, as Java's `readString2StringMap` reads one: empty where
   * the node states none or states null. A value that is not an object, or an entry that is not a
   * string, is refused.
   */
  static getStringMap(node: JsonNode, key: string): Map<string, string> {
    const value: unknown = ReaderUtil.states(node, key) ? node[key] : null;
    const map: Map<string, string> = new Map<string, string>();
    if (value === null || value === undefined) return map;
    if (typeof value !== 'object' || Array.isArray(value) || ExactDecimal.isExact(value)) {
      throw new Error(`Value at "${key}" must be an object.`);
    }
    for (const [k, v] of Object.entries(value)) {
      if (typeof v !== 'string') throw new Error(`Value at "${key}" must be an object of strings; "${k}" is not one.`);
      map.set(k, v);
    }
    return map;
  }

  public static deepClone(obj: object) {
    //return JSON.parse(JSON.stringify(obj));
    return this.deepUnfreeze(obj);
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  public static deepUnfreeze(object: any): any {
    if (object instanceof ExactDecimal) return object;
    if (object === null || (typeof object !== 'object' && typeof object !== 'function')) {
      return object;
    }

    // Create a shallow clone for array or object
    const clone = Array.isArray(object) ? object.slice() : { ...object };

    Object.getOwnPropertyNames(clone).forEach((prop) => {
      clone[prop] = this.deepUnfreeze(clone[prop]);
    });

    return clone;
  }

  public static deepFreeze<T extends object>(object: T): T {
    Object.freeze(object);
    Object.getOwnPropertyNames(object).forEach((prop) => {
      const propValue = object[prop as keyof T];
      if (propValue !== null && (typeof propValue === 'object' || typeof propValue === 'function') && !Object.isFrozen(propValue)) {
        this.deepFreeze(propValue as T);
      }
    });
    return object;
  }

  public static getNodeList(node: JsonNode, key: string): Array<JsonNode> {
    if (ReaderUtil.states(node, key) && Array.isArray(node[key])) {
      return node[key] as Array<JsonNode>;
    } else {
      return JsonNode.getEmptyList();
    }
  }

  static getURI(node: JsonNode, key: string): Iri {
    const raw = ReaderUtil.states(node, key) ? (node[key] as string | null) : '';
    this.assertIri(raw, key);
    return new Iri(raw ?? '');
  }

  /** A required identifier: absent, null and the empty string are refused alike, as Java refuses them. */
  static getIdentifierURI(node: JsonNode, key: string): Iri {
    const raw = ReaderUtil.states(node, key) ? (node[key] as string | null) : '';
    this.assertIdentifier(raw === null ? '' : raw, key);
    return new Iri(raw as string);
  }

  /** The required IRI of a term, held to `assertStandaloneIri`. */
  static getStandaloneURI(node: JsonNode, key: string): Iri {
    const iri = this.getIdentifierURI(node, key);
    this.assertStandaloneIri(node[key] as string, key);
    return iri;
  }

  static deleteNodeKey(node: JsonNode, key: string) {
    if (ReaderUtil.states(node, key)) {
      delete node[key];
    }
  }
}
