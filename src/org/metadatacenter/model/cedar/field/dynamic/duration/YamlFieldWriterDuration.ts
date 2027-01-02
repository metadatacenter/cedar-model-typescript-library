import { isGranularityKey, yamlGranularity } from '../../../constants/YamlGranularity';
import { durationKeys } from '../../../../../policy/DurationPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { DurationField } from './DurationField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldWriterInternal } from '../../../../../io/writer/yaml/YamlTemplateFieldWriterInternal';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlFieldWriterDuration extends YamlTemplateFieldWriterInternal {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNodeForYAML(vcNode: JsonNode, field: DurationField, _childInfo: ChildDeploymentInfo): void {
    const c = field.valueConstraints;
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'duration' }, _valueConstraints: { ...c } });
    if (!field.hasValueConstraintRef()) {
      vcNode.datatype = c.durationType;
      for (const k of durationKeys) if (c[k] != null) vcNode[k] = isGranularityKey(k) ? yamlGranularity(c[k]) : c[k];
    }
    if (c.defaultValue !== null) vcNode.default = c.defaultValue;
  }
}
