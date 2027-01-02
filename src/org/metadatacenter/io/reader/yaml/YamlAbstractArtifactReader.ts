import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';
import { refuseEmptyYamlUri } from './YamlEmptyUri';
import { positioned, yamlKind } from './YamlRefusals';
import { AbstractArtifact } from '../../../model/cedar/AbstractArtifact';
import {
  internalDescriptionFor,
  internalNameFor,
  SchemaArtifactKind,
  AbstractSchemaArtifact,
} from '../../../model/cedar/AbstractSchemaArtifact';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { CedarUser } from '../../../model/cedar/types/cedar-types/CedarUser';
import { IsoDate } from '../../../model/cedar/types/wrapped-types/IsoDate';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../model/cedar/types/wrapped-types/PavVersion';
import { BiboStatus } from '../../../model/cedar/types/wrapped-types/BiboStatus';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { Annotations } from '../../../model/cedar/annotation/Annotations';
import { AnnotationAtId } from '../../../model/cedar/annotation/AnnotationAtId';
import { AnnotationAtValue } from '../../../model/cedar/annotation/AnnotationAtValue';
import { assertAnnotationKey } from '../../../model/cedar/annotation/Annotation';
import { ReaderUtil } from '../ReaderUtil';
import { YamlKeyTracking } from './YamlKeyTracking';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { ExactDecimal } from '../../../policy/NumericPolicy';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';
import { SchemaVersionValues } from '../../../model/cedar/types/wrapped-types/SchemaVersion';

/** The keys beside which a null value is the shape of a term chosen without a literal. */
const LABEL_KEYS: readonly string[] = [YamlKeys.label, YamlKeys.notation];

/** The statuses Java's reader takes. */
const STATUSES: readonly string[] = BiboStatus.values().map((status) => status.getYamlValue() as string);

export abstract class YamlAbstractArtifactReader {
  protected assertBindingVersion(source: JsonNode, path: JsonPath, bound: boolean): void {
    // Compact YAML and nested fields can omit modelVersion. Explicit versions must agree.
    if (!Object.hasOwn(source, YamlKeys.modelVersion)) return;
    const expected = bound ? SchemaVersionValues.EXTENDED : SchemaVersionValues.CURRENT;
    if (source[YamlKeys.modelVersion] !== expected) {
      throw new Error(
        `Expecting model version ${expected}, got ${String(source[YamlKeys.modelVersion])} at ${path.add(YamlKeys.modelVersion).toPointer()}`,
      );
    }
  }

  protected knownArtifactType: CedarArtifactType = CedarArtifactType.NULL;
  /**
   * Whether compact input is expected. The compact form omits the model version, so a reader that
   * has not been asked for it treats an absent model version as what it is — a document it was not
   * given the form of. Reading compact input has to be asked for, as it does in the Java library,
   * whose reader takes the same flag and whose converter selects it with -cy on the way in.
   */
  protected readonly isCompact: boolean;

  protected constructor(isCompact: boolean) {
    this.isCompact = isCompact;
  }

  /** The word CEDAR puts in a derived title/description: "template", "element" or "field". */
  protected artifactTypeWord(): SchemaArtifactKind {
    if (this.knownArtifactType === CedarArtifactType.TEMPLATE) {
      return 'template';
    }
    if (this.knownArtifactType === CedarArtifactType.TEMPLATE_ELEMENT) {
      return 'element';
    }
    return 'field';
  }

