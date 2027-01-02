import { finishModel, mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';
import { YamlKeyTracking } from './YamlKeyTracking';
import { YamlSourcePolicy, yamlSpelling } from './YamlSourcePolicy';
import { ExactDecimal } from '../../../policy/NumericPolicy';
import { ReservedNames } from '../../../model/cedar/ReservedNames';
import { InstanceDataNotationAtom } from '../../../model/cedar/template-instance/InstanceDataNotationAtom';
import { InstanceDataLabelAtom } from '../../../model/cedar/template-instance/InstanceDataLabelAtom';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { YamlReaderBehavior } from '../../../behavior/YamlReaderBehavior';
import { YamlAbstractArtifactReader } from './YamlAbstractArtifactReader';
import { CedarUser } from '../../../model/cedar/types/cedar-types/CedarUser';
import { IsoDate } from '../../../model/cedar/types/wrapped-types/IsoDate';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlValues } from '../../../model/cedar/constants/YamlValues';
import { WriterUtil } from '../../writer/WriterUtil';
import { ReaderUtil } from '../ReaderUtil';
import { TemplateInstance } from '../../../model/cedar/template-instance/TemplateInstance';
import { YamlTemplateInstanceReaderResult } from './YamlTemplateInstanceReaderResult';
import { InstanceDataContainer } from '../../../model/cedar/template-instance/InstanceDataContainer';
import { InstanceDataAtomType } from '../../../model/cedar/template-instance/InstanceDataAtomType';
import { InstanceDataAtomList } from '../../../model/cedar/template-instance/InstanceDataAtomList';
import { InstanceDataStringAtom } from '../../../model/cedar/template-instance/InstanceDataStringAtom';
import { InstanceDataTypedAtom } from '../../../model/cedar/template-instance/InstanceDataTypedAtom';
import { InstanceDataBooleanAtom } from '../../../model/cedar/template-instance/InstanceDataBooleanAtom';
import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { InstanceDataLinkAtom } from '../../../model/cedar/template-instance/InstanceDataLinkAtom';
import { InstanceDataControlledAtom } from '../../../model/cedar/template-instance/InstanceDataControlledAtom';
import { InstanceDataEmptyAtom } from '../../../model/cedar/template-instance/InstanceDataEmptyAtom';
import { InstanceDataEmptyNode } from '../../../model/cedar/template-instance/InstanceDataEmptyNode';
import { InstanceDataAttributeValueField } from '../../../model/cedar/template-instance/InstanceDataAttributeValueField';
import { AttributeValueNamePolicy } from '../../../model/cedar/template-instance/AttributeValueNamePolicy';
import { ComparisonError } from '../../../model/cedar/util/compare/ComparisonError';
import { YamlComparisonErrorType } from '../../../model/cedar/util/compare/YamlComparisonErrorType';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { StoredForm } from '../../../model/cedar/template-instance/StoredForm';
import { TermProvenancePolicy } from '../../../policy/TermProvenancePolicy';

const ELEMENT_INSTANCE_TYPE = 'element-instance';

/** What holds the children being read: a template instance, a standalone element instance, or an element occurrence. */
type ContainerKind = 'template' | 'standaloneElement' | 'nestedElement';

/** What a mapping under `children` is. */
type ChildKind = 'element' | 'answer' | 'attributeGroup';

/** The keys other than its datatype that describe a field's value. Each holds text. */
const DESCRIPTION_KEYS: readonly string[] = [YamlKeys.label, YamlKeys.notation, YamlKeys.prefLabel];

/**
 * Read a CEDAR template instance from YAML into the same `TemplateInstance` the
 * JSON reader produces — the serialization the `YamlTemplateInstanceWriter`
 * emits, read back.
 *
 * The YAML instance is the lean form: field data sits under a `children` block,
 * a value is `value` / `id` / `datatype` / `label` where the JSON uses `@value`
 * / `@id` / `@type` / `rdfs:label`, an element nests its own `id` and `children`,
 * and an attribute-value field sits among the children with its attributes
 * named directly, each stating its own property IRI under `propertyIri`. Two
 * things the JSON instance carries are deliberately absent and cannot be
 * recovered from the YAML alone: the `@context` property IRIs of the template's
 * children and the empty slots the template's JSON Schema requires. Both are
 * template data; `InstanceInflater` reconstructs them. This reader's job is the
 * values, and the attributes' IRIs, which no template holds.
 */
