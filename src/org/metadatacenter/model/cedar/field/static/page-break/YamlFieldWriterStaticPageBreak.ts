import { YamlStaticFieldWriter } from '../YamlStaticFieldWriter';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';
import { YamlKeys } from '../../../constants/YamlKeys';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { StaticPageBreakField } from './StaticPageBreakField';

export class YamlFieldWriterStaticPageBreak extends YamlStaticFieldWriter {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  protected override expandUINodeForYAML(field: StaticPageBreakField): JsonNode {
    if (field.content !== null && field.content !== '') {
      return { [YamlKeys.content]: field.content };
    } else {
      return JsonNode.getEmpty();
    }
  }
}
