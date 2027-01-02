import { ModelCopies, mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { JsonArtifactShape } from './JsonArtifactShape';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { applySchemaReaderDefaults } from '../SchemaReaderDefaults';
import { SchemaArtifactKind } from '../../../model/cedar/AbstractSchemaArtifact';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../model/cedar/util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { TemplateField } from '../../../model/cedar/field/TemplateField';
import { ReaderUtil } from '../ReaderUtil';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { TemplateProperty } from '../../../model/cedar/constants/TemplateProperty';
import { JsonObjectComparator } from '../../../model/cedar/util/compare/JsonObjectComparator';
import { Primitive } from '../../../model/cedar/types/basic-types/Primitive';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { JavascriptType } from '../../../model/cedar/types/wrapped-types/JavascriptType';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { ArtifactSchema } from '../../../model/cedar/types/wrapped-types/ArtifactSchema';
import { JsonTemplateFieldContentDynamic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentDynamic';
import { JsonFieldReaderTextField } from '../../../model/cedar/field/dynamic/textfield/JsonFieldReaderTextField';
import { JsonFieldReaderPageBreak } from '../../../model/cedar/field/static/page-break/JsonFieldReaderPageBreak';
import { JsonFieldReaderSectionBreak } from '../../../model/cedar/field/static/section-break/JsonFieldReaderSectionBreak';
import { JsonFieldReaderImage } from '../../../model/cedar/field/static/image/JsonFieldReaderImage';
import { JsonFieldReaderRichText } from '../../../model/cedar/field/static/rich-text/JsonFieldReaderRichText';
import { JsonFieldReaderYoutube } from '../../../model/cedar/field/static/youtube/JsonFieldReaderYoutube';
import { JsonFieldReaderLink } from '../../../model/cedar/field/dynamic/link/JsonFieldReaderLink';
import { JsonTemplateFieldContentStatic } from '../../../model/cedar/util/serialization/JsonTemplateFieldContentStatic';
import { JsonFieldReaderDuration } from '../../../model/cedar/field/dynamic/duration/JsonFieldReaderDuration';
import { JsonFieldReaderBoolean } from '../../../model/cedar/field/dynamic/boolean/JsonFieldReaderBoolean';
import { JsonFieldReaderTemporal } from '../../../model/cedar/field/dynamic/temporal/JsonFieldReaderTemporal';
import { JsonFieldReaderEmail } from '../../../model/cedar/field/dynamic/email/JsonFieldReaderEmail';
import { JsonFieldReaderNumeric } from '../../../model/cedar/field/dynamic/numeric/JsonFieldReaderNumeric';
import { JsonFieldReaderTextArea } from '../../../model/cedar/field/dynamic/textarea/JsonFieldReaderTextArea';
import { JsonFieldReaderPhoneNumber } from '../../../model/cedar/field/dynamic/phone-number/JsonFieldReaderPhoneNumber';
import { JsonFieldReaderRadio } from '../../../model/cedar/field/dynamic/radio/JsonFieldReaderRadio';
import { JsonTemplateFieldTypeSpecificReader } from './JsonTemplateFieldTypeSpecificReader';
import { UiInputType } from '../../../model/cedar/types/wrapped-types/UiInputType';
import { JsonFieldReaderCheckbox } from '../../../model/cedar/field/dynamic/checkbox/JsonFieldReaderCheckbox';
import { JsonFieldReaderList } from '../../../model/cedar/field/dynamic/list/JsonFieldReaderList';
import { JsonFieldReaderAttributeValue } from '../../../model/cedar/field/dynamic/attribute-value/JsonFieldReaderAttributeValue';
import { CedarFieldType } from '../../../model/cedar/types/cedar-types/CedarFieldType';
import { JsonFieldReaderControlledTerm } from '../../../model/cedar/field/dynamic/controlled-term/JsonFieldReaderControlledTerm';
import { JsonReaderBehavior } from '../../../behavior/JsonReaderBehavior';
import { JsonTemplateFieldReaderResult } from './JsonTemplateFieldReaderResult';
import { UnknownTemplateField } from '../../../model/cedar/field/UnknownTemplateField';
import { JsonAbstractSchemaArtifactReader } from './JsonAbstractSchemaArtifactReader';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { AbstractChildDeploymentInfo } from '../../../model/cedar/deployment/AbstractChildDeploymentInfo';
import { Language } from '../../../model/cedar/types/wrapped-types/Language';
import { JsonFieldReaderExtRor } from '../../../model/cedar/field/dynamic/ext-ror/JsonFieldReaderExtRor';
import { JsonFieldReaderExtOrcid } from '../../../model/cedar/field/dynamic/ext-orcid/JsonFieldReaderExtOrcid';
import { JsonFieldReaderExtPfas } from '../../../model/cedar/field/dynamic/ext-pfas/JsonFieldReaderExtPfas';
import { JsonFieldReaderExtPubmed } from '../../../model/cedar/field/dynamic/ext-pubmed/JsonFieldReaderExtPubmed';
import { JsonFieldReaderExtRrid } from '../../../model/cedar/field/dynamic/ext-rrid/JsonFieldReaderExtRrid';
import { JsonFieldReaderExtNihGrantId } from '../../../model/cedar/field/dynamic/ext-nih-grant-id/JsonFieldReaderExtNihGrantId';
import { JsonFieldReaderExtDoi } from '../../../model/cedar/field/dynamic/ext-doi/JsonFieldReaderExtDoi';
import { ControlledTermFieldImpl } from '../../../model/cedar/field/dynamic/controlled-term/ControlledTermFieldImpl';
import { JsonTermConstraintChecks } from './JsonTermConstraintChecks';
import { NumericFieldImpl } from '../../../model/cedar/field/dynamic/numeric/NumericFieldImpl';
import { FieldRulesValidator } from '../../../model/cedar/field/FieldRulesValidator';
import { NumericDefaultValueValidator } from '../../../model/cedar/field/dynamic/numeric/NumericDefaultValueValidator';
import { ValueConstraintReference } from '../../../model/cedar/value-constraint/ValueConstraintReference';
import { TemporalFieldImpl } from '../../../model/cedar/field/dynamic/temporal/TemporalFieldImpl';
import { TemporalType } from '../../../model/cedar/types/wrapped-types/TemporalType';

const BINDABLE_FIELD_TYPES: ReadonlySet<CedarFieldType> = new Set([
  CedarFieldType.TEXT,
  CedarFieldType.NUMERIC,
  CedarFieldType.CONTROLLED_TERM,
  CedarFieldType.DURATION,
  CedarFieldType.BOOLEAN,
  CedarFieldType.TEMPORAL,
]);

const FORBIDDEN_ALIASES: ReadonlyArray<string> = ['value-domain', 'valueDomain', 'constraintIri'];

export class JsonTemplateFieldReader extends JsonAbstractSchemaArtifactReader {
  protected artifactTypeWord(): SchemaArtifactKind {
    return 'field';
  }

  protected constructor(behavior: JsonReaderBehavior) {
    super(behavior);
  }

  public static getStrict(): JsonTemplateFieldReader {
    return new JsonTemplateFieldReader(JsonReaderBehavior.STRICT);
  }

  public static getFebruary2024(): JsonTemplateFieldReader {
    return new JsonTemplateFieldReader(JsonReaderBehavior.FEBRUARY_2024);
  }

  public static getForBehavior(behavior: JsonReaderBehavior): JsonTemplateFieldReader {
    return new JsonTemplateFieldReader(behavior);
  }

  static readonly dynamicTypeReaderMap: ReadonlyMap<CedarFieldType, JsonTemplateFieldTypeSpecificReader> = ModelCopies.snapshot(
    new Map<CedarFieldType, JsonTemplateFieldTypeSpecificReader>([
      [CedarFieldType.TEXT, new JsonFieldReaderTextField()],
      [CedarFieldType.TEXTAREA, new JsonFieldReaderTextArea()],
      [CedarFieldType.CONTROLLED_TERM, new JsonFieldReaderControlledTerm()],
      [CedarFieldType.LINK, new JsonFieldReaderLink()],
      [CedarFieldType.EXT_ROR, new JsonFieldReaderExtRor()],
      [CedarFieldType.EXT_ORCID, new JsonFieldReaderExtOrcid()],
      [CedarFieldType.EXT_PFAS, new JsonFieldReaderExtPfas()],
      [CedarFieldType.EXT_PUBMED, new JsonFieldReaderExtPubmed()],
      [CedarFieldType.EXT_RRID, new JsonFieldReaderExtRrid()],
      [CedarFieldType.EXT_NIH_GRANT_ID, new JsonFieldReaderExtNihGrantId()],
      [CedarFieldType.EXT_DOI, new JsonFieldReaderExtDoi()],
      [CedarFieldType.DURATION, new JsonFieldReaderDuration()],
      [CedarFieldType.BOOLEAN, new JsonFieldReaderBoolean()],
      [CedarFieldType.TEMPORAL, new JsonFieldReaderTemporal()],
      [CedarFieldType.EMAIL, new JsonFieldReaderEmail()],
      [CedarFieldType.NUMERIC, new JsonFieldReaderNumeric()],
      [CedarFieldType.PHONE_NUMBER, new JsonFieldReaderPhoneNumber()],
      [CedarFieldType.RADIO, new JsonFieldReaderRadio()],
      [CedarFieldType.CHECKBOX, new JsonFieldReaderCheckbox()],
      [CedarFieldType.SINGLE_SELECT_LIST, new JsonFieldReaderList()],
      [CedarFieldType.MULTIPLE_SELECT_LIST, new JsonFieldReaderList()],
      [CedarFieldType.ATTRIBUTE_VALUE, new JsonFieldReaderAttributeValue()],
      [CedarFieldType.STATIC_PAGE_BREAK, new JsonFieldReaderPageBreak()],
      [CedarFieldType.STATIC_SECTION_BREAK, new JsonFieldReaderSectionBreak()],
      [CedarFieldType.STATIC_IMAGE, new JsonFieldReaderImage()],
      [CedarFieldType.STATIC_RICH_TEXT, new JsonFieldReaderRichText()],
      [CedarFieldType.STATIC_YOUTUBE, new JsonFieldReaderYoutube()],
    ]),
  );

  public readFromString(fieldSourceString: string): JsonTemplateFieldReaderResult {
    const fieldObject = JsonSourcePolicy.parse(fieldSourceString);
    return this.readFromObject(fieldObject);
  }

  public readFromObject(fieldSourceObject: JsonNode): JsonTemplateFieldReaderResult {
    JsonArtifactShape.assertMemberShapes(fieldSourceObject, new JsonPath(), 'field');
    // Whether a field repeats, and how often, is what a template or element says of its child, so a
    // field written on its own has neither. The one array a standalone field document may be is the
    // meta-schema's form of an attribute-value field, a list of attribute names by nature, and the
    // bounds that array states are no field's. Any other array is refused, as Java's reader and the
    // validator refuse it. The historical unwrapped attribute-value definition is still accepted.
    if (fieldSourceObject.type === 'array') {
      const items = ReaderUtil.getNode(fieldSourceObject, JsonSchema.items);
      if (ReaderUtil.getString(ReaderUtil.getNode(items, CedarModel.ui), CedarModel.inputType) !== 'attribute-value') {
        throw new Error(
          'A field written on its own does not repeat, so it is an object, not an array; only a template or an element repeats a field, at /type.',
        );
      }
      fieldSourceObject = items;
      JsonArtifactShape.assertMemberShapes(fieldSourceObject, new JsonPath(JsonSchema.items), 'field');
    }
    // Whether a field is required or recommended is likewise what a parent says of its child. The
    // meta-schema requires every field to state requiredValue, so a field on its own states false,
    // as Java's reader requires. The compatibility reader reads past a stored requirement, which
    // fields written before this held, and keeps none.
    const valueConstraints = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    for (const [key, word] of [
      [CedarModel.requiredValue, 'required'],
      [CedarModel.ValueConstraints.recommendedValue, 'recommended'],
    ] as const) {
      if (ReaderUtil.states(valueConstraints, key) && valueConstraints[key] === true && !this.lenient) {
        throw new Error(
          `A field written on its own is not ${word}; only a template or an element requires or recommends a field, at /${CedarModel.valueConstraints}/${key}.`,
        );
      }
    }
    const childInfo: AbstractChildDeploymentInfo = ModelDrafts.create(() => ChildDeploymentInfo.standalone());
    const path: JsonPath = new JsonPath();
    return this.readFromObjectInternal(fieldSourceObject, childInfo, path);
  }

  protected readFromObjectInternal(
    fieldSourceObject: JsonNode,
    childInfo: AbstractChildDeploymentInfo,
    path: JsonPath,
  ): JsonTemplateFieldReaderResult {
    JsonArtifactShape.assertDeclaredKind(fieldSourceObject, path, 'field', this.lenient);
    JsonArtifactShape.assertMemberShapes(fieldSourceObject, path, 'field');
    // A child need not state the JSON Schema it is written in, as in Java.
    JsonArtifactShape.assertJsonSchemaUri(fieldSourceObject, path, path.getLastComponent() === null, this.lenient);
    JsonArtifactShape.assertModelVersion(fieldSourceObject, path, this.lenient);
    for (const alias of FORBIDDEN_ALIASES) {
      if (Object.hasOwn(fieldSourceObject, alias)) {
        throw new Error(`Unsupported alias "${alias}" at ${path.add(alias).toPointer()}.`);
      }
    }
    const rawVc = ReaderUtil.getNodeOrNull(fieldSourceObject, CedarModel.valueConstraints);
    const bound = Object.hasOwn(fieldSourceObject, CedarModel.valueConstraintRef);
    // A field states composed coded rules only as the projection of a bound definition. An inline
    // field keeps the grouped arrays, and an exclusion it cannot state is never dropped silently.
    const composedKey =
      rawVc !== null && typeof rawVc === 'object' && !Array.isArray(rawVc)
        ? [CedarModel.values, CedarModel.exclude].find((key) => Object.hasOwn(rawVc, key))
        : undefined;
    if (composedKey !== undefined && !bound) {
      throw new Error(
        `Composed coded rules ("${composedKey}") are permitted only on a field bound to a value constraint at ${path.add(CedarModel.valueConstraints, composedKey).toPointer()}.`,
      );
    }
    const parsingResult: JsonArtifactParsingResult = new JsonArtifactParsingResult();
    const field: TemplateField = ModelDrafts.create(() =>
      JsonTemplateFieldReader.readFieldSpecificAttributes(fieldSourceObject, childInfo, parsingResult, path),
    );
    if (composedKey !== undefined && !(field instanceof ControlledTermFieldImpl)) {
      throw new Error(
        `Composed coded rules ("${composedKey}") are permitted only on a bound controlled-term field at ${path.add(CedarModel.valueConstraints, composedKey).toPointer()}.`,
      );
    }
    JsonArtifactShape.assertBindingVersion(fieldSourceObject, path, bound, this.lenient);
    if (bound) {
      if (!BINDABLE_FIELD_TYPES.has(field.cedarFieldType)) {
        throw new Error(
          `Field type "${field.cedarFieldType.getValue()}" does not support ${CedarModel.valueConstraintRef} at ${path.add(CedarModel.valueConstraintRef).toPointer()}.`,
        );
      }
      const ref = ValueConstraintReference.fromNode(
        fieldSourceObject[CedarModel.valueConstraintRef],
        path.add(CedarModel.valueConstraintRef).toPointer(),
      );
      mutable(field).valueConstraintRef = ref;
      mutable(field).valueConstraintResolved = true;
      // A bound temporal field carries the projected datatype exactly as the definition spells it.
      if (field instanceof TemporalFieldImpl) {
        const projected: unknown =
          rawVc !== null && typeof rawVc === 'object' && !Array.isArray(rawVc) && Object.hasOwn(rawVc, CedarModel.temporalType)
            ? rawVc[CedarModel.temporalType]
            : undefined;
        if (!TemporalType.values().some((temporalType) => temporalType.getValue() === projected)) {
          throw new Error(
            `A bound temporal field must state its projected ${CedarModel.temporalType} exactly, got ${projected === undefined ? 'none' : JSON.stringify(projected)} at ${path.add(CedarModel.valueConstraints, CedarModel.temporalType).toPointer()}.`,
          );
        }
      }
    }
    // Java's reader refuses an integer datatype that states decimal places, and so does every reader here,
    // the compatibility reader included: the server has never stored such a field since Java refused it.
    if (field instanceof NumericFieldImpl) {
      NumericDefaultValueValidator.assertDecimalPlacesFitDatatype(
        field.valueConstraints,
        path.add(CedarModel.valueConstraints, CedarModel.decimalPlace).toPointer(),
      );
    }
    if (rawVc !== null) {
      JsonTermConstraintChecks.assertTermsAreStandalone(fieldSourceObject, path);
    }
    if (!this.lenient && rawVc !== null) {
      FieldRulesValidator.assertJson(field, rawVc, path);
    }
    if (childInfo instanceof ChildDeploymentInfo && childInfo.isStandalone()) {
      const ui = ReaderUtil.getNode(fieldSourceObject, CedarModel.ui);
      mutable(field).hidden = ReaderUtil.getBoolean(ui, CedarModel.Ui.hidden);
      mutable(field).continuePreviousLine = childInfo.continuePreviousLine;
      // A field written on its own is neither required nor recommended.
      mutable(field).requiredValue = false;
      mutable(field).recommendedValue = false;
    }
    ReaderUtil.getArtifactIdentifier(fieldSourceObject, JsonSchema.atId, this.lenient);
    this.readFieldInstanceTypeSpecification(field, fieldSourceObject);
    if (!this.lenient) this.assertTitleNameAndDescription(fieldSourceObject, path);
    this.readNonReportableAttributes(field, fieldSourceObject);
    applySchemaReaderDefaults(field, fieldSourceObject, path, 'json');
    this.readReportableAttributes(field, fieldSourceObject, parsingResult, path);
    this.readAnnotations(field, fieldSourceObject, path);
    return new JsonTemplateFieldReaderResult(field, parsingResult, fieldSourceObject);
  }

  private readFieldInstanceTypeSpecification(field: TemplateField, fieldSourceObject: JsonNode): void {
    const properties: JsonNode = ReaderUtil.getNode(fieldSourceObject, JsonSchema.properties);
    if (properties === null) return;
    const atType: JsonNode = ReaderUtil.getNode(properties, JsonSchema.atType);
    if (atType === null) return;
    const oneOf: Array<JsonNode> = ReaderUtil.getNodeList(atType, JsonSchema.oneOf);
    if (oneOf === null || oneOf.length === 0) return;
    const singleHasEnum = ReaderUtil.states(oneOf[0], JsonSchema.enum);
    const arrayItems = oneOf.length > 1 ? ReaderUtil.getNode(oneOf[1], JsonSchema.items) : null;
    const arrayHasEnum = arrayItems !== null && ReaderUtil.states(arrayItems, JsonSchema.enum);
    if (!singleHasEnum && !arrayHasEnum) return;
    const rawSingle = singleHasEnum ? oneOf[0][JsonSchema.enum] : undefined;
    if (!Array.isArray(rawSingle) || rawSingle.length === 0) {
      throw new Error('Instance types must be a nonempty array of IRIs');
    }
    const types = rawSingle.map((entry: unknown) => {
      if (typeof entry !== 'string') throw new Error('Instance type must be an IRI string');
      ReaderUtil.assertStandaloneIri(entry, JsonSchema.enum);
      return entry;
    });
    if (arrayHasEnum && JSON.stringify(rawSingle) !== JSON.stringify(arrayItems![JsonSchema.enum])) {
      throw new Error('Both forms of @type must allow the same types');
    }
    mutable(field).instanceTypeSpecifications = types;
  }

  protected readNonReportableAttributes(field: TemplateField, fieldSourceObject: JsonNode) {
    super.readNonReportableAttributes(field, fieldSourceObject);
    // Read field-specific nodes
    mutable(field).skos_prefLabel = ReaderUtil.getText(fieldSourceObject, CedarModel.skosPrefLabel);
    mutable(field).skos_altLabel = ReaderUtil.getFilteredTextList(fieldSourceObject, CedarModel.skosAltLabel);
  }

  protected readReportableAttributes(
    field: TemplateField,
    fieldSourceObject: JsonNode,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ) {
    // Read and validate, but do not store top level @type

    // Read and validate, but do not store top level @context
    const topContextNode: JsonNode = ReaderUtil.getNode(fieldSourceObject, JsonSchema.atContext);
    const isStatic = field.cedarArtifactType == CedarArtifactType.STATIC_TEMPLATE_FIELD;
    // The meta-schema lets a static field leave out its whole @context.
    if (!isStatic || ReaderUtil.states(fieldSourceObject, JsonSchema.atContext)) {
      JsonObjectComparator.compareBothWays(
        parsingResult,
        (isStatic ? JsonTemplateFieldContentStatic : JsonTemplateFieldContentDynamic).contextFor(topContextNode),
        topContextNode,
        path.add(JsonSchema.atContext),
        this.behavior,
        [JsonSchema.atLanguage, ...JsonArtifactShape.annotationNesting(topContextNode, path)],
      );
    }

    // Read and validate, but do not store top level type
    // Attribute value requires string, the others object
    if (field.cedarFieldType === CedarFieldType.ATTRIBUTE_VALUE) {
      JsonObjectComparator.comparePrimitive(
        parsingResult,
        JavascriptType.STRING.getValue(),
        ReaderUtil.getString(fieldSourceObject, CedarModel.type),
        path.add(CedarModel.type),
      );
    } else {
      JsonObjectComparator.comparePrimitive(
        parsingResult,
        JavascriptType.OBJECT.getValue(),
        ReaderUtil.getString(fieldSourceObject, CedarModel.type),
        path.add(CedarModel.type),
      );
    }

    // Read and validate, but do not store top level additionalProperties. The value is compared as
    // stated, an object included, so it is not read as a boolean.
    const additionalProperties = Object.hasOwn(fieldSourceObject, TemplateProperty.additionalProperties)
      ? (fieldSourceObject[TemplateProperty.additionalProperties] as Primitive)
      : false;
    JsonObjectComparator.comparePrimitive(parsingResult, false, additionalProperties, path.add(TemplateProperty.additionalProperties));

    // Read and validate, but do not store top level $schema
    JsonObjectComparator.comparePrimitive(
      parsingResult,
      ArtifactSchema.CURRENT.getValue(),
      ReaderUtil.getString(fieldSourceObject, CedarModel.schema),
      path.add(CedarModel.schema),
    );
    mutable(field).language = Language.forValue(ReaderUtil.getSchemaLanguage(topContextNode, path));
  }

  protected static readFieldSpecificAttributes(
    fieldSourceObject: JsonNode,
    childInfo: AbstractChildDeploymentInfo,
    parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): TemplateField {
    // A type given as a list of one is that type, as in Java.
    const artifactType: CedarArtifactType = JsonArtifactShape.declaredTypeOrNull(fieldSourceObject, path);
    const uiNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.ui);
    const rawUiInputType = ReaderUtil.getString(uiNode, CedarModel.inputType);
    const uiInputType: UiInputType = UiInputType.forValue(rawUiInputType);
    const fieldType: CedarFieldType = this.getCedarFieldType(fieldSourceObject, uiInputType);
    if (fieldType === CedarFieldType.NULL) {
      throw new Error(`Unknown uiInputType type: "${rawUiInputType}"`);
    } else {
      if (artifactType == CedarArtifactType.TEMPLATE_FIELD || artifactType == CedarArtifactType.STATIC_TEMPLATE_FIELD) {
        if (uiInputType != null) {
          const reader: JsonTemplateFieldTypeSpecificReader | undefined = this.dynamicTypeReaderMap.get(fieldType);
          if (!reader) {
            throw new Error(`
          No reader defined for dynamic input type "${fieldType.getValue()}"`);
          }
          // Java judges a field's term constraints whatever its kind. The controlled-term reader reads them
          // and holds them to Java's rules itself. Every other kind is held to those rules here and keeps nothing.
          if (fieldType !== CedarFieldType.CONTROLLED_TERM) {
            JsonTermConstraintChecks.assertReadable(fieldSourceObject, path);
          }
          return reader.read(fieldSourceObject, childInfo, parsingResult, path);
        }
      }
    }
    return ModelDrafts.create(() => UnknownTemplateField.build());
  }

  private static fieldHasValueConstraint(fieldSourceObject: JsonNode) {
    const vcNode: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    const ontologies: Array<JsonNode> = ReaderUtil.getNodeList(vcNode, CedarModel.ontologies);
    if (ontologies.length > 0) {
      return true;
    }
    const branches: Array<JsonNode> = ReaderUtil.getNodeList(vcNode, CedarModel.branches);
    if (branches.length > 0) {
      return true;
    }
    const classes: Array<JsonNode> = ReaderUtil.getNodeList(vcNode, CedarModel.classes);
    return classes.length > 0;
  }

  private static getCedarFieldType(fieldSourceObject: JsonNode, uiInputType: UiInputType): CedarFieldType {
    let fieldType: CedarFieldType = CedarFieldType.forUiInputType(uiInputType);
    // The map used in the method will guarantee that TEXT is always returned, but we double-check anyway
    if (fieldType === CedarFieldType.TEXT || fieldType === CedarFieldType.CONTROLLED_TERM) {
      const properties = ReaderUtil.getNode(fieldSourceObject, JsonSchema.properties);
      // An unconstrained IRI-valued textfield is still a controlled-term field.
      // Its instance schema distinguishes it from literal text before a vocabulary is chosen.
      const iriValued = ReaderUtil.states(properties, JsonSchema.atId) && !ReaderUtil.states(properties, JsonSchema.atValue);
      if (iriValued || this.fieldHasValueConstraint(fieldSourceObject)) {
        fieldType = CedarFieldType.CONTROLLED_TERM;
      } else {
        fieldType = CedarFieldType.TEXT;
      }
    }
    return fieldType;
  }
}