  protected readNonReportableAttributes(container: AbstractSchemaArtifact, sourceObject: JsonNode, topPath: JsonPath): void {
    const path = topPath.toPointer();
    YamlAbstractArtifactReader.refuseEmptyIdentifier(sourceObject);
    mutable(container).at_id = CedarArtifactId.forValue(ReaderUtil.getString(sourceObject, YamlKeys.id));
    mutable(container).schema_name = ReaderUtil.getString(sourceObject, YamlKeys.name);
    // An absent description is the empty string, not null. The YAML serialization omits a
    // description that is empty, so reading it back as null made `schema:description` null in the
    // JSON — which the meta-schema rejects, since it requires a string — and emptied the
    // container's `_ui.propertyDescriptions` entry for every undescribed child, which derives from
    // this field. The Java library's YAML reader defaults the same field to the empty string.
    mutable(container).schema_description = ReaderUtil.getStringOrEmpty(sourceObject, YamlKeys.description);
    // YAML carries only `name`; derive JSON Schema `title` ("<name> <type> schema") and
    // `description` ("<name> <type> schema generated by the CEDAR Artifact Library") to match
    // the Java library's YAML reader and satisfy the meta-schema.
    if (container.schema_name !== null) {
      const kind = this.artifactTypeWord();
      mutable(container).title = internalNameFor(container.schema_name, kind);
      mutable(container).description = internalDescriptionFor(container.schema_name, kind);
    }
    mutable(container).pav_createdBy = CedarUser.forValue(ReaderUtil.getString(sourceObject, YamlKeys.createdBy));
    mutable(container).pav_createdOn = YamlAbstractArtifactReader.readTimestamp(sourceObject, YamlKeys.createdOn, path);
    mutable(container).oslc_modifiedBy = CedarUser.forValue(ReaderUtil.getString(sourceObject, YamlKeys.modifiedBy));
    mutable(container).pav_lastUpdatedOn = YamlAbstractArtifactReader.readTimestamp(sourceObject, YamlKeys.modifiedOn, path);
    const modelVersion: string | null = ReaderUtil.getString(sourceObject, YamlKeys.modelVersion);
    mutable(container).schema_schemaVersion = SchemaVersion.forValue(modelVersion);
    mutable(container).pav_version = positioned(`${path}/${YamlKeys.version}`, () =>
      PavVersion.forValue(ReaderUtil.getString(sourceObject, YamlKeys.version)),
    );
    mutable(container).bibo_status = BiboStatus.forYamlValue(ReaderUtil.getString(sourceObject, YamlKeys.status));
    YamlAbstractArtifactReader.refuseEmptyUri(sourceObject, YamlKeys.derivedFrom);
    mutable(container).pav_derivedFrom = CedarArtifactId.forValue(ReaderUtil.getIdentifier(sourceObject, YamlKeys.derivedFrom));
    YamlAbstractArtifactReader.refuseEmptyUri(sourceObject, YamlKeys.previousVersion);
    mutable(container).pav_previousVersion = CedarArtifactId.forValue(ReaderUtil.getIdentifier(sourceObject, YamlKeys.previousVersion));
    mutable(container).schema_identifier = ReaderUtil.getString(sourceObject, YamlKeys.identifier);
    mutable(container).language = Language.forValue(ReaderUtil.getString(sourceObject, YamlKeys.language));
  }

  /**
   * An empty artifact or occurrence `id` is not an identifier, and it is not an absence of one either.
   *
   * Documents carry it where one has not been assigned — half the element occurrences in the shared
   * corpus once did — and reading it as though the key were absent hides that from whoever wrote it. A
   * key that is not to be answered yet is left out.
   *
   * A refusal names the key, or where the key sits when that is below the document's top level.
   */
  protected static refuseEmptyIdentifier(
    sourceObject: JsonNode,
    key: string = YamlKeys.id,
    location: string = key,
    required: boolean = false,
  ): void {
    const raw = Object.hasOwn(sourceObject, key) ? (sourceObject[key] as string | null) : null;
    if (raw !== null && typeof raw !== 'string') {
      throw new Error(`Invalid URI at "${location}": expected a string.`);
    }
    YamlAbstractArtifactReader.refuseEmptyUri(sourceObject, key, location, required);
    ReaderUtil.assertIri(raw, location);
  }

  /** Refuse an IRI-valued key stated as the empty or a blank string, as `refuseEmptyYamlUri` describes. */
  protected static refuseEmptyUri(sourceObject: JsonNode, key: string, location: string = key, required: boolean = false): void {
    refuseEmptyYamlUri(sourceObject, key, location, required);
  }

  /** A YAML mapping: an object that is neither a list nor a number the source policy kept exact. */
  protected static isMapping(node: unknown): node is JsonNode {
    return node !== null && typeof node === 'object' && !Array.isArray(node) && !ExactDecimal.isExact(node);
  }

  protected static refuseNullOrEmpty(value: unknown, path: string): void {
    if (value === null) {
      throw new Error(`null is not a valid value at ${path}; omit the key if the value is unknown.`);
    }
    if (Array.isArray(value) && value.length === 0) {
      throw new Error(`An empty list ([]) is not a valid value at ${path}; omit the key if the value is unknown.`);
    }
    if (YamlAbstractArtifactReader.isMapping(value) && Object.keys(value).length === 0) {
      throw new Error(`An empty mapping ({}) is not a valid value at ${path}; omit the key if the value is unknown.`);
    }
  }

