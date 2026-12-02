import { SchemaExtensions } from '../../../model/cedar/SchemaExtensions';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { AbstractSchemaArtifact, internalNameFor, SchemaArtifactKind } from '../../../model/cedar/AbstractSchemaArtifact';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { ReaderUtil } from '../ReaderUtil';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { TemplateProperty } from '../../../model/cedar/constants/TemplateProperty';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../model/cedar/types/wrapped-types/PavVersion';
import { BiboStatus } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { JsonArtifactReaderResult } from './JsonArtifactReaderResult';
import { JsonAbstractArtifactReader } from './JsonAbstractArtifactReader';

export abstract class JsonAbstractSchemaArtifactReader extends JsonAbstractArtifactReader {
  protected constructor(behavior: JsonReaderBehavior) {
    super(behavior);
  }

  public abstract readFromString(artifactSourceString: string): JsonArtifactReaderResult;

  /** The word a composed title puts between the artifact's name and "schema". */
  protected abstract artifactTypeWord(): SchemaArtifactKind;

  /**
   * The keys Java reads as text that a schema artifact states: its name, its description and the title
   * of its JSON Schema. A value that is not a string is refused, as Java refuses it. Java also refuses
   * an artifact that leaves one out or states null, which these readers still open.
   */
  private static readonly TEXT_KEYS: ReadonlyArray<string> = [JsonSchema.schemaName, JsonSchema.schemaDescription, TemplateProperty.title];

  protected readNonReportableAttributes(container: AbstractSchemaArtifact, sourceObject: JsonNode): void {
    JsonAbstractSchemaArtifactReader.TEXT_KEYS.forEach((key) => ReaderUtil.getText(sourceObject, key));
    container.extensions = SchemaExtensions.fromJson(sourceObject);
    super.readNonReportableAttributes(container, sourceObject);
    // `title` is composed from the name, not read: it names the JSON Schema constraining instances
    // of the artifact and says nothing an author decided. Reading whatever a document supplied let
    // the same artifact be read one way from JSON and another from YAML, where it has always been
    // composed. `description` is the author's and is read.
    container.title = container.schema_name === null ? null : internalNameFor(container.schema_name, this.artifactTypeWord());
    container.description = ReaderUtil.getText(sourceObject, TemplateProperty.description);
    container.schema_schemaVersion = SchemaVersion.forValue(ReaderUtil.getString(sourceObject, JsonSchema.schemaVersion));
    container.pav_version = PavVersion.forValue(ReaderUtil.getString(sourceObject, JsonSchema.pavVersion));
    container.bibo_status = BiboStatus.forJsonStatus(
      Object.hasOwn(sourceObject, JsonSchema.biboStatus) ? sourceObject[JsonSchema.biboStatus] : undefined,
    );
    // Older Designer/exporter generations wrote an empty string when no source artifact existed. A
    // compatibility reader still opens that; a strict one refuses it, as Java does.
    container.pav_derivedFrom = CedarArtifactId.forValue(
      ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.pavDerivedFrom, this.lenient),
    );
    // A generation of the CLI wrote its own version number here, where an artifact belongs. A
    // compatibility reader still opens what it wrote; a strict one refuses it, as Java does.
    container.pav_previousVersion = CedarArtifactId.forValue(
      this.lenient
        ? ReaderUtil.getString(sourceObject, JsonSchema.pavPreviousVersion)
        : ReaderUtil.getIdentifier(sourceObject, JsonSchema.pavPreviousVersion),
    );
    container.schema_identifier = ReaderUtil.getString(sourceObject, JsonSchema.schemaIdentifier);
  }
}
