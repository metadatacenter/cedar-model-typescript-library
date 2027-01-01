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

/**
 * YAML spells a definition's datatype exactly as its name, `xsd:int`. The JSON readers also take another
 * case or the full IRI, so the shared lookup does too, and the YAML readers check the spelling here.
 */
export function assertDatatypeName(node: JsonNode, name: string | null, path: JsonPath): void {
  const stated: unknown = node[YamlKeys.datatype];
  if (stated !== name) {
    throw new Error(`Invalid datatype "${String(stated)}" at ${path.add(YamlKeys.datatype).toPointer()}; it is written "${name}".`);
  }
}

/** A field type with one datatype can leave it out. A stated one is that datatype. */
export function assertSingleDatatype(node: JsonNode, name: string, path: JsonPath): void {
  if (Object.hasOwn(node, YamlKeys.datatype)) assertDatatypeName(node, name, path);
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
