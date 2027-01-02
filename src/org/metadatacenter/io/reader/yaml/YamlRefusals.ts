import { ExactDecimal } from '../../../policy/NumericPolicy';

/** What a YAML value is, in words for a message, as Java's reader says it. */
export function yamlKind(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return 'a string';
  if (typeof value === 'number' || ExactDecimal.isExact(value)) return 'a number';
  if (typeof value === 'boolean') return 'a Boolean';
  return Array.isArray(value) ? 'a list' : 'a mapping';
}

/** The YAML key of each field rule that the JSON form states under another name. */
const YAML_RULE_KEYS: Readonly<Record<string, string>> = {
  defaultValue: 'default',
  decimalPlace: 'decimalPlaces',
  temporalGranularity: 'granularity',
  temporalType: 'datatype',
  numberType: 'datatype',
  durationType: 'datatype',
};

/** `message` with a rule's place in the JSON form, which a shared check reports, turned into its YAML key. */
function inYamlTerms(message: string): string {
  return message
    .replace(/\.?(?: \(| at )\/?_valueConstraints\/(\w+)(?![\w/])\)?/, (_match, rule: string) => ` at "${YAML_RULE_KEYS[rule] ?? rule}"`)
    .replace(/^decimalPlace\b/, YAML_RULE_KEYS.decimalPlace);
}

/**
 * What `read` returns, with a refusal that states no whole position given the JSON Pointer `pointer`.
 *
 * The checks that YAML shares with JSON report the key they were given, or no position at all, since they do not know
 * where in the document they were called. A reader calls this around each part of a document it knows the position of,
 * so the innermost call gives the message its position and every outer call leaves it alone.
 */
export function positioned<T>(pointer: string, read: () => T): T {
  try {
    return read();
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    const stated = inYamlTerms(error.message);
    if (stated === error.message && / at \//.test(stated)) throw error;
    const keyed = stated.replace(/ at "([^"]*)"/, (_match, key: string) => ` at ${key.startsWith('/') ? '' : pointer + '/'}${key}`);
    const message = keyed === stated ? `${stated.replace(/\.$/, '')} at ${pointer || '/'}.` : keyed;
    throw new Error(message, { cause: error });
  }
}
