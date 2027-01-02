import { TemplateElement } from '../../model/cedar/element/TemplateElement';
import { TemplateField } from '../../model/cedar/field/TemplateField';
import { ModelCopies } from '../../model/cedar/ModelCopies';
import { Template } from '../../model/cedar/template/Template';
import { JsonNode } from '../../model/cedar/types/basic-types/JsonNode';
import { Iri } from '../../model/cedar/types/wrapped-types/Iri';
import { IdentifierPolicy } from '../../policy/IdentifierPolicy';

const STAND_IN = 'urn:cedar:prefixed-name:';

/** The keys that hold such an IRI, or a list of them, wherever they appear. */
const IRI_KEYS = ['propertyIri', 'termIri', 'termBaseIri', 'instanceType', 'exclusions'] as const;

const isNode = (value: unknown): value is JsonNode => value !== null && typeof value === 'object' && !Array.isArray(value);

/** The value, or what stands in for it where it is a prefixed name. A list is taken entry by entry. */
function standIn(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(standIn);
  if (typeof value !== 'string' || !IdentifierPolicy.isValid(value) || IdentifierPolicy.isValidAnnotationKey(value)) return value;
  return STAND_IN + encodeURIComponent(value);
}

function replacePrefixedNames(document: unknown): void {
  if (Array.isArray(document)) document.forEach(replacePrefixedNames);
  if (!isNode(document)) return;
  const replace = (node: unknown, key: string) => {
    if (isNode(node) && Object.hasOwn(node, key)) node[key] = standIn(node[key]) as JsonNode;
  };
  for (const key of IRI_KEYS) replace(document, key);
  // YAML states a default term under `default`, and JSON with a field's other constraints.
  replace(document['default'], 'id');
  const constraints: unknown = document['_valueConstraints'];
  if (isNode(constraints)) {
    replace(constraints['defaultValue'], 'termUri');
    for (const [list, key] of [
      ['classes', 'uri'],
      ['branches', 'uri'],
      ['actions', 'termUri'],
    ]) {
      const entries: unknown = constraints[list];
      if (Array.isArray(entries)) for (const entry of entries as unknown[]) replace(entry, key);
    }
  }
  const properties: unknown = document['properties'];
  if (isNode(properties)) {
    const mappings: unknown = isNode(properties['@context']) ? properties['@context']['properties'] : null;
    if (isNode(mappings)) for (const mapping of Object.values(mappings)) replace(mapping, 'enum');
    const forms: unknown = isNode(properties['@type']) ? properties['@type']['oneOf'] : null;
    if (Array.isArray(forms))
      for (const form of forms as unknown[]) {
        replace(form, 'enum');
        if (isNode(form)) replace(form['items'], 'enum');
      }
  }
  for (const value of Object.values(document)) if (typeof value === 'object') replacePrefixedNames(value);
}

/** The value with each stand-in in it replaced by the name it carries. A value without one is returned as it is. */
function restoredValue(value: unknown): unknown {
  if (typeof value === 'string') return value.startsWith(STAND_IN) ? decodeURIComponent(value.slice(STAND_IN.length)) : value;
  if (value instanceof Iri) {
    const iri = value.getValue();
    const name = restored(iri);
    return name === iri ? value : new Iri(name);
  }
  if (Array.isArray(value)) {
    const entries: unknown[] = value.map(restoredValue);
    return entries.some((entry, index) => entry !== value[index]) ? entries : value;
  }
  if (value === null || typeof value !== 'object') return value;
  const changes = Object.entries(value)
    .map(([key, member]: [string, unknown]) => [key, member, restoredValue(member)])
    .filter(([, member, name]) => member !== name)
    .map(([key, , name]) => [key, name] as const);
  return changes.length ? ModelCopies.withChanges(value, Object.fromEntries(changes)) : value;
}

const restored = <T>(value: T): T => restoredValue(value) as T;

function restoredField(field: TemplateField): TemplateField {
  const valueConstraints = restored(field.valueConstraints);
  return valueConstraints === field.valueConstraints ? field : ModelCopies.withChanges(field, { valueConstraints } as object);
}

function restoredContainer<T extends Template | TemplateElement>(container: T): T {
  const types = container.instanceTypeSpecifications;
  const instanceTypeSpecifications = restored(types);
  let model: Template | TemplateElement =
    instanceTypeSpecifications === types ? container : ModelCopies.withChanges(container, { instanceTypeSpecifications } as object);
  for (const info of model.getChildrenInfo().children) {
    const child = model.getChild(info.name);
    if (!child) continue;
    const named = child instanceof TemplateElement ? restoredContainer(child) : restoredField(child);
    const placement = restored(info);
    if (named !== child || placement !== info) model = model.withChild(named, placement);
  }
  return model as T;
}

/**
 * Opening a template, an element or a field that states a prefixed name, such as `schema:name`, as the IRI of a
 * property, a term or a class.
 *
 * A reader refuses the name there, because nothing in the artifact says what the prefix stands for. An editor can
 * still open the artifact, so that its author can write the IRI in full. It calls `replace` on the parsed document,
 * reads the document, and calls `restore` on the model. The model then states each name as the document does, and
 * the validator reports it there.
 */
export abstract class PrefixedNames {
  /** Put an IRI that carries the name in place of each prefixed name in a JSON or YAML document, which is changed. */
  public static replace(document: unknown): void {
    replacePrefixedNames(document);
  }

  /** The model with each name that `replace` took out of its document put back. */
  public static restore<T extends Template | TemplateElement | TemplateField>(model: T): T {
    return (model instanceof Template || model instanceof TemplateElement ? restoredContainer(model) : restoredField(model)) as T;
  }
}
