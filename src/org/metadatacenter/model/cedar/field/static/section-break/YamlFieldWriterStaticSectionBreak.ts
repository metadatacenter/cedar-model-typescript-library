import { YamlStaticFieldWriter } from '../YamlStaticFieldWriter';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';
import { YamlKeys } from '../../../constants/YamlKeys';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { StaticSectionBreakField } from './StaticSectionBreakField';

export class YAMLFieldWriterStaticSectionsBreak extends YamlStaticFieldWriter {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  protected override expandUINodeForYAML(field: StaticSectionBreakField): JsonNode {
    if (field.content !== null && field.content !== '') {
      return { [YamlKeys.content]: field.content };
    } else {
      return JsonNode.getEmpty();
    }
  }
}
