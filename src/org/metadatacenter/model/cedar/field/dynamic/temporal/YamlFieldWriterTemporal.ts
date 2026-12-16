import { JsonNode } from '../../../types/basic-types/JsonNode';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { TemporalField } from './TemporalField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldWriterInternal } from '../../../../../io/writer/yaml/YamlTemplateFieldWriterInternal';
import { YamlKeys } from '../../../constants/YamlKeys';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { CedarYamlWriters } from '../../../../../io/writer/yaml/CedarYamlWriters';
import { TemporalDefaultValueValidator } from './TemporalDefaultValueValidator';

export class YamlFieldWriterTemporal extends YamlTemplateFieldWriterInternal {
  constructor(behavior: YamlWriterBehavior, writers: CedarYamlWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNodeForYAML(vcNode: JsonNode, field: TemporalField, _childInfo: ChildDeploymentInfo): void {
    // A temporal field has a granularity, at any depth and in either form. Java cannot build one
    // without it, and both readers refuse a document that states none.
    const migrated = field.valueConstraints.temporalGranularity !== TemporalGranularity.NULL;
    const shared = field.hasValueConstraintRef() && (migrated || field.temporalGranularity === TemporalGranularity.NULL);
    if (!shared && field.temporalGranularity === TemporalGranularity.NULL) {
      throw new Error('A temporal field must have a granularity.');
    }
    // An unresolved bound field does not know its datatype yet; resolution checks its default.
    if (!field.isUnresolvedValueConstraint()) {
      TemporalDefaultValueValidator.assertField(field);
    }
    // A bound field names its definition with `constraint` and never repeats the datatype inline.
    if (!field.hasValueConstraintRef()) {
      vcNode[YamlKeys.datatype] = this.atomicWriter.write(field.valueConstraints.temporalType);
    }
    if (!shared) {
      vcNode[YamlKeys.granularity] = this.atomicWriter.write(field.temporalGranularity);
      // Without a timezone key a migrated date would read back as a legacy UI setting.
      if (migrated && field.timezoneEnabled === null) vcNode[YamlKeys.temporalRules] = true;
    }
    if (field.valueConstraints.defaultValue != null && field.valueConstraints.defaultValue !== '') {
      vcNode[YamlKeys.default] = field.valueConstraints.defaultValue;
    }
    if (
      field.temporalGranularity !== TemporalGranularity.YEAR &&
      field.temporalGranularity !== TemporalGranularity.MONTH &&
      field.temporalGranularity !== TemporalGranularity.DAY
    ) {
      if (field.inputTimeFormat !== TimeFormat.NULL) {
        vcNode[YamlKeys.inputTimeFormat] = this.atomicWriter.write(field.inputTimeFormat);
      }
      // Written as the field states it, false included, and left out when the field states nothing,
      // as the JSON leaves it out.
      if (!shared && field.timezoneEnabled !== null) {
        vcNode[migrated ? 'timezoneEnabled' : YamlKeys.inputTimeZone] = field.timezoneEnabled;
      }
    }
  }
}