export class YamlTemplateInstanceReader extends YamlAbstractArtifactReader {
  private constructor(behavior: YamlReaderBehavior, isCompact: boolean = false) {
    super(behavior, isCompact);
  }

  public static getStrict(): YamlTemplateInstanceReader {
    return new YamlTemplateInstanceReader(YamlReaderBehavior.STRICT);
  }

  /**
   * A reader for the compact form, which names neither the instance nor what a repository records
   * about it. An instance has no model version to give the ordinary reader away, so asking for this
   * one is what says which form is meant — and it is what refuses a document that names its instance.
   */
  public static getStrictForCompact(): YamlTemplateInstanceReader {
    return new YamlTemplateInstanceReader(YamlReaderBehavior.STRICT, true);
  }

  public static getForBehavior(behavior: YamlReaderBehavior, isCompact: boolean = false): YamlTemplateInstanceReader {
    return new YamlTemplateInstanceReader(behavior, isCompact);
  }

  public readFromString(instanceSourceString: string): YamlTemplateInstanceReaderResult {
    const instanceObject = YamlSourcePolicy.parse(instanceSourceString);
    return this.readFromObject(instanceObject);
  }

  public readFromObject(sourceObject: JsonNode): YamlTemplateInstanceReaderResult {
    return YamlKeyTracking.read(sourceObject, '', (instanceSourceObject) => {
      const parsingResult = new YamlArtifactParsingResult();
      const instance = ModelDrafts.create(() => TemplateInstance.buildEmptyWithNullValues());
      const source = instanceSourceObject ?? {};
      YamlTemplateInstanceReader.refuseNullAndEmptyValues(source, '', true);
      YamlTemplateInstanceReader.assertType(source, YamlArtifactType.TEMPLATE_INSTANCE, 'A template instance');

      mutable(instance).schema_name = YamlTemplateInstanceReader.readName(source, '', 'A template instance');
      // No description is the empty string, never null.
      YamlTemplateInstanceReader.assertText(source, YamlKeys.description, '');
      mutable(instance).schema_description = ReaderUtil.getString(source, YamlKeys.description) ?? '';
      YamlTemplateInstanceReader.refuseEmptyUri(source, YamlKeys.id);
      mutable(instance).at_id = CedarArtifactId.forValue(ReaderUtil.getIdentifier(source, YamlKeys.id));
      if (!Object.hasOwn(source, YamlKeys.isBasedOn)) {
        throw new Error(`No ${YamlKeys.isBasedOn} present. A template instance names the template it is based on, as Java requires.`);
      }
      // A compatibility reader takes the legacy empty spelling as absence, and the writer omits the
      // optional key; a strict one refuses it, as Java does.
      const lenient = this.behavior.useWarningForKnownIssues();
      if (!lenient) {
        YamlTemplateInstanceReader.refuseEmptyUri(source, YamlKeys.isBasedOn, YamlKeys.isBasedOn, true);
        YamlTemplateInstanceReader.refuseEmptyUri(source, YamlKeys.derivedFrom);
      }
      mutable(instance).schema_isBasedOn = CedarArtifactId.forValue(ReaderUtil.getArtifactIdentifier(source, YamlKeys.isBasedOn, lenient));
      mutable(instance).pav_derivedFrom = CedarArtifactId.forValue(ReaderUtil.getArtifactIdentifier(source, YamlKeys.derivedFrom, lenient));
      // The writer emits an instance's provenance and its annotations; both were read by nobody, so
      // either one was lost by writing what had just been read. Who created and last modified the
      // instance are IRIs, as in Java's reader, so an empty string or a number is refused.
      YamlAbstractArtifactReader.refuseEmptyIdentifier(source, YamlKeys.createdBy);
      YamlAbstractArtifactReader.refuseEmptyIdentifier(source, YamlKeys.modifiedBy);
      mutable(instance).pav_createdBy = CedarUser.forValue(ReaderUtil.getString(source, YamlKeys.createdBy));
      mutable(instance).pav_createdOn = IsoDate.forValue(ReaderUtil.getString(source, YamlKeys.createdOn));
      mutable(instance).oslc_modifiedBy = CedarUser.forValue(ReaderUtil.getString(source, YamlKeys.modifiedBy));
      mutable(instance).pav_lastUpdatedOn = IsoDate.forValue(ReaderUtil.getString(source, YamlKeys.modifiedOn));
      this.readAnnotations(instance, source, parsingResult, new JsonPath());

      mutable(instance).dataContainer = this.parseContainer(source, '', 'template');
      for (const conflict of AttributeValueNamePolicy.findConflicts(instance.dataContainer, true)) {
        parsingResult.addBlueprintComparisonError(
          new ComparisonError(
            'YamlTemplateInstanceReader',
            YamlComparisonErrorType.VALUE_MISMATCH,
            new JsonPath(...AttributeValueNamePolicy.locationOf(conflict)),
            'a unique, non-reserved attribute-value name',
            conflict.name,
          ),
        );
      }
      return new YamlTemplateInstanceReaderResult(instance, parsingResult, sourceObject ?? {});
    });
  }

