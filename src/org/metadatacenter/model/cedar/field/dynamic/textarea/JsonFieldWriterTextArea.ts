import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { CedarModel } from '../../../constants/CedarModel';
import { AbstractChildDeploymentInfo } from '../../../deployment/AbstractChildDeploymentInfo';
import { TextArea } from './TextArea';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';

export class JsonFieldWriterTextArea extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  protected expandValueConstraintsNode(vcNode: JsonNode, field: TextArea, childInfo: AbstractChildDeploymentInfo): void {
    DefaultValueSerialization.writeLiteral(vcNode, CedarModel.defaultValue, field.valueConstraints.defaultValue);
    if (field.valueConstraints.minLength !== null) {
      vcNode[CedarModel.minLength] = field.valueConstraints.minLength;
    }
    if (field.valueConstraints.maxLength !== null) {
      vcNode[CedarModel.maxLength] = field.valueConstraints.maxLength;
    }
    super.expandValueConstraintsNode(vcNode, field, childInfo);
  }
}