  /**
   * Refuse null, an empty mapping and an empty list anywhere in `node`, as Java's reader does. A value
   * that is not known is left out rather than written as one of them. Java's reader makes one
   * exception for an instance document: a null `value` beside a label, a notation or a Boolean datatype.
   */
  protected static refuseNullAndEmptyValues(node: unknown, path: string, isInstance: boolean = false): void {
    // The walk checks values; it reads no key, so it counts none as used.
    YamlKeyTracking.untracked(() => YamlAbstractArtifactReader.refuseNullAndEmptyValuesWalk(node, path, isInstance));
  }

  private static refuseNullAndEmptyValuesWalk(node: unknown, path: string, isInstance: boolean): void {
    if (Array.isArray(node)) {
      node.forEach((entry: unknown, index: number) => {
        YamlAbstractArtifactReader.refuseNullOrEmpty(entry, `${path}/${index}`);
        YamlAbstractArtifactReader.refuseNullAndEmptyValuesWalk(entry, `${path}/${index}`, isInstance);
      });
    } else if (YamlAbstractArtifactReader.isMapping(node)) {
      for (const [key, value] of Object.entries(node)) {
        if (isInstance && key === YamlKeys.value && value === null && LABEL_KEYS.some((label) => typeof node[label] === 'string')) {
          continue;
        }
        // A Boolean question left unanswered is written `value: null` beside its datatype, a completed blank.
        if (isInstance && key === YamlKeys.value && value === null && BooleanPolicy.isDatatype(node[YamlKeys.datatype])) {
          continue;
        }
        YamlAbstractArtifactReader.refuseNullOrEmpty(value, `${path}/${key}`);
        YamlAbstractArtifactReader.refuseNullAndEmptyValuesWalk(value, `${path}/${key}`, isInstance);
      }
    }
  }

  /**
   * Refuse null, an empty mapping and an empty list anywhere in a schema document before anything in it
   * is read, as Java's reader does at each of its entry points. The rule holds in children, in a
   * child's configuration, in value constraints, in defaults and in every other key. A reader calls
   * this for the document it is given, and not again for each child, which the walk has already reached.
   */
  protected static refuseNullAndEmptySchemaValues(source: JsonNode, topPath: JsonPath): void {
    YamlAbstractArtifactReader.refuseNullAndEmptyValues(source, topPath.toPointer());
  }

  protected static assertText(node: JsonNode, key: string, path: string): void {
    if (Object.hasOwn(node, key) && typeof node[key] !== 'string') {
      throw new Error(`Expected a string, not ${yamlKind(node[key])} at ${path}/${key}.`);
    }
  }

  /** A language is a nonempty tag. An empty string names no language, so a document with none leaves the key out. */
  protected static assertLanguage(node: JsonNode, path: string): void {
    YamlAbstractArtifactReader.assertText(node, YamlKeys.language, path);
    if (Object.hasOwn(node, YamlKeys.language) && node[YamlKeys.language] === '') {
      throw new Error(`Expected a nonempty language tag at ${path}/${YamlKeys.language}; omit the key if the language is unknown.`);
    }
  }

  /** An artifact states its type, and it is the one the reader reads, as Java's reader requires. */
  protected static assertType(source: JsonNode, expected: YamlArtifactType, artifact: string): void {
    const type = expected.getValue();
    if (!Object.hasOwn(source, YamlKeys.type)) {
      throw new Error(`No ${YamlKeys.type} present. ${artifact} states its type, "${type}".`);
    }
    YamlAbstractArtifactReader.assertText(source, YamlKeys.type, '');
    if (source[YamlKeys.type] !== type) {
      throw new Error(`Invalid artifact type "${source[YamlKeys.type]}" at /${YamlKeys.type}. ${artifact} has the type "${type}".`);
    }
  }

  /** An artifact has a name, and it is a non-empty string, as Java's reader requires. */
  protected static readName(source: JsonNode, path: string, artifact: string): string {
    if (!Object.hasOwn(source, YamlKeys.name)) {
      throw new Error(`No ${YamlKeys.name} present${path === '' ? '' : ` at ${path}`}. ${artifact} must have a name.`);
    }
    YamlAbstractArtifactReader.assertText(source, YamlKeys.name, path);
    const name = source[YamlKeys.name] as string;
    if (name === '') {
      throw new Error(`Expected a non-empty string at ${path}/${YamlKeys.name}.`);
    }
    return name;
  }

