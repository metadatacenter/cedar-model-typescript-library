import { durationKeys } from '../../../../../policy/DurationPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { DurationField } from './DurationField';
import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { JsonSchema } from '../../../constants/JsonSchema';

export class JsonFieldWriterDuration extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: DurationField, childInfo: ChildDeploymentInfo): void {
    const c = field.valueConstraints;
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'duration' }, _valueConstraints: { ...c } });
    vcNode.durationType = c.durationType;
    for (const k of durationKeys) if (c[k] != null) vcNode[k] = c[k];
    if (c.defaultValue !== null) vcNode.defaultValue = c.defaultValue;
    super.expandValueConstraintsNode(vcNode, field, childInfo);
  }
  override expandRequiredNode(requiredObject: JsonNode): void {
    requiredObject[JsonSchema.required] = [JsonSchema.atValue, JsonSchema.atType];
  }
}
