import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { BooleanField } from './BooleanField';
import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { JsonSchema } from '../../../constants/JsonSchema';
import { JsonTemplateFieldContentDynamic } from '../../../util/serialization/JsonTemplateFieldContentDynamic';

export class JsonFieldWriterBoolean extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: BooleanField, childInfo: ChildDeploymentInfo): void {
    const c = field.valueConstraints;
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'boolean' }, _valueConstraints: { ...c } });
    vcNode.booleanType = c.booleanType;
    // Compare with null: a false default is written.
    if (c.defaultValue !== null) vcNode.defaultValue = c.defaultValue;
    super.expandValueConstraintsNode(vcNode, field, childInfo);
  }

  override expandPropertiesNode(propertiesObject: JsonNode): void {
    propertiesObject[JsonSchema.properties] = JsonTemplateFieldContentDynamic.createPropertiesBoolean();
  }

  override expandRequiredNode(requiredObject: JsonNode): void {
    requiredObject[JsonSchema.required] = [JsonSchema.atValue, JsonSchema.atType];
  }
}
