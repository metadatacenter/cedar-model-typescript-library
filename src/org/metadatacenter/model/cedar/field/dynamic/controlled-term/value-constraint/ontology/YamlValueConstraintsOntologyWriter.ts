import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { ControlledTermOntology } from './ControlledTermOntology';
import { AbstractYamlControlledTermValueConstraintWriter } from '../AbstractYamlControlledTermValueConstraintWriter';
import { YamlKeys } from '../../../../../constants/YamlKeys';
import { YamlValues } from '../../../../../constants/YamlValues';
import { YamlWriterBehavior } from '../../../../../../../behavior/YamlWriterBehavior';
import { CedarYamlWriters } from '../../../../../../../io/writer/yaml/CedarYamlWriters';

export class YamlValueConstraintsOntologyWriter extends AbstractYamlControlledTermValueConstraintWriter {
  public constructor(behavior: YamlWriterBehavior, writers: CedarYamlWriters) {
    super(behavior, writers);
  }

  override getAsJsonNode(ontology: ControlledTermOntology, format: 'yaml' | 'json' = 'yaml'): JsonNode {
    const ret = JsonNode.getEmpty();
    ret[YamlKeys.type] = YamlValues.Controlled.ontology;
    this.writeSourceSystem(ret, ontology);
    ret[YamlKeys.Controlled.sourceAcronym] = ontology.acronym;
    ret[YamlKeys.Controlled.sourceName] = ontology.name;
    this.writeSourceIri(ret, ontology);
    // The service address is written whenever the constraint states one, verbatim, so JSON survives a
    // trip through YAML exactly. None is written for a constraint that states none.
    if (ontology.uri !== null) {
      ret[format === 'yaml' ? YamlKeys.Controlled.sourceServiceUri : 'sourceUri'] = this.atomicWriter.write(ontology.uri);
    }
    if (ontology.numTerms !== null) {
      ret[YamlKeys.Controlled.termCount] = ontology.numTerms;
    }
    if (ontology.exclusions.length) ret[YamlKeys.Controlled.exclusions] = [...ontology.exclusions];
    this.writeVersion(ret, ontology, format);
    return ret;
  }
}
