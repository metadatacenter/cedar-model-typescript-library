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
    mutable(container).pav_createdBy = CedarUser.forValue(ReaderUtil.getString(sourceObject, JsonSchema.pavCreatedBy));
    mutable(container).pav_createdOn = IsoDate.forValue(JsonAbstractArtifactReader.getTimestamp(sourceObject, JsonSchema.pavCreatedOn));
    mutable(container).oslc_modifiedBy = CedarUser.forValue(ReaderUtil.getString(sourceObject, JsonSchema.oslcModifiedBy));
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

  protected readAnnotations(artifact: AbstractArtifact, artifactSourceObject: JsonNode) {
    const annotations = ModelDrafts.create(() => new Annotations());
    const annotationsNode: JsonNode | null = ReaderUtil.getNodeOrNull(artifactSourceObject, CedarModel.annotations);
    if (annotationsNode !== null) {
      if (typeof annotationsNode !== 'object' || Array.isArray(annotationsNode)) {
        throw new Error('The annotations must be an object at /_annotations');
      }
      // As Java's model reads them: a value stating @value is a literal, which is a string, and one
      // stating only @id an IRI, which is absolute.
      Object.keys(annotationsNode).forEach((key) => {
        const raw = annotationsNode[key];
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
          throw new Error(`Value of annotation must be an object at /_annotations/${key}`);
        }
        const annotationNode: JsonNode = ReaderUtil.getNode(annotationsNode, key);
        if (Object.hasOwn(annotationNode, JsonSchema.atValue)) {
          const atValue: unknown = annotationNode[JsonSchema.atValue];
          if (typeof atValue !== 'string') throw new Error(`The @value of an annotation must be a string at /_annotations/${key}`);
          annotations.add(ModelDrafts.create(() => new AnnotationAtValue(key, atValue)));
        } else if (Object.hasOwn(annotationNode, JsonSchema.atId)) {
          const atId: unknown = annotationNode[JsonSchema.atId];
          if (typeof atId !== 'string') throw new Error(`The @id of an annotation must be an IRI at /_annotations/${key}`);
          ReaderUtil.assertIdentifier(atId, `/_annotations/${key}/@id`);
          annotations.add(ModelDrafts.create(() => new AnnotationAtId(key, atId)));
        } else {
          throw new Error(`Value of annotation must contain an @id or @value at /_annotations/${key}`);
        }
      });
    }
    if (annotations.getSize() > 0) {
      mutable(artifact).annotations = annotations;
    }
  }
}
