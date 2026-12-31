import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { ReaderUtil } from '../ReaderUtil';
import { yamlNumberSpelling } from './YamlSourcePolicy';

export function yamlInteger(node: JsonNode, key: string, path: JsonPath): number | null {
  const value = ReaderUtil.getJavaIntOrNull(node, key, path, yamlNumberSpelling(node, key));
  if (value !== null && value < 0 && (key === YamlKeys.Controlled.termCount || key === YamlKeys.Controlled.termMaxDepth))
    throw new Error(
      (key === YamlKeys.Controlled.termMaxDepth ? 'Branch ' : '') +
        key +
        ' must be a nonnegative integer at ' +
        path.add(key).toPointer() +
        '.',
    );
  return value;
}

/** A malformed entry must never disappear on a read followed by a write. */
export function yamlMappings(node: JsonNode, key: string): JsonNode[] {
  if (!Object.hasOwn(node, key)) return [];
  const entries: unknown = node[key];
  if (!Array.isArray(entries)) throw new Error('Expected a list of mappings at ' + key);
  return entries.map((entry: unknown, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) throw new Error('Expected a nonempty mapping at ' + key + '/' + index);
    return entry as JsonNode;
  });
}

export function yamlChoices(node: JsonNode) {
  return yamlMappings(node, YamlKeys.values).map((entry, index) => {
    const label: unknown = entry[YamlKeys.label];
    if (typeof label !== 'string' || !label) throw new Error('Expected a nonempty label at values/' + index);
    const stated = Object.hasOwn(entry, YamlKeys.selected);
    const selected: unknown = stated ? entry[YamlKeys.selected] : false;
    if (typeof selected !== 'boolean') throw new Error('Expected a boolean at values/' + index + '/selected');
    return { label, selected, stated };
  });
}
