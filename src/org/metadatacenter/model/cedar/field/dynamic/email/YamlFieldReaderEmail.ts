import { mutable } from '../../../ModelCopies';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { yamlNumberSpelling } from '../../../../../io/reader/yaml/YamlSourcePolicy';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { EmailField } from './EmailField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { EmailFieldImpl } from './EmailFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { YamlKeys } from '../../../constants/YamlKeys';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';

export class YamlFieldReaderEmail extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): EmailField {
    const field = EmailFieldImpl.buildEmpty();
    mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);
    mutable(field.valueConstraints).minLength = ReaderUtil.getJavaIntOrNull(
      fieldSourceObject,
      YamlKeys.minLength,
      path,
      yamlNumberSpelling(fieldSourceObject, YamlKeys.minLength),
    );
    mutable(field.valueConstraints).maxLength = ReaderUtil.getJavaIntOrNull(
      fieldSourceObject,
      YamlKeys.maxLength,
      path,
      yamlNumberSpelling(fieldSourceObject, YamlKeys.maxLength),
    );
    return field;
  }
}
