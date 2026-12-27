import { ValueConstraintsDurationField } from '../field/dynamic/duration/ValueConstraintsDurationField';
import { ValueConstraintsBooleanField } from '../field/dynamic/boolean/ValueConstraintsBooleanField';
import { InstanceDataBooleanAtom } from './InstanceDataBooleanAtom';
import { ModelCopies, mutable, ModelDrafts } from '../ModelCopies';
import { TemplateField } from '../field/TemplateField';
import { CedarFieldType } from '../types/cedar-types/CedarFieldType';
import { ValueConstraintsNumericField } from '../field/dynamic/numeric/ValueConstraintsNumericField';
import { ValueConstraintsTemporalField } from '../field/dynamic/temporal/ValueConstraintsTemporalField';
import { InstanceDataStringAtom } from './InstanceDataStringAtom';
import { InstanceDataTypedAtom } from './InstanceDataTypedAtom';
import { TemplateInstance } from './TemplateInstance';
import { InstanceDataContainer } from './InstanceDataContainer';
import { InstanceDataAtomType } from './InstanceDataAtomType';
import { InstanceDataEmptyNode } from './InstanceDataEmptyNode';
import { AbstractContainerArtifact } from '../AbstractContainerArtifact';
import { CedarArtifactType } from '../types/cedar-types/CedarArtifactType';
import { TemplateElement } from '../element/TemplateElement';
import { Template } from '../template/Template';
import { AbstractChildDeploymentInfo } from '../deployment/AbstractChildDeploymentInfo';
import { AbstractDynamicChildDeploymentInfo } from '../deployment/AbstractDynamicChildDeploymentInfo';
import { InstanceDataAtomList } from './InstanceDataAtomList';
import { TemplateChild } from '../types/basic-types/TemplateChild';
import { StoredForm } from './StoredForm';
import { StoredValueRequirements } from '../StoredValueRequirements';
import { InstanceDataAttributeValueField } from './InstanceDataAttributeValueField';
import { InstanceDataAttributeValueFieldName } from './InstanceDataAttributeValueFieldName';
import { JsonTemplateInstanceContent } from '../util/serialization/JsonTemplateInstanceContent';
import { CedarModel } from '../constants/CedarModel';

/**
 * The refusal to complete an instance that disagrees with its template about what a child is, such as a
 * list where the template declares a single value, or a field value where it declares an element. The
 * message names the child and both kinds, as the Java inflater's does.
 */
export class InstanceTemplateDisagreement extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InstanceTemplateDisagreement';
  }
}

/**
 * Reconstruct a complete instance from a sparse one and its template.
 *
 * The YAML serialization is lean: it drops the JSON-LD `@context` (the property
 * IRIs) and omits fields with no value, and it need not order children the way
 * the template does. None of that is in the instance to recover — it is template
 * data. This bridges the two, so an instance read from YAML can be written back
 * as a valid CEDAR JSON instance:
 *
 *  - **`@context` IRIs** — the property IRI of each child the instance does not
 *    map is copied from the template onto the instance's data container
 *    (`dataContainer.iris`), which is what the JSON instance writer builds the
 *    `@context` from. Without them the emitted `@context` has no per-property
 *    entries and the instance is not valid JSON-LD. A mapping the instance
 *    states is kept, even where the template gives the child another IRI.
 *  - **empty slots** — a child the sparse instance omitted is re-added empty, so
 *    every property the template's JSON Schema requires is present, and a
 *    repeated child short of its lower bound is filled to it.
 *  - **child order** — children are placed in the template's declared order,
 *    after the children the template does not name, which keep their order.
 *  - **disagreements** — a child the instance holds as another kind than the
 *    template declares, such as a list where it declares a single value, is
 *    refused with an `InstanceTemplateDisagreement`, as the Java inflater
 *    refuses it, rather than completed into a document its template refuses.
 *  - **stated nulls** — a field value keeps each optional key the document
 *    stated as null where the stored template's value schema for that field
 *    requires the key, so the JSON writer writes it. The model holds a stated
 *    null as no value, and writing none made an instance the server stored fail
 *    the same template once written back.
 *
 * Values the sparse instance already carries are preserved untouched. Mirrors the
 * Java library's `InstanceInflater`.
 */
