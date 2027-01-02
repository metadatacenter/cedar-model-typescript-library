import { yamlChoices } from './YamlFieldValues';
import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { TemplateField } from '../../../model/cedar/field/TemplateField';
import { UnknownTemplateField } from '../../../model/cedar/field/UnknownTemplateField';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { ListField } from '../../../model/cedar/field/dynamic/list/ListField';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { ListOption } from '../../../model/cedar/field/dynamic/list/ListOption';
import { DefaultValueSerialization } from '../../../model/cedar/field/DefaultValueSerialization';
import { ChoiceDefaultValueValidator } from '../../../model/cedar/field/ChoiceDefaultValueValidator';

export abstract class YamlTemplateFieldTypeSpecificReader {
  public read(
    _fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    _path: JsonPath,
  ): TemplateField {
    return ModelDrafts.create(() => UnknownTemplateField.build());
  }

  /**
   * A list field's value constraints are its options and, when one is set, the value the field takes
   * by default. The writer emits the default as `default` beside the options; leaving it unread made
   * writing what had just been read drop it.
   */
  protected static readAndStoreListValueConstraints(fieldSourceObject: JsonNode, field: ListField, path: JsonPath) {
    mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromYaml(fieldSourceObject, YamlKeys.default);
    for (const { label, selected, stated } of yamlChoices(fieldSourceObject, path)) {
      const option = ModelDrafts.create(() => new ListOption(label, selected, stated));
      mutable(field.valueConstraints.literals).push(option);
    }
    // A repeating single-select list still accepts just one selection per occurrence.
    ChoiceDefaultValueValidator.assertYaml(field.valueConstraints, field.multipleChoice ? 'multiple' : 'single');
  }
}
