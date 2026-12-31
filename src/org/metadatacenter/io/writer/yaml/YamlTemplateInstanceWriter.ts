import { TextPolicy } from '../../../policy/TextPolicy';
import { ReservedNames } from '../../../model/cedar/ReservedNames';
import { InstanceDataNotationAtom } from '../../../model/cedar/template-instance/InstanceDataNotationAtom';
import { InstanceDataLabelAtom } from '../../../model/cedar/template-instance/InstanceDataLabelAtom';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { assertYamlDepth, SimpleYamlSerializer } from './SimpleYamlSerializer';
import { YamlWriterBehavior } from '../../../behavior/YamlWriterBehavior';
import { CedarYamlWriters } from './CedarYamlWriters';
import { YamlAbstractArtifactWriter } from './YamlAbstractArtifactWriter';
import { TemplateInstance } from '../../../model/cedar/template-instance/TemplateInstance';
import { InstanceDataContainer } from '../../../model/cedar/template-instance/InstanceDataContainer';
import { InstanceDataAtomType } from '../../../model/cedar/template-instance/InstanceDataAtomType';
import { InstanceDataAttributeValueField } from '../../../model/cedar/template-instance/InstanceDataAttributeValueField';
import { InstanceDataStringAtom } from '../../../model/cedar/template-instance/InstanceDataStringAtom';
import { InstanceDataLinkAtom } from '../../../model/cedar/template-instance/InstanceDataLinkAtom';
import { InstanceDataTypedAtom } from '../../../model/cedar/template-instance/InstanceDataTypedAtom';
import { InstanceDataBooleanAtom } from '../../../model/cedar/template-instance/InstanceDataBooleanAtom';
import { InstanceDataControlledAtom } from '../../../model/cedar/template-instance/InstanceDataControlledAtom';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { AttributeValueNamePolicy } from '../../../model/cedar/template-instance/AttributeValueNamePolicy';
import { InstanceDataAttributeValueFieldName } from '../../../model/cedar/template-instance/InstanceDataAttributeValueFieldName';
import { WriterUtil } from '../WriterUtil';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { StoredForm } from '../../../model/cedar/template-instance/StoredForm';
import { mergedInOrder, orderedView } from '../orderedView';
import { TermProvenancePolicy } from '../../../policy/TermProvenancePolicy';

const ELEMENT_INSTANCE_TYPE = 'element-instance';

export class YamlTemplateInstanceWriter extends YamlAbstractArtifactWriter {
  private constructor(behavior: YamlWriterBehavior, writers: CedarYamlWriters) {
    super(behavior, writers);
  }

  public static getFor(behavior: YamlWriterBehavior, writers: CedarYamlWriters): YamlTemplateInstanceWriter {
    return new YamlTemplateInstanceWriter(behavior, writers);
  }

  public getYamlAsJsonNode(instance: TemplateInstance, isCompact: boolean = false): JsonNode {
    // Both readers refuse a document without a name or with an empty one, `name: ""`. Java's writer
    // refuses an instance without a name and writes an empty one. A name of nothing but white space is
    // one both readers take.
    if (instance.schema_name === null || instance.schema_name === '') {
      throw new Error('A template instance must have a name.');
    }
    // An instance that does not name its template says nothing of what it is an instance of. Both
    // readers refuse it, and Java cannot build one.
    if (instance.schema_isBasedOn === CedarArtifactId.NULL) {
      throw new Error('A template instance must name the template it is based on.');
    }
    AttributeValueNamePolicy.assertValid(instance.dataContainer);
    // build the final object, in which an attribute-value field named like an array index keeps its place
    return mergedInOrder<JsonNode>(
      this.macroType(instance),
      this.macroNameAndDescription(instance),
      this.macroId(instance, isCompact, true),
      YamlTemplateInstanceWriter.typesNode(instance.dataContainer),
      this.macroIsBasedOn(instance),
      this.macroDerivedFrom(instance, isCompact),
      this.macroProvenance(instance, isCompact),
      this.getDataTree(instance, isCompact),
      this.macroAnnotations(instance),
    );
  }

  public getAsYamlString(instance: TemplateInstance, isCompact: boolean = false): string {
    return SimpleYamlSerializer.serialize(this.getYamlAsJsonNode(instance, isCompact));
  }

  /**
   * A standalone element instance's identifier, children and attribute-value fields, written as a
   * template instance's root data is, except that the keys of the standalone envelope are reserved
   * rather than a template instance's. `YamlElementInstanceWriter` writes the rest of the document.
   */
  public getElementInstanceDataTree(dataContainer: InstanceDataContainer, isCompact: boolean): JsonNode {
    AttributeValueNamePolicy.assertValid(dataContainer, 'element');
    const ret: JsonNode = JsonNode.getEmpty();
    return this.serializeDataLevelInto(dataContainer, ret, isCompact, 0, ReservedNames.STANDALONE_ELEMENT_INSTANCE_YAML_KEYS);
  }

