import { Annotations } from '../annotation/Annotations';
import { ModelDrafts } from '../ModelCopies';
import { TemplateInstance } from './TemplateInstance';
import { InstanceDataContainer } from './InstanceDataContainer';
import { InstanceDataAtomType } from './InstanceDataAtomType';
import { InstanceDataEmptyAtom } from './InstanceDataEmptyAtom';
import { InstanceDataEmptyNode } from './InstanceDataEmptyNode';
import { InstanceDataStringAtom } from './InstanceDataStringAtom';
import { InstanceDataTypedAtom } from './InstanceDataTypedAtom';
import { InstanceDataBooleanAtom } from './InstanceDataBooleanAtom';
import { AbstractContainerArtifact } from '../AbstractContainerArtifact';
import { AbstractChildDeploymentInfo } from '../deployment/AbstractChildDeploymentInfo';
import { AbstractDynamicChildDeploymentInfo } from '../deployment/AbstractDynamicChildDeploymentInfo';
import { TemplateElement } from '../element/TemplateElement';
import { Template } from '../template/Template';
import { JsonArtifactParsingResult } from '../util/compare/JsonArtifactParsingResult';
import { ComparisonError } from '../util/compare/ComparisonError';
import { ComparisonErrorType } from '../util/compare/ComparisonErrorType';
import { JsonPath } from '../util/path/JsonPath';
import { UiInputType } from '../types/wrapped-types/UiInputType';
import { InstanceDataAttributeValueField } from './InstanceDataAttributeValueField';
import { InstanceDataAttributeValueFieldName } from './InstanceDataAttributeValueFieldName';
import { AttributeValueNameConflict, AttributeValueNamePolicy } from './AttributeValueNamePolicy';
import { TemplateField } from '../field/TemplateField';
import { JsonTemplateInstanceWriter } from '../../../io/writer/json/JsonTemplateInstanceWriter';
import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import { ValidationPolicy, ValidationSummary } from '../../../policy/ValidationPolicy';
import { validationFieldSchema } from '../util/validationFieldSchema';
import { JsonNode } from '../types/basic-types/JsonNode';
import { StoredForm } from './StoredForm';
import { ReservedNames } from '../ReservedNames';
import { ContainerArtifactChildrenInfo } from '../deployment/ContainerArtifactChildrenInfo';
import { JsonTemplateInstanceContent } from '../util/serialization/JsonTemplateInstanceContent';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';
import { TimestampPolicy } from '../../../policy/TimestampPolicy';
import { JsonAnnotationsWriter } from '../../../io/writer/json/JsonAnnotationsWriter';
import { CedarModel } from '../constants/CedarModel';
import { InstanceInflater, InstanceTemplateDisagreement } from './InstanceInflater';
import { JsonSchema } from '../constants/JsonSchema';
import { StoredValueRequirements } from '../StoredValueRequirements';
import { ValidationField } from '../../../policy/FieldValuePolicy';
import { TermProvenancePolicy } from '../../../policy/TermProvenancePolicy';
import { BooleanPolicy } from '../../../policy/BooleanPolicy';

const LOCATION = 'InstanceValidator';

/** How the caller will write the instance it asks about. */
export interface InstanceValidationOptions {
  /**
   * The caller writes the instance through `InstanceInflater` and this
   * library's JSON writer, and asks whether the server would store what that
   * write produces. The write maps each child the instance does not map to the
   * template's property IRI, gives the root the standard `@context` terms, and
   * leaves out an optional property held as null, so those are judged as
   * written rather than as the instance holds them. A mapping the instance
   * states is still judged, since the write keeps it, as is a term the
   * template does not declare. The instance is completed as an editor completes
   * it, with `InstanceInflater` and `'empty'`, so a child it omits is judged as
   * the empty slot the write supplies, and a repeated child as the occurrences
   * it holds. Without this the instance is judged as it was stored.
   */
  asWritten?: boolean;

  /**
   * The caller asks whether the server would store the document exactly as it
   * stands, as a verbatim write stores it. An editor's save leaves the
   * document's identity, its provenance and each element occurrence's `@id` to
   * the host and the server, which write them before judging it, so without
   * this they are not asked of the instance. A verbatim write is judged with
   * them, so each container's own keys are then held to what its stored schema
   * requires and admits. It has no effect with `asWritten`, whose write gets
   * those keys from the host and the server too.
   */
  verbatim?: boolean;
}

/**
 * Compare a parsed instance with its template without repairing it. Missing slots,
 * wrong atom/container shapes and malformed typed values are structural errors.
 * Well-formed answers outside field constraints and incomplete answers are quality
 * findings. validateReport exposes saveability separately from full validity.
 * Remote terminology and authority verification is explicitly not checked here.
 */
export class InstanceValidator {
  private constructor() {}