  /**
   * A standalone element instance's data, read as a nested element occurrence is read, except that it has
   * the keys of the standalone envelope as well. `YamlElementInstanceReader` reads the envelope.
   */
  public readElementInstanceData(source: JsonNode): InstanceDataContainer {
    return finishModel(this.parseContainer(source, '', 'standaloneElement'));
  }

  /** One container's children, its attribute-value groups among them. */
  private parseContainer(node: JsonNode, path: string, kind: ContainerKind = 'nestedElement'): InstanceDataContainer {
    const container = ModelDrafts.create(() => new InstanceDataContainer());
    // The children alone identify an element occurrence, so one that has them need not state its type.
    if (kind === 'nestedElement' && Object.hasOwn(node, YamlKeys.type) && node[YamlKeys.type] !== ELEMENT_INSTANCE_TYPE) {
      throw new Error(
        `Invalid type "${String(node[YamlKeys.type])}" at ${path}/${YamlKeys.type}; an element occurrence has the type "${ELEMENT_INSTANCE_TYPE}".`,
      );
    }
    container.types = YamlTemplateInstanceReader.readTypes(node, path);
    if (kind !== 'template') this.readAnnotationMap(container, node, path, YamlKeys.annotations);

    YamlTemplateInstanceReader.refuseMappingBesideChildren(node, path);
    // A child is a mapping, or a list of mappings for a repeated child, as Java's reader requires.
    const childrenPath = `${path}/${YamlKeys.children}`;
    const children: unknown = ReaderUtil.getNode(node, YamlKeys.children);
    if (!YamlTemplateInstanceReader.isMapping(children)) {
      throw new Error(`Expected a mapping of child instances at ${childrenPath}.`);
    }
    // A JavaScript object lists an array-index key first, so the order the YAML states its children,
    // attribute-value fields and attributes in is kept by record, as the Java reader keeps it.
    const order: string[] = [];
    const iriOrder: string[] = [];
    YamlTemplateInstanceReader.keysOf(children).forEach((key) => {
      order.push(key);
      const content: unknown = children[key];
      const childPath = `${childrenPath}/${key}`;
      if (Array.isArray(content)) {
        content.forEach((entry: unknown, index: number) => {
          if (!YamlTemplateInstanceReader.isMapping(entry)) {
            throw new Error(`Expected a mapping for the entry of a multi-instance list at ${childPath}[${index}].`);
          }
        });
        // A repeated child is a list of elements or a list of fields. Java's reader holds every entry
        // to the first one's kind, so a list holding both is refused rather than read two ways.
        const entries = content as JsonNode[];
        const listKind = YamlTemplateInstanceReader.childKind(entries[0]);
        entries.forEach((entry, index) => {
          const entryKind = YamlTemplateInstanceReader.childKind(entry);
          if (entryKind === 'attributeGroup') {
            throw new Error(`A list holds answers or element occurrences, and the entry at ${childPath}[${index}] is neither.`);
          }
          if (entryKind !== listKind) {
            throw new Error(`The repeated child at ${childPath}[${index}] mixes element and field entries.`);
          }
        });
        const list: InstanceDataAtomList = [];
        container.setValue(key, list);
        entries.forEach((entry: JsonNode, index: number) => {
          list[index] = this.parseNode(entry, listKind, `${childPath}[${index}]`);
        });
      } else if (YamlTemplateInstanceReader.isMapping(content)) {
        const childKind = YamlTemplateInstanceReader.childKind(content);
        if (childKind === 'attributeGroup') {
          container.setValue(key, YamlTemplateInstanceReader.parseAttributeGroup(content, key, childPath, container, iriOrder));
        } else {
          container.setValue(key, this.parseNode(content, childKind, childPath));
        }
      } else {
        throw new Error(`Expected a mapping or a list for the child instance at ${childPath}.`);
      }
    });
    StoredForm.recordKeyOrder(container.values, order);
    StoredForm.recordKeyOrder(container.iris, iriOrder);

    YamlTemplateInstanceReader.refuseEmptyUri(node, YamlKeys.id);
    const id = ReaderUtil.getIdentifier(node, YamlKeys.id);
    if (id !== null) {
      container.id = id;
    }
    return container;
  }

