import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { CedarModel } from '../../../../../constants/CedarModel';
import { JsonWriterBehavior } from '../../../../../../../behavior/JsonWriterBehavior';
import { AbstractJsonControlledTermValueConstraintWriter } from '../AbstractJsonControlledTermValueConstraintWriter';
import { ControlledTermBranch } from './ControlledTermBranch';
import { SchemaJsonWriters } from '../../../../../../../io/writer/json/SchemaJsonWriters';

export class JsonValueConstraintsBranchWriter extends AbstractJsonControlledTermValueConstraintWriter {
  public constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  public getAsJsonString(branch: ControlledTermBranch, indent: number = 2): string {
    return JSON.stringify(this.getAsJsonNode(branch), null, indent);
  }

  override getAsJsonNode(branch: ControlledTermBranch): JsonNode {
    const ret = JsonNode.getEmpty();
    ret[CedarModel.ValueConstraints.uri] = this.atomicWriter.write(branch.uri);
    ret[CedarModel.ValueConstraints.source] = branch.source;
    ret[CedarModel.ValueConstraints.acronym] = branch.acronym;
    ret[CedarModel.ValueConstraints.name] = branch.name;
    ret[CedarModel.ValueConstraints.maxDepth] = branch.maxDepth;
    // A branch that states no operator is written without one, as it was before operators existed.
    if (branch.operator !== null) {
      ret[CedarModel.ValueConstraints.operator] = branch.operator;
    }
    this.writeSourceAndVersion(ret, branch);
    return ret;
  }
}
