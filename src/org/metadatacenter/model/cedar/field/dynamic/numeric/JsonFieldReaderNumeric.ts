import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { NumericField } from './NumericField';
import { NumberType } from '../../../types/wrapped-types/NumberType';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { NumericFieldImpl } from './NumericFieldImpl';
import { NumericDefaultValueValidator } from './NumericDefaultValueValidator';

export class JsonFieldReaderNumeric extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): NumericField {
    const field = NumericFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);

    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      const numberTypeString = ReaderUtil.getString(valueConstraints, CedarModel.numberType);
      if (numberTypeString !== null) {
        field.valueConstraints.numberType = NumberType.forDatatype(numberTypeString);
      }
      field.valueConstraints.minValue = ReaderUtil.getExactNumber(valueConstraints, CedarModel.minValue);
      field.valueConstraints.maxValue = ReaderUtil.getExactNumber(valueConstraints, CedarModel.maxValue);
      field.valueConstraints.decimalPlaces = ReaderUtil.getJsonJavaIntOrNull(
        valueConstraints,
        CedarModel.decimalPlace,
        path.add(CedarModel.valueConstraints),
      );
      field.valueConstraints.unitOfMeasure = ReaderUtil.getText(valueConstraints, CedarModel.unitOfMeasure);
      field.valueConstraints.defaultValue = ReaderUtil.getNumericDefault(valueConstraints, CedarModel.defaultValue);
      NumericDefaultValueValidator.assertValid(
        field.valueConstraints.numberType,
        field.valueConstraints.defaultValue,
        field.valueConstraints.minValue,
        field.valueConstraints.maxValue,
      );
    }
    return field;
  }
}