export class InstanceInflater {
  private constructor() {}

  /**
   * Complete an instance against its template.
   *
   * A repeated child has the occurrences its lower bound demands, as the Java inflater gives it, so
   * the instance satisfies its template: one the instance omits starts with that many empty ones,
   * and one it holds fewer of keeps its own and gains empty ones after them. An editor that shows a
   * user the instance as stored can ask for `'empty'` instead, and each repeated child then keeps
   * exactly the occurrences the user saw, none for one the instance omits, rather than gaining
   * occurrences the user never created.
   */
  public static inflate(
    instance: TemplateInstance,
    template: Template,
    repeatedChildren: 'lowerBound' | 'empty' = 'lowerBound',
  ): TemplateInstance {
    return InstanceInflater.inflated(instance, template, repeatedChildren);
  }

  /**
   * The instance completed as `inflate` completes it, leaving the instance itself as it was, for a
   * caller that asks about the document a save would write without changing the instance it holds.
   * Containers are copied; the values inside them are shared, since completion only adds to containers.
   */
  public static inflated(
    instance: TemplateInstance,
    template: Template,
    repeatedChildren: 'lowerBound' | 'empty' = 'lowerBound',
  ): TemplateInstance {
    const copy: TemplateInstance = Object.assign(Object.create(Object.getPrototypeOf(instance)), instance);
    mutable(copy).dataContainer = InstanceInflater.copyContainer(instance.dataContainer);
    InstanceInflater.inflateContainer(copy.dataContainer, template, repeatedChildren);
    return ModelCopies.snapshot(copy);
  }

  private static copyContainer(container: InstanceDataContainer): InstanceDataContainer {
    const copy = ModelDrafts.create(() => new InstanceDataContainer());
    mutable(copy).annotations = container.annotations;
    copy.id = container.id;
    copy.types = [...container.types];
    // `_annotations` nests annotations and maps no child. The writer states it from the instance's
    // annotations, never from the IRIs, so the completed copy holds only the IRIs the writer writes.
    const iriOrder = StoredForm.keysInOrder(container.iris).filter((name) => name !== CedarModel.annotations);
    iriOrder.forEach((name) => copy.setIri(name, container.iris[name]));
    StoredForm.recordKeyOrder(copy.iris, iriOrder);
    const valueOrder = StoredForm.keysInOrder(container.values);
    const values: { [key: string]: InstanceDataAtomType } = {};
    valueOrder.forEach((name) => (values[name] = InstanceInflater.copyValue(container.values[name])));
    copy.values = values;
    StoredForm.recordKeyOrder(copy.values, valueOrder);
    const childOrder = StoredForm.childOrderOf(container);
    if (childOrder !== null) StoredForm.recordChildOrder(copy, childOrder);
    return copy;
  }

  private static copyValue(value: InstanceDataAtomType): InstanceDataAtomType {
    if (value instanceof InstanceDataContainer) return InstanceInflater.copyContainer(value);
    if (Array.isArray(value)) return value.map((item) => InstanceInflater.copyValue(item)) as InstanceDataAtomList;
    return value;
  }

  /**
   * The value keeping each stated null its stored value schema requires. A value that keeps one is copied,
   * since `inflated` shares values with the instance it leaves as it was.
   */
  private static keepingStatedNulls(value: InstanceDataAtomType, required: readonly string[]): InstanceDataAtomType {
    if (value === null || typeof value !== 'object' || value instanceof InstanceDataContainer) return value;
    if (Array.isArray(value)) return value.map((item) => InstanceInflater.keepingStatedNulls(item, required)) as InstanceDataAtomList;
    const stated = StoredForm.nullsOf(value);
    const kept = stated.filter((key) => required.includes(key));
    if (kept.length === 0) return value;
    const copy: InstanceDataAtomType = Object.assign(Object.create(Object.getPrototypeOf(value)), value);
    StoredForm.recordNulls(copy, stated);
    StoredForm.recordKeptNulls(copy, kept);
    return copy;
  }

