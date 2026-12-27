import { TextPolicy } from '../../../policy/TextPolicy';
import { stringifyInstance, writtenChildOrder } from './stringifyInstance';
import { InstanceDataNotationAtom } from '../../../model/cedar/template-instance/InstanceDataNotationAtom';
import { InstanceDataLabelAtom } from '../../../model/cedar/template-instance/InstanceDataLabelAtom';
import { JsonWriterBehavior } from '../../../behavior/JsonWriterBehavior';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { StoredForm } from '../../../model/cedar/template-instance/StoredForm';
import { CedarJsonWriters } from './CedarJsonWriters';
import { JsonAbstractArtifactWriter } from './JsonAbstractArtifactWriter';
import { TemplateInstance } from '../../../model/cedar/template-instance/TemplateInstance';
import { JsonTemplateInstanceContent } from '../../../model/cedar/util/serialization/JsonTemplateInstanceContent';
import { InstanceDataContainer } from '../../../model/cedar/template-instance/InstanceDataContainer';
import { InstanceDataAtomType } from '../../../model/cedar/template-instance/InstanceDataAtomType';
import { InstanceDataStringAtom } from '../../../model/cedar/template-instance/InstanceDataStringAtom';
import { InstanceDataTypedAtom } from '../../../model/cedar/template-instance/InstanceDataTypedAtom';
import { InstanceDataBooleanAtom } from '../../../model/cedar/template-instance/InstanceDataBooleanAtom';
import { InstanceDataAttributeValueField } from '../../../model/cedar/template-instance/InstanceDataAttributeValueField';
import { InstanceDataAttributeValueFieldName } from '../../../model/cedar/template-instance/InstanceDataAttributeValueFieldName';
import { InstanceDataControlledAtom } from '../../../model/cedar/template-instance/InstanceDataControlledAtom';
import { InstanceDataLinkAtom } from '../../../model/cedar/template-instance/InstanceDataLinkAtom';
import { InstanceDataEmptyAtom } from '../../../model/cedar/template-instance/InstanceDataEmptyAtom';
import { InstanceDataEmptyNode } from '../../../model/cedar/template-instance/InstanceDataEmptyNode';
import { AttributeValueNamePolicy } from '../../../model/cedar/template-instance/AttributeValueNamePolicy';
import { WriterUtil } from '../WriterUtil';
import { CedarArtifactId } from '../../../model/cedar/types/cedar-types/CedarArtifactId';
import { TermProvenancePolicy } from '../../../policy/TermProvenancePolicy';
import { JsonAnnotationsWriter } from './JsonAnnotationsWriter';

export class JsonTemplateInstanceWriter extends JsonAbstractArtifactWriter {
  private constructor(behavior: JsonWriterBehavior, writers: CedarJsonWriters) {
    super(behavior, writers);
  }

  public static getFor(behavior: JsonWriterBehavior, writers: CedarJsonWriters): JsonTemplateInstanceWriter {
    return new JsonTemplateInstanceWriter(behavior, writers);
  }

  /** A container's `@type`: one class as a string, several as a list in order, and none as no key. */
  public static writeTypes(dataContainer: InstanceDataContainer): JsonNode {
    const types = dataContainer.types;
    if (types.length === 0) return JsonNode.getEmpty();
    return { [JsonSchema.atType]: types.length === 1 ? types[0] : [...types] } as JsonNode;
  }

  /**
   * The terms an instance's `@context` lists before its property IRIs: the standard ones and, where the
   * instance has annotations, `"_annotations": "@nest"` right after them, where Java's renderer writes it.
   */
  public static leadingContextKeys(instance: TemplateInstance): string[] {
    const keys = Object.keys(JsonTemplateInstanceContent.CONTEXT_VERBATIM);
    return JsonAnnotationsWriter.writes(instance.annotations) ? [...keys, JsonAnnotationsWriter.NEST_TERM] : keys;
  }

  /**
   * A container's property IRIs, in their recorded order. `_annotations` is never one: the writer states
   * its nesting term from the annotations the instance holds, so a term a reader or a host left among the
   * IRIs is neither written twice nor written for annotations that are gone.
   */
  private static propertyIris(dataContainer: InstanceDataContainer): string[] {
    return StoredForm.keysInOrder(dataContainer.iris).filter((key) => key !== JsonAnnotationsWriter.NEST_TERM);
  }

