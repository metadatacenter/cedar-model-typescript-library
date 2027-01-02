import { finishModel, mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { TextPolicy } from '../../../policy/TextPolicy';
import { ReservedNames } from '../../../model/cedar/ReservedNames';
import { InstanceDataNotationAtom } from '../../../model/cedar/template-instance/InstanceDataNotationAtom';
import { InstanceDataLabelAtom } from '../../../model/cedar/template-instance/InstanceDataLabelAtom';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { ComparisonError } from '../../../model/cedar/util/compare/ComparisonError';
import { ComparisonErrorType } from '../../../model/cedar/util/compare/ComparisonErrorType';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonAbstractInstanceArtifactReader } from './JsonAbstractInstanceArtifactReader';
import { TemplateInstance } from '../../../model/cedar/template-instance/TemplateInstance';
import { JsonTemplateInstanceReaderResult } from './JsonTemplateInstanceReaderResult';
import { ReaderUtil } from '../ReaderUtil';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { InstanceDataContainer } from '../../../model/cedar/template-instance/InstanceDataContainer';
import { InstanceDataStringAtom } from '../../../model/cedar/template-instance/InstanceDataStringAtom';
import { InstanceDataAtomList } from '../../../model/cedar/template-instance/InstanceDataAtomList';
import { InstanceDataLinkAtom } from '../../../model/cedar/template-instance/InstanceDataLinkAtom';
import { InstanceDataAtomType } from '../../../model/cedar/template-instance/InstanceDataAtomType';
import { InstanceDataEmptyAtom } from '../../../model/cedar/template-instance/InstanceDataEmptyAtom';
import { StoredForm } from '../../../model/cedar/template-instance/StoredForm';
import { InstanceDataControlledAtom } from '../../../model/cedar/template-instance/InstanceDataControlledAtom';
import { InstanceDataTypedAtom } from '../../../model/cedar/template-instance/InstanceDataTypedAtom';
import { InstanceDataBooleanAtom } from '../../../model/cedar/template-instance/InstanceDataBooleanAtom';
import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { InstanceDataEmptyNode } from '../../../model/cedar/template-instance/InstanceDataEmptyNode';
import { InstanceDataAttributeValueFieldName } from '../../../model/cedar/template-instance/InstanceDataAttributeValueFieldName';
import { InstanceDataAttributeValueField } from '../../../model/cedar/template-instance/InstanceDataAttributeValueField';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { JsonTemplateInstanceContent } from '../../../model/cedar/util/serialization/JsonTemplateInstanceContent';
import { AttributeValueNamePolicy } from '../../../model/cedar/template-instance/AttributeValueNamePolicy';
import { TermProvenancePolicy } from '../../../policy/TermProvenancePolicy';

export class JsonTemplateInstanceReader extends JsonAbstractInstanceArtifactReader {
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.TEMPLATE_INSTANCE;
  protected knownKeys: Record<string, boolean> = {
    [JsonSchema.atId]: true,
    [JsonSchema.atType]: true,
    [JsonSchema.pavDerivedFrom]: true,
    [JsonSchema.schemaIdentifier]: true,
    [JsonSchema.oslcModifiedBy]: true,
    [JsonSchema.pavLastUpdatedOn]: true,
    [JsonSchema.pavCreatedBy]: true,
    [JsonSchema.pavCreatedOn]: true,
    [JsonSchema.schemaDescription]: true,
    [JsonSchema.schemaName]: true,
    [JsonSchema.schemaIsBasedOn]: true,
    [JsonSchema.atContext]: true,
    [CedarModel.annotations]: true,
  };

  /** The `@context` term that nests an instance's `_annotations` into it. It maps no child. */
  private static readonly NEST_TERM = CedarModel.annotations;

  private constructor(behavior: JsonReaderBehavior) {
    super(behavior);
  }

  public static getStrict(): JsonTemplateInstanceReader {
    return new JsonTemplateInstanceReader(JsonReaderBehavior.STRICT);
  }

  public static getFebruary2024(): JsonTemplateInstanceReader {
    return new JsonTemplateInstanceReader(JsonReaderBehavior.FEBRUARY_2024);
  }

  public static getForBehavior(behavior: JsonReaderBehavior): JsonTemplateInstanceReader {
    return new JsonTemplateInstanceReader(behavior);
  }

  public readFromString(instanceSourceString: string): JsonTemplateInstanceReaderResult {
    const instanceObject = JsonSourcePolicy.parse(instanceSourceString);
    return this.readFromObject(instanceObject, new JsonPath());
  }

