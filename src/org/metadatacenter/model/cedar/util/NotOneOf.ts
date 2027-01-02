import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { JsonPath } from './path/JsonPath';

/** What a reader says of a value that is none of the values its position takes. */
export function notOneOf(what: string, value: unknown, allowed: ReadonlyArray<string | null>, at?: JsonPath): string {
  const values = allowed.filter((known) => known !== null).join(', ');
  return `Invalid ${what} ${JsonSourcePolicy.stringify(value)}; it is one of ${values}${at === undefined ? '' : ` at ${at.toPointer()}`}.`;
}
