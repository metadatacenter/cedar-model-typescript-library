import { JsonNode } from '../../../types/basic-types/JsonNode';
import { StaticRichTextField } from './StaticRichTextField';
import { YamlStaticFieldWriter } from '../YamlStaticFieldWriter';
import { YamlKeys } from '../../../constants/YamlKeys';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlFieldWriterStaticRichText extends YamlStaticFieldWriter {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  protected override expandUINodeForYAML(field: StaticRichTextField): JsonNode {
    if (field.content !== null && field.content !== '') {
      return { [YamlKeys.content]: field.content };
    } else {
      return JsonNode.getEmpty();
    }
  }
}