  /**
   * Refuse a mapping beside `children`. Annotations are the only one the form has there, so any other could
   * only be meant as an attribute-value group, and the message says where a group is written. Every other
   * unknown key is refused once the document is read, as Java's reader refuses both.
   */
  private static refuseMappingBesideChildren(node: JsonNode, path: string): void {
    YamlKeyTracking.untracked(() => {
      for (const key of YamlTemplateInstanceReader.keysOf(node)) {
        if (key !== YamlKeys.children && key !== YamlKeys.annotations && YamlTemplateInstanceReader.isMapping(node[key])) {
          throw new Error(`Unknown key "${key}" at ${path}/${key}; an attribute-value group is written under "${YamlKeys.children}".`);
        }
      }
    });
  }

  /**
   * One attribute-value group, whose mapping holds its attributes by name. An attribute's property IRI is the
   * instance's own, as no template states it, so the container holding the attribute keeps it among its IRIs,
   * where the JSON reader puts its `@context` entry.
   */
  private static parseAttributeGroup(
    group: JsonNode,
    groupName: string,
    path: string,
    container: InstanceDataContainer,
    iriOrder: string[],
  ): InstanceDataAttributeValueField {
    const avField = ModelDrafts.create(() => new InstanceDataAttributeValueField(groupName));
    const attributeOrder = YamlTemplateInstanceReader.keysOf(group);
    attributeOrder.forEach((attrName) => {
      avField.addValue(attrName, YamlTemplateInstanceReader.parseAttributeValue(group, attrName, `${path}/${attrName}`));
      YamlTemplateInstanceReader.refuseEmptyUri(group[attrName] as JsonNode, YamlKeys.propertyIri);
      const iri = ReaderUtil.getStandaloneIri(group[attrName] as JsonNode, YamlKeys.propertyIri);
      if (iri !== null) {
        container.setIri(attrName, iri);
        iriOrder.push(attrName);
      }
    });
    StoredForm.recordKeyOrder(avField.values, attributeOrder);
    return avField;
  }

  /** A mapping's keys in the order the YAML states them. */
  private static keysOf(mapping: JsonNode): readonly string[] {
    return JsonSourcePolicy.statedKeyOrder(mapping) ?? Object.keys(mapping);
  }

  /**
   * An attribute is a field's value, held to the same rules and read the same way, as Java's reader
   * reads it. Reading only its `value` lost the label the writer emits, and its datatype and
   * identifier with it.
   */
  private static parseAttributeValue(field: JsonNode, attrName: string, path: string): InstanceDataAtomType {
    const node: unknown = field[attrName];
    if (!YamlTemplateInstanceReader.isMapping(node)) {
      throw new Error(`Expected a mapping for the attribute "${attrName}" of an attribute-value group at ${path}.`);
    }
    // Only a named attribute can state its own IRI without an answer. Restore its required
    // JSON literal value key while retaining the datatype that no template can supply.
    const unanswered =
      Object.hasOwn(node, YamlKeys.propertyIri) &&
      YamlKeyTracking.untracked(() => Object.keys(node).every((key) => key === YamlKeys.propertyIri || key === YamlKeys.datatype));
    return YamlTemplateInstanceReader.parseFieldValue(node, path, unanswered);
  }

