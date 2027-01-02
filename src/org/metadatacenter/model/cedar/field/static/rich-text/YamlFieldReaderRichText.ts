import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { optionalText } from '../../../../../io/reader/yaml/YamlFieldValues';
import { StaticRichTextField } from './StaticRichTextField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { StaticRichTextFieldImpl } from './StaticRichTextFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';

export class YamlFieldReaderRichText extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): StaticRichTextField {
    const field = StaticRichTextFieldImpl.buildEmpty();
    field.content = optionalText(fieldSourceObject, YamlKeys.content, path);
    return field;
  }
}
