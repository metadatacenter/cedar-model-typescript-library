import { ModelDrafts } from '../../../model/cedar/ModelCopies';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { TemplateField } from '../../../model/cedar/field/TemplateField';
import { UnknownTemplateField } from '../../../model/cedar/field/UnknownTemplateField';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { ReaderUtil } from '../ReaderUtil';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { AbstractChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractChildDeploymentInfo';

export abstract class JsonTemplateFieldTypeSpecificReader {
  public read(
    _fieldSourceObject: JsonNode,
    _childInfo: AbstractChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    _path: JsonPath,
  ): TemplateField {
    return ModelDrafts.create(() => UnknownTemplateField.build());
  }

  /**
   * The option objects `literals` lists in a field's `_valueConstraints`. Each entry must be an object,
   * as Java's reader requires, so a null, a string or a list stated there is refused rather than
   * passed over or read as an option with no label.
   */
  protected readLiteralNodes(valueConstraints: JsonNode, path: JsonPath): JsonNode[] {
    const literals: JsonNode[] = ReaderUtil.getNodeList(valueConstraints, CedarModel.literals);
    literals.forEach((literal: unknown, index) => {
      if (literal === null || typeof literal !== 'object' || Array.isArray(literal)) {
        throw new Error(
          `Value in array must be an object at ${path.add(CedarModel.valueConstraints, CedarModel.literals, index).toPointer()}.`,
        );
      }
    });
    return literals;
  }

  protected readRequiredAndHidden(fieldSourceObject: JsonNode, childInfo: ChildDeploymentInfo): void {
    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      childInfo.requiredValue = ReaderUtil.getBoolean(valueConstraints, CedarModel.requiredValue);
      childInfo.recommendedValue = ReaderUtil.getBoolean(valueConstraints, CedarModel.ValueConstraints.recommendedValue);
    }
    const uiNode: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.ui);
    if (uiNode) {
      if (Object.hasOwn(uiNode, 'valueRecommendationEnabled')) {
        throw new Error('valueRecommendationEnabled is not supported.');
      }
      childInfo.hidden = ReaderUtil.getBoolean(uiNode, CedarModel.Ui.hidden);
      childInfo.continuePreviousLine = ReaderUtil.getBoolean(uiNode, CedarModel.Ui.continuePreviousLine);
    }
  }
}
