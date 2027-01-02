import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { assertSingleDatatype } from '../../../../../io/reader/yaml/YamlFieldValues';
import { mutable } from '../../../ModelCopies';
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
import { TextPolicy } from '../../../../../policy/TextPolicy';

export class YamlFieldReaderTextField extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): TextField {
    const field = TextFieldImpl.buildEmpty();

    mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);
    if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.constraint)) {
      return field;
    }
    assertSingleDatatype(fieldSourceObject, 'xsd:string', path);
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
    const regex = ReaderUtil.getText(fieldSourceObject, YamlKeys.regex);
    if (regex !== null && TextPolicy.isBlank(regex)) {
      throw new Error(`regex must not be blank at ${path.add(YamlKeys.regex).toPointer()}.`);
    }
    mutable(field.valueConstraints).regex = regex;
    return field;
  }
}
