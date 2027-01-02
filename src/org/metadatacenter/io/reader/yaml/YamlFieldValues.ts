import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { ReaderUtil } from '../ReaderUtil';
import { yamlNumberSpelling } from './YamlSourcePolicy';
import { yamlKind } from './YamlRefusals';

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
export function yamlMappings(node: JsonNode, key: string, path: JsonPath): JsonNode[] {
  if (!Object.hasOwn(node, key)) return [];
  const entries: unknown = node[key];
  const at = path.add(key);
  if (!Array.isArray(entries)) throw new Error(`Expected a list of mappings, not ${yamlKind(entries)} at ${at.toPointer()}.`);
  return entries.map((entry: unknown, index) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry))
      throw new Error(`Expected a mapping, not ${yamlKind(entry)} at ${at.add(index).toPointer()}.`);
    return entry as JsonNode;
  });
}

/** The nonempty string at `key`, which the mapping at `path` has to state. */
export function requiredText(node: JsonNode, key: string, path: JsonPath): string {
  const at = path.add(key).toPointer();
  if (!Object.hasOwn(node, key)) throw new Error(`Missing required key at ${at}.`);
  const value = optionalText(node, key, path);
  if (!value) throw new Error(`Expected a nonempty string at ${at}.`);
  return value;
}

/** The string at `key` of the mapping at `path`, or null where it states none. Any other value is refused. */
export function optionalText(node: JsonNode, key: string, path: JsonPath): string | null {
  const value: unknown = Object.hasOwn(node, key) ? node[key] : null;
  if (value !== null && typeof value !== 'string')
    throw new Error(`Expected a string, not ${yamlKind(value)} at ${path.add(key).toPointer()}.`);
  return value;
}

export function yamlChoices(node: JsonNode, path: JsonPath) {
  return yamlMappings(node, YamlKeys.values, path).map((entry, index) => {
    const at = path.add(YamlKeys.values, index);
    const label = requiredText(entry, YamlKeys.label, at);
    const stated = Object.hasOwn(entry, YamlKeys.selected);
    const selected: unknown = stated ? entry[YamlKeys.selected] : false;
    if (typeof selected !== 'boolean')
      throw new Error(`Expected a Boolean, not ${yamlKind(selected)} at ${at.add(YamlKeys.selected).toPointer()}.`);
    return { label, selected, stated };
  });
}
