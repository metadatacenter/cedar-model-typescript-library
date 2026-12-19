/**
 * Whether a document admits inactive terms, read from the value it states at `pointer`. An absent
 * value admits none. A stated value must be a boolean, so a string, a number or null is refused.
 */
export function readIncludeInactive(value: unknown, pointer: string): boolean {
  if (value === undefined) {
    return false;
  }
  if (typeof value !== 'boolean') {
    const shown = typeof value === 'string' ? `"${value}"` : JSON.stringify(value);
    throw new Error(`Invalid includeInactive ${shown} at ${pointer}. Expected true or false.`);
  }
  return value;
}
