import { JsonNode } from '../../../types/basic-types/JsonNode';
import { YamlStaticFieldWriter } from '../YamlStaticFieldWriter';
import { StaticYoutubeField } from './StaticYoutubeField';
import { YamlKeys } from '../../../constants/YamlKeys';
import { YamlWriterBehavior } from '../../../../../behavior/YamlWriterBehavior';
import { SchemaYamlWriters } from '../../../../../io/writer/yaml/SchemaYamlWriters';

export class YamlFieldWriterStaticYoutube extends YamlStaticFieldWriter {
  constructor(behavior: YamlWriterBehavior, writers: SchemaYamlWriters) {
    super(behavior, writers);
  }

  protected override expandUINodeForYAML(field: StaticYoutubeField): JsonNode {
    const ret = JsonNode.getEmpty();
    if (field.videoId !== null && field.videoId !== '') {
      ret[YamlKeys.content] = field.videoId;
    }
    return ret;
  }

  protected override expandSizeForYAML(field: StaticYoutubeField): JsonNode {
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