  /**
   * The instance judged against its template.
   *
   * A `JsonArtifactParsingResult` rather than a new result type, so a consumer
   * already reading `wasSuccessful()` or `adheresToBlueprint()` off a reader
   * result can read this the same way.
   *
   * `stored` is the template document as it is stored, when the caller has it.
   * The server judges an instance against that document, and three of its facts
   * can differ from what the model would write: which children a container
   * requires, which further keys a container admits, and which properties a
   * field's value must carry. Older templates state them differently, and
   * neither library's model keeps them, so where `stored` is given they come
   * from it. Its `@context` schemas are also where the server checks each
   * container's property IRIs, which are judged only where it is given. Without
   * it the instance is judged against the template as the model writes it.
   */
  public static validate(
    instance: TemplateInstance,
    template: Template,
    stored: JsonNode | null = null,
    options: InstanceValidationOptions = {},
  ): JsonArtifactParsingResult {
    const result = new JsonArtifactParsingResult();
    let judged = instance;
    if (options.asWritten === true) {
      try {
        judged = InstanceInflater.inflated(instance, template, 'empty');
      } catch (error) {
        // An instance that disagrees with its template about a child's kind cannot be completed, so
        // nothing is written, and it is judged as it is held, which its template refuses.
        if (error instanceof InstanceTemplateDisagreement) {
          return InstanceValidator.validate(instance, template, stored, { ...options, asWritten: false });
        }
        throw error;
      }
    }
    // The writer gives the root the standard terms and, where the instance has annotations, the term
    // that nests them, so an instance judged as written is judged with both.
    const writtenRootTerms: JsonNode = JsonAnnotationsWriter.writes(instance.annotations)
      ? { ...JsonTemplateInstanceContent.CONTEXT_VERBATIM, [JsonAnnotationsWriter.NEST_TERM]: JsonAnnotationsWriter.NEST }
      : JsonTemplateInstanceContent.CONTEXT_VERBATIM;
    InstanceValidator.validateContainer(
      judged.dataContainer,
      template,
      new JsonPath(),
      result,
      InstanceValidator.object(stored),
      options,
      writtenRootTerms,
    );
    const members = options.asWritten === true ? null : StoredForm.membersOf(instance.dataContainer);
    const annotations =
      members !== null ? members[CedarModel.annotations] : (JsonAnnotationsWriter.annotationsNode(instance.annotations) ?? undefined);
    InstanceValidator.validateOwnTerm(CedarModel.annotations, annotations, InstanceValidator.object(stored), new JsonPath(), result);
    // As stored, the document's own `@context` must nest them. The writer always does.
    if (members !== null) {
      InstanceValidator.validateAnnotationNesting(annotations, StoredForm.contextTermsOf(instance.dataContainer), new JsonPath(), result);
    }
    if (options.verbatim !== true || options.asWritten === true) {
      const derivedFrom = members !== null ? members[JsonSchema.pavDerivedFrom] : instance.pav_derivedFrom.getValue();
      InstanceValidator.validateIdentifier(JsonSchema.pavDerivedFrom, derivedFrom, new JsonPath(), result);
    }
    return result;
  }

  /**
   * An identifier the instance states for itself, such as its `pav:derivedFrom`, which neither the host
   * nor the server writes: every save writes it as the instance holds it, and the server requires an
   * absolute IRI where one is stated, which the schema's `format: uri` does not. It is judged as stored,
   * or, with `asWritten` or for a model the reader did not build, as the writer writes the model's. A
   * verbatim write judges it among the container's own keys.
   */
  private static validateIdentifier(name: string, value: unknown, path: JsonPath, result: JsonArtifactParsingResult): void {
    if (typeof value === 'string' && !StandaloneIriPolicy.isStandalone(value)) {
      result.addValidationFinding(
        ValidationPolicy.finding('valueShape', path.add(name).toPointer(), `${name} ${StandaloneIriPolicy.requirement(value)}.`),
      );
    }
  }

  /** Saveability and quality are different answers; semantic checks remain explicitly not checked. */
  public static validateReport(
    instance: TemplateInstance,
    template: Template,
    stored: JsonNode | null = null,
    options: InstanceValidationOptions = {},
  ): ValidationSummary {
    return this.validate(instance, template, stored, options).getValidationReport();
  }

  /**
   * A node's annotations are nested into it by `"_annotations": "@nest"` in its own `@context`, as the
   * server's validator requires wherever a node carries any: without the term a JSON-LD processor drops
   * them. `terms` is what the stored `@context` held of the standard terms and that one, or null where
   * the document stated no `@context`.
   */
  private static validateAnnotationNesting(
    annotations: unknown,
    terms: { [key: string]: unknown } | null,
    path: JsonPath,
    result: JsonArtifactParsingResult,
  ): void {
    const node = InstanceValidator.object(annotations);
    if (node === null || Object.keys(node).length === 0) return;
    if (terms?.[JsonAnnotationsWriter.NEST_TERM] === JsonAnnotationsWriter.NEST) return;
    result.addValidationFinding(
      ValidationPolicy.finding(
        'valueShape',
        path.add(JsonSchema.atContext, CedarModel.annotations).toPointer(),
        '@context must map _annotations to @nest when _annotations is present.',
      ),
    );
  }