  private buildContext(instance: TemplateInstance): JsonNode {
    const context = JsonTemplateInstanceContent.createContext();
    if (JsonAnnotationsWriter.writes(instance.annotations)) {
      context[JsonAnnotationsWriter.NEST_TERM] = JsonAnnotationsWriter.NEST;
    }

    JsonTemplateInstanceWriter.propertyIris(instance.dataContainer).forEach((key) => {
      context[key] = instance.dataContainer.iris[key];
    });

    return context;
  }

  private getDataTree(instance: TemplateInstance): JsonNode {
    const ret: JsonNode = JsonNode.getEmpty();
    this.serializeDataLevelInto(instance.dataContainer, ret, true);
    return ret;
  }

  private serializeDataLevelInto(dataContainer: InstanceDataContainer, into: JsonNode, isDocumentRoot: boolean = false) {
    // An element instance carries an identifier whether or not it has one: a template's schema lists
    // @id among an element instance's required properties, so omitting the key leaves an instance that
    // does not validate. A null is what an absent identifier looks like — an empty string is refused,
    // and inventing a URI, as the Java library used to, asserts an identity the artifact does not have
    // and makes every rendering differ from the last.
    //
    // The root is the artifact's own identifier rather than an occurrence's, and `getAsJsonNode` has
    // already written it from `at_id`. Writing it again here would overwrite that with the data
    // container's copy, which a *read* instance carries and a *built* one does not — so an instance a
    // host loaded to edit kept its IRI while one assembled through the builder lost it.
    if (!isDocumentRoot) {
      into[JsonSchema.atId] = dataContainer.id === '' ? null : dataContainer.id;
      Object.assign(into, JsonTemplateInstanceWriter.writeTypes(dataContainer));
    }
    const children: JsonNode = JsonNode.getEmpty();
    Object.keys(dataContainer.values).forEach((key) => {
      const dataAtom: InstanceDataAtomType = dataContainer.values[key];
      if (Array.isArray(dataAtom)) {
        const dataArray: JsonNode[] = JsonNode.getEmptyList();
        children[key] = dataArray;
        dataAtom.forEach((arrayElement: InstanceDataAtomType, _index: number) => {
          if (arrayElement instanceof InstanceDataAttributeValueFieldName) {
            // An attribute-value slot holds the attribute's *name*, and a list
            // can hold names alongside unfilled slots — a field with two slots
            // where the user has named one. `packAttributeValues` only folds a
            // list into an attribute-value field when every entry is a name, so
            // a part-named list arrives here as an ordinary list and the names
            // in it were dropped on the floor: the field came back missing the
            // attribute the user had named, while the property it pointed at
            // stayed behind as an orphan.
            const attributeName: string | null = (arrayElement as InstanceDataAttributeValueFieldName).name;
            // An unnamed row is editor state, not an attribute. Keep it in the
            // in-memory list so the user can finish typing, but never let an
            // empty property name escape in a serializable artifact.
            if (!TextPolicy.isBlank(attributeName)) {
              dataArray.push(attributeName as unknown as JsonNode);
            }
            return;
          }
          const serializedData: JsonNode | null = this.serializeCommonType(arrayElement);
          if (serializedData !== null) {
            dataArray.push(serializedData);
          }
        });
      } else {
        const serializedData: JsonNode | null = this.serializeCommonType(dataAtom);
        if (serializedData !== null) {
          children[key] = serializedData;
        }
        if (dataAtom instanceof InstanceDataAttributeValueField) {
          children[key] = StoredForm.keysInOrder(dataAtom.values);
          this.serializeAttributes(dataAtom, children);
        }
      }
    });
    JsonTemplateInstanceWriter.placeChildren(dataContainer, children, into);

    const atContext: JsonNode = JsonNode.getEmpty();
    if (!isDocumentRoot && JsonAnnotationsWriter.writes(dataContainer.annotations)) {
      atContext[JsonAnnotationsWriter.NEST_TERM] = JsonAnnotationsWriter.NEST;
      into[CedarModel.annotations] = JsonAnnotationsWriter.annotationsNode(dataContainer.annotations);
    }
    JsonTemplateInstanceWriter.propertyIris(dataContainer).forEach((key) => {
      atContext[key] = dataContainer.iris[key];
    });
    into[JsonSchema.atContext] = atContext;
  }