  /**
   * Hold a field's value to what Java's reader takes: an id or a value but not both, `datatype`
   * on literal values and `instanceType` on resource/non-literal values, a literal that is a
   * string, number or boolean, and text for the label, notation, preferred label and language.
   */
  private static assertFieldValue(node: JsonNode, path: string, unansweredAttribute: boolean): void {
    if (Object.hasOwn(node, YamlKeys.id) && Object.hasOwn(node, YamlKeys.value)) {
      throw new Error('A field cannot contain both id and value.');
    }
    const isLiteralNode = unansweredAttribute || Object.hasOwn(node, YamlKeys.value);
    const typeKey = isLiteralNode ? YamlKeys.datatype : YamlKeys.instanceType;
    const wrongTypeKey = isLiteralNode ? YamlKeys.instanceType : YamlKeys.datatype;
    if (YamlKeyTracking.untracked(() => Object.hasOwn(node, wrongTypeKey))) {
      throw new Error(
        isLiteralNode
          ? `A literal value uses ${YamlKeys.datatype}, not ${YamlKeys.instanceType} at ${path}/${wrongTypeKey}.`
          : `A resource value uses ${YamlKeys.instanceType}, not ${YamlKeys.datatype} at ${path}/${wrongTypeKey}.`,
      );
    }
    // One type is written as a string and several as a list, as in Java's reader and in the JSON form.
    // An empty list is refused with every other empty value, before this point.
    const statedTypes: unknown = node[typeKey];
    BooleanPolicy.assertLiteral(node, statedTypes, node[YamlKeys.value], `${path}/${YamlKeys.value}`);
    const assertType = (type: string | null) =>
      isLiteralNode ? ReaderUtil.assertIri(type, typeKey) : ReaderUtil.assertStandaloneIri(type, typeKey);
    if (Array.isArray(statedTypes)) {
      statedTypes.forEach((entry: unknown) => {
        if (typeof entry !== 'string') throw new Error(`Each ${typeKey} must be a string at ${path}/${typeKey}.`);
        if (entry === '') throw new Error(`Invalid ${typeKey} "" at ${path}/${typeKey}.`);
        assertType(entry);
      });
    } else {
      YamlTemplateInstanceReader.assertText(node, typeKey, path);
      assertType(ReaderUtil.getString(node, typeKey));
    }
    YamlTemplateInstanceReader.refuseEmptyUri(node, YamlKeys.id);
    ReaderUtil.assertFieldIri(Object.hasOwn(node, YamlKeys.id) ? (node[YamlKeys.id] as string | null) : null, YamlKeys.id);
    const value: unknown = node[YamlKeys.value];
    const isLiteral = typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || ExactDecimal.isExact(value);
    if (Object.hasOwn(node, YamlKeys.value) && value !== null && !isLiteral) {
      throw new Error(`Expected a string, number or boolean at ${path}/${YamlKeys.value}.`);
    }
    DESCRIPTION_KEYS.forEach((key) => YamlTemplateInstanceReader.assertText(node, key, path));
    // A null language would otherwise disappear before the save policy sees the literal.
    if (isLiteral && node[YamlKeys.language] === null) throw new Error(`Expected a language tag at ${path}/language.`);
    YamlTemplateInstanceReader.assertLanguage(node, path);
    YamlTemplateInstanceReader.assertConsistentValue(node, typeKey, path);
  }

