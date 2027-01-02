import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { StaticImageField } from './StaticImageField';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { StaticImageFieldImpl } from './StaticImageFieldImpl';

import { StandaloneIriPolicy } from '../../../../../policy/StandaloneIriPolicy';

export class JsonFieldReaderImage extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): StaticImageField {
    const field = StaticImageFieldImpl.buildEmpty();
    const uiNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.ui);
    const content = ReaderUtil.getString(uiNode, CedarModel.content);
    if (content !== null && content !== '') {
      StandaloneIriPolicy.assertStandalone(content, path.add(CedarModel.ui, CedarModel.content).toPointer());
    }
    field.content = content;
    const sizeNode = ReaderUtil.getNode(uiNode, CedarModel.size);
    field.width = ReaderUtil.getNumber(sizeNode, CedarModel.width);
    field.height = ReaderUtil.getNumber(sizeNode, CedarModel.height);
    return field;
  }
}