  private static emptyField(field: TemplateField): InstanceDataAtomType {
    // Even a blank literal can carry an @type. Never infer it from an unresolved reference.
    if (field.isUnresolvedValueConstraint()) {
      throw new InstanceTemplateDisagreement('Resolve the field value constraint before creating an empty instance.');
    }
    const constraints = field.valueConstraints;
    if (constraints instanceof ValueConstraintsNumericField) {
      return ModelDrafts.create(() => new InstanceDataTypedAtom(null, constraints.numberType.getValue() ?? 'xsd:decimal'));
    }
    if (constraints instanceof ValueConstraintsDurationField) return ModelDrafts.create(() => InstanceDataTypedAtom.duration(null));
    // Completion never applies a default: a missing Boolean child becomes a blank, never false.
    if (constraints instanceof ValueConstraintsBooleanField) return ModelDrafts.create(() => InstanceDataBooleanAtom.of(null));
    if (constraints instanceof ValueConstraintsTemporalField) {
      return ModelDrafts.create(() => new InstanceDataTypedAtom(null, constraints.temporalType.getValue() ?? 'xsd:dateTime'));
    }
    const iriTypes = [
      CedarFieldType.CONTROLLED_TERM,
      CedarFieldType.LINK,
      CedarFieldType.EXT_ROR,
      CedarFieldType.EXT_ORCID,
      CedarFieldType.EXT_PFAS,
      CedarFieldType.EXT_PUBMED,
      CedarFieldType.EXT_RRID,
      CedarFieldType.EXT_NIH_GRANT_ID,
      CedarFieldType.EXT_DOI,
    ];
    return iriTypes.includes(field.cedarFieldType)
      ? ModelDrafts.create(() => new InstanceDataEmptyNode())
      : ModelDrafts.create(() => new InstanceDataStringAtom(null));
  }

  /**
   * The empty occurrences a repeated child holding `held` of them is short of its lower bound, which
   * is the bound both writers state in the template. Every repeated child was given an empty list,
   * so an instance inflated here failed its own template wherever that bound was above zero, and the
   * Java inflater filled it. An attribute-value field gains none whatever its bound, as there,
   * since its attributes need names nobody has given.
   */
  private static missingOccurrences(child: TemplateChild | null, info: AbstractChildDeploymentInfo, held: number): InstanceDataAtomList {
    if (child instanceof TemplateField && child.cedarFieldType === CedarFieldType.ATTRIBUTE_VALUE) {
      return [];
    }
    const stated = info instanceof AbstractDynamicChildDeploymentInfo ? info.minItems : null;
    const count = Math.max(0, (stated ?? AbstractChildDeploymentInfo.defaultMinItems) - held);
    return Array.from({ length: count }, (): InstanceDataAtomType => {
      if (child instanceof TemplateElement) return ModelDrafts.create(() => new InstanceDataContainer());
      if (child instanceof TemplateField) return InstanceInflater.emptyField(child);
      return ModelDrafts.create(() => new InstanceDataEmptyNode());
    });
  }