  private getDataTree(instance: TemplateInstance, isCompact: boolean): JsonNode {
    const ret: JsonNode = JsonNode.getEmpty();
    return this.serializeDataLevelInto(instance.dataContainer, ret, isCompact, 0);
  }

  /**
   * One container's identifier, classes, children and attribute-value fields, written into `into`. What
   * comes back is a view of `into` that lists the attribute-value fields after the rest, in the order
   * they were written, since an ordinary object lists one named like an array index first.
   */
  private serializeDataLevelInto(
    dataContainer: InstanceDataContainer,
    into: JsonNode,
    isCompact: boolean,
    elementDepth: number,
    rootReservedKeys: ReadonlySet<string> = ReservedNames.TEMPLATE_INSTANCE_YAML_KEYS,
  ): JsonNode {
    // Bound the recursion while building the tree. The serializer checks the exact YAML depth,
    // including children mappings and sequence entries, after empty values have been omitted.
    assertYamlDepth(elementDepth);
    const isDocumentRoot = elementDepth === 0;
    const target = JsonNode.getEmpty();
    const unpackedAttributeValueGroups = this.getUnpackedAttributeValueGroups(dataContainer);
    const unpackedAttributeNames = new Set(Array.from(unpackedAttributeValueGroups.values()).flat());
    const childOrder = StoredForm.keysInOrder(dataContainer.values);
    childOrder.forEach((key) => {
      // CEE edits attribute-value fields as a list of name slots plus sibling
      // value atoms. They belong at the container level under their field name,
      // not in `children` as unrelated ordinary fields.
      if (unpackedAttributeValueGroups.has(key) || unpackedAttributeNames.has(key)) {
        return;
      }
      const dataAtom: InstanceDataAtomType = dataContainer.values[key];
      if (Array.isArray(dataAtom)) {
        const dataArray: JsonNode[] = JsonNode.getEmptyList();
        dataAtom.forEach((arrayElement: InstanceDataAtomType, _index: number) => {
          const serializedData: JsonNode | null = this.serializeCommonType(arrayElement, isCompact, elementDepth);
          if (serializedData !== null && JsonNode.hasEntries(serializedData)) {
            dataArray.push(serializedData);
          } else if (arrayElement instanceof InstanceDataContainer) {
            // The number and order of repeated element occurrences is data. An
            // appended-but-empty element therefore cannot disappear, while an
            // empty repeated field can. The discriminator is the same one the
            // Java YAML reader uses to distinguish this stub from a field.
            dataArray.push({ [YamlKeys.type]: ELEMENT_INSTANCE_TYPE });
          }
        });
        if (dataArray.length > 0) {
          target[key] = dataArray;
        }
      } else {
        const serializedData: JsonNode | null = this.serializeCommonType(dataAtom, isCompact, elementDepth);
        if (serializedData !== null && JsonNode.hasEntries(serializedData)) {
          target[key] = serializedData;
        }
      }
    });

    // The classes an occurrence states are its own data, not the repository's, so even a compact
    // document keeps them, and an occurrence stating classes and nothing else is still written. The
    // root's are written beside its other metadata.
    const types = isDocumentRoot ? JsonNode.getEmpty() : YamlTemplateInstanceWriter.typesNode(dataContainer);
    const annotations = this.annotationsWriter.write(dataContainer.annotations)[YamlKeys.annotations];
    const attributes = JsonNode.getEmpty();
    const attributeOrder = this.serializeAttributeValueFields(
      dataContainer,
      attributes,
      unpackedAttributeValueGroups,
      isDocumentRoot ? rootReservedKeys : ReservedNames.yamlKeys('element'),
    );
    // An empty element's original id is irreplaceable. Include the discriminator so
    // the reader can distinguish it from a link field even without children.
    const writeId = !isCompact && this.hasId(dataContainer.id);
    const hasChildren = JsonNode.hasEntries(target);
    if (!isDocumentRoot) {
      if (!writeId && !hasChildren && !JsonNode.hasEntries(attributes) && !JsonNode.hasEntries(types) && !annotations) {
        return into;
      }
      if (!hasChildren) {
        into[YamlKeys.type] = ELEMENT_INSTANCE_TYPE;
      }
      if (writeId) {
        into[YamlKeys.id] = dataContainer.id;
      }
      Object.assign(into, types);
      if (annotations) {
        into[YamlKeys.annotations] = annotations;
      }
      if (hasChildren) {
        into[YamlKeys.children] = orderedView(target, childOrder);
      }
      const written = Object.keys(into);
      Object.assign(into, attributes);
      return orderedView(into, [...written, ...attributeOrder]);
    }
    if (hasChildren) {
      if (this.hasId(dataContainer.id)) {
        into[YamlKeys.id] = dataContainer.id;
      }
      into[YamlKeys.children] = orderedView(target, childOrder);
    }
    const written = Object.keys(into);
    Object.assign(into, attributes);
    if (annotations) {
      into[YamlKeys.annotations] = annotations;
      return orderedView(into, [...written, ...attributeOrder, YamlKeys.annotations]);
    }
    return orderedView(into, [...written, ...attributeOrder]);
  }