  /**
   * Hold a template's, an element's or a field's metadata to the rules Java's reader holds it to,
   * wherever the artifact sits in the document: what it is, its name, who made it and when, its
   * status, its annotations and its labels. Each was read as whatever the document held, so a number
   * where a string belongs, or a status no artifact can have, was kept and then written to JSON.
   */
  protected assertSchemaMetadata(source: JsonNode, topPath: JsonPath): void {
    const path = topPath.toPointer();
    const isRoot = path === '';
    const kind = this.artifactTypeWord();
    const artifact = kind === 'template' ? 'A template' : kind === 'element' ? 'An element' : 'A field';
    // A child's type is what chose its reader, and a field reader has already held its own to the
    // field types it knows.
    if (isRoot && kind === 'template') {
      YamlAbstractArtifactReader.assertType(source, YamlArtifactType.TEMPLATE, artifact);
    } else if (isRoot && kind === 'element') {
      YamlAbstractArtifactReader.assertType(source, YamlArtifactType.ELEMENT, artifact);
    }
    // The full form states the document's model version. A writer states each child's too, and a
    // hand-written child may leave it to the document, as Java's reader allows; any that is stated is
    // the one this library reads.
    if (isRoot && !this.isCompact && !Object.hasOwn(source, YamlKeys.modelVersion)) {
      throw new Error(
        `No ${YamlKeys.modelVersion} present. A document without one is the compact form, which a reader has to be asked for.`,
      );
    }
    if (Object.hasOwn(source, YamlKeys.modelVersion)) {
      YamlAbstractArtifactReader.assertText(source, YamlKeys.modelVersion, path);
      if (!SchemaVersion.isSupported(source[YamlKeys.modelVersion] as string)) {
        throw new Error(
          `Invalid ${YamlKeys.modelVersion} "${source[YamlKeys.modelVersion]}" at ${path}/${YamlKeys.modelVersion}. This library reads model version "${SchemaVersionValues.CURRENT}" or "${SchemaVersionValues.EXTENDED}".`,
        );
      }
    }
    YamlAbstractArtifactReader.readName(source, path, artifact);
    const textKeys = [YamlKeys.description, YamlKeys.identifier, YamlKeys.version, YamlKeys.createdOn, YamlKeys.modifiedOn];
    if (kind !== 'field') textKeys.push(YamlKeys.header, YamlKeys.footer);
    if (kind !== 'template') textKeys.push(YamlKeys.prefLabel);
    textKeys.forEach((key) => YamlAbstractArtifactReader.assertText(source, key, path));
    YamlAbstractArtifactReader.assertLanguage(source, path);
    // Who created and last modified the artifact are IRIs, as in Java's reader.
    [YamlKeys.createdBy, YamlKeys.modifiedBy].forEach((key) =>
      YamlAbstractArtifactReader.refuseEmptyIdentifier(source, key, `${path}/${key}`),
    );
    // An empty status is no status, as in Java's reader; any other has to be one an artifact can have.
    YamlAbstractArtifactReader.assertText(source, YamlKeys.status, path);
    const status = source[YamlKeys.status];
    if (Object.hasOwn(source, YamlKeys.status) && status !== '' && !STATUSES.includes(status as string)) {
      throw new Error(`Invalid ${YamlKeys.status} "${status}" at ${path}/${YamlKeys.status}. A status is one of ${STATUSES.join(', ')}.`);
    }
  }

  /** An element's, a field's or a value constraint's alternative labels: nonempty strings, none of them twice. */
  protected static readAltLabels(source: JsonNode, path: JsonPath): Array<string> {
    if (!Object.hasOwn(source, YamlKeys.altLabels)) return [];
    const labels: unknown = source[YamlKeys.altLabels];
    const at = path.add(YamlKeys.altLabels);
    if (!Array.isArray(labels)) throw new Error(`Expected a list of strings, not ${yamlKind(labels)} at ${at.toPointer()}.`);
    return labels.map((label: unknown, index) => {
      const position = at.add(index).toPointer();
      if (typeof label !== 'string') throw new Error(`Expected a string, not ${yamlKind(label)} at ${position}.`);
      if (!label) throw new Error(`Expected a nonempty string at ${position}.`);
      if (labels.indexOf(label) < index) throw new Error(`"${label}" occurs more than once at ${position}.`);
      return label;
    });
  }

