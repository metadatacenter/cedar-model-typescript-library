import { YamlTemplateFieldWriterInternal } from '../../../../../io/writer/yaml/YamlTemplateFieldWriterInternal';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { CedarYamlWriters } from '../../../../../io/writer/yaml/CedarYamlWriters';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlKeys } from '../../../constants/YamlKeys';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { EmailField } from './EmailField';

export class YamlFieldWriterEmail extends YamlTemplateFieldWriterInternal {
  constructor(behavior: YamlWriterBehavior, writers: CedarYamlWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNodeForYAML(vcNode: JsonNode, field: EmailField, _childInfo: ChildDeploymentInfo): void {
    DefaultValueSerialization.writeLiteral(vcNode, YamlKeys.default, field.valueConstraints.defaultValue);
    if (field.valueConstraints.minLength !== null) {
      vcNode[YamlKeys.minLength] = field.valueConstraints.minLength;
    }
    if (field.valueConstraints.maxLength !== null) {
      vcNode[YamlKeys.maxLength] = field.valueConstraints.maxLength;
    }
  }
}
