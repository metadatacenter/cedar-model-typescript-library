import { JsonNode } from '../../../types/basic-types/JsonNode';
import { CedarModel } from '../../../constants/CedarModel';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { TemporalField } from './TemporalField';
import { JsonTemplateFieldWriterInternal } from '../../../../../io/writer/json/JsonTemplateFieldWriterInternal';
import { JsonWriterBehavior } from '../../../../../behavior/JsonWriterBehavior';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { SchemaJsonWriters } from '../../../../../io/writer/json/SchemaJsonWriters';
import { JsonSchema } from '../../../constants/JsonSchema';
import { TemporalDefaultValueValidator } from './TemporalDefaultValueValidator';

export class JsonFieldWriterTemporal extends JsonTemplateFieldWriterInternal {
  constructor(behavior: JsonWriterBehavior, writers: SchemaJsonWriters) {
    super(behavior, writers);
  }

  override expandUINode(uiNode: JsonNode, field: TemporalField, childInfo: ChildDeploymentInfo): void {
    // A temporal field has a granularity, at any depth. Java cannot build one without it, and both
    // readers refuse a document that states none.
    if (field.temporalGranularity === TemporalGranularity.NULL) {
      throw new Error('A temporal field must have a granularity.');
    }
    super.expandUINode(uiNode, field, childInfo);
    const migrated = field.valueConstraints.temporalGranularity !== TemporalGranularity.NULL;
    if (!migrated) uiNode[CedarModel.temporalGranularity] = this.atomicWriter.write(field.temporalGranularity);
    if (TemporalGranularity.hasTime(field.temporalGranularity)) {
      if (field.inputTimeFormat !== TimeFormat.NULL) {
        uiNode[CedarModel.inputTimeFormat] = this.atomicWriter.write(field.inputTimeFormat);
      }
      if (!migrated && field.timezoneEnabled !== null) {
        uiNode[CedarModel.timezoneEnabled] = field.timezoneEnabled;
      }
    }
  }

  override expandValueConstraintsNode(vcNode: JsonNode, field: TemporalField, childInfo: ChildDeploymentInfo): void {
    TemporalDefaultValueValidator.assertField(field);
    if (field.valueConstraints.temporalGranularity !== TemporalGranularity.NULL) {
      vcNode.temporalGranularity = field.temporalGranularity.getValue();
      if (field.timezoneEnabled !== null) vcNode.timezoneEnabled = field.timezoneEnabled;
    }
    vcNode[CedarModel.temporalType] = this.atomicWriter.write(field.valueConstraints.temporalType);
    if (field.valueConstraints.defaultValue != null && field.valueConstraints.defaultValue !== '') {
      vcNode[CedarModel.defaultValue] = field.valueConstraints.defaultValue;
    }
    super.expandValueConstraintsNode(vcNode, field, childInfo);
  }

  override expandRequiredNode(requiredObject: JsonNode): void {
    requiredObject[JsonSchema.required] = [JsonSchema.atValue, JsonSchema.atType];
  }
}
