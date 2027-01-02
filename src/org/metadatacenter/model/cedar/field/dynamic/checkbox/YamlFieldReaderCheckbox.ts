import { yamlChoices } from '../../../../../io/reader/yaml/YamlFieldValues';
import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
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
    path: JsonPath,
  ): CheckboxField {
    const field = CheckboxFieldImpl.buildEmpty();
    mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);

    for (const { label, selected, stated } of yamlChoices(fieldSourceObject, path)) {
      const option = ModelDrafts.create(() => new CheckboxOption(label, selected, stated));
      mutable(field.valueConstraints.literals).push(option);
    }
    ChoiceDefaultValueValidator.assertYaml(field.valueConstraints, 'multiple');
    return field;
  }
}
