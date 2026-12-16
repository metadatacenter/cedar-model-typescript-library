import { YamlArtifactReaderResult } from './YamlArtifactReaderResult';
import { ValueConstraint } from '../../../model/cedar/value-constraint/ValueConstraint';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';

export class YamlValueConstraintReaderResult extends YamlArtifactReaderResult {
  public constructor(valueConstraint: ValueConstraint, parsingResult: YamlArtifactParsingResult, valueConstraintSourceObject: JsonNode) {
    super(valueConstraint, parsingResult, valueConstraintSourceObject);
  }

  get valueConstraint(): ValueConstraint {
    return this._artifact as ValueConstraint;
  }

  get valueConstraintSourceObject(): JsonNode {
    return this._artifactSourceObject;
  }
}
