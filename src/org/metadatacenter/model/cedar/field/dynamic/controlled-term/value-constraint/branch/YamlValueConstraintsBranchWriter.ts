import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { ControlledTermBranch } from './ControlledTermBranch';
import { AbstractYamlControlledTermValueConstraintWriter } from '../AbstractYamlControlledTermValueConstraintWriter';
import { YamlKeys } from '../../../../../constants/YamlKeys';
import { YamlValues } from '../../../../../constants/YamlValues';
import { YamlWriterBehavior } from '../../../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlValueConstraintsBranchWriter extends AbstractYamlControlledTermValueConstraintWriter {
  public constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override getAsJsonNode(branch: ControlledTermBranch, format: 'yaml' | 'json' = 'yaml'): JsonNode {
    const ret = JsonNode.getEmpty();
    ret[YamlKeys.type] = YamlValues.Controlled.branch;
    if (format === 'yaml') {
      ret[YamlKeys.Controlled.termBaseIri] = this.atomicWriter.write(branch.uri);
      ret[YamlKeys.Controlled.termBaseLabel] = branch.name;
    }
    const binding = this.binding(ret, format, branch.acronym, false, branch.sourceSystem);
    binding[format === 'yaml' ? YamlKeys.name : YamlKeys.Controlled.sourceName] = branch.source;
    this.writeIdentity(binding, branch, format);
    if (format === 'json') {
      ret[YamlKeys.Controlled.termBaseIri] = this.atomicWriter.write(branch.uri);
      ret[YamlKeys.Controlled.termBaseLabel] = branch.name;
    }
    if (format === 'json' || branch.maxDepth !== 0) {
      ret[YamlKeys.Controlled.termMaxDepth] = branch.maxDepth;
    }
    // A branch that states no operator is written without one, as it was before operators existed.
    if (branch.operator !== null) {
      ret[YamlKeys.Controlled.operator] = branch.operator;
    }
    this.writeVersion(ret, binding, branch);
    return ret;
  }
}