  /**
   * A standalone element instance's data, written as a nested element occurrence is: its `@id`, its
   * `@type`, its children and its `@context`. `JsonElementInstanceWriter` writes the rest of the document.
   */
  public getElementInstanceDataNode(dataContainer: InstanceDataContainer): JsonNode {
    AttributeValueNamePolicy.assertValid(dataContainer, 'element');
    const into: JsonNode = JsonNode.getEmpty();
    this.serializeDataLevelInto(dataContainer, into);
    return into;
  }

  /** The order both libraries write a value's keys in: the term's vocabulary provenance comes last. */
  private static readonly VALUE_KEY_ORDER = [
    JsonSchema.atId,
    JsonSchema.atValue,
    JsonSchema.rdfsLabel,
    JsonSchema.atType,
    JsonSchema.atLanguage,
    JsonSchema.skosNotation,
    CedarModel.skosPrefLabel,
    ...TermProvenancePolicy.KEYS,
  ];

  /**
   * One value atom as the JSON a CEDAR instance carries.
   *
   * The mirror of `JsonTemplateInstanceReader.readValueNode`, and public for
   * the same reason: a consumer writing values into an instance otherwise
   * spells the shapes out by hand — `{'@value': …}` here, `{'@id': …,
   * 'rdfs:label': …}` there — and the two ends drift. Values only; an element
   * is a container and needs a writer with the rest of the instance in hand.
   */
  public static writeValueNode(atom: InstanceDataAtomType): JsonNode | null {
    const node = this.writeValueNodeWithKeys(atom);
    if (node === null || atom === null || typeof atom !== 'object') return node;
    // A stated null the stored template requires is kept, where the model holds no value for the key.
    const kept = StoredForm.keptNullsOf(atom).filter((key) => !Object.hasOwn(node, key));
    if (kept.length === 0) return node;
    const ordered: JsonNode = JsonNode.getEmpty();
    for (const key of JsonTemplateInstanceWriter.VALUE_KEY_ORDER) {
      if (Object.hasOwn(node, key)) ordered[key] = node[key];
      else if (kept.includes(key)) ordered[key] = null;
    }
    Object.keys(node).forEach((key) => {
      if (!Object.hasOwn(ordered, key)) ordered[key] = node[key];
    });
    return ordered;
  }

  private static writeValueNodeWithKeys(atom: InstanceDataAtomType): JsonNode | null {
    const node = this.writeValueNodeWithoutNotation(atom);
    if (node !== null && 'language' in atom && atom.language !== null) {
      node[JsonSchema.atLanguage] = atom.language;
    }
    if (node !== null && 'notation' in atom && atom.notation !== null) {
      node[JsonSchema.skosNotation] = atom.notation;
    }
    if (node !== null && 'preferredLabel' in atom && atom.preferredLabel !== null) {
      node[CedarModel.skosPrefLabel] = atom.preferredLabel;
    }
    if (node !== null && (atom instanceof InstanceDataControlledAtom || atom instanceof InstanceDataLinkAtom)) {
      Object.assign(node, TermProvenancePolicy.write(atom));
    }
    return node;
  }

  private static writeValueNodeWithoutNotation(atom: InstanceDataAtomType): JsonNode | null {
    if (atom instanceof InstanceDataNotationAtom) {
      const types = WriterUtil.writtenTypes(atom.type, atom.typeList);
      return types === null ? JsonNode.getEmpty() : { [JsonSchema.atType]: types };
    }
    if (atom instanceof InstanceDataStringAtom) {
      return { [JsonSchema.atValue]: atom.value, ...(atom.label === null ? {} : { [JsonSchema.rdfsLabel]: atom.label }) };
    }
    // Written as the native Boolean it holds, and a blank as null, never as text.
    if (atom instanceof InstanceDataBooleanAtom) {
      return {
        [JsonSchema.atValue]: atom.value,
        ...(atom.label === null ? {} : { [JsonSchema.rdfsLabel]: atom.label }),
        [JsonSchema.atType]: WriterUtil.writtenTypes(atom.type, atom.typeList),
      };
    }
    if (atom instanceof InstanceDataTypedAtom) {
      return {
        [JsonSchema.atValue]: atom.value,
        ...(atom.label === null ? {} : { [JsonSchema.rdfsLabel]: atom.label }),
        [JsonSchema.atType]: WriterUtil.writtenTypes(atom.type, atom.typeList),
      };
    }
    if (atom instanceof InstanceDataLabelAtom) {
      return {
        [JsonSchema.rdfsLabel]: atom.label,
        ...JsonTemplateInstanceWriter.writtenTypes(atom),
      };
    }
    if (atom instanceof InstanceDataControlledAtom) {
      return {
        [JsonSchema.atId]: atom.id,
        [JsonSchema.rdfsLabel]: atom.label,
        ...JsonTemplateInstanceWriter.writtenTypes(atom),
      };
    }
    if (atom instanceof InstanceDataLinkAtom) {
      return { [JsonSchema.atId]: atom.id, ...JsonTemplateInstanceWriter.writtenTypes(atom) };
    }
    if (atom instanceof InstanceDataEmptyAtom || atom instanceof InstanceDataEmptyNode) {
      // An empty controlled-term field is `{}` in the instance, and it is a
      // present-but-unfilled field rather than an absent one. Returning null
      // here made the caller skip the key entirely, so the field disappeared
      // from the output — the reader had already classified it correctly as an
      // empty atom, and only the writer lost it. Classes the unfilled value
      // stated are written back as the Java library writes them: one as a
      // string, several as a list.
      const types = atom instanceof InstanceDataEmptyAtom ? atom.statedTypes.map((type) => WriterUtil.writtenDatatype(type)) : [];
      if (types.length === 0) return JsonNode.getEmpty();
      return { [JsonSchema.atType]: types.length === 1 ? types[0] : types };
    }
    return null;
  }

