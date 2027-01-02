import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { TextPolicy } from '../../../policy/TextPolicy';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { ReaderUtil } from '../ReaderUtil';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarUser } from '../../../model/cedar/types/cedar-types/CedarUser';
import { IsoDate } from '../../../model/cedar/types/wrapped-types/IsoDate';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { JsonArtifactReaderResult } from './JsonArtifactReaderResult';
import { AbstractArtifact } from '../../../model/cedar/AbstractArtifact';
import { Annotations } from '../../../model/cedar/annotation/Annotations';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { AnnotationAtId } from '../../../model/cedar/annotation/AnnotationAtId';
import { AnnotationAtValue } from '../../../model/cedar/annotation/AnnotationAtValue';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';

export abstract class JsonAbstractArtifactReader {
  /**
   * An artifact or occurrence `@id` written as an empty string.
   *
   * A document carries it where one has not been assigned — half the element occurrences in the shared
   * corpus once did — and reading it as though the key were absent hides that from whoever wrote it,
   * then writes `null` back in its place. The value for an identifier not yet assigned is `null`.
   *
   * The validator's URI format accepts the empty relative reference, so the reader states the rule
   * the schema cannot. Optional `pav:derivedFrom` is deliberately different: legacy empty values are
   * accepted as absence so stored production artifacts can open, then omitted by the writer.
   */
  protected static refuseEmptyIdentifier(sourceObject: JsonNode, key: string = JsonSchema.atId): void {
    const raw = Object.hasOwn(sourceObject, key) ? (sourceObject[key] as string | null) : null;
    if (raw !== null && typeof raw !== 'string') {
      throw new Error(`Invalid URI at "${key}": expected a string.`);
    }
    if (raw !== null && TextPolicy.isBlank(raw)) {
      throw new Error(`An empty string is not a URI at "${key}"; write null or leave the key out where there is no value.`);
    }
    ReaderUtil.assertIri(raw, key);
  }

  protected behavior: JsonReaderBehavior;
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.NULL;

  /** Whether this reader opens the known legacy forms rather than refusing them. */
  protected get lenient(): boolean {
    return this.behavior.useWarningForKnownIssues();
  }

  protected constructor(behavior: JsonReaderBehavior) {
    this.behavior = behavior;
  }

  public abstract readFromString(artifactSourceString: string): JsonArtifactReaderResult;

  protected readNonReportableAttributes(container: AbstractArtifact, sourceObject: JsonNode): void {
    JsonAbstractArtifactReader.refuseEmptyIdentifier(sourceObject);
    mutable(container).at_id = CedarArtifactId.forValue(ReaderUtil.getString(sourceObject, JsonSchema.atId));
    mutable(container).schema_name = ReaderUtil.getString(sourceObject, JsonSchema.schemaName);
    mutable(container).schema_description = ReaderUtil.getStringOrEmpty(sourceObject, JsonSchema.schemaDescription);
    mutable(container).pav_createdBy = CedarUser.forValue(
      ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.pavCreatedBy, this.lenient),
    );
    mutable(container).pav_createdOn = IsoDate.forValue(JsonAbstractArtifactReader.getTimestamp(sourceObject, JsonSchema.pavCreatedOn));
    mutable(container).oslc_modifiedBy = CedarUser.forValue(
      ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.oslcModifiedBy, this.lenient),
    );
    mutable(container).pav_lastUpdatedOn = IsoDate.forValue(
      JsonAbstractArtifactReader.getTimestamp(sourceObject, JsonSchema.pavLastUpdatedOn),
    );
  }

  /** A provenance timestamp, which is text where it is stated, as Java's reader requires. */
  private static getTimestamp(sourceObject: JsonNode, key: string): string | null {
    const raw: unknown = Object.hasOwn(sourceObject, key) ? sourceObject[key] : null;
    if (raw !== null && typeof raw !== 'string') {
      throw new Error(`Invalid timestamp at "${key}": expected a string.`);
    }
    return raw;
  }

  protected readAnnotations(artifact: Pick<AbstractArtifact, 'annotations'>, artifactSourceObject: JsonNode, path: JsonPath) {
    if (!Object.hasOwn(artifactSourceObject, CedarModel.annotations)) return;
    const node = artifactSourceObject[CedarModel.annotations];
    const first = Annotations.jsonErrors(node)[0];
    if (first) {
      const [segments, message] = first;
      throw new Error(`${message.slice(0, -1)} at ${path.add(CedarModel.annotations, ...segments).toPointer()}`);
    }
    const annotations = ModelDrafts.create(() => new Annotations());
    for (const [key, body] of Object.entries(node as JsonNode)) {
      const entry = body as JsonNode;
      annotations.add(
        ModelDrafts.create(() =>
          Object.hasOwn(entry, JsonSchema.atId)
            ? new AnnotationAtId(key, entry[JsonSchema.atId] as string)
            : new AnnotationAtValue(key, entry[JsonSchema.atValue] as string),
        ),
      );
    }
    if (annotations.getSize() > 0) {
      mutable(artifact).annotations = annotations;
    }
  }
}
