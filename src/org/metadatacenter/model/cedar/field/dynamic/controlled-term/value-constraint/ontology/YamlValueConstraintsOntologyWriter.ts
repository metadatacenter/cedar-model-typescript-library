import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { ControlledTermOntology } from './ControlledTermOntology';
import { AbstractYamlControlledTermValueConstraintWriter } from '../AbstractYamlControlledTermValueConstraintWriter';
import { YamlKeys } from '../../../../../constants/YamlKeys';
import { YamlValues } from '../../../../../constants/YamlValues';
import { YamlWriterBehavior } from '../../../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlValueConstraintsOntologyWriter extends AbstractYamlControlledTermValueConstraintWriter {
  public constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override getAsJsonNode(ontology: ControlledTermOntology, format: 'yaml' | 'json' = 'yaml'): JsonNode {
    const ret = JsonNode.getEmpty();
    ret[YamlKeys.type] = YamlValues.Controlled.ontology;
    const binding = this.binding(ret, format, ontology.acronym, false, ontology.sourceSystem);
    binding[format === 'yaml' ? YamlKeys.name : YamlKeys.Controlled.sourceName] = ontology.name;
    this.writeIdentity(binding, ontology, format);
    // The service address is written whenever the constraint states one, verbatim, so JSON survives a
    // trip through YAML exactly. None is written for a constraint that states none.
    if (ontology.uri !== null) {
      binding[format === 'yaml' ? YamlKeys.Controlled.serviceUri : 'sourceUri'] = this.atomicWriter.write(ontology.uri);
    }
    if (ontology.numTerms !== null) {
      ret[YamlKeys.Controlled.termCount] = ontology.numTerms;
    }
    if (ontology.exclusions.length) ret[YamlKeys.Controlled.exclusions] = [...ontology.exclusions];
    this.writeVersion(ret, binding, ontology);
    return ret;
  }
}
