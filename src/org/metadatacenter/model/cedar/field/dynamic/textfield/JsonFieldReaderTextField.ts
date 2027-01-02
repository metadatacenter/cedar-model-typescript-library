import { mutable } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { TextField } from './TextField';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { TextFieldImpl } from './TextFieldImpl';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { TextPolicy } from '../../../../../policy/TextPolicy';

export class JsonFieldReaderTextField extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): TextField {
    const field = TextFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);

    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromNode(valueConstraints, CedarModel.defaultValue);
      mutable(field.valueConstraints).minLength = ReaderUtil.getJsonJavaIntOrNull(
        valueConstraints,
        CedarModel.minLength,
        path.add(CedarModel.valueConstraints),
      );
      mutable(field.valueConstraints).maxLength = ReaderUtil.getJsonJavaIntOrNull(
        valueConstraints,
        CedarModel.maxLength,
        path.add(CedarModel.valueConstraints),
      );
      const regex = ReaderUtil.getText(valueConstraints, CedarModel.regex);
      if (regex !== null && TextPolicy.isBlank(regex)) {
        throw new Error(`regex must not be blank at ${path.add(CedarModel.valueConstraints, CedarModel.regex).toPointer()}.`);
      }
      mutable(field.valueConstraints).regex = regex;
    }
    return field;
  }
}
