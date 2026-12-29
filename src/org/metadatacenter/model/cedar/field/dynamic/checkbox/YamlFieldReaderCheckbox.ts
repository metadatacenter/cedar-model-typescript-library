import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CheckboxField } from './CheckboxField';
import { CheckboxOption } from './CheckboxOption';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { CheckboxFieldImpl } from './CheckboxFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { ChoiceDefaultValueValidator } from '../../ChoiceDefaultValueValidator';

export class YamlFieldReaderCheckbox extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    _path: JsonPath,
  ): CheckboxField {
    const field = CheckboxFieldImpl.buildEmpty();
    mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);

    const literals: Array<JsonNode> = ReaderUtil.getNodeList(fieldSourceObject, YamlKeys.values);
    if (literals !== null) {
      literals.forEach((literal) => {
        // An option is its label and whether it is selected by default, as in Java's reader, which
        // reads nothing more of an entry and nothing of one without a label.
        const label = ReaderUtil.getString(literal, YamlKeys.label);
        if (label != null) {
          const selectedByDefault = ReaderUtil.getBoolean(literal, YamlKeys.selected);
          const statesSelectedByDefault = Object.hasOwn(literal, YamlKeys.selected);
          const option = ModelDrafts.create(() => new CheckboxOption(label, selectedByDefault, statesSelectedByDefault));
          mutable(field.valueConstraints.literals).push(option);
        }
      });
    }
    ChoiceDefaultValueValidator.assertValid(field.valueConstraints);
    return field;
  }
}