  public readFromObject(instanceSourceObject: JsonNode, topPath?: JsonPath): JsonTemplateInstanceReaderResult {
    const parsingResult: JsonArtifactParsingResult = new JsonArtifactParsingResult();
    const instance = ModelDrafts.create(() => TemplateInstance.buildEmptyWithNullValues());

    this.readNonReportableAttributes(instance, instanceSourceObject);
    mutable(instance).schema_description = instance.schema_description ?? '';

    const path = topPath ?? new JsonPath();
    this.readInstanceData(instanceSourceObject, instance, path, parsingResult);
    JsonTemplateInstanceReader.reportEnvelope(instanceSourceObject, path, parsingResult);

    return new JsonTemplateInstanceReaderResult(instance, parsingResult, instanceSourceObject);
  }

  /**
   * The keys a saved instance carries around its data.
   *
   * `@context` binds every child name to an IRI, `schema:isBasedOn` identifies
   * the template the document claims to instantiate, `@id` names the document
   * itself, and the four provenance keys record who wrote it and when. Together
   * they are the difference between an instance and a bag of values.
   */
  private static readonly ENVELOPE_KEYS: ReadonlyArray<string> = [
    JsonSchema.atContext,
    JsonSchema.atId,
    JsonSchema.schemaIsBasedOn,
    JsonSchema.pavCreatedOn,
    JsonSchema.pavCreatedBy,
    JsonSchema.oslcModifiedBy,
    JsonSchema.pavLastUpdatedOn,
  ];

  /**
   * What the envelope is missing, as warnings.
   *
   * `knownKeys` listed the envelope and nothing consulted it, so an instance
   * with no `@id`, no `schema:isBasedOn`, no provenance and an empty `@context`
   * read as clean — the reader skipped those keys as "known" and never asked
   * whether they were there. That is the whole of
   * https://github.com/metadatacenter/cedar-model-typescript-library/issues/2.
   *
   * Warnings rather than errors, and the corpus is the reason: many of its
   * instances carry no envelope at all. They are not malformed. An instance has
   * no `@id` or provenance until it is saved. Rejecting those would make the
   * reader unable to open documents that demonstrably exist, which is the same
   * trap the template reader avoids for pre-2024 forms.
   *
   * So the two verdicts split the answer: `wasSuccessful` stays true, because
   * the document read and the values are usable, while `adheresToBlueprint`
   * turns false, because this is not what a complete instance looks like. A
   * caller that wants to know before saving asks the second one.
   */
  private static reportEnvelope(sourceObject: JsonNode, path: JsonPath, parsingResult: JsonArtifactParsingResult): void {
    for (const key of JsonTemplateInstanceReader.ENVELOPE_KEYS) {
      if (!Object.hasOwn(sourceObject, key)) {
        parsingResult.addBlueprintComparisonWarning(
          new ComparisonError('JsonTemplateInstanceReader', ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT, path.add(key), key),
        );
        continue;
      }
      // Present and empty is its own case. `pav:createdOn: null` is how a
      // document that was never saved spells the key it has no value for, and an
      // `@context` of `{}` binds nothing — neither is more complete than the
      // absence, so neither passes quietly.
      const value = ReaderUtil.getNode(sourceObject, key);
      const empty = value === null || value === undefined || (key === JsonSchema.atContext && Object.keys(value).length === 0);
      if (empty) {
        parsingResult.addBlueprintComparisonWarning(
          new ComparisonError('JsonTemplateInstanceReader', ComparisonErrorType.MISSING_VALUE_IN_REAL_OBJECT, path.add(key), key, null),
        );
      }
    }
  }

  protected readInstanceData(
    sourceObject: JsonNode,
    instance: TemplateInstance,
    path: JsonPath,
    parsingResult: JsonArtifactParsingResult,
  ): void {
    mutable(instance).dataContainer = this.readInstanceContainer(sourceObject, path, parsingResult);
    this.readAnnotations(instance, sourceObject, path);
  }

  /**
   * A standalone element instance's data, read as a nested element occurrence is read: Java reads both
   * with the same method. `JsonElementInstanceReader` reads the rest of the document.
   */
  public readElementInstanceData(sourceObject: JsonNode, path: JsonPath, parsingResult: JsonArtifactParsingResult): InstanceDataContainer {
    return finishModel(this.parseContainer(sourceObject, path, parsingResult));
  }

  private readInstanceContainer(sourceObject: JsonNode, path: JsonPath, parsingResult: JsonArtifactParsingResult): InstanceDataContainer {
    return this.parseContainer(sourceObject, path, parsingResult, true);
  }

  protected isKnownKey(key: string): boolean {
    return Object.hasOwn(this.knownKeys, key);
  }

