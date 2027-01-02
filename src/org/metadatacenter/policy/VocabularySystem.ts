type ObjectNode = Record<string, unknown>;
const object = (value: unknown): value is ObjectNode => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * The system that holds a vocabulary, as an entry of a controlled-term definition and an answer identify it: `system`
 * under `vocabulary` in YAML, and `sourceSystem` in JSON. CEDAR looks a definition's vocabulary up by this text and its
 * acronym, so the text is a token with one spelling. The schemas require only a nonempty string. The readers apply
 * `assertValid`, the schema validator applies `malformed` to a definition and `TermProvenancePolicy` applies the rule to
 * an answer, as the Java libraries do.
 */
export class VocabularySystem {
  /** What a reader or the validator says of a system that is not a token. */
  static readonly MESSAGE =
    'A vocabulary system is a lowercase letter followed by lowercase letters, digits or hyphens, such as bioportal.';

  private static readonly KEY = 'sourceSystem';

  private constructor() {}

  static isValid(system: string): boolean {
    return /^[a-z][a-z0-9-]*$/.test(system);
  }

  /** Refuse a stated system, at `pointer`, that is not a token. */
  static assertValid(system: string | null, pointer: string): void {
    if (system !== null && !this.isValid(system)) throw new Error(`${this.MESSAGE.replace(/\.$/, '')} at ${pointer}.`);
  }

  /**
   * The pointer, below `_valueConstraints`, of each malformed system in one definition's rules, including those of a
   * resolved reference.
   */
  static malformed(rules: unknown): string[] {
    if (!object(rules)) return [];
    return [
      ...['ontologies', 'classes', 'branches'].flatMap((list) => this.inEntries(rules[list], '/' + list)),
      ...this.inOperands(rules, ''),
    ];
  }

  private static inOperands(rules: unknown, path: string): string[] {
    return object(rules) ? ['values', 'exclude'].flatMap((list) => this.inEntries(rules[list], `${path}/${list}`)) : [];
  }

  private static inEntries(entries: unknown, path: string): string[] {
    if (!Array.isArray(entries)) return [];
    return entries.flatMap((entry: unknown, i) => {
      if (!object(entry)) return [];
      const at = `${path}/${i}`;
      const system = entry[this.KEY];
      return [
        ...(typeof system === 'string' && !this.isValid(system) ? [`${at}/${this.KEY}`] : []),
        ...this.inEntries(entry.of, at + '/of'),
        ...this.inOperands(entry.resolved, at + '/resolved'),
      ];
    });
  }
}
