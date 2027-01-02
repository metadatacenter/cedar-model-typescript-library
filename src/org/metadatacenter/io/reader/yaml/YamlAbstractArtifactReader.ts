import { mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { refuseEmptyYamlUri } from './YamlEmptyUri';
import { yamlKind } from './YamlRefusals';
import { AbstractArtifact } from '../../../model/cedar/AbstractArtifact';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { IsoDate } from '../../../model/cedar/types/wrapped-types/IsoDate';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { Annotations } from '../../../model/cedar/annotation/Annotations';
import { AnnotationAtId } from '../../../model/cedar/annotation/AnnotationAtId';
import { AnnotationAtValue } from '../../../model/cedar/annotation/AnnotationAtValue';
import { assertAnnotationKey } from '../../../model/cedar/annotation/Annotation';
import { ReaderUtil } from '../ReaderUtil';
import { YamlKeyTracking } from './YamlKeyTracking';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { ExactDecimal } from '../../../policy/NumericPolicy';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';

/** The keys beside which a null value is the shape of a term chosen without a literal. */
const LABEL_KEYS: readonly string[] = [YamlKeys.label, YamlKeys.notation];

export abstract class YamlAbstractArtifactReader {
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
