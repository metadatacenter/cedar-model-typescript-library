import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ListField } from './ListField';
import { ListOption } from './ListOption';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { MultipleChoiceListFieldImpl } from '../list-multiple-choice/MultipleChoiceListFieldImpl';
import { SingleChoiceListFieldImpl } from '../list-single-choice/SingleChoiceListFieldImpl';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { ChoiceDefaultValueValidator } from '../../ChoiceDefaultValueValidator';

export class JsonFieldReaderList extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): ListField {
    let field: ListField = SingleChoiceListFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);

    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      // `multipleChoice` says whether an answer can select several options, and a repeating list can
      // state it false. A list that does not state it selects several when its parent declares it as
      // an array, as the Java reader and both validators take it.
      const multipleChoice: boolean = Object.hasOwn(valueConstraints, CedarModel.multipleChoice)
        ? ReaderUtil.getBoolean(valueConstraints, CedarModel.multipleChoice)
        : childInfo.multiInstance;
      if (multipleChoice) {
        field = MultipleChoiceListFieldImpl.buildEmpty();
      }
      mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromNode(valueConstraints, CedarModel.defaultValue);
      const literals: Array<JsonNode> = this.readLiteralNodes(valueConstraints, path);
      if (literals !== null) {
        literals.forEach((literal) => {
          const label = ReaderUtil.getString(literal, CedarModel.label);
          const selectedByDefault = ReaderUtil.getBoolean(literal, CedarModel.selectedByDefault);
          const statesSelectedByDefault = Object.hasOwn(literal, CedarModel.selectedByDefault);
          if (label != null) {
            const option = ModelDrafts.create(() => new ListOption(label, selectedByDefault, statesSelectedByDefault));
            mutable(field.valueConstraints.literals).push(option);
          }
        });
      }
    }
    ChoiceDefaultValueValidator.assertValid(field.valueConstraints);
    return field;
  }
}
