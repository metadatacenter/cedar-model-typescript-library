import { YamlTemplateFieldWriterInternal } from '../../../../../io/writer/yaml/YamlTemplateFieldWriterInternal';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlFieldWriterAttributeValue extends YamlTemplateFieldWriterInternal {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }
}