  /**
   * A container's `@type` under `instanceType`, the key a template uses for the classes its
   * instances take: one class as a string, several as a list in order, and none as no key.
   */
  private static typesNode(dataContainer: InstanceDataContainer): JsonNode {
    const types = dataContainer.types;
    if (types.length === 0) return JsonNode.getEmpty();
    return { [YamlKeys.instanceType]: types.length === 1 ? types[0] : [...types] } as JsonNode;
  }

  private serializeAttributeValueFields(
    dataContainer: InstanceDataContainer,
    into: JsonNode,
    unpackedGroups: ReadonlyMap<string, string[]>,
    reservedKeys: ReadonlySet<string>,
  ): string[] {
    const order: string[] = [];
    StoredForm.keysInOrder(dataContainer.values).forEach((key) => {
      const dataAtom: InstanceDataAtomType = dataContainer.values[key];
      if ((dataAtom instanceof InstanceDataAttributeValueField || unpackedGroups.has(key)) && reservedKeys.has(key)) {
        throw new Error(`Attribute-value field key "${key}" is reserved for CEDAR YAML metadata.`);
      }
      if (dataAtom instanceof InstanceDataAttributeValueField) {
        const wrapper: JsonNode = JsonNode.getEmpty();
        let addedav = false;
        const attributeOrder = StoredForm.keysInOrder(dataAtom.values);
        attributeOrder.forEach((subKey) => {
          const serialized = this.serializeAttribute(dataAtom.values[subKey], dataContainer, subKey);
          if (serialized !== null) {
            wrapper[subKey] = serialized;
            addedav = true;
          }
        });
        if (addedav) {
          into[key] = orderedView(wrapper, attributeOrder);
          order.push(key);
        }
      }
    });

    for (const [groupName, attributeNames] of unpackedGroups) {
      const wrapper: JsonNode = JsonNode.getEmpty();
      for (const attributeName of attributeNames) {
        const atom = dataContainer.values[attributeName];
        const serialized = atom === undefined ? null : this.serializeAttribute(atom, dataContainer, attributeName);
        if (serialized !== null) {
          wrapper[attributeName] = serialized;
        }
      }
      if (JsonNode.hasEntries(wrapper)) {
        into[groupName] = orderedView(wrapper, attributeNames);
        order.push(groupName);
      }
    }
    return order;
  }

  /**
   * An attribute is written as the field value it is, as Java's writer writes it, so its label,
   * datatype and identifier survive. An attribute that holds nothing is left out, and an element is
   * never an attribute.
   *
   * An attribute's property IRI is the instance's own, minted when the attribute was named, and no
   * template states it, so it is written beside the value under `propertyIri`, the key a template uses
   * for a child's property IRI. The container that holds the attribute keeps it among its IRIs.
   */
  private serializeAttribute(atom: InstanceDataAtomType, holder: InstanceDataContainer, name: string): JsonNode | null {
    if (atom instanceof InstanceDataContainer) {
      return null;
    }
    let serialized = this.serializeCommonType(atom, false, 0);
    if (serialized === null || !JsonNode.hasEntries(serialized)) {
      // A template cannot reconstruct a named attribute's IRI or its optional datatype.
      if (!holder.hasIri(name) || !(atom instanceof InstanceDataStringAtom || atom instanceof InstanceDataTypedAtom)) {
        return null;
      }
      serialized = atom instanceof InstanceDataTypedAtom ? YamlTemplateInstanceWriter.writtenTypes(atom) : JsonNode.getEmpty();
    }
    if (holder.hasIri(name)) {
      serialized[YamlKeys.propertyIri] = holder.iris[name];
    }
    return serialized;
  }

  private getUnpackedAttributeValueGroups(dataContainer: InstanceDataContainer): Map<string, string[]> {
    const groups = new Map<string, string[]>();
    for (const [key, value] of Object.entries(dataContainer.values)) {
      if (!Array.isArray(value)) {
        continue;
      }
      const names = value
        .filter((item): item is InstanceDataAttributeValueFieldName => item instanceof InstanceDataAttributeValueFieldName)
        .map((item) => item.name)
        .filter((name) => !TextPolicy.isBlank(name));
      if (names.length > 0) {
        groups.set(key, names);
      }
    }
    return groups;
  }

