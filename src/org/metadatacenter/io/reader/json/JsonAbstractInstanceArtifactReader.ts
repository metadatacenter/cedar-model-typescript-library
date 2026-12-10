import { mutable } from '../../../model/cedar/ModelCopies';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { ReaderUtil } from '../ReaderUtil';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { JsonArtifactReaderResult } from './JsonArtifactReaderResult';
import { AbstractInstanceArtifact } from '../../../model/cedar/AbstractInstanceArtifact';
import { JsonAbstractArtifactReader } from './JsonAbstractArtifactReader';

export abstract class JsonAbstractInstanceArtifactReader extends JsonAbstractArtifactReader {
  protected constructor(behavior: JsonReaderBehavior) {
    super(behavior);
  }

  public abstract readFromString(artifactSourceString: string): JsonArtifactReaderResult;

  protected readNonReportableAttributes(container: AbstractInstanceArtifact, sourceObject: JsonNode): void {
    ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.atId, this.lenient);
    super.readNonReportableAttributes(container, sourceObject);
    mutable(container).schema_isBasedOn = CedarArtifactId.forValue(
      ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.schemaIsBasedOn, this.lenient),
    );
    // A compatibility reader treats a legacy empty `pav:derivedFrom` string as absent so the
    // writer omits it; a strict reader refuses it, matching Java.
    mutable(container).pav_derivedFrom = CedarArtifactId.forValue(
      ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.pavDerivedFrom, this.lenient),
    );
  }
}