  private static inflateContainer(
    container: InstanceDataContainer,
    template: AbstractContainerArtifact,
    repeatedChildren: 'lowerBound' | 'empty',
  ): void {
    const info = template.getChildrenInfo();

    // The instance keeps each property IRI it states, even one the template gives another value, as
    // the Java inflater keeps it. The template supplies the mapping of a child the instance does not
    // map, which follows those the instance states, in the template's order, as the Java inflater
    // appends it.
    //
    // A standard prefix, such as `pav`, can also name a child, and a `@context` may state the prefix for
    // its namespace. Where the instance holds no child of that name, the entry is the namespace and maps
    // no child, so the template's IRI replaces it where it stands, as the Java inflater replaces it.
    const iriMap = info.getChildIriMap();
    const statedIris = StoredForm.keysInOrder(container.iris);
    const held = new Set([
      ...Object.keys(container.values),
      ...Object.values(container.values).flatMap((value) => InstanceInflater.attributeNames(value)),
    ]);
    Object.keys(iriMap).forEach((name) => {
      const namespaceOnly = typeof JsonTemplateInstanceContent.CONTEXT_VERBATIM[name] === 'string' && !held.has(name);
      if (!container.hasIri(name) || namespaceOnly) container.setIri(name, iriMap[name]);
    });
    StoredForm.recordKeyOrder(container.iris, [...statedIris, ...info.getChildNamesWithIri().filter((name) => !statedIris.includes(name))]);

    const ordered: { [key: string]: InstanceDataAtomType } = {};
    const order: string[] = [];
    info.getChildrenNames().forEach((name) => {
      // A static field is not a property of the instance, so it gets no slot.
      // `getChildIriMap` above already refuses it a property IRI for exactly
      // that reason; adding a slot here contradicted it and produced an
      // instance carrying `"Page break 1": {}` — a property with no `@context`
      // entry, which is neither valid JSON-LD nor what CEDAR writes. An
      // instance that genuinely carries one keeps it where it stands, among
      // the children the template does not name, as the Java inflater keeps it.
      if (template.getChildInfo(name)?.atType === CedarArtifactType.STATIC_TEMPLATE_FIELD) {
        return;
      }
      const child = template.getChild(name);
      InstanceInflater.requireMatchingKind(template, name, child, container.values[name]);
      let value: InstanceDataAtomType = container.values[name];
      if (value === undefined) {
        // Missing repeated children (including choice/attribute-value fields and
        // elements) must retain their schema's array shape. Single children
        // need the appropriate literal, IRI, or recursive element shape.
        const childInfo = template.getChildInfo(name);
        if (childInfo?.isMultiInAnyWay()) {
          value = repeatedChildren === 'empty' ? [] : InstanceInflater.missingOccurrences(child, childInfo, 0);
        } else if (child instanceof TemplateElement) {
          value = ModelDrafts.create(() => new InstanceDataContainer());
        } else if (child instanceof TemplateField) {
          value = InstanceInflater.emptyField(child);
        } else {
          value = ModelDrafts.create(() => new InstanceDataEmptyNode());
        }
      } else if (Array.isArray(value) && repeatedChildren === 'lowerBound') {
        // A repeated child the instance holds too few of keeps its occurrences in their places and
        // gains empty ones after them, as the Java inflater fills it.
        const childInfo = template.getChildInfo(name);
        if (childInfo?.isMultiInAnyWay()) {
          value = [...value, ...InstanceInflater.missingOccurrences(child, childInfo, value.length)];
        }
      }
      if (child instanceof TemplateField) {
        value = InstanceInflater.keepingStatedNulls(value, StoredValueRequirements.of(template, name));
      }
      if (child instanceof TemplateElement) {
        if (value instanceof InstanceDataContainer) {
          InstanceInflater.inflateContainer(value, child, repeatedChildren);
        } else if (Array.isArray(value)) {
          value.forEach((element) => {
            if (element instanceof InstanceDataContainer) {
              InstanceInflater.inflateContainer(element, child, repeatedChildren);
            }
          });
        }
      }
      ordered[name] = value;
      order.push(name);
    });

    // A child the template does not name stays where it is, ahead of the children the template orders,
    // as the Java inflater removes and adds again only the template's children.
    const leading = StoredForm.keysInOrder(container.values).filter((name) => !Object.hasOwn(ordered, name));
    const values: { [key: string]: InstanceDataAtomType } = {};
    [...leading, ...order].forEach((name) => (values[name] = Object.hasOwn(ordered, name) ? ordered[name] : container.values[name]));
    const stated = StoredForm.childOrderOf(container);
    container.values = values;
    StoredForm.recordKeyOrder(container.values, [...leading, ...order]);

    // The JSON writer writes a container's children, attributes among them, in the order its document
    // stated them, where that order is recorded. The children the template does not name keep the order
    // the document gave them and their attributes. The template's children follow, each attribute-value
    // field's attributes right after it, as the Java inflater adds them again.
    if (stated !== null) {
      const kept = new Set(leading.flatMap((name) => [name, ...InstanceInflater.attributeNames(values[name])]));
      StoredForm.recordChildOrder(container, [
        ...stated.filter((name) => kept.has(name)),
        ...order.flatMap((name) => [name, ...InstanceInflater.attributeNames(values[name])]),
      ]);
    }
  }

