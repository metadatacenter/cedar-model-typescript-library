import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { InstanceDataContainer } from '../../../model/cedar/template-instance/InstanceDataContainer';
import { InstanceDataAttributeValueField } from '../../../model/cedar/template-instance/InstanceDataAttributeValueField';
import { StoredForm } from '../../../model/cedar/template-instance/StoredForm';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { orderedView } from '../orderedView';

/**
 * The order a container's children are written in: the order its document stated them, where the reader
 * recorded one that holds every child written, as the Java library writes an instance it has read from
 * JSON. Otherwise the order given, in which each attribute follows the field that names it.
 */
export function writtenChildOrder(container: InstanceDataContainer, keys: readonly string[]): readonly string[] {
  const stated = StoredForm.childOrderOf(container);
  return stated !== null && keys.every((key) => stated.includes(key)) ? stated.filter((key) => keys.includes(key)) : keys;
}

/**
 * Serialization-only views preserve Java's group/member order even for integer-looking names. A
 * container's `@context` lists the terms in `leadingContextKeys`, at the root only, then the container's
 * property IRIs in their recorded order, as the Java library writes them.
 */
export function stringifyInstance(
  node: JsonNode,
  container: InstanceDataContainer,
  indent: number,
  leadingContextKeys: readonly string[] = [],
): string {
  function view(node: JsonNode, container: InstanceDataContainer, leading: readonly string[] = []): JsonNode {
    const result = { ...node };
    const context = result[JsonSchema.atContext];
    if (context !== null && typeof context === 'object' && !Array.isArray(context)) {
      result[JsonSchema.atContext] = orderedView(context, [...leading, '_annotations', ...StoredForm.keysInOrder(container.iris)]);
    }
    const groups = new Map<string, string[]>();
    for (const [key, atom] of Object.entries(container.values)) {
      if (atom instanceof InstanceDataAttributeValueField) {
        // Membership arrays preserve name order, unlike Object.keys on a JS object.
        groups.set(key, node[key] as string[]);
      } else if (atom instanceof InstanceDataContainer) {
        result[key] = view(node[key] as JsonNode, atom);
      } else if (Array.isArray(atom) && Array.isArray(node[key])) {
        result[key] = (node[key] as JsonNode[]).map((child, index) =>
          atom[index] instanceof InstanceDataContainer ? view(child, atom[index] as InstanceDataContainer) : child,
        );
      }
    }
    const children = StoredForm.keysInOrder(container.values);
    const dataKeys = new Set([...children, ...[...groups.values()].flat()]);
    const order = Object.keys(result).filter((key) => !dataKeys.has(key));
    const childOrder = writtenChildOrder(
      container,
      children.flatMap((key) => [key, ...(groups.get(key) ?? [])]).filter((key) => Object.hasOwn(result, key)),
    );
    // Instance envelope precedes data, then annotations/context/provenance. Integer keys
    // must not jump ahead of @id/name simply because the result is a JavaScript object.
    const boundary = order.findIndex((key) => key === '_annotations' || key === '@context');
    order.splice(boundary < 0 ? order.length : boundary, 0, ...childOrder);
    return new Proxy(result, { ownKeys: () => order });
  }
  return JsonSourcePolicy.stringify(view(node, container, leadingContextKeys), indent);
}
