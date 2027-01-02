import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { BooleanField } from './BooleanField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldWriterInternal } from '../../../../../io/writer/yaml/YamlTemplateFieldWriterInternal';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';
import { YamlKeys } from '../../../constants/YamlKeys';

export class YamlFieldWriterBoolean extends YamlTemplateFieldWriterInternal {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  override expandValueConstraintsNodeForYAML(vcNode: JsonNode, field: BooleanField, _childInfo: ChildDeploymentInfo): void {
    const c = field.valueConstraints;
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'boolean' }, _valueConstraints: { ...c } });
    // A bound field takes its datatype from the definition it names and does not repeat it.
    if (!field.hasValueConstraintRef()) vcNode[YamlKeys.datatype] = c.booleanType;
    // Compare with null: a false default is written.
    if (c.defaultValue !== null) vcNode[YamlKeys.default] = c.defaultValue;
  }
}