  private parseContainer(
    sourceObject: JsonNode,
    path: JsonPath,
    parsingResult: JsonArtifactParsingResult,
    isRoot = false,
  ): InstanceDataContainer {
    const ret: InstanceDataContainer = ModelDrafts.create(() => new InstanceDataContainer());
    if (!isRoot) this.readAnnotations(ret, sourceObject, path);
    Object.keys(sourceObject).forEach((key) => {
      if (!this.isKnownKey(key)) {
        const content: JsonNode = ReaderUtil.getNode(sourceObject, key);
        // A child stated as null is no child, as Java's reader reads it. Its @context entry stays.
        if (content === null) return;
        if (Array.isArray(content)) {
          const arrayContainer: InstanceDataAtomList = [];
          ret.setValue(key, arrayContainer);
          const elementArray = content.some(
            (entry) => entry !== null && typeof entry === 'object' && Object.hasOwn(entry, JsonSchema.atContext),
          );
          content.forEach((arrayElement: JsonNode, index: number) => {
            // Java's reader refuses a list with a null member, with this message.
            if (arrayElement === null || arrayElement === undefined) {
              throw new Error(
                `Expecting field or element instance or attribute-value field name in array, got null at ${path.add(key, index).toPointer()}`,
              );
            }
            if (elementArray) {
              if (
                arrayElement === null ||
                typeof arrayElement !== 'object' ||
                Array.isArray(arrayElement) ||
                Object.hasOwn(arrayElement, JsonSchema.atValue)
              ) {
                throw new Error(`Cannot mix fields and element instances in array "${key}" at index ${index}`);
              }
              // An empty or identifier-only entry is still an occurrence of the
              // element. One that carries a child without its @context is not.
              JsonTemplateInstanceReader.refuseChildWithoutContext(arrayElement, path.add(key, index), false);
              arrayContainer[index] = this.parseContainer(arrayElement, path.add(key, index), parsingResult);
            } else {
              arrayContainer[index] = this.parseNode(arrayElement, path.add(key, index), parsingResult);
            }
          });
        } else {
          ret.setValue(key, this.parseNode(content, path.add(key), parsingResult));
        }
      }
    });
    // Nested containers run through this method in their own right. Report
    // only this level here so a nested conflict is not repeated once for every
    // ancestor on the way back out of the recursive parse.
    const conflicts = AttributeValueNamePolicy.findOwnConflicts(ret, true);
    StoredForm.recordAttributeNameConflicts(ret, conflicts);
    for (const conflict of conflicts) {
      parsingResult.addBlueprintComparisonError(
        new ComparisonError(
          'JsonTemplateInstanceReader',
          ComparisonErrorType.VALUE_MISMATCH,
          path.add(...AttributeValueNamePolicy.locationOf(conflict)),
          'a unique, non-reserved attribute-value name',
          conflict.name,
        ),
      );
    }
    this.packAttributeValues(ret);
    // Keep the order the document states the children in, attributes among them, where that order is
    // known. Elsewhere the writer places each attribute after the field that names it. The order of the
    // container's own keys, which leave the attributes out, is kept for the YAML writer and completion.
    const stated = JsonSourcePolicy.statedKeyOrder(sourceObject);
    if (stated !== null) {
      StoredForm.recordChildOrder(
        ret,
        stated.filter((key) => !this.isKnownKey(key)),
      );
      StoredForm.recordKeyOrder(
        ret.values,
        stated.filter((key) => Object.hasOwn(ret.values, key)),
      );
    }
    ret.types = JsonTemplateInstanceReader.readTypes(sourceObject, this.lenient);
    StoredForm.recordMembers(
      ret,
      Object.fromEntries(
        Object.keys(sourceObject)
          .filter((key) => ReservedNames.isReservedName(key))
          .map((key) => [key, sourceObject[key]]),
      ),
    );

    // A stated `@context` holds the container's mappings, so it is an object. Java refuses null, a
    // list or a scalar there, and these readers once read each as a context binding nothing. A
    // container may still leave the key out, and `reportEnvelope` says so of the document's own.
    const atContextNode = Object.hasOwn(sourceObject, JsonSchema.atContext)
      ? JsonTemplateInstanceReader.contextOf(sourceObject, path)
      : null;
    if (atContextNode !== null) {
      const atContext = atContextNode;
      // The standard terms as stored, and the term that nests `_annotations`, so a validator judges the
      // stored document: one whose annotations its `@context` does not nest is not the one the writer writes.
      StoredForm.recordContextTerms(
        ret,
        Object.fromEntries(
          Object.keys(atContext)
            .filter(
              (key) =>
                typeof atContext[key] !== 'string' ||
                Object.hasOwn(JsonTemplateInstanceContent.CONTEXT_VERBATIM, key) ||
                key === JsonTemplateInstanceReader.NEST_TERM,
            )
            .map((key) => [key, atContext[key]]),
        ),
      );
      // Keep every IRI the `@context` states, in the order it states them, as the Java reader keeps
      // them, so a written instance lists the mappings as the stored one did. A child the data fills, an
      // attribute the instance names and a child that carries no data all keep their mapping. So does a
      // standard prefix, such as `pav`, which an element occurrence's `@context` may state and the Java
      // writer writes again. A standard term's type declaration, such as that of `pav:createdOn`, is
      // no IRI, and the Java reader keeps only text. Nor is `"_annotations": "@nest"`: the writer states
      // it from the annotations the instance holds, so keeping it here would write it for annotations
      // that are gone.
      Object.keys(atContext).forEach((key: string) => {
        if (typeof atContext[key] !== 'string' || key === JsonTemplateInstanceReader.NEST_TERM) {
          return;
        }
        if (!this.lenient && key !== JsonSchema.atLanguage)
          ReaderUtil.assertStandaloneIri(atContext[key], path.add(JsonSchema.atContext, key).toPointer());
        ret.setIri(key, atContext[key]);
      });
      const contextOrder = JsonSourcePolicy.statedKeyOrder(atContext);
      if (contextOrder !== null) {
        StoredForm.recordKeyOrder(
          ret.iris,
          contextOrder.filter((key) => ret.hasIri(key)),
        );
      }
    }

    // Add @id. Compatibility readers must be able to open the production form
    // CEDAR itself once wrote for an unassigned element occurrence: "@id": "".
    // Keep the value in the read model so the departure remains observable, but
    // record it as a warning; the writer turns it into null, which is the
    // canonical request for the repository to assign an occurrence identifier.
    // STRICT still refuses it. The document root has already passed through
    // readNonReportableAttributes, so this leniency applies only to nested
    // containers, not to an artifact pretending its own identifier is blank.
    if (Object.hasOwn(sourceObject, JsonSchema.atId)) {
      const atId = sourceObject[JsonSchema.atId] as string | null;
      if (atId !== null) {
        if (typeof atId !== 'string') {
          throw new Error(`Invalid URI at "${JsonSchema.atId}": expected a string.`);
        }
        if (TextPolicy.isBlank(atId)) {
          if (!this.behavior.useWarningForKnownIssues()) {
            JsonTemplateInstanceReader.refuseEmptyIdentifier(sourceObject);
          }
          parsingResult.addBlueprintComparisonWarning(
            new ComparisonError(
              'JsonTemplateInstanceReader',
              ComparisonErrorType.VALUE_MISMATCH,
              path.add(JsonSchema.atId),
              'an absolute IRI or null while the occurrence awaits server assignment',
              atId,
            ),
          );
        } else if (this.lenient) {
          ReaderUtil.assertIri(atId, JsonSchema.atId);
        } else {
          ReaderUtil.assertStandaloneIri(atId, JsonSchema.atId);
        }
        ret.id = atId;
      }
    }
    return ret;
  }

