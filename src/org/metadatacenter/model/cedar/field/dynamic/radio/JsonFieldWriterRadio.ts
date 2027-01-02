import { JsonNode } from '../../../types/basic-types/JsonNode';
import { CedarModel } from '../../../constants/CedarModel';
import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { RadioField } from './RadioField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';

export class JsonFieldWriterRadio extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: RadioField, childInfo: ChildDeploymentInfo): void {
    DefaultValueSerialization.writeLiteral(vcNode, CedarModel.defaultValue, field.valueConstraints.defaultValue);
    this.expandLiterals(field, vcNode);
    super.expandValueConstraintsNode(vcNode, field, childInfo);
    vcNode[CedarModel.multipleChoice] = false;
  }
}