  /** Refuse the contradictions a value shows by itself, which no template could make right, as Java's reader does. */
  private static assertConsistentValue(node: JsonNode, typeKey: string, path: string): void {
    const types = ReaderUtil.getTypes(node, typeKey).map((type) => WriterUtil.writtenDatatype(type));
    if (typeKey === YamlKeys.instanceType && new Set(types).size !== types.length) {
      throw new Error(`Repeated ${typeKey} at ${path}/${typeKey}.`);
    }
    // A field or constraint definition takes IRI as its datatype. An answer states its IRI under `id`.
    if (Object.hasOwn(node, YamlKeys.value) && types.includes(YamlValues.iri)) {
      throw new Error(`An answer with a value takes a literal datatype at ${path}/${typeKey}; write an IRI under ${YamlKeys.id}.`);
    }
    if (!Object.hasOwn(node, YamlKeys.language)) return;
    if (typeKey === YamlKeys.datatype && types.length > 0) {
      throw new Error(`A literal takes a language or a datatype, not both, at ${path}/${YamlKeys.language}.`);
    }
    if (Object.hasOwn(node, YamlKeys.id)) {
      throw new Error(`An IRI takes no language at ${path}/${YamlKeys.language}.`);
    }
  }

  /**
   * A field value, read as a string. An unquoted number or boolean is read as the text it was written
   * as, so `007` stays `007`: a field holds a literal, which a YAML 1.2 core resolver would otherwise
   * read as the number 7. Java's reader keeps the same text. A value the source policy did not parse
   * has no recorded text, and is read as the string form of the value it holds.
   */
  private static readValue(node: JsonNode, key: string): string | null {
    const raw: unknown = node[key];
    if (typeof raw === 'number' || typeof raw === 'boolean' || ExactDecimal.isExact(raw)) {
      return yamlSpelling(node, key) ?? String(raw);
    }
    return ReaderUtil.getString(node, key);
  }

  /**
   * The classes an instance or an element occurrence states under `instanceType`, its JSON-LD
   * `@type`, as Java's reader reads them: a string is one class, a list several in order, and each a
   * standalone IRI.
   */
  private static readTypes(node: JsonNode, path: string): string[] {
    if (!Object.hasOwn(node, YamlKeys.instanceType)) return [];
    YamlTemplateInstanceReader.refuseEmptyUri(node, YamlKeys.instanceType, `${path}/${YamlKeys.instanceType}`);
    const stated: unknown = node[YamlKeys.instanceType];
    const types = Array.isArray(stated) ? stated : [stated];
    if (types.length === 0) throw new Error(`Instance types must not be empty at ${path}/${YamlKeys.instanceType}.`);
    return types.map((type) => {
      if (typeof type !== 'string') throw new Error(`An instance type must be an IRI string at ${path}/${YamlKeys.instanceType}.`);
      StandaloneIriPolicy.assertStandalone(type, `${path}/${YamlKeys.instanceType}`);
      return type;
    });
  }

  /**
   * What a mapping under `children` is, by the keys it has. `children` or `type` makes it an element occurrence,
   * and any other key of {@link ReservedNames.CHILD_INSTANCE_YAML_KEYS} makes it an answer. A mapping with none
   * of them is an attribute-value group, since no attribute may take one of those names.
   */
  private static childKind(node: JsonNode): ChildKind {
    if (Object.hasOwn(node, YamlKeys.children) || Object.hasOwn(node, YamlKeys.type)) return 'element';
    return YamlKeyTracking.untracked(() => Object.keys(node).some((key) => ReservedNames.CHILD_INSTANCE_YAML_KEYS.has(key)))
      ? 'answer'
      : 'attributeGroup';
  }

  private parseNode(node: JsonNode, kind: ChildKind, path: string): InstanceDataAtomType {
    return kind === 'element' ? this.parseContainer(node, path) : YamlTemplateInstanceReader.parseFieldValue(node, path);
  }

