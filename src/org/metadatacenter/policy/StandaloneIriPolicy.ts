import { IdentifierPolicy } from './IdentifierPolicy';

/**
 * The IRI of a property, a term, an identifier, or a class that an artifact states: an absolute IRI
 * that nothing could take for a prefixed name. A prefixed name such as `schema:name` is a valid IRI
 * whose scheme is `schema`, so `IdentifierPolicy.isValid` takes it, and nothing in the artifact says
 * what the prefix stands for.
 */
export class StandaloneIriPolicy {
  public static isStandalone(value: unknown): value is string {
    return typeof value === 'string' && IdentifierPolicy.isValidAnnotationKey(value);
  }

  /**
   * Whether a field-value answer `@id` is a standalone absolute RFC 3987 IRI, preserving valid
   * Unicode space separators that `assertFieldIri` admits while refusing relative references and
   * prefixed names.
   */
  public static isStandaloneReference(value: unknown): value is string {
    return typeof value === 'string' && IdentifierPolicy.isValidFieldValue(value) && IdentifierPolicy.matchesStandaloneSyntax(value);
  }

  /** What is wrong with a value `isStandalone` refuses, to follow the name of its position. */
  public static requirement(value: unknown): string {
    return typeof value === 'string' &&
      (IdentifierPolicy.isValid(value) || (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value) && IdentifierPolicy.isValidFieldValue(value)))
      ? 'must be an IRI written in full, not a prefixed name such as schema:name'
      : 'must be an absolute IRI';
  }

  /** Refuse an IRI that is not standalone. Null is absence, as in `IdentifierPolicy.assertIdentifier`. */
  public static assertStandalone(raw: string | null, key: string): void {
    IdentifierPolicy.assertIdentifier(raw, key);
    if (raw !== null && !this.isStandalone(raw)) throw new Error(`Invalid URI at "${key}": "${raw}" ${this.requirement(raw)}.`);
  }

  /** Refuse a field-value IRI that is not a standalone absolute RFC 3987 IRI. */
  public static assertStandaloneReference(raw: string | null, key: string): void {
    IdentifierPolicy.assertFieldIri(raw, key);
    if (raw !== null && !this.isStandaloneReference(raw)) throw new Error(`Invalid URI at "${key}": "${raw}" ${this.requirement(raw)}.`);
  }
}
