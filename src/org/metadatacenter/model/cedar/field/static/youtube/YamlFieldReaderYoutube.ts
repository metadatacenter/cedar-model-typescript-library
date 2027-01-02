import { yamlInteger } from '../../../../../io/reader/yaml/YamlFieldValues';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { optionalText } from '../../../../../io/reader/yaml/YamlFieldValues';
import { StaticYoutubeField } from './StaticYoutubeField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { StaticYoutubeFieldImpl } from './StaticYoutubeFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';

export class YamlFieldReaderYoutube extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): StaticYoutubeField {
    const field = StaticYoutubeFieldImpl.buildEmpty();
    field.videoId = optionalText(fieldSourceObject, YamlKeys.content, path);
    if (path.getLastComponent() === null) {
      field.width = yamlInteger(fieldSourceObject, YamlKeys.width, path);
      field.height = yamlInteger(fieldSourceObject, YamlKeys.height, path);
    }
    return field;
  }
}
