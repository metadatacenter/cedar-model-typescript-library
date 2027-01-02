import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';
import { refuseEmptyYamlUri } from './YamlEmptyUri';
import { yamlKind } from './YamlRefusals';

/**
 * The classes an artifact, an instance or an element occurrence states under `instanceType`, its JSON-LD `@type`, as
 * Java's reader reads them. A string is one class and a list several in order. Each is a standalone IRI, and none
 * occurs twice.
 */
export function readInstanceTypes(node: JsonNode, path: string): string[] {
  if (!Object.hasOwn(node, YamlKeys.instanceType)) return [];
  const at = `${path}/${YamlKeys.instanceType}`;
  refuseEmptyYamlUri(node, YamlKeys.instanceType, at);
  const stated: unknown = node[YamlKeys.instanceType];
  const types: unknown[] = Array.isArray(stated) ? stated : [stated];
  if (types.length === 0) throw new Error(`Instance types must not be empty at ${at}.`);
  return types.map((type, index) => {
    if (typeof type !== 'string') throw new Error(`An instance type must be an IRI string, not ${yamlKind(type)} at ${at}.`);
    StandaloneIriPolicy.assertStandalone(type, at);
    if (types.indexOf(type) < index) throw new Error(`Instance type ${type} occurs more than once at ${at}.`);
    return type;
  });
}
