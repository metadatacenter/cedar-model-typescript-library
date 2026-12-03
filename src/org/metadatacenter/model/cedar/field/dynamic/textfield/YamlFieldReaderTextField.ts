import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { TextField } from './TextField';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { yamlNumberSpelling } from '../../../../../io/reader/yaml/YamlSourcePolicy';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { TextFieldImpl } from './TextFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';

export class YamlFieldReaderTextField extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): TextField {
    const field = TextFieldImpl.buildEmpty();

    field.valueConstraints.defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);
    field.valueConstraints.minLength = ReaderUtil.getJavaIntOrNull(
      fieldSourceObject,
      YamlKeys.minLength,
      path,
      yamlNumberSpelling(fieldSourceObject, YamlKeys.minLength),
    );
    field.valueConstraints.maxLength = ReaderUtil.getJavaIntOrNull(
      fieldSourceObject,
      YamlKeys.maxLength,
      path,
      yamlNumberSpelling(fieldSourceObject, YamlKeys.maxLength),
    );
    field.valueConstraints.regex = ReaderUtil.getText(fieldSourceObject, YamlKeys.regex);
    return field;
  }
}
