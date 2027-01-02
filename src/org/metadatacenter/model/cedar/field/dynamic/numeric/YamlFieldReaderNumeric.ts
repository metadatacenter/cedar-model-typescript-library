import { assertDatatypeName } from '../../../../../io/reader/yaml/YamlFieldValues';
import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { mutable } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { yamlNumberSpelling } from '../../../../../io/reader/yaml/YamlSourcePolicy';
import { NumericField } from './NumericField';
import { NumberType } from '../../../types/wrapped-types/NumberType';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { NumericFieldImpl } from './NumericFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { NumericDefaultValueValidator } from './NumericDefaultValueValidator';
import { TextPolicy } from '../../../../../policy/TextPolicy';

export class YamlFieldReaderNumeric extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): NumericField {
    const field = NumericFieldImpl.buildEmpty();

    if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.constraint)) {
      mutable(field.valueConstraints).defaultValue = ReaderUtil.getNumericDefault(fieldSourceObject, YamlKeys.default);
      return field;
    }

    // Only override the type when the YAML states one, so an unspecified datatype
    // keeps the empty field's default of xsd:decimal. This matches
    // JsonFieldReaderNumeric, which guards the same assignment, and the Java
    // library, whose JSON and YAML readers both default a missing numeric type to
    // xsd:decimal. Assigning unconditionally clobbered that default with null on
    // the YAML side, so the same numeric field read as JSON and as YAML disagreed.
    const datatype = Object.hasOwn(fieldSourceObject, YamlKeys.datatype) ? fieldSourceObject[YamlKeys.datatype] : null;
    if (datatype !== null) {
      const numberType = NumberType.forDatatype(datatype, path.add(YamlKeys.datatype));
      assertDatatypeName(fieldSourceObject, numberType.getValue(), path);
      mutable(field.valueConstraints).numberType = numberType;
    }
    mutable(field.valueConstraints).minValue = ReaderUtil.getExactNumber(fieldSourceObject, YamlKeys.minValue);
    mutable(field.valueConstraints).maxValue = ReaderUtil.getExactNumber(fieldSourceObject, YamlKeys.maxValue);
    mutable(field.valueConstraints).decimalPlaces = ReaderUtil.getJavaIntOrNull(
      fieldSourceObject,
      YamlKeys.decimalPlaces,
      path,
      yamlNumberSpelling(fieldSourceObject, YamlKeys.decimalPlaces),
    );
    const unit = ReaderUtil.getText(fieldSourceObject, YamlKeys.unit);
    if (unit !== null && TextPolicy.isBlank(unit)) {
      throw new Error(`unit must not be blank at ${path.add(YamlKeys.unit).toPointer()}.`);
    }
    mutable(field.valueConstraints).unitOfMeasure = unit;
    mutable(field.valueConstraints).defaultValue = ReaderUtil.getNumericDefault(fieldSourceObject, YamlKeys.default);
    NumericDefaultValueValidator.assertValid(
      field.valueConstraints.numberType,
      field.valueConstraints.defaultValue,
      field.valueConstraints.minValue,
      field.valueConstraints.maxValue,
    );
    return field;
  }
}
