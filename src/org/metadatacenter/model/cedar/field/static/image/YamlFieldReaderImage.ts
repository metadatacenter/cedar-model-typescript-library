import { yamlInteger } from '../../../../../io/reader/yaml/YamlFieldValues';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { optionalText } from '../../../../../io/reader/yaml/YamlFieldValues';
import { StaticImageField } from './StaticImageField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlKeys } from '../../../constants/YamlKeys';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { StaticImageFieldImpl } from './StaticImageFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';

export class YamlFieldReaderImage extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): StaticImageField {
    const field = StaticImageFieldImpl.buildEmpty();
    field.content = optionalText(fieldSourceObject, YamlKeys.content, path);
    if (path.getLastComponent() === null) {
      field.width = yamlInteger(fieldSourceObject, YamlKeys.width, path);
      field.height = yamlInteger(fieldSourceObject, YamlKeys.height, path);
    }
    return field;
  }
}
