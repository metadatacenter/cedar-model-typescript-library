import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { CedarModel } from '../../../constants/CedarModel';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { PhoneNumberField } from './PhoneNumberField';

export class JsonFieldWriterPhoneNumber extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: PhoneNumberField, childInfo: ChildDeploymentInfo): void {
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
