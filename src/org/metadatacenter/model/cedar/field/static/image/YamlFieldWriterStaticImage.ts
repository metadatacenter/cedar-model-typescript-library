import { JsonNode } from '../../../types/basic-types/JsonNode';
import { StaticImageField } from './StaticImageField';
import { YamlStaticFieldWriter } from '../YamlStaticFieldWriter';
import { YamlKeys } from '../../../constants/YamlKeys';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlFieldWriterStaticImage extends YamlStaticFieldWriter {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  protected override expandUINodeForYAML(field: StaticImageField): JsonNode {
    const ret = JsonNode.getEmpty();
    if (field.content !== null && field.content !== '') {
      ret[YamlKeys.content] = field.content;
    }
    return ret;
  }

  protected override expandSizeForYAML(field: StaticImageField): JsonNode {
    const ret = JsonNode.getEmpty();
    if (field.width !== null) {
      ret[YamlKeys.width] = field.width;
    }
    if (field.height !== null) {
      ret[YamlKeys.height] = field.height;
    }
    return ret;
  }
}
