import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { CheckboxField } from './CheckboxField';
import { CheckboxOption } from './CheckboxOption';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { CheckboxFieldImpl } from './CheckboxFieldImpl';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { ChoiceDefaultValueValidator } from '../../ChoiceDefaultValueValidator';

export class JsonFieldReaderCheckbox extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): CheckboxField {
    const field = CheckboxFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);
    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromNode(valueConstraints, CedarModel.defaultValue);
      const literals: Array<JsonNode> = this.readLiteralNodes(valueConstraints, path);
      if (literals !== null) {
        literals.forEach((literal) => {
          const label = ReaderUtil.getString(literal, CedarModel.label);
          const selectedByDefault = ReaderUtil.getBoolean(literal, CedarModel.selectedByDefault);
          const statesSelectedByDefault = Object.hasOwn(literal, CedarModel.selectedByDefault);
          if (label != null) {
            const option = ModelDrafts.create(() => new CheckboxOption(label, selectedByDefault, statesSelectedByDefault));
            mutable(field.valueConstraints.literals).push(option);
          }
        });
      }
    }
    ChoiceDefaultValueValidator.assertValid(field.valueConstraints);
    return field;
  }
}