  /**
   * The classes an artifact, an instance or an element occurrence states under `instanceType`, its JSON-LD `@type`, as
   * Java's reader reads them. A string is one class and a list several in order. Each is a standalone IRI, and none
   * occurs twice.
   */
  protected static readInstanceTypes(node: JsonNode, path: string): string[] {
    if (!Object.hasOwn(node, YamlKeys.instanceType)) return [];
    const at = `${path}/${YamlKeys.instanceType}`;
    YamlAbstractArtifactReader.refuseEmptyUri(node, YamlKeys.instanceType, at);
    const stated: unknown = node[YamlKeys.instanceType];
    const types: unknown[] = Array.isArray(stated) ? stated : [stated];
    if (types.length === 0) throw new Error(`Instance types must not be empty at ${at}.`);
    return types.map((type, index) => {
      if (typeof type !== 'string') throw new Error(`An instance type must be an IRI string, not ${yamlKind(type)} at ${at}.`);
      StandaloneIriPolicy.assertStandalone(type, at);
      if (types.indexOf(type) < index) throw new Error(`Instance type ${type} occurs more than once at ${at}.`);
      return type;
    });
  }

  /** The date and time at `key`, which states its offset from UTC. */
  protected static readTimestamp(node: JsonNode, key: string, path: string): IsoDate {
    YamlAbstractArtifactReader.assertText(node, key, path);
    const text = ReaderUtil.getString(node, key);
    try {
      return IsoDate.forValue(text);
    } catch (cause) {
      throw new Error(`Expected a date and time with a UTC offset, such as 2026-05-01T09:30:00-07:00, not "${text}" at ${path}/${key}.`, {
        cause,
      });
    }
  }

  /**
   * An artifact's annotations: a mapping of property IRIs, each to a literal `value` or an IRI `id`.
   * All three are held to the Java reader's rules — the key is an absolute IRI, the literal is a
   * string, and the IRI is held to the rule of every other identifier here — and where an annotation
   * states both, the literal is read, as Java reads it.
   */
  protected readAnnotations(
    artifact: AbstractArtifact,
    artifactSourceObject: JsonNode,
    _parsingResult: YamlArtifactParsingResult,
    topPath: JsonPath,
  ) {
    this.readAnnotationMap(artifact, artifactSourceObject, topPath.toPointer(), YamlKeys.annotations);
  }

  protected readAnnotationMap(artifact: Pick<AbstractArtifact, 'annotations'>, node: JsonNode, parent: string, key: string) {
    if (!Object.hasOwn(node, key)) return;
    const annotations = ModelDrafts.create(() => new Annotations());
    const path = `${parent}/${key}`;
    const annotationsNode: unknown = node[key];
    if (!YamlAbstractArtifactReader.isMapping(annotationsNode)) {
      throw new Error(`Expected a mapping at ${path}.`);
    }
    Object.keys(annotationsNode).forEach((name: string) => {
      assertAnnotationKey(name, `${path}/${name}`);
      const annotationNode: unknown = annotationsNode[name];
      if (!YamlAbstractArtifactReader.isMapping(annotationNode)) {
        throw new Error(`Expected map value for annotation at ${path}/${name}`);
      }
      if (Object.hasOwn(annotationNode, YamlKeys.value)) {
        YamlAbstractArtifactReader.assertText(annotationNode, YamlKeys.value, `${path}/${name}`);
        annotations.add(ModelDrafts.create(() => new AnnotationAtValue(name, annotationNode[YamlKeys.value] as string)));
      } else if (Object.hasOwn(annotationNode, YamlKeys.id)) {
        YamlAbstractArtifactReader.refuseEmptyIdentifier(annotationNode, YamlKeys.id, `${path}/${name}/${YamlKeys.id}`, true);
        IdentifierPolicy.assertIdentifier(annotationNode[YamlKeys.id] as string, `${path}/${name}/${YamlKeys.id}`);
        annotations.add(ModelDrafts.create(() => new AnnotationAtId(name, annotationNode[YamlKeys.id] as string)));
      } else {
        throw new Error(`Annotation must have either a value or id at ${path}/${name}`);
      }
    });
    if (annotations.getSize() > 0) {
      mutable(artifact).annotations = annotations;
    }
  }
}
