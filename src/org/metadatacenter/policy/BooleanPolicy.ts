import { ValidationFinding, ValidationPolicy } from './ValidationPolicy';

const COMPACT = 'xsd:boolean';
const EXPANDED = 'http://www.w3.org/2001/XMLSchema#boolean';

/**
 * Rules for one Boolean answer. The only answers are the native JSON and YAML values true and false.
 * A null value is an unanswered question, never an answer. Strings, numbers and labels such as "yes"
 * are refused on ordinary reads and writes, so false stays distinct from "false", 0 and an empty cell.
 */
export class BooleanPolicy {
  static readonly DATATYPE = COMPACT;
  /**
   * The keys a Boolean field may state in `_valueConstraints`, as Java's reader permits them. One answer
   * per occurrence leaves no room for `multipleChoice`. A reusable definition states its datatype alone.
   */
  static readonly fieldKeys: readonly string[] = ['booleanType', 'defaultValue', 'requiredValue', 'recommendedValue'];

  /** Whether a stated type is xsd:boolean, compact or as its expanded IRI. */
  static isDatatype(type: unknown): boolean {
    return type === COMPACT || type === EXPANDED;
  }

  /** Strict readers share the two-key literal contract with the Java reader. */
  static assertLiteral(node: object, type: unknown, value: unknown, path: string): void {
    if (!(Array.isArray(type) ? type.some(BooleanPolicy.isDatatype) : BooleanPolicy.isDatatype(type))) return;
    if (typeof type !== 'string' || Object.keys(node).length !== 2 || !(value === null || typeof value === 'boolean')) {
      throw new Error(`A Boolean answer states only the datatype xsd:boolean and a value of true, false or null at ${path}.`);
    }
  }

  /** The compact spelling of xsd:boolean for its expanded IRI. Any other type is returned unchanged. */
  static compact(type: string): string {
    return type === EXPANDED ? COMPACT : type;
  }

  /** Whether a value is an answer: true or false, and nothing else. */
  static isAnswer(value: unknown): value is boolean {
    return typeof value === 'boolean';
  }

  /** Findings for a populated value. A null value is unanswered and is judged by requiredness elsewhere. */
  static validate(value: unknown, path = ''): ValidationFinding[] {
    if (value === null || this.isAnswer(value)) return [];
    return [ValidationPolicy.finding('valueShape', path, 'A Boolean answer must be true or false.')];
  }

  /**
   * Read an explicitly typed XML Schema lexical Boolean, for an import adapter only. XML Schema 1.1
   * permits exactly `true`, `false`, `1` and `0`. Any other token, including a padded or capitalized
   * one, is refused so that the adapter can report it with its source identifier. Ordinary JSON and
   * YAML reads never call this.
   */
  static fromXsdLexical(text: string): boolean {
    switch (text) {
      case 'true':
      case '1':
        return true;
      case 'false':
      case '0':
        return false;
      default:
        throw new Error(`Not an xsd:boolean lexical form: ${JSON.stringify(text)}.`);
    }
  }

  /** Refuse a default that is not a Boolean. Null and undefined state no default. */
  static assertDefault(value: unknown): void {
    if (value != null && !this.isAnswer(value)) throw new Error('A Boolean default must be true or false.');
  }
}
