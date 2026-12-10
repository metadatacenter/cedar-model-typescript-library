import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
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
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';

export abstract class JsonAbstractSchemaArtifactReader extends JsonAbstractArtifactReader {
  protected constructor(behavior: JsonReaderBehavior) {
    super(behavior);
  }

  public abstract readFromString(artifactSourceString: string): JsonArtifactReaderResult;

  /** The word a composed title puts between the artifact's name and "schema". */
  protected abstract artifactTypeWord(): SchemaArtifactKind;

  /**
   * The keys Java reads as text that a schema artifact states: its name, its description and the title
   * of its JSON Schema. A value that is not a string is refused, as Java refuses it.
   */
  private static readonly TEXT_KEYS: ReadonlyArray<string> = [JsonSchema.schemaName, JsonSchema.schemaDescription, TemplateProperty.title];

  /**
   * Refuse a template, an element or a field that does not state its title, its name and its
   * description, wherever it sits in the document. The meta-schema requires all three, and Java's
   * reader refuses an artifact that leaves one out or states null, and one whose name is empty. An
   * empty description is the description of an artifact that has none, and an empty title is
   * admitted, as in Java. A value of another type is refused when it is read.
   *
   * Only a strict reader refuses these. The compatibility reader, which CEE opens a host's template
   * with, still opens an artifact that leaves them out, as it opens one that leaves out its other
   * declarations. A designer's preview hands CEE a template before its author has named it.
   */
  protected assertTitleNameAndDescription(sourceObject: JsonNode, path: JsonPath): void {
    const kind = this.artifactTypeWord();
    const artifact = kind === 'template' ? 'A template' : kind === 'element' ? 'An element' : 'A field';
    const where = path.toPointer() === '' ? '/' : path.toPointer();
    const required: ReadonlyArray<[string, string]> = [
      [TemplateProperty.title, `${artifact} states the title of its JSON Schema.`],
      [JsonSchema.schemaName, `${artifact} must have a name.`],
      [JsonSchema.schemaDescription, `${artifact} states a description, which is empty where it has none.`],
    ];
    for (const [key, rule] of required) {
      const value: unknown = Object.hasOwn(sourceObject, key) ? sourceObject[key] : undefined;
      if (value === undefined) throw new Error(`No ${key} present at ${where}. ${rule}`);
      if (value === null) throw new Error(`The ${key} at ${where} is null. ${rule}`);
      if (value === '' && key === JsonSchema.schemaName) throw new Error(`The ${key} at ${where} is empty. ${rule}`);
    }
  }

  protected readNonReportableAttributes(container: AbstractSchemaArtifact, sourceObject: JsonNode): void {
    JsonAbstractSchemaArtifactReader.TEXT_KEYS.forEach((key) => ReaderUtil.getText(sourceObject, key));
    mutable(container).extensions = ModelDrafts.create(() => SchemaExtensions.fromJson(sourceObject));
    super.readNonReportableAttributes(container, sourceObject);
    // `title` is composed from the name, not read: it names the JSON Schema constraining instances
    // of the artifact and says nothing an author decided. Reading whatever a document supplied let
    // the same artifact be read one way from JSON and another from YAML, where it has always been
    // composed. `description` is the author's and is read.
    mutable(container).title = container.schema_name === null ? null : internalNameFor(container.schema_name, this.artifactTypeWord());
    mutable(container).description = ReaderUtil.getText(sourceObject, TemplateProperty.description);
    mutable(container).schema_schemaVersion = SchemaVersion.forValue(ReaderUtil.getString(sourceObject, JsonSchema.schemaVersion));
    mutable(container).pav_version = PavVersion.forValue(ReaderUtil.getString(sourceObject, JsonSchema.pavVersion));
    mutable(container).bibo_status = BiboStatus.forJsonStatus(
      Object.hasOwn(sourceObject, JsonSchema.biboStatus) ? sourceObject[JsonSchema.biboStatus] : undefined,
    );
    // Older Designer/exporter generations wrote an empty string when no source artifact existed. A
    // compatibility reader still opens that; a strict one refuses it, as Java does.
    mutable(container).pav_derivedFrom = CedarArtifactId.forValue(
      ReaderUtil.getArtifactIdentifier(sourceObject, JsonSchema.pavDerivedFrom, this.lenient),
    );
    // A generation of the CLI wrote its own version number here, where an artifact belongs. A
    // compatibility reader still opens what it wrote; a strict one refuses it, as Java does.
    mutable(container).pav_previousVersion = CedarArtifactId.forValue(
      this.lenient
        ? ReaderUtil.getString(sourceObject, JsonSchema.pavPreviousVersion)
        : ReaderUtil.getIdentifier(sourceObject, JsonSchema.pavPreviousVersion),
    );
    mutable(container).schema_identifier = ReaderUtil.getString(sourceObject, JsonSchema.schemaIdentifier);
  }
}