  private serializeCommonType(atom: InstanceDataAtomType, isCompact: boolean, elementDepth: number): JsonNode | null {
    let node = this.serializeCommonTypeWithoutNotation(atom, isCompact, elementDepth);
    if ('notation' in atom && atom.notation !== null) {
      const result = node ?? JsonNode.getEmpty();
      result[YamlKeys.notation] = atom.notation;
      node = result;
    }
    if ('preferredLabel' in atom && atom.preferredLabel !== null) {
      const result = node ?? JsonNode.getEmpty();
      result[YamlKeys.prefLabel] = atom.preferredLabel;
      node = result;
    }
    if (node !== null && 'language' in atom && atom.language !== null && atom.language !== '') {
      node[YamlKeys.language] = atom.language;
    }
    // The term's vocabulary provenance follows, using sourceVersion in both full and compact form.
    if (node !== null && (atom instanceof InstanceDataControlledAtom || atom instanceof InstanceDataLinkAtom)) {
      Object.assign(node, TermProvenancePolicy.write(atom, YamlKeys.Controlled.sourceVersion));
    }
    return node;
  }

  private serializeCommonTypeWithoutNotation(atom: InstanceDataAtomType, isCompact: boolean, elementDepth: number): JsonNode | null {
    if (atom instanceof InstanceDataNotationAtom) {
      return YamlTemplateInstanceWriter.writtenTypes(atom, YamlKeys.instanceType);
    }
    if (atom instanceof InstanceDataStringAtom) {
      return this.serializeAtomString(atom);
    }
    // A Boolean answer is written as a plain true or false. An unanswered one keeps `value: null`
    // beside its datatype, so the blank stays distinct from a child the instance does not hold.
    if (atom instanceof InstanceDataBooleanAtom) {
      return {
        ...YamlTemplateInstanceWriter.writtenTypes(atom),
        [YamlKeys.value]: atom.value,
        ...(atom.label === null ? {} : { [YamlKeys.label]: atom.label }),
      };
    }
    if (atom instanceof InstanceDataTypedAtom) {
      return atom.value === null && atom.label === null && atom.notation === null && atom.preferredLabel === null
        ? null
        : {
            ...YamlTemplateInstanceWriter.writtenTypes(atom),
            [YamlKeys.value]: atom.value,
            ...(atom.label === null ? {} : { [YamlKeys.label]: atom.label }),
          };
    }
    if (atom instanceof InstanceDataLabelAtom) {
      return {
        ...YamlTemplateInstanceWriter.writtenTypes(atom, YamlKeys.instanceType),
        [YamlKeys.label]: atom.label,
      };
    }
    if (atom instanceof InstanceDataControlledAtom) {
      const controlled: JsonNode = JsonNode.getEmpty();
      if (atom.type !== null && (this.hasId(atom.id) || atom.label !== null || atom.notation !== null)) {
        Object.assign(controlled, YamlTemplateInstanceWriter.writtenTypes(atom, YamlKeys.instanceType));
      }
      if (this.hasId(atom.id)) {
        controlled[YamlKeys.id] = atom.id;
      }
      if (atom.label !== null) {
        controlled[YamlKeys.label] = atom.label;
      }
      return JsonNode.hasEntries(controlled) ? controlled : null;
    }
    if (atom instanceof InstanceDataLinkAtom) {
      return this.serializeAtomLink(atom);
    }
    if (atom instanceof InstanceDataContainer) {
      const elementContainer: JsonNode = JsonNode.getEmpty();
      return this.serializeDataLevelInto(atom, elementContainer, isCompact, elementDepth + 1);
    }

    return null;
  }

  private serializeAtomString(atom: InstanceDataStringAtom): JsonNode | null {
    return atom.value === null && atom.label === null && atom.notation === null && atom.preferredLabel === null
      ? null
      : { [YamlKeys.value]: atom.value, ...(atom.label === null ? {} : { [YamlKeys.label]: atom.label }) };
  }

  private serializeAtomLink(atom: InstanceDataLinkAtom): JsonNode | null {
    return this.hasId(atom.id)
      ? { ...YamlTemplateInstanceWriter.writtenTypes(atom, YamlKeys.instanceType), [YamlKeys.id]: atom.id }
      : atom.notation !== null && atom.type !== null
        ? YamlTemplateInstanceWriter.writtenTypes(atom, YamlKeys.instanceType)
        : null;
  }

  /** The `datatype` or `instanceType` member a value writes, or none: one type as a string, several as a list. */
  private static writtenTypes(atom: { type: string | null; typeList: readonly string[] }, key: string = YamlKeys.datatype): JsonNode {
    const types = WriterUtil.writtenTypes(atom.type, atom.typeList);
    return types === null ? JsonNode.getEmpty() : { [key]: types };
  }

  private hasId(id: string | null): id is string {
    return id !== null && id !== '';
  }
}
