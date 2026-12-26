import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { RadioField } from './RadioField';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { RadioOption } from './RadioOption';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { RadioFieldImpl } from './RadioFieldImpl';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { ChoiceDefaultValueValidator } from '../../ChoiceDefaultValueValidator';

export class JsonFieldReaderRadio extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): RadioField {
    const field = RadioFieldImpl.buildEmpty();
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
            const option = ModelDrafts.create(() => new RadioOption(label, selectedByDefault, statesSelectedByDefault));
            mutable(field.valueConstraints.literals).push(option);
          }
        });
      }
    }
    ChoiceDefaultValueValidator.assertValid(field.valueConstraints);
    return field;
  }
}