  /** A field's value, or an attribute's, which is read the same way. */
  private static parseFieldValue(node: JsonNode, path: string, unansweredAttribute = false): InstanceDataAtomType {
    const atom = YamlTemplateInstanceReader.parseFieldValueWithoutNotation(node, path, unansweredAttribute);
    if ('language' in atom) {
      mutable(atom).language = ReaderUtil.getString(node, YamlKeys.language);
    }
    if ('preferredLabel' in atom) {
      mutable(atom).preferredLabel = ReaderUtil.getString(node, YamlKeys.prefLabel);
    }
    if ('notation' in atom && !(atom instanceof InstanceDataNotationAtom)) {
      mutable(atom).notation = ReaderUtil.getString(node, YamlKeys.notation);
    }
    const typeKey = unansweredAttribute || Object.hasOwn(node, YamlKeys.value) ? YamlKeys.datatype : YamlKeys.instanceType;
    const types = ReaderUtil.getTypes(node, typeKey);
    if ('typeList' in atom && types.length > 1) mutable(atom).typeList = types;
    // A Boolean answer holds its datatype and value alone, which `assertFieldValue` has checked.
    const vocabularyKey = YamlKeys.Controlled.vocabulary;
    if (!(atom instanceof InstanceDataBooleanAtom) && Object.hasOwn(node, vocabularyKey)) {
      const provenance = TermProvenancePolicy.readVocabulary(
        node[vocabularyKey],
        `${path}/${vocabularyKey}`,
        typeof node[YamlKeys.id] === 'string',
      );
      if (atom instanceof InstanceDataLinkAtom || atom instanceof InstanceDataControlledAtom) {
        mutable(atom).sourceSystem = provenance.sourceSystem;
        mutable(atom).sourceIri = provenance.sourceIri;
        mutable(atom).version = provenance.version;
      }
    }
    return atom;
  }

  /** The first type a value states, which the atom holds as its type. Every one is kept as its type list. */
  private static firstType(node: JsonNode, key: string): string | null {
    return ReaderUtil.getTypes(node, key)[0] ?? null;
  }

  private static parseFieldValueWithoutNotation(node: JsonNode, path: string, unansweredAttribute: boolean): InstanceDataAtomType {
    YamlTemplateInstanceReader.assertFieldValue(node, path, unansweredAttribute);
    if (unansweredAttribute || Object.hasOwn(node, YamlKeys.value)) {
      const datatype = YamlTemplateInstanceReader.firstType(node, YamlKeys.datatype);
      const label = ReaderUtil.getString(node, YamlKeys.label);
      // assertFieldValue already checked the native Boolean or blank. Other datatypes
      // retain the original YAML scalar spelling under the existing text policy.
      const raw: unknown = node[YamlKeys.value];
      if (datatype !== null && BooleanPolicy.isDatatype(datatype) && (raw === null || typeof raw === 'boolean')) {
        return ModelDrafts.create(() => new InstanceDataBooleanAtom(raw, datatype, label));
      }
      const value = unansweredAttribute ? null : YamlTemplateInstanceReader.readValue(node, YamlKeys.value);
      return datatype === null
        ? ModelDrafts.create(() => new InstanceDataStringAtom(value, label))
        : ModelDrafts.create(() => new InstanceDataTypedAtom(value, datatype, label));
    }
    if (Object.hasOwn(node, YamlKeys.id)) {
      const id = ReaderUtil.getString(node, YamlKeys.id);
      const label = ReaderUtil.getString(node, YamlKeys.label);
      const instanceType = YamlTemplateInstanceReader.firstType(node, YamlKeys.instanceType);
      return label === null
        ? ModelDrafts.create(() => InstanceDataLinkAtom.fromParsedNode(id, instanceType))
        : ModelDrafts.create(() => InstanceDataControlledAtom.fromParsedNode(id, label, instanceType));
    }
    const label = ReaderUtil.getString(node, YamlKeys.label);
    if (label !== null) {
      return ModelDrafts.create(() => new InstanceDataLabelAtom(label, YamlTemplateInstanceReader.firstType(node, YamlKeys.instanceType)));
    }
    const notation = ReaderUtil.getString(node, YamlKeys.notation);
    if (notation !== null) {
      return ModelDrafts.create(
        () => new InstanceDataNotationAtom(notation, YamlTemplateInstanceReader.firstType(node, YamlKeys.instanceType)),
      );
    }
    // An unfilled value may still state a preferred label or a language, which Java's reader keeps.
    if (ReaderUtil.getString(node, YamlKeys.prefLabel) !== null || ReaderUtil.getString(node, YamlKeys.language) !== null) {
      return ModelDrafts.create(() => new InstanceDataEmptyAtom());
    }
    return ModelDrafts.create(() => new InstanceDataEmptyNode());
  }
}
