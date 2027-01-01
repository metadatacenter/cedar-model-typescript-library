import { TextPolicy } from '../../../policy/TextPolicy';

type ObjectNode = Record<string, unknown>;
const object = (value: unknown): value is ObjectNode => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Finds the entries of a controlled-term list that repeat an earlier one, in JSON or in YAML. Two entries are the
 * same when they differ only by a stated default, a key whose absence means what the key states:
 *
 * - `version: "latest"`, or any other text, which pins no release;
 * - `sourceSystem: "bioportal"`, or blank text;
 * - `operator: "is-a"` on a branch;
 * - an empty `exclusions` list;
 * - `selectedByDefault: false`;
 * - a `termDisplayLabel` equal to the `termLabel`;
 * - in YAML, `termMaxDepth: 0` on a branch and `source: "CEDAR"` on a term.
 *
 * The meta-schemas refuse two identical entries with `uniqueItems`, which cannot express a default. Java's
 * `CodedEntries` applies the same defaults.
 */
export class CodedEntries {
  /** The position of each entry that is the same as an earlier entry of the list. */
  static repeats(entries: readonly unknown[]): number[] {
    return this.matches(entries, false);
  }

  /** The repeats that differ from every earlier entry only by a default, so that `uniqueItems` accepts them. */
  static restatements(entries: readonly unknown[]): number[] {
    const identical = this.matches(entries, true);
    return this.repeats(entries).filter((i) => !identical.includes(i));
  }

  private static matches(entries: readonly unknown[], stated: boolean): number[] {
    const matches: number[] = [];
    const seen = new Set<string>();
    entries.forEach((entry, i) => {
      if (!object(entry)) return;
      const key = this.key(entry, stated);
      if (seen.has(key)) matches.push(i);
      seen.add(key);
    });
    return matches;
  }

  /** The value as text with sorted keys. Unless `stated`, the defaults an entry states are left out at every depth. */
  private static key(value: unknown, stated: boolean): string {
    if (Array.isArray(value)) return `[${value.map((item) => this.key(item, stated)).join(',')}]`;
    if (!object(value)) return JSON.stringify(value);
    const members = Object.keys(value)
      .filter((key) => stated || !this.isDefault(value, key))
      .sort()
      .map((key) => `${JSON.stringify(key)}:${this.key(value[key], stated)}`);
    return `{${members.join(',')}}`;
  }

  private static isDefault(entry: ObjectNode, key: string): boolean {
    const value = entry[key];
    switch (key) {
      // A reference's version identifies a revision. Any other entry pins a release with an object.
      case 'version':
        return typeof value === 'string' && entry.type !== 'reference';
      case 'sourceSystem':
        return typeof value === 'string' && (TextPolicy.isBlank(value) || value === 'bioportal');
      case 'operator':
        return value === 'is-a';
      case 'exclusions':
        return Array.isArray(value) && value.length === 0;
      case 'selectedByDefault':
        return value === false;
      case 'termDisplayLabel':
        return typeof value === 'string' && value === entry.termLabel;
      case 'termMaxDepth':
        return value === 0;
      case 'source':
        return value === 'CEDAR' && entry.type === 'term';
      default:
        return false;
    }
  }
}