  /** The `@context` a container states, which must be an object. */
  private static contextOf(sourceObject: JsonNode, path: JsonPath): JsonNode {
    const stated: unknown = sourceObject[JsonSchema.atContext];
    if (!JsonTemplateInstanceReader.isMapping(stated)) {
      throw new Error(`The @context at ${path.add(JsonSchema.atContext).toPointer()} must be an object.`);
    }
    return stated;
  }

  private static isMapping(value: unknown): value is JsonNode {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  /**
   * The classes a container states as its `@type`, as Java's model reads them: a string is one, a list
   * is several in order, and null or no key is none. Each must be a standalone IRI, though a
   * compatibility read opens a container that states a prefixed name.
   */
  private static readTypes(sourceObject: JsonNode, lenient: boolean): string[] {
    const stated: unknown = Object.hasOwn(sourceObject, JsonSchema.atType) ? sourceObject[JsonSchema.atType] : null;
    if (stated === null) return [];
    const types = Array.isArray(stated) ? stated : [stated];
    const seen = new Set<string>();
    return types.map((type, index) => {
      if (typeof type !== 'string') throw new Error(`Invalid @type at index ${index}: expected an IRI.`);
      if (lenient) ReaderUtil.assertIdentifier(type, JsonSchema.atType);
      else ReaderUtil.assertStandaloneIri(type, JsonSchema.atType);
      if (!lenient && seen.has(type)) throw new Error(`Repeated @type "${type}" at index ${index}.`);
      seen.add(type);
      return type;
    });
  }

  /**
   * Everything a field's value may carry, and nothing an element would.
   * `@type`, `skos:notation` and `skos:prefLabel` appear on controlled terms;
   * `@id` and `rdfs:label` are the IRI-valued pair; `@value` is the literal
   * case. A term carrying a preferred label was read as an element, whose
   * child names may not be `rdfs:label`, so the reader threw on it.
   */
  private static readonly VALUE_ATOM_KEYS: ReadonlySet<string> = new Set([
    JsonSchema.atValue,
    JsonSchema.atLanguage,
    JsonSchema.atId,
    JsonSchema.rdfsLabel,
    JsonSchema.atType,
    CedarModel.skosNotation,
    CedarModel.skosPrefLabel,
  ]);

  /**
   * The legacy key a field value may carry beside its value. No child takes
   * it, although no rule reserves it.
   */
  private static readonly VALUE_LABEL = '_valueLabel';

  /**
   * Refuse an object without `@context` that carries a child key.
   *
   * `@context` is what marks an element value. An object without one is a
   * field's value or, in a repeated element whose other entries carry one, an
   * empty or identifier-only occurrence. Neither has children. A key that a
   * child could take therefore marks an element written without its
   * `@context`, and the reader refuses it rather than guess. The keys no child
   * can take are the reserved names, and the legacy `_valueLabel` is a
   * field-value key too. An object holding only those keys reads as a value or
   * an empty node. Beside an `@id`, a value's vocabulary provenance keys are
   * value keys too, although a child may take their names. An entry of a
   * repeated element is never a value, so there they mark a child. The Java
   * artifact library's JSON reader refuses the same objects.
   */
  private static refuseChildWithoutContext(sourceObject: JsonNode, path: JsonPath, value: boolean = true): void {
    if (Array.isArray(sourceObject) || Object.hasOwn(sourceObject, JsonSchema.atContext)) {
      return;
    }
    const term = value && Object.hasOwn(sourceObject, JsonSchema.atId);
    const child = Object.keys(sourceObject).find(
      (key) =>
        !ReservedNames.isReservedName(key) && key !== JsonTemplateInstanceReader.VALUE_LABEL && !(term && TermProvenancePolicy.isKey(key)),
    );
    if (child !== undefined) {
      throw new Error(
        `An element value must carry @context, and an object without one cannot carry the child key "${child}" at ${path.add(child).toPointer()}.`,
      );
    }
  }

  /**
   * True when this node is a field's value rather than an element.
   *
   * A value carries only value keys. Anything else is not a value, and judging
   * by `@id` alone would turn an element into a link atom and lose the whole
   * subtree under it. The reader refuses such an object when it lacks
   * `@context`. This classification does not refuse it.
   *
   * Public because consumers keep needing to ask it and keep answering it
   * differently. CEE had three separate rules for it — one matching on exact
   * key counts, which deleted the `@id` of any controlled term or link that
   * also carried a `@type`.
   */
  public static isValueNode(sourceObject: JsonNode | string | null): boolean {
    if (sourceObject === null || sourceObject === undefined) {
      return false;
    }
    if (typeof sourceObject === 'string') {
      // An attribute-value field's slot holds the attribute's name.
      return true;
    }
    if (Object.hasOwn(sourceObject, JsonSchema.atValue)) {
      return true;
    }
    if (Object.hasOwn(sourceObject, JsonSchema.atContext)) {
      return false;
    }
    const keys = Object.keys(sourceObject);
    // Vocabulary provenance describes a term, so its keys mark a value only beside an `@id`. A child may
    // take the same names, and an element always carries `@context`.
    const term = Object.hasOwn(sourceObject, JsonSchema.atId);
    return (
      keys.length > 0 &&
      keys.every((key) => JsonTemplateInstanceReader.VALUE_ATOM_KEYS.has(key) || (term && TermProvenancePolicy.isKey(key)))
    );
  }

  /**
   * Classify one value node on its own, without a surrounding instance.
   *
   * The type is the answer to what the value *is*: a `InstanceDataLinkAtom`
   * carries its IRI, a `InstanceDataControlledAtom` its label, a
   * `InstanceDataStringAtom` its literal. A consumer holding a bare node — a
   * validator, a report — otherwise has to re-derive that from the keys.
   */
  public static readValueNode(sourceObject: JsonNode | string | null): InstanceDataAtomType {
    if (sourceObject === null || sourceObject === undefined) {
      return finishModel(ModelDrafts.create(() => new InstanceDataEmptyNode()));
    }
    if (typeof sourceObject === 'string') {
      return finishModel(ModelDrafts.create(() => new InstanceDataAttributeValueFieldName(sourceObject)));
    }
    if (!JsonTemplateInstanceReader.isValueNode(sourceObject)) {
      return finishModel(ModelDrafts.create(() => new InstanceDataEmptyNode()));
    }
    return finishModel(JsonTemplateInstanceReader.parseDataAtom(sourceObject));
  }

  private parseNode(
    sourceObject: JsonNode | string | null,
    path: JsonPath,
    parsingResult: JsonArtifactParsingResult,
  ): InstanceDataAtomType {
    // A child stated as null is skipped before it reaches here, and a list with
    // a null member is refused, so this guard is defensive. Every check below starts
    // with `Object.hasOwn`, which throws on it, so an instance containing one
    // took the reader down rather than parsing.
    if (sourceObject === null || sourceObject === undefined) {
      return ModelDrafts.create(() => new InstanceDataEmptyNode());
    }
    if (typeof sourceObject === 'string') {
      return ModelDrafts.create(() => new InstanceDataAttributeValueFieldName(sourceObject));
    }
    if (typeof sourceObject === 'object') {
      if (!this.behavior.useWarningForKnownIssues()) {
        BooleanPolicy.assertLiteral(
          sourceObject,
          sourceObject[JsonSchema.atType],
          sourceObject[JsonSchema.atValue],
          path.add(JsonSchema.atValue).toPointer(),
        );
      }
      JsonTemplateInstanceReader.refuseChildWithoutContext(sourceObject, path);
    }
    if (JsonTemplateInstanceReader.isValueNode(sourceObject)) {
      const unread = JsonTemplateInstanceReader.descriptionNotText(sourceObject);
      if (unread !== undefined && !this.behavior.useWarningForKnownIssues())
        throw new Error(
          `Invalid ${unread} ${JSON.stringify(sourceObject[unread])} at ${path.add(unread).toPointer()}; expected a string or null.`,
        );
      // A literal's type is a single datatype, and any other answer's is unique standalone classes.
      if (!this.lenient) {
        if (Object.hasOwn(sourceObject, JsonSchema.atValue)) {
          if (Array.isArray(sourceObject[JsonSchema.atType])) {
            throw new Error(`A literal can have only one @type at ${path.add(JsonSchema.atType).toPointer()}.`);
          }
        } else {
          const types = ReaderUtil.getTypes(sourceObject, JsonSchema.atType);
          const seen = new Set<string>();
          types.forEach((type) => {
            ReaderUtil.assertStandaloneIri(type, path.add(JsonSchema.atType).toPointer());
            if (seen.has(type)) throw new Error(`Repeated @type "${type}" at ${path.add(JsonSchema.atType).toPointer()}.`);
            seen.add(type);
          });
        }
      }
      const atom = JsonTemplateInstanceReader.parseDataAtom(sourceObject, path.toPointer(), this.lenient);
      // A singleton datatype list and the spelling of a native number can normalize to strings, and a
      // label that is not text has no place in the model. Keep their JSON shape when judging the stored
      // document.
      if (unread !== undefined || Array.isArray(sourceObject[JsonSchema.atType]) || typeof sourceObject[JsonSchema.atValue] === 'number')
        StoredForm.recordMembers(atom, { ...sourceObject });
      JsonTemplateInstanceReader.reportNullIri(atom, path, parsingResult);
      return atom;
    }
    if (Object.keys(sourceObject).length === 0) {
      return ModelDrafts.create(() => new InstanceDataEmptyNode());
    }
    return this.parseContainer(sourceObject, path, parsingResult);
  }

  /**
   * `{"@id": null}` is malformed, and was being preserved rather than reported.
   *
   * `@value` and `@id` are not symmetrical. A literal's `@value` may be null —
   * JSON-LD permits it and CEDAR declares the property `["string", "null"]`,
   * which is how an unfilled literal is written. An `@id` may not: JSON-LD
   * requires an IRI, and CEDAR's templates declare it
   * `{"type": "string", "format": "uri"}` with no null branch. An unfilled link
   * or controlled-term field is written `{}`.
   *
   * The round trip made this invisible. The reader took `{"@id": null}` as a
   * link atom holding a null id and the writer emitted it straight back, so the
   * document survived intact and no stage objected. Reporting it here is the
   * point at which the library stops passing an invalid document through in
   * silence.
   *
   * The node is still parsed and preserved — fidelity is not the thing being
   * fixed. What changes is that the verdict now says so.
   */
  private static reportNullIri(atom: InstanceDataAtomType, path: JsonPath, parsingResult: JsonArtifactParsingResult): void {
    const nullIri = (atom instanceof InstanceDataLinkAtom || atom instanceof InstanceDataControlledAtom) && atom.id === null;
    if (nullIri) {
      parsingResult.addBlueprintComparisonError(
        new ComparisonError(
          'JsonTemplateInstanceReader',
          ComparisonErrorType.MISSING_VALUE_IN_REAL_OBJECT,
          path.add(JsonSchema.atId),
          'an IRI',
          null,
        ),
      );
    }
  }

  /**
   * The first of a value's label, notation and preferred label that is neither text nor null, which a
   * strict read refuses, as Java's reader does. The model holds only text there. A compatibility read
   * leaves the property out, so that an editor can open the instance, and keeps it in the stored form,
   * so that the document is judged with it.
   */
  private static descriptionNotText(content: JsonNode): string | undefined {
    return [JsonSchema.rdfsLabel, CedarModel.skosNotation, CedarModel.skosPrefLabel].find((key) => {
      const stated: unknown = Object.hasOwn(content, key) ? content[key] : null;
      return stated !== null && stated !== undefined && typeof stated !== 'string';
    });
  }

  /** The optional value properties a document may state as null, which the model keeps as no value. */
  private static readonly NULLABLE_VALUE_KEYS = [
    JsonSchema.rdfsLabel,
    JsonSchema.skosNotation,
    CedarModel.skosPrefLabel,
    JsonSchema.atLanguage,
  ];

  private static parseDataAtom(content: JsonNode, path: string = '', lenient: boolean = false): InstanceDataAtomType {
    if (Object.hasOwn(content, JsonSchema.atId) && Object.hasOwn(content, JsonSchema.atValue)) {
      throw new Error('A field cannot contain both @id and @value.');
    }
    // Refused before anything is built: provenance on a value without an IRI, and a null or malformed
    // provenance key, as the Java reader refuses them.
    const provenance = TermProvenancePolicy.read(content, path, typeof content[JsonSchema.atId] === 'string');
    // A language that is not text was dropped, so the answer was saved without it. Java refuses one.
    const language: unknown = content[JsonSchema.atLanguage] ?? null;
    if (language !== null && typeof language !== 'string')
      throw new Error(`Invalid language ${JSON.stringify(language)} at ${path}/${JsonSchema.atLanguage}; expected a string or null.`);
    const atom = this.parseDataAtomWithoutNotation(content, lenient);
    StoredForm.recordNulls(
      atom,
      JsonTemplateInstanceReader.NULLABLE_VALUE_KEYS.filter((key) => Object.hasOwn(content, key) && content[key] === null),
    );
    if ('language' in atom) mutable(atom).language = ReaderUtil.getString(content, JsonSchema.atLanguage);
    if ('preferredLabel' in atom) mutable(atom).preferredLabel = ReaderUtil.getString(content, CedarModel.skosPrefLabel);
    if ('notation' in atom && !(atom instanceof InstanceDataNotationAtom)) {
      mutable(atom).notation = ReaderUtil.getString(content, JsonSchema.skosNotation);
    }
    const types = ReaderUtil.getTypes(content, JsonSchema.atType);
    if ('typeList' in atom && types.length > 1) mutable(atom).typeList = types;
    if (atom instanceof InstanceDataLinkAtom || atom instanceof InstanceDataControlledAtom) {
      mutable(atom).sourceSystem = provenance.sourceSystem;
      mutable(atom).sourceIri = provenance.sourceIri;
      mutable(atom).version = provenance.version;
    }
    return atom;
  }

  /** The first type a value states, which the atom holds as its type. Every type is kept as its type list. */
  private static firstType(content: JsonNode): string | null {
    return ReaderUtil.getTypes(content, JsonSchema.atType)[0] ?? null;
  }

  private static parseDataAtomWithoutNotation(content: JsonNode, lenient: boolean = false): InstanceDataAtomType {
    if (Object.hasOwn(content, JsonSchema.atValue)) {
      const rawValue: unknown = content[JsonSchema.atValue];
      if (rawValue !== null && typeof rawValue === 'object') {
        throw new Error(`Value at "${JsonSchema.atValue}" must be a string or null.`);
      }
      const type = JsonTemplateInstanceReader.firstType(content);
      // Compatibility reads preserve malformed text for validation. Strict reads reject it in parseNode.
      if (type !== null && (typeof rawValue === 'boolean' || (rawValue === null && BooleanPolicy.isDatatype(type)))) {
        return ModelDrafts.create(
          () => new InstanceDataBooleanAtom(rawValue as boolean | null, type, ReaderUtil.getString(content, JsonSchema.rdfsLabel)),
        );
      }
      const value = rawValue as string | null;
      if (type === null) {
        return ModelDrafts.create(() => new InstanceDataStringAtom(value, ReaderUtil.getString(content, JsonSchema.rdfsLabel)));
      } else {
        return ModelDrafts.create(() => new InstanceDataTypedAtom(value, type, ReaderUtil.getString(content, JsonSchema.rdfsLabel)));
      }
    }
    if (Object.hasOwn(content, JsonSchema.atId)) {
      const rawId = content[JsonSchema.atId] as string | null;
      if (lenient) ReaderUtil.assertFieldIri(rawId, JsonSchema.atId);
      else ReaderUtil.assertStandaloneReference(rawId, JsonSchema.atId);
      const id = rawId;
      const label = ReaderUtil.getString(content, JsonSchema.rdfsLabel);
      // `fromParsedNode` on both: a document that arrives with a null `@id` is
      // preserved as it came and reported by `reportNullIri`, rather than
      // refused here. See the note on that method.
      if (label === null) {
        return ModelDrafts.create(() => InstanceDataLinkAtom.fromParsedNode(id, JsonTemplateInstanceReader.firstType(content)));
      } else {
        return ModelDrafts.create(() =>
          InstanceDataControlledAtom.fromParsedNode(id, label, JsonTemplateInstanceReader.firstType(content)),
        );
      }
    }
    const label = ReaderUtil.getString(content, JsonSchema.rdfsLabel);
    if (label !== null) {
      return ModelDrafts.create(() => new InstanceDataLabelAtom(label, JsonTemplateInstanceReader.firstType(content)));
    }
    const notation = ReaderUtil.getString(content, JsonSchema.skosNotation);
    if (notation !== null) {
      return ModelDrafts.create(() => new InstanceDataNotationAtom(notation, JsonTemplateInstanceReader.firstType(content)));
    }
    return ModelDrafts.create(() => new InstanceDataEmptyAtom(content));
  }

  private packAttributeValues(dataContainer: InstanceDataContainer) {
    const values = dataContainer.values;
    const missing: string[] = [];
    const newAttributeValues: InstanceDataAttributeValueField[] = [];
    Object.keys(values).forEach((key) => {
      const value: InstanceDataAtomType = values[key];
      if (Array.isArray(value)) {
        let foundNonAttributeValueName = false;
        value.forEach((arrayElement: InstanceDataAtomType, _index: number) => {
          if (!(arrayElement instanceof InstanceDataAttributeValueFieldName)) {
            foundNonAttributeValueName = true;
          }
        });
        /**
         * `[]` is an empty list, not an empty attribute-value field.
         *
         * What identifies an attribute-value field is that its slots hold
         * attribute *names*. An empty array holds none, so nothing in it points
         * that way — but "every entry is a name" is vacuously true of it, and it
         * was being folded into an attribute-value field on that alone. Any
         * multi child the user simply had not filled came back as one, and a
         * consumer holding the template then saw a cardinality mismatch on every
         * unfilled multi child in the document.
         *
         * Both shapes still serialize to `[]`, so no round trip changes; what
         * changes is that the empty list is read as the empty list it is.
         */
        if (value.length > 0 && !foundNonAttributeValueName) {
          const avField = ModelDrafts.create(() => new InstanceDataAttributeValueField(key));
          newAttributeValues.push(avField);
          const names: string[] = [];
          value.forEach((arrayElement: InstanceDataAttributeValueFieldName, _index: number) => {
            const avName: string | null = arrayElement.name;
            if (avName !== null) {
              if (Object.hasOwn(values, avName)) {
                const avValue: InstanceDataAtomType = values[avName];
                if (
                  !this.lenient &&
                  (avValue instanceof InstanceDataBooleanAtom ||
                    (avValue instanceof InstanceDataTypedAtom && BooleanPolicy.isDatatype(avValue.type)))
                ) {
                  throw new Error(`An attribute cannot have datatype xsd:boolean at "${avName}".`);
                }
                avField.addValue(avName, avValue as InstanceDataStringAtom);
                names.push(avName);
              } else missing.push(avName);
            }
          });
          // The list states the attributes' order, which the field's map of them keeps only by record.
          StoredForm.recordKeyOrder(avField.values, names);
        }
      }
    });

    if (missing.length) StoredForm.recordMissingAttributes(dataContainer, missing);
    newAttributeValues.forEach((avField: InstanceDataAttributeValueField, _index: number) => {
      const avName: string | null = avField.name;
      if (avName !== null) {
        values[avName] = avField;
        Object.keys(avField.values).forEach((key) => {
          if (Object.hasOwn(values, key)) {
            delete values[key];
          }
        });
      }
    });

    dataContainer.values = values;
  }
}
