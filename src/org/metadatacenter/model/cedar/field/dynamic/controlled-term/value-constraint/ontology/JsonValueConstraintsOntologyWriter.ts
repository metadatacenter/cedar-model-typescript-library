import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { CedarModel } from '../../../../../constants/CedarModel';
import { ControlledTermOntology } from './ControlledTermOntology';
import { JsonWriterBehavior } from '../../../../../../../behavior/JsonWriterBehavior';
import { AbstractJsonControlledTermValueConstraintWriter } from '../AbstractJsonControlledTermValueConstraintWriter';
import { CedarJsonWriters } from '../../../../../../../io/writer/json/CedarJsonWriters';

export class JsonValueConstraintsOntologyWriter extends AbstractJsonControlledTermValueConstraintWriter {
  public constructor(behavior: JsonWriterBehavior, writers: CedarJsonWriters) {
    super(behavior, writers);
  }

  public getAsJsonString(ontology: ControlledTermOntology, indent: number = 2): string {
    return JSON.stringify(this.getAsJsonNode(ontology), null, indent);
  }

  override getAsJsonNode(ontology: ControlledTermOntology): JsonNode {
    const ret = JsonNode.getEmpty();
    // The service address is written only where the constraint states one, and then as stated.
    if (ontology.uri !== null) {
      ret[CedarModel.ValueConstraints.uri] = this.atomicWriter.write(ontology.uri);
    }
    ret[CedarModel.ValueConstraints.acronym] = ontology.acronym;
    ret[CedarModel.ValueConstraints.name] = ontology.name;
    if (ontology.numTerms !== null) {
      ret[CedarModel.ValueConstraints.numTerms] = ontology.numTerms;
    }
    this.writeSourceAndVersion(ret, ontology);
    if (ontology.exclusions.length > 0) {
      ret[CedarModel.ValueConstraints.exclusions] = [...ontology.exclusions];
    }
    return ret;
  }
}