  /** The `@type` member a value writes, or none. */
  private static writtenTypes(atom: { type: string | null; typeList: readonly string[] }): JsonNode {
    const types = WriterUtil.writtenTypes(atom.type, atom.typeList);
    return types === null ? {} : { [JsonSchema.atType]: types };
  }

  private serializeCommonType(atom: InstanceDataAtomType): JsonNode | null {
    if (atom instanceof InstanceDataContainer) {
      const elementContainer: JsonNode = JsonNode.getEmpty();
      this.serializeDataLevelInto(atom, elementContainer);
      return elementContainer;
    }
    return JsonTemplateInstanceWriter.writeValueNode(atom);
  }

  /** A container's children, in the order `writtenChildOrder` gives. */
  private static placeChildren(dataContainer: InstanceDataContainer, children: JsonNode, into: JsonNode): void {
    writtenChildOrder(dataContainer, Object.keys(children)).forEach((key) => (into[key] = children[key]));
  }

  /**
   * An attribute is written as the field value it is, so its label, datatype and identifier survive. The
   * attributes follow the field that names them, where the Java library writes them for an instance it has
   * read from YAML or completed against its template.
   */
  private serializeAttributes(field: InstanceDataAttributeValueField, into: JsonNode) {
    StoredForm.keysInOrder(field.values).forEach((name) => {
      const serialized = JsonTemplateInstanceWriter.writeValueNode(field.values[name]);
      if (serialized !== null) {
        into[name] = serialized;
      }
    });
  }

  public getAsJsonString(instance: TemplateInstance, indent: number = 2): string {
    return stringifyInstance(
      this.getAsJsonNode(instance),
      instance.dataContainer,
      indent,
      JsonTemplateInstanceWriter.leadingContextKeys(instance),
    );
  }

  public getAsJsonNode(instance: TemplateInstance): JsonNode {
    // An instance that does not name its template says nothing of what it is an instance of. Java's
    // reader refuses it, and Java cannot build one, so this writer refuses it as the YAML writer does.
    if (instance.schema_isBasedOn === CedarArtifactId.NULL) {
      throw new Error('A template instance must name the template it is based on.');
    }
    AttributeValueNamePolicy.assertValid(instance.dataContainer);
    const extendedContext: JsonNode = this.buildContext(instance);

    // A template instance requires its description, so Java writes it with the name whether or not the
    // source stated one, as "" where it did not, and the YAML form, which leaves out an empty
    // description, yields the same document as JSON. Java writes each absent provenance value as null,
    // but leaves out an absent name.
    const nameAndDescription = this.macroSchemaNameAndDescription(instance);
    if (instance.schema_name === null) {
      delete nameAndDescription[JsonSchema.schemaName];
    }
    return {
      [JsonSchema.atId]: this.atomicWriter.write(instance.at_id),
      ...JsonTemplateInstanceWriter.writeTypes(instance.dataContainer),
      ...nameAndDescription,
      ...this.getDataTree(instance),
      ...this.macroAnnotations(instance),
      [JsonSchema.atContext]: extendedContext,
      ...this.macroIsBasedOn(instance),
      ...this.macroProvenance(instance, this.atomicWriter),
      ...this.macroDerivedFrom(instance),
    };
  }
}
