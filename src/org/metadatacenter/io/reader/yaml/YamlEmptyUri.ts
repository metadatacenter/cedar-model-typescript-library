import { TextPolicy } from '../../../policy/TextPolicy';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';

/**
 * Refuse an IRI-valued YAML key stated as the empty or a blank string, as Java's YAML reader refuses it.
 *
 * YAML refuses a stated null everywhere, so the refusal cannot advise writing one. An optional key with
 * no value is left out, and a required key that is left out is refused as missing. The shared identifier
 * checks give the advice that holds for JSON, where null is a value, so each YAML key is held to this
 * first. Blank is Java's `String.isBlank`.
 */
export function refuseEmptyYamlUri(sourceObject: JsonNode, key: string, location: string = key, required: boolean = false): void {
  const stated = Object.hasOwn(sourceObject, key);
  if (required && !stated) throw new Error(`Missing required key at "${location}".`);
  const raw: unknown = stated ? sourceObject[key] : null;
  if (typeof raw === 'string' && TextPolicy.isBlank(raw)) {
    const advice = required ? 'the key requires one' : 'omit the key if the value is unknown';
    throw new Error(`An empty string is not a URI at "${location}"; ${advice}.`);
  }
}
