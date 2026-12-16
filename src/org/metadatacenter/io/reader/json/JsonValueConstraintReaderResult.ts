import { JsonArtifactReaderResult } from './JsonArtifactReaderResult';
import { ValueConstraint } from '../../../model/cedar/value-constraint/ValueConstraint';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';

export class JsonValueConstraintReaderResult extends JsonArtifactReaderResult {
  public constructor(valueConstraint: ValueConstraint, parsingResult: JsonArtifactParsingResult, valueConstraintSourceObject: JsonNode) {
    super(valueConstraint, parsingResult, valueConstraintSourceObject);
  }

  get valueConstraint(): ValueConstraint {
    return this._artifact as ValueConstraint;
  }

  get valueConstraintSourceObject(): JsonNode {
    return this._artifactSourceObject;
  }
}