  private static validateContainer(
    container: InstanceDataContainer,
    template: AbstractContainerArtifact,
    path: JsonPath,
    result: JsonArtifactParsingResult,
    stored: JsonNode | null,
    options: InstanceValidationOptions,
    writtenRootTerms: JsonNode = JsonTemplateInstanceContent.CONTEXT_VERBATIM,
    inherited: Record<string, string> = {},
  ): void {
    const info = template.getChildrenInfo();
    const attributeNames = new Set(
      InstanceValidator.attributeValueGroups(container)
        .filter(([group]) => info.get(group)?.uiInputType === UiInputType.ATTRIBUTE_VALUE)
        .flatMap(([, names]) => names),
    );
    const order = InstanceValidator.object(stored?._ui)?.order;
    for (const name of Object.keys(container.values)) {
      if (info.get(name) !== null && Array.isArray(order) && !order.includes(name))
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', path.add(name).toPointer(), 'Answer is missing from the template display order.'),
        );
      if (info.get(name) === null && !attributeNames.has(name)) {
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', path.add(name).toPointer(), 'The template does not declare this property.'),
        );
      }
    }

    // The model's own names, and, judged as stored, those the document gave that the model could not hold.
    const conflicts = new Map<string, AttributeValueNameConflict>();
    for (const conflict of [
      ...AttributeValueNamePolicy.findOwnConflicts(container),
      ...(options.asWritten === true ? [] : StoredForm.attributeNameConflictsOf(container)),
    ])
      conflicts.set(ValidationPolicy.pointer(AttributeValueNamePolicy.locationOf(conflict)) + ' ' + conflict.kind, conflict);
    for (const conflict of conflicts.values()) {
      result.addBlueprintComparisonError(
        new ComparisonError(
          LOCATION,
          ComparisonErrorType.VALUE_MISMATCH,
          path.add(...AttributeValueNamePolicy.locationOf(conflict)),
          'a unique, non-reserved attribute-value name',
          conflict.name,
        ),
      );
    }

    // An attribute is written under its own name, where the server holds it to the schema of the child
    // that name declares. A static field's schema admits no property, so its name is taken too.
    for (const [groupName, attributeNames] of InstanceValidator.attributeValueGroups(container)) {
      for (const attributeName of attributeNames) {
        if (info.get(attributeName) !== null) {
          result.addBlueprintComparisonError(
            new ComparisonError(
              LOCATION,
              ComparisonErrorType.VALUE_MISMATCH,
              path.add(groupName, attributeName),
              'a name different from every template child',
              attributeName,
            ),
          );
        }
      }
    }

    const context = InstanceValidator.object(InstanceValidator.object(stored?.properties)?.[JsonSchema.atContext]);
    const mappings = { ...inherited, ...container.iris };
    if (context !== null) {
      if (options.asWritten !== true)
        for (const key of StoredForm.missingAttributesOf(container))
          result.addValidationFinding(
            ValidationPolicy.finding('valueShape', path.add(key).toPointer(), 'An attribute name requires a sibling value.'),
          );
      const requireMapping = (key: string, value: InstanceDataAtomType) => {
        if (!Object.hasOwn(mappings, key) && InstanceValidator.requiredNames(context).includes(key)) return; // validateContext reports it.
        const values = Array.isArray(value) ? value : [value];
        if (
          values.some((item) => !InstanceValidator.isEmpty(item)) &&
          (!Object.hasOwn(mappings, key) || !IdentifierPolicy.isValid(mappings[key]))
        )
          result.addValidationFinding(
            ValidationPolicy.finding('valueShape', path.add('@context', key).toPointer(), 'A populated answer requires a property IRI.'),
          );
      };
      // Every named attribute-value member requires a valid property IRI in the immediate parent's
      // local `@context` when stored (even if its answer is null). On an ordinary editor save
      // (`asWritten: true`), the server assigns missing local IRIs before validating, while any
      // supplied local IRI is preserved and therefore still validated here.
      const namedAttributes = new Set([
        ...attributeNames,
        ...(options.asWritten === true ? [] : StoredForm.missingAttributesOf(container)),
      ]);
      for (const key of namedAttributes) {
        if (key.trim().length === 0) continue;
        if (options.asWritten !== true) {
          if (!Object.hasOwn(container.iris, key) || !IdentifierPolicy.isValid(container.iris[key]))
            result.addValidationFinding(
              ValidationPolicy.finding('valueShape', path.add('@context', key).toPointer(), 'A named attribute requires a property IRI.'),
            );
        } else if (Object.hasOwn(container.iris, key) && !IdentifierPolicy.isValid(container.iris[key])) {
          result.addValidationFinding(
            ValidationPolicy.finding('valueShape', path.add('@context', key).toPointer(), 'A named attribute requires a property IRI.'),
          );
        }
      }
      // The checks above report a name or a populated answer without an absolute IRI. Any other entry
      // of the `@context` but its language maps a term to an IRI written in full.
      for (const [key, iri] of Object.entries(container.iris)) {
        const answered = (child: InstanceDataAtomType | undefined) =>
          child !== undefined && (Array.isArray(child) ? child : [child]).some((item) => !InstanceValidator.isEmpty(item));
        if (key === JsonSchema.atLanguage || StandaloneIriPolicy.isStandalone(iri)) continue;
        if (!IdentifierPolicy.isValid(iri) && (namedAttributes.has(key) || answered(container.values[key]))) continue;
        result.addValidationFinding(
          ValidationPolicy.finding(
            'valueShape',
            path.add('@context', key).toPointer(),
            `A property IRI ${StandaloneIriPolicy.requirement(iri)}.`,
          ),
        );
      }
      for (const [name, value] of Object.entries(container.values)) {
        if (value instanceof InstanceDataAttributeValueField) {
          const dynamic = InstanceValidator.object(stored?.additionalProperties);
          for (const [key, atom] of Object.entries(value.values)) {
            const node =
              Array.isArray(atom) || atom instanceof InstanceDataContainer
                ? null
                : options.asWritten === true
                  ? JsonTemplateInstanceWriter.writeValueNode(atom)
                  : InstanceValidator.asStored(atom);
            const type = node?.['@type'];
            if (typeof type === 'string' && BooleanPolicy.isDatatype(type)) {
              result.addValidationFinding(
                ValidationPolicy.finding(
                  'valueShape',
                  path.add(key, '@type').toPointer(),
                  'An attribute cannot have datatype xsd:boolean.',
                ),
              );
            } else if (
              node === null ||
              (dynamic !== null && !InstanceValidator.conformsTo(dynamic, node)) ||
              (typeof type === 'string' &&
                !(Object.hasOwn(node, '@value') && !Object.hasOwn(node, '@id')
                  ? IdentifierPolicy.isValid(type)
                  : StandaloneIriPolicy.isStandalone(type)))
            )
              result.addValidationFinding(
                ValidationPolicy.finding(
                  'valueShape',
                  path.add(key).toPointer(),
                  'Expected an attribute literal with an optional absolute datatype IRI.',
                ),
              );
          }
        } else if (info.get(name) !== null && info.get(name)?.uiInputType !== UiInputType.ATTRIBUTE_VALUE && !attributeNames.has(name))
          requireMapping(name, value);
      }
      // The writer supplies the standard terms at the root. Below it, and over them at the root, it
      // writes the IRIs the container keeps, standard prefixes the document stated among them.
      const written = path.toPointer() === '' ? writtenRootTerms : JsonNode.getEmpty();
      if (path.toPointer() !== '' && JsonAnnotationsWriter.writes(container.annotations))
        written[JsonAnnotationsWriter.NEST_TERM] = JsonAnnotationsWriter.NEST;
      const terms = options.asWritten === true ? written : StoredForm.contextTermsOf(container);
      InstanceValidator.validateContext(container, context, terms, attributeNames, path, result);
      const origin = StoredForm.membersOf(container)?.['pav:derivedFrom'];
      if (origin != null && terms !== null && !Object.hasOwn(terms, 'pav:derivedFrom'))
        result.addValidationFinding(
          ValidationPolicy.finding(
            'valueShape',
            path.add('@context', 'pav:derivedFrom').toPointer(),
            'Missing IRI coercion for pav:derivedFrom.',
          ),
        );
    }

    if (options.verbatim === true && options.asWritten !== true) {
      InstanceValidator.validateMembers(container, stored, path, result);
    } else if (options.asWritten !== true && path.toPointer() !== '') {
      // An element occurrence's provenance, as stored. The writer does not write one.
      const members = StoredForm.membersOf(container);
      if (members !== null)
        InstanceValidator.validateIdentifier(JsonSchema.pavDerivedFrom, members[JsonSchema.pavDerivedFrom], path, result);
    }
    InstanceValidator.validateOwnTerm(JsonSchema.atType, InstanceValidator.statedTypes(container, options), stored, path, result);
    if (path.toPointer() !== '') {
      const members = options.asWritten === true ? null : StoredForm.membersOf(container);
      const annotations =
        members !== null ? members[CedarModel.annotations] : (JsonAnnotationsWriter.annotationsNode(container.annotations) ?? undefined);
      if (annotations !== undefined) {
        InstanceValidator.validateOwnTerm(CedarModel.annotations, annotations, stored, path, result);
        if (members !== null) InstanceValidator.validateAnnotationNesting(annotations, StoredForm.contextTermsOf(container), path, result);
      }
    }

    for (const name of InstanceValidator.requiredChildren(info, stored)) {
      if (!Object.hasOwn(container.values, name)) {
        result.addBlueprintComparisonError(
          new ComparisonError(LOCATION, ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT, path.add(name), name),
        );
      }
    }

    for (const name of info.getChildrenNames()) {
      const childInfo = info.get(name);

      /**
       * An attribute-value field is checked only for attribute-name validity
       * (`validateAttributeNames`), not as an ordinary value node: its instance
       * representation is a set of user-invented keys, so the template declares
       * no value schema to compare against — which is the same reason
       * `getChildrenNamesForRequiredInProperties` leaves it out of `required`.
       */
      if (childInfo?.uiInputType === UiInputType.ATTRIBUTE_VALUE) {
        InstanceValidator.validateAttributeNames(container.values[name], path.add(name), result);
        continue;
      }

      const value = container.values[name];
      if (value === undefined) {
        // Already reported above when the template requires it; a child that is
        // not required may legitimately be absent.
        continue;
      }
      InstanceValidator.validateChild(
        name,
        value,
        childInfo,
        template.getChild(name),
        path.add(name),
        result,
        InstanceValidator.object(InstanceValidator.object(stored?.properties)?.[name]),
        options,
        mappings,
      );
    }
  }

  /**
   * A container's `@context` judged against its stored `@context` schema.
   *
   * The model holds the IRI an instance maps each child to, and `terms` holds
   * the standard prefixes and term definitions: the stored ones, or the ones
   * the writer gives the document. A declared key must take a value the
   * template admits, an undeclared one must be admitted by
   * `additionalProperties`, and every required key must be there. `terms` is
   * null where the stored terms are not known.
   */
  private static validateContext(
    container: InstanceDataContainer,
    context: JsonNode,
    terms: { [key: string]: unknown } | null,
    attributeNames: ReadonlySet<string>,
    path: JsonPath,
    result: JsonArtifactParsingResult,
  ): void {
    const declared = InstanceValidator.object(context.properties) ?? JsonNode.getEmpty();
    const at = path.add(JsonSchema.atContext);
    // An IRI the container keeps replaces a stored term of the same name, as the writer writes it.
    const entries: Array<[string, unknown]> = Object.entries({ ...(terms ?? {}), ...container.iris });
    const root = path.toPointer() === '';
    for (const [key, value] of entries) {
      const standard = Object.hasOwn(JsonTemplateInstanceContent.CONTEXT_VERBATIM, key);
      const prefix = JsonTemplateInstanceContent.CONTEXT_VERBATIM[key];
      if (typeof prefix === 'string' && (!root || !Object.hasOwn(declared, key)) && value !== prefix) {
        result.addValidationFinding(ValidationPolicy.finding('valueShape', at.add(key).toPointer(), 'Cannot rebind a standard namespace.'));
        continue;
      }
      if (
        key === '@language' &&
        Object.hasOwn(declared, key) &&
        value !== null &&
        (typeof value !== 'string' || !/^[a-zA-Z]+(-[a-zA-Z0-9]+)*$/.test(value))
      )
        result.addValidationFinding(ValidationPolicy.finding('valueShape', at.add(key).toPointer(), 'Expected a language tag.'));
      if (key === 'rdfs:label' || key === 'skos:notation') {
        const prefix = key.split(':')[0];
        if (!container.hasIri(prefix) && terms !== null && !Object.hasOwn(terms, prefix))
          result.addValidationFinding(
            ValidationPolicy.finding('valueShape', at.add(prefix).toPointer(), 'A compact term requires its prefix.'),
          );
      }
      const term = InstanceValidator.object(declared[key]);
      if (term !== null) {
        const expected = InstanceValidator.object(JsonTemplateInstanceContent.CONTEXT_VERBATIM[key]);
        const actual = InstanceValidator.object(value);
        const type = InstanceValidator.object(InstanceValidator.object(term.properties)?.['@type']);
        if (
          (expected !== null &&
            (actual === null ||
              Object.keys(actual).length !== 1 ||
              actual['@type'] !== expected['@type'] ||
              (type !== null && Object.keys(type).some((name) => name !== 'type' && name !== 'enum')))) ||
          !InstanceValidator.conformsTo(term, value)
        ) {
          result.addValidationFinding(
            ValidationPolicy.finding('valueShape', at.add(key).toPointer(), "The template's @context gives this property another value."),
          );
        }
        continue;
      }
      const unowned = !attributeNames.has(key) && !standard;
      const additional = context.additionalProperties;
      const schema = InstanceValidator.object(additional);
      if (unowned || additional === false || (schema !== null && !InstanceValidator.conformsTo(schema, value))) {
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', at.add(key).toPointer(), "The template's @context does not declare this property."),
        );
      }
    }
    for (const key of InstanceValidator.requiredNames(context)) {
      if (container.hasIri(key)) continue;
      if (Object.hasOwn(JsonTemplateInstanceContent.CONTEXT_VERBATIM, key) && (terms === null || Object.hasOwn(terms, key))) continue;
      result.addValidationFinding(
        ValidationPolicy.finding('missingProperty', at.add(key).toPointer(), "The template's @context requires this property."),
      );
    }
  }

  /** Judged elsewhere: the `@context` by `validateContext`, the others by `validateOwnTerm` in every mode. */
  private static readonly OWN_TERMS: ReadonlySet<string> = new Set([JsonSchema.atContext, JsonSchema.atType, CedarModel.annotations]);

  /**
   * A container's `@type`, as stored or, with `asWritten` or for a model the reader did not build, as
   * the writer writes it. Undefined where there is none.
   */
  private static statedTypes(container: InstanceDataContainer, options: InstanceValidationOptions): unknown {
    const members = options.asWritten === true ? null : StoredForm.membersOf(container);
    if (members !== null) return members[JsonSchema.atType];
    return JsonTemplateInstanceWriter.writeTypes(container)[JsonSchema.atType];
  }

  /**
   * What the model cannot read in a `@type` or `_annotations`, wherever the schema would admit it: each
   * class and each annotation's key is a standalone IRI, each annotation's IRI is an absolute one, and a
   * literal annotation is a string.
   */
  private static unreadableOwnTerms(name: string, value: unknown): Array<[string[], string]> {
    const found: Array<[string[], string]> = [];
    if (name === JsonSchema.atType) {
      const seen = new Set<string>();
      (Array.isArray(value) ? value : [value]).forEach((type, index) => {
        const at = Array.isArray(value) ? [String(index)] : [];
        if (typeof type === 'string' && !StandaloneIriPolicy.isStandalone(type)) {
          found.push([at, `A class ${StandaloneIriPolicy.requirement(type)}.`]);
        } else if (typeof type === 'string' && seen.has(type)) {
          found.push([at, `@type states the class ${type} more than once.`]);
        } else if (typeof type === 'string') {
          seen.add(type);
        }
      });
    }
    if (name === CedarModel.annotations) return Annotations.jsonErrors(value);
    return found;
  }

  /**
   * A key the instance holds of its own, its `@type` or its `_annotations`, against the stored
   * template. Neither is the host's or the server's to write, so every save writes it as the instance
   * holds it. A key the template declares must take a value its schema admits, and one it does not
   * declare must be admitted by `additionalProperties`.
   */
  private static validateOwnTerm(
    name: string,
    value: unknown,
    stored: JsonNode | null,
    path: JsonPath,
    result: JsonArtifactParsingResult,
  ): void {
    if (value === undefined) return;
    for (const [at, message] of InstanceValidator.unreadableOwnTerms(name, value)) {
      result.addValidationFinding(ValidationPolicy.finding('valueShape', path.add(name, ...at).toPointer(), message));
    }
    if (stored === null) return;
    const schema = InstanceValidator.object(InstanceValidator.object(stored.properties)?.[name]);
    if (schema !== null) {
      if (!InstanceValidator.conformsTo(schema, value)) {
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', path.add(name).toPointer(), 'The template does not admit this value here.'),
        );
      }
      return;
    }
    const additional = stored.additionalProperties;
    const extra = InstanceValidator.object(additional);
    if (additional === false || (extra !== null && !InstanceValidator.conformsTo(extra, value))) {
      result.addValidationFinding(
        ValidationPolicy.finding('valueShape', path.add(name).toPointer(), 'The template does not declare this property.'),
      );
    }
  }

  /**
   * A container's own keys as a verbatim write stores them, against its stored
   * schema: its `@context` and `@id` and, at the root, the template, name and
   * provenance. Each key the schema requires must be there, and each one there
   * must take a value the schema admits. The `@context` entries themselves are
   * judged by `validateContext`, and annotations by the reader.
   */
  private static validateMembers(
    container: InstanceDataContainer,
    stored: JsonNode | null,
    path: JsonPath,
    result: JsonArtifactParsingResult,
  ): void {
    const members = StoredForm.membersOf(container);
    if (members === null || stored === null) return;
    for (const name of InstanceValidator.requiredNames(stored)) {
      if (ReservedNames.isReservedName(name) && !Object.hasOwn(members, name)) {
        result.addBlueprintComparisonError(
          new ComparisonError(LOCATION, ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT, path.add(name), name),
        );
      }
    }
    const properties = InstanceValidator.object(stored.properties) ?? JsonNode.getEmpty();
    for (const [name, value] of Object.entries(members)) {
      const schema = InstanceValidator.object(properties[name]);
      if (InstanceValidator.OWN_TERMS.has(name) || schema === null) continue;
      if (!InstanceValidator.conformsTo(schema, value)) {
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', path.add(name).toPointer(), 'The template does not admit this value here.'),
        );
      }
    }
    // Where the server's validator asks more than the format does: an identifier stated as a string
    // must be an absolute IRI, the instance's own and its template's at the root, and an occurrence's.
    const identifiers = path.toPointer() === '' ? InstanceValidator.ROOT_IDENTIFIERS : InstanceValidator.OCCURRENCE_IDENTIFIERS;
    for (const name of identifiers) {
      const value = members[name];
      if (typeof value === 'string' && !StandaloneIriPolicy.isStandalone(value)) {
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', path.add(name).toPointer(), `${name} ${StandaloneIriPolicy.requirement(value)}.`),
        );
      }
    }
  }

  private static readonly ROOT_IDENTIFIERS: readonly string[] = [
    JsonSchema.atId,
    JsonSchema.schemaIsBasedOn,
    JsonSchema.pavDerivedFrom,
    'pav:createdBy',
    'oslc:modifiedBy',
  ];
  private static readonly OCCURRENCE_IDENTIFIERS: readonly string[] = [JsonSchema.atId, JsonSchema.pavDerivedFrom];

  /**
   * Whether a value meets the schema it is held to: its `oneOf`, `enum`, `type`,
   * `minLength` and `format`, for a list its `items`, `minItems` and
   * `uniqueItems`, and for an object its `properties`, `patternProperties`,
   * `required` and `additionalProperties`. Enough of JSON Schema for a
   * `@context` entry and for the keys of the instance's own.
   */
  private static conformsTo(schema: JsonNode, value: unknown): boolean {
    if (Array.isArray(schema.oneOf)) {
      const options = schema.oneOf
        .map((option) => InstanceValidator.object(option))
        .filter((option): option is JsonNode => option !== null);
      if (options.filter((option) => InstanceValidator.conformsTo(option, value)).length !== 1) return false;
    }
    const text = InstanceValidator.canonical(value);
    if (Array.isArray(schema.enum) && !schema.enum.some((option) => InstanceValidator.canonical(option) === text)) return false;
    const types: unknown[] | null = schema.type === undefined ? null : Array.isArray(schema.type) ? schema.type : [schema.type];
    if (types !== null && !types.some((type) => InstanceValidator.isOfType(type, value))) return false;
    if (typeof value === 'string' && typeof schema.minLength === 'number' && [...value].length < schema.minLength) return false;
    if (typeof value === 'string' && schema.format === 'uri' && !IdentifierPolicy.matchesUriFormat(value)) return false;
    if (typeof value === 'string' && schema.format === 'date-time' && !TimestampPolicy.matchesFormat(value)) return false;
    if (Array.isArray(value)) {
      if (typeof schema.minItems === 'number' && value.length < schema.minItems) return false;
      if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return false;
      if (schema.uniqueItems === true && new Set(value.map((item) => InstanceValidator.canonical(item))).size !== value.length)
        return false;
      const items = InstanceValidator.object(schema.items);
      if (items !== null && !value.every((item) => InstanceValidator.conformsTo(items, item))) return false;
    }
    const node = InstanceValidator.object(value);
    if (node === null) return true;
    const properties = InstanceValidator.object(schema.properties) ?? JsonNode.getEmpty();
    if (InstanceValidator.requiredNames(schema).some((key) => !Object.hasOwn(node, key))) return false;
    const patterns = Object.entries(InstanceValidator.object(schema.patternProperties) ?? JsonNode.getEmpty());
    return Object.entries(node).every(([key, member]) => {
      const declared = InstanceValidator.object(properties[key]);
      const matching = patterns
        .filter(([pattern]) => new RegExp(pattern, 'u').test(key))
        .map(([, patternSchema]) => InstanceValidator.object(patternSchema))
        .filter((patternSchema): patternSchema is JsonNode => patternSchema !== null);
      if (declared !== null || matching.length > 0) {
        return (
          (declared === null || InstanceValidator.conformsTo(declared, member)) &&
          matching.every((patternSchema) => InstanceValidator.conformsTo(patternSchema, member))
        );
      }
      const extra = InstanceValidator.object(schema.additionalProperties);
      return schema.additionalProperties !== false && (extra === null || InstanceValidator.conformsTo(extra, member));
    });
  }

  /** The property names a schema's `required` lists, read as the server's validator reads them. */
  private static requiredNames(schema: JsonNode): string[] {
    return StoredValueRequirements.requiredNames(schema.required);
  }

  /**
   * A value as JSON text with each object's keys in sorted order. JSON Schema's `enum` and
   * `uniqueItems` compare values, not their spelling, so two objects that differ only in key order
   * are equal.
   */
  private static canonical(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map((item) => InstanceValidator.canonical(item)).join(',')}]`;
    const node = InstanceValidator.object(value);
    if (node === null) return JSON.stringify(value);
    const members = Object.keys(node)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${InstanceValidator.canonical(node[key])}`);
    return `{${members.join(',')}}`;
  }

  private static isOfType(type: unknown, value: unknown): boolean {
    switch (type) {
      case 'string':
        return typeof value === 'string';
      case 'object':
        return InstanceValidator.object(value) !== null;
      case 'array':
        return Array.isArray(value);
      case 'null':
        return value === null;
      case 'boolean':
        return typeof value === 'boolean';
      case 'number':
        return typeof value === 'number';
      case 'integer':
        return Number.isInteger(value);
      default:
        return true;
    }
  }

  /** A stored schema node, or null for anything that is not one. */
  private static object(node: unknown): JsonNode | null {
    return node !== null && typeof node === 'object' && !Array.isArray(node) ? (node as JsonNode) : null;
  }

  /**
   * The children a container requires its instances to hold. A stored template
   * says so in its `required`, which older templates kept shorter than the
   * model writes it. The instance's own metadata is required there too, and is
   * the server's to write, so it is not asked of an instance here.
   */
  private static requiredChildren(info: ContainerArtifactChildrenInfo, stored: JsonNode | null): string[] {
    if (stored === null) return info.getChildrenNamesForRequiredInProperties();
    return InstanceValidator.requiredNames(stored).filter((name) => !ReservedNames.isReservedName(name));
  }

  /** The field's schema, with the properties its value must and may carry taken from the stored one. */
  private static withStoredShape(field: ValidationField, stored: JsonNode | null): ValidationField {
    if (stored === null) return field;
    const properties = InstanceValidator.object(stored.properties);
    return {
      ...field,
      properties: properties ?? undefined,
      required: Array.isArray(stored.required) ? InstanceValidator.requiredNames(stored) : undefined,
      additionalProperties: typeof stored.additionalProperties === 'boolean' ? stored.additionalProperties : undefined,
    };
  }

  /**
   * An attribute-value field's value lists the names of the attributes a user
   * added, and the schema admits nothing else in the list: an entry holding a
   * value, such as `{"@value": null}`, is refused, as is a value that is no
   * list at all. A list of names alone reads as an attribute-value field.
   */
  private static validateAttributeNames(value: InstanceDataAtomType | undefined, path: JsonPath, result: JsonArtifactParsingResult): void {
    if (value === undefined || value instanceof InstanceDataAttributeValueField) return;
    if (!Array.isArray(value)) {
      result.addValidationFinding(
        ValidationPolicy.finding('valueShape', path.toPointer(), 'An attribute-value field holds a list of attribute names.'),
      );
      return;
    }
    value.forEach((entry, index) => {
      if (!(entry instanceof InstanceDataAttributeValueFieldName)) {
        result.addValidationFinding(
          ValidationPolicy.finding('valueShape', path.add(index).toPointer(), 'An attribute-value field lists attribute names only.'),
        );
      }
    });
  }

  private static attributeValueGroups(container: InstanceDataContainer): Array<[string, string[]]> {
    const groups: Array<[string, string[]]> = [];
    for (const [name, value] of Object.entries(container.values)) {
      if (value instanceof InstanceDataAttributeValueField) {
        groups.push([name, Object.keys(value.values)]);
      } else if (Array.isArray(value)) {
        const names = value
          .filter((item): item is InstanceDataAttributeValueFieldName => item instanceof InstanceDataAttributeValueFieldName)
          .map((item) => item.name ?? '')
          .filter((item) => item.length > 0);
        if (names.length > 0) {
          groups.push([name, names]);
        }
      }
    }
    return groups;
  }

  private static validateChild(
    name: string,
    value: InstanceDataAtomType,
    childInfo: AbstractChildDeploymentInfo | null,
    child: unknown,
    path: JsonPath,
    result: JsonArtifactParsingResult,
    stored: JsonNode | null,
    options: InstanceValidationOptions,
    mappings: Record<string, string>,
  ): void {
    const isMulti = childInfo?.isMultiInAnyWay() ?? false;

    const values: Array<InstanceDataAtomType> | null = Array.isArray(value) ? value : null;
    const isList = values !== null;

    if (isMulti !== isList) {
      result.addBlueprintComparisonError(
        new ComparisonError(
          LOCATION,
          ComparisonErrorType.VALUE_MISMATCH,
          path,
          isMulti ? 'a list of values' : 'a single value',
          isList ? 'a list of values' : 'a single value',
        ),
      );
      // The cardinality is wrong, so per-item checks below would describe the
      // wrong shape. The one finding is the useful one.
      return;
    }

    if (child instanceof TemplateField && child.isUnresolvedValueConstraint()) {
      result.addValidationFinding(
        ValidationPolicy.finding(
          'templateConstraint',
          path.toPointer(),
          `Bound field references unresolved value constraint (${child.valueConstraintRef?.key() ?? ''}).`,
        ),
      );
      return;
    }

    if (values !== null) {
      InstanceValidator.validateCardinality(values, childInfo, path, result);
      const items = InstanceValidator.object(stored?.items) ?? stored;
      values.forEach((item, index) =>
        InstanceValidator.validateItem(item, child, childInfo, path.add(index), result, items, options, mappings),
      );
      return;
    }

    InstanceValidator.validateItem(value, child, childInfo, path, result, stored, options, mappings);
  }

  private static validateCardinality(
    values: Array<InstanceDataAtomType>,
    childInfo: AbstractChildDeploymentInfo | null,
    path: JsonPath,
    result: JsonArtifactParsingResult,
  ): void {
    if (!(childInfo instanceof AbstractDynamicChildDeploymentInfo)) {
      return;
    }
    const { minItems, maxItems } = childInfo;
    if (minItems !== null && values.length < minItems) {
      result.addValidationFinding(ValidationPolicy.finding('minItems', path.toPointer(), `Fewer than ${minItems} entries.`));
    }
    if (maxItems !== null && values.length > maxItems) {
      result.addValidationFinding(ValidationPolicy.finding('maxItems', path.toPointer(), `More than ${maxItems} entries.`));
    }
  }

  private static validateItem(
    value: InstanceDataAtomType,
    child: unknown,
    childInfo: AbstractChildDeploymentInfo | null,
    path: JsonPath,
    result: JsonArtifactParsingResult,
    stored: JsonNode | null,
    options: InstanceValidationOptions,
    mappings: Record<string, string>,
  ): void {
    if (child instanceof TemplateElement) {
      if (value instanceof InstanceDataContainer) {
        InstanceValidator.validateContainer(value, child, path, result, stored, options, undefined, mappings);
      } else if (InstanceValidator.isEmpty(value)) {
        /**
         * An element written as `{}`. The reader classifies that as an empty
         * atom because, with no template, `{}` is indistinguishable from an
         * empty controlled-term field. Here the template says it is an element,
         * and an element holding nothing is missing every child its schema
         * requires — so it is judged as the empty container it is, which names
         * them individually rather than reporting one opaque error.
         */
        const empty = ModelDrafts.create(() => new InstanceDataContainer());
        // As stored, the element's own object held nothing, its @context and @id included.
        StoredForm.recordMembers(empty, {});
        InstanceValidator.validateContainer(empty, child, path, result, stored, options, undefined, mappings);
      } else {
        result.addBlueprintComparisonError(
          new ComparisonError(LOCATION, ComparisonErrorType.VALUE_MISMATCH, path, 'an element', 'a field value'),
        );
      }
      return;
    }

    if (child instanceof TemplateField) {
      const written = validationFieldSchema(child, false, childInfo);
      // A field published before vocabulary provenance existed is judged as if it declared the keys, as
      // the Java validator judges it. A field that declares them is judged as it stands.
      const field = TermProvenancePolicy.declared(InstanceValidator.withStoredShape(written, stored));
      const at = path.toPointer();
      for (const finding of FieldValuePolicy.validateConfiguration(field, at)) result.addValidationFinding(finding);
      const node = options.asWritten === true ? JsonTemplateInstanceWriter.writeValueNode(value) : InstanceValidator.asStored(value);
      for (const finding of FieldValuePolicy.validateNode(field, node, at)) {
        let diagnostic: ComparisonError | undefined;
        if ((finding.code === 'valueType' || (finding.code === 'missingProperty' && finding.path.endsWith('/@type'))) && node) {
          const expected =
            field._valueConstraints?.numberType ??
            field._valueConstraints?.temporalType ??
            field._valueConstraints?.durationType ??
            field._valueConstraints?.booleanType;
          diagnostic = new ComparisonError(
            'ValidationPolicy',
            Object.hasOwn(node, '@type') ? ComparisonErrorType.VALUE_MISMATCH : ComparisonErrorType.MISSING_KEY_IN_REAL_OBJECT,
            path.add('@type'),
            expected,
            typeof node['@type'] === 'string' ? node['@type'] : undefined,
          );
        } else if (finding.code === 'iriMalformed' && node && node['@id'] === null) {
          diagnostic = new ComparisonError(
            'ValidationPolicy',
            ComparisonErrorType.MISSING_VALUE_IN_REAL_OBJECT,
            path.add('@id'),
            'an IRI',
            null,
          );
        }
        result.addValidationFinding(finding, 'instance', diagnostic);
      }
      // Provenance describes a term, so it stands only beside an `@id`, whatever the field declares.
      if (node) {
        for (const problem of TermProvenancePolicy.misplaced(node))
          result.addValidationFinding(
            ValidationPolicy.finding(
              'valueShape',
              problem.path.reduce((place, key) => ValidationPolicy.child(place, key), at),
              problem.message,
            ),
          );
      }
      if (
        node &&
        typeof node === 'object' &&
        typeof node['@id'] === 'string' &&
        (FieldValuePolicy.isControlled(field) || FieldValuePolicy.isAuthorityType(field._ui?.inputType))
      ) {
        result.addValidationFinding(
          ValidationPolicy.finding(
            'semanticNotChecked',
            at + '/@id',
            'Identifier membership or existence has not been verified.',
            'notChecked',
          ),
        );
      }
    }
  }

  /**
   * A value as the document stored it, which the writer's form of it can
   * differ from in two ways. An unfilled value can still hold something, such
   * as a null label or a class as `@type`, which the writer makes `{}` of. And
   * the writer leaves out an optional property held as null, which a field may
   * require.
   */
  private static asStored(value: InstanceDataAtomType): JsonNode | null {
    if (value !== null && typeof value === 'object') {
      const original = StoredForm.membersOf(value);
      if (original !== null && !(value instanceof InstanceDataContainer)) return original as JsonNode;
    }
    if (value instanceof InstanceDataEmptyAtom && value.hasDiscardedContent()) return value.discarded as JsonNode;
    const node = JsonTemplateInstanceWriter.writeValueNode(value);
    if (node === null || value === null || typeof value !== 'object') return node;
    const nulls = StoredForm.nullsOf(value).filter((key) => !Object.hasOwn(node, key));
    return nulls.length === 0 ? node : { ...node, ...Object.fromEntries(nulls.map((key) => [key, null])) };
  }

  /** An unfilled slot, in any of the shapes the reader produces for one. */
  private static isEmpty(value: InstanceDataAtomType): boolean {
    if (value instanceof InstanceDataEmptyAtom || value instanceof InstanceDataEmptyNode) {
      return true;
    }
    if (value instanceof InstanceDataStringAtom || value instanceof InstanceDataTypedAtom || value instanceof InstanceDataBooleanAtom) {
      return value.value === null;
    }
    return false;
  }
}
