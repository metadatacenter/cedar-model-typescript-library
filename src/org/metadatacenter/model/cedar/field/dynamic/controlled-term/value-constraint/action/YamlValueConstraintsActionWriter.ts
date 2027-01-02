import { BioportalTermType } from '../../../../../types/bioportal-types/BioportalTermType';
import { JsonNode } from '../../../../../types/basic-types/JsonNode';
import { ControlledTermAction } from './ControlledTermAction';
import { AbstractYamlControlledTermValueConstraintWriter } from '../AbstractYamlControlledTermValueConstraintWriter';
import { YamlKeys } from '../../../../../constants/YamlKeys';
import { YamlWriterBehavior } from '../../../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlValueConstraintsActionWriter extends AbstractYamlControlledTermValueConstraintWriter {
  public constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override getAsJsonNode(action: ControlledTermAction): JsonNode {
    const ret = JsonNode.getEmpty();
    ret[YamlKeys.action] = action.action;
    if (action.to !== null) {
      ret[YamlKeys.Controlled.to] = action.to;
    }
    ret[YamlKeys.Controlled.termIri] = this.atomicWriter.write(action.termUri);
    const listed = action.type.getJsonValue() === BioportalTermType.VALUE.getJsonValue();
    const binding = this.binding(ret, 'yaml', action.source, listed);
    binding[listed ? YamlKeys.Controlled.sourceServiceUri : YamlKeys.Controlled.serviceUri] = this.atomicWriter.write(action.sourceUri);
    return ret;
  }
}
