import { yamlChoices } from '../../../../../io/reader/yaml/YamlFieldValues';
import { mutable, ModelDrafts } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { RadioField } from './RadioField';
import { RadioOption } from './RadioOption';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { RadioFieldImpl } from './RadioFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';
import { ChoiceDefaultValueValidator } from '../../ChoiceDefaultValueValidator';

export class YamlFieldReaderRadio extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): RadioField {
    const field = RadioFieldImpl.buildEmpty();

    mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);

    for (const { label, selected, stated } of yamlChoices(fieldSourceObject, path)) {
      const option = ModelDrafts.create(() => new RadioOption(label, selected, stated));
      mutable(field.valueConstraints.literals).push(option);
    }
    ChoiceDefaultValueValidator.assertYaml(field.valueConstraints, 'single');
    return field;
  }
}
