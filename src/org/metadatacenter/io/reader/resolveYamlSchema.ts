import { CedarReaders } from './CedarReaders';
import { YamlSourcePolicy } from './yaml/YamlSourcePolicy';
import { CedarWriters } from '../writer/CedarWriters';
import { ChildDeploymentInfo } from '../../model/cedar/deployment/ChildDeploymentInfo';
import { Template } from '../../model/cedar/template/Template';
import { TemplateElement } from '../../model/cedar/element/TemplateElement';
import { JsonNode } from '../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../model/cedar/util/path/JsonPath';
import { DEFAULT_MAX_DEPENDENCIES, ValueConstraintResolver } from '../../model/cedar/value-constraint/ValueConstraintResolver';
import { ValueConstraint } from '../../model/cedar/value-constraint/ValueConstraint';

/**
 * Prepare a full YAML schema for a synchronous Designer load. The host supplies an
 * authenticated lookup scoped to the importing user. Never fetch a document's IRI
 * directly or reuse results between users. No partial schema is returned on failure.
 */
export async function resolveYamlSchema(
  source: string,
  lookup: (id: string, version: string) => Promise<JsonNode | string | undefined>,
): Promise<JsonNode> {
  const doc = YamlSourcePolicy.parse(source);
  if (!doc?.modelVersion) throw new Error('Designer import requires full YAML with modelVersion.');
  const readers = CedarReaders.yaml().getStrict();
  const schema =
    doc.type === 'template'
      ? readers.getTemplateReader().readFromObject(doc).template
      : doc.type === 'element'
        ? readers.getTemplateElementReader().readFromObject(doc, ChildDeploymentInfo.empty(), new JsonPath()).element
        : readers.getTemplateFieldReader().readFromObject(doc, ChildDeploymentInfo.empty(), new JsonPath()).field;
  const refs = ValueConstraintResolver.collectReferences(schema);
  if (refs.length > DEFAULT_MAX_DEPENDENCIES) throw new Error('Too many value constraint references.');
  const definitions = new Map<string, ValueConstraint>();
  const reader = CedarReaders.json().getStrict().getValueConstraintReader();
  for (const ref of refs) {
    const id = ref.id.getValue()!;
    const version = ref.version.getValue()!;
    const json = await lookup(id, version);
    if (!json) throw new Error('Value constraint unavailable for this import.');
    // Key by the request so the resolver checks the response identity and revision.
    const result = typeof json === 'string' ? reader.readFromString(json) : reader.readFromObject(json);
    definitions.set(ref.key(), result.valueConstraint);
  }
  const registry = { get: (id: string, version: string) => definitions.get(`${id}@${version}`) };
  const writers = CedarWriters.json().getStrict();
  if (schema instanceof Template)
    return writers.getTemplateWriter().getAsJsonNode(ValueConstraintResolver.resolveTemplate(schema, registry));
  if (schema instanceof TemplateElement)
    return writers.getTemplateElementWriter().getAsJsonNode(ValueConstraintResolver.resolveTemplateElement(schema, registry));
  const field = ValueConstraintResolver.resolveField(schema, registry);
  return writers.getFieldWriterForField(field).getAsJsonNode(field);
}