  /**
   * How the instance holds a child, in the terms the Java inflater uses, which come from how its reader
   * classifies a child without the template: an object with `@context` is a single element, another
   * object a single field, a list with an occurrence carrying `@context` a list of elements, another
   * list a list of fields, and a list of attribute names, packed or not, an attribute-value group. An
   * empty list names no kind, and the reader holds it as a list of fields. Null where the instance does
   * not hold it.
   */
  private static kindHeld(value: InstanceDataAtomType | undefined): string | null {
    if (value === undefined) return null;
    if (value instanceof InstanceDataAttributeValueField) return 'an attribute-value group';
    if (value instanceof InstanceDataContainer) return 'a single element';
    if (Array.isArray(value)) {
      if (value.some((item) => item instanceof InstanceDataContainer)) return 'a list of elements';
      // An editor may hold an attribute-value field as the list of names its document writes.
      if (value.length > 0 && value.every((item) => item instanceof InstanceDataAttributeValueFieldName)) return 'an attribute-value group';
      return 'a list of fields';
    }
    return 'a single field';
  }

  /**
   * Refuse a child the instance holds as another kind than its template declares, as the Java inflater
   * refuses it. Such an instance is invalid against its template, which requires the shape the template
   * declares, so completing it wrote a document the server refuses. An empty list is accepted wherever a
   * list is declared, a repeated element's or an attribute-value field's among them, since it names no
   * kind and the template accepts it.
   *
   * @throws InstanceTemplateDisagreement when the instance holds the child as another kind
   */
  private static requireMatchingKind(
    template: AbstractContainerArtifact,
    name: string,
    child: TemplateChild | null,
    value: InstanceDataAtomType | undefined,
  ): void {
    const held = InstanceInflater.kindHeld(value);
    if (held === null) return;
    if (child instanceof TemplateField && child.cedarFieldType === CedarFieldType.ATTRIBUTE_VALUE) {
      if (held === 'an attribute-value group' || (Array.isArray(value) && value.length === 0)) return;
      throw new InstanceTemplateDisagreement(
        `child ${name} is an attribute-value field in the schema, but the instance holds it as something other than a list of attribute names`,
      );
    }
    const multiple = template.getChildInfo(name)?.isMultiInAnyWay() === true;
    let declared: string;
    if (child instanceof TemplateElement) {
      declared = multiple ? 'a list of elements' : 'a single element';
      if (multiple && Array.isArray(value) && value.length === 0) return;
    } else if (child instanceof TemplateField) {
      declared = multiple ? 'a list of fields' : 'a single field';
    } else {
      return;
    }
    if (held !== declared) {
      throw new InstanceTemplateDisagreement(
        `the instance and its template disagree about child ${name}: the template declares ${declared} and the instance holds ${held}`,
      );
    }
  }

  /** The names of an attribute-value field's attributes, in their order, and none for any other value. */
  private static attributeNames(value: InstanceDataAtomType): string[] {
    return value instanceof InstanceDataAttributeValueField ? StoredForm.keysInOrder(value.values) : [];
  }
}
