import { mutable } from '../../../ModelCopies';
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
import { TextPolicy } from '../../../../../policy/TextPolicy';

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
      const numberTypeString = Object.hasOwn(valueConstraints, CedarModel.numberType) ? valueConstraints[CedarModel.numberType] : null;
      if (numberTypeString !== null) {
        mutable(field.valueConstraints).numberType = NumberType.forDatatype(
          numberTypeString,
          path.add(CedarModel.valueConstraints, CedarModel.numberType),
        );
      }
      mutable(field.valueConstraints).minValue = ReaderUtil.getExactNumber(valueConstraints, CedarModel.minValue);
      mutable(field.valueConstraints).maxValue = ReaderUtil.getExactNumber(valueConstraints, CedarModel.maxValue);
      mutable(field.valueConstraints).decimalPlaces = ReaderUtil.getJsonJavaIntOrNull(
        valueConstraints,
        CedarModel.decimalPlace,
        path.add(CedarModel.valueConstraints),
      );
      const unit = ReaderUtil.getText(valueConstraints, CedarModel.unitOfMeasure);
      if (unit !== null && TextPolicy.isBlank(unit)) {
        throw new Error(
          `unitOfMeasure must not be blank at ${path.add(CedarModel.valueConstraints, CedarModel.unitOfMeasure).toPointer()}.`,
        );
      }
      mutable(field.valueConstraints).unitOfMeasure = unit;
      mutable(field.valueConstraints).defaultValue = ReaderUtil.getNumericDefault(valueConstraints, CedarModel.defaultValue);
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
