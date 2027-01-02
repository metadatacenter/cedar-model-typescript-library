import { positioned } from './YamlRefusals';
import { ModelCopies, mutable, ModelDrafts } from '../../../model/cedar/ModelCopies';
import { YamlSourcePolicy } from './YamlSourcePolicy';
import { YamlKeyTracking } from './YamlKeyTracking';
import { applySchemaReaderDefaults } from '../SchemaReaderDefaults';
import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { TemplateField } from '../../../model/cedar/field/TemplateField';
import { ReaderUtil } from '../ReaderUtil';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { YamlFieldReaderEmail } from '../../../model/cedar/field/dynamic/email/YamlFieldReaderEmail';
import { YamlTemplateFieldReaderResult } from './YamlTemplateFieldReaderResult';
import { ChildDeploymentInfo } from '../../../model/cedar/deployment/ChildDeploymentInfo';
import { YamlAbstractArtifactReader } from './YamlAbstractArtifactReader';
import { YamlTemplateFieldTypeSpecificReader } from './YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../model/cedar/constants/YamlKeys';
import { YamlArtifactType } from '../../../model/cedar/types/wrapped-types/YamlArtifactType';
import { YamlFieldReaderTextField } from '../../../model/cedar/field/dynamic/textfield/YamlFieldReaderTextField';
import { YamlFieldReaderTextArea } from '../../../model/cedar/field/dynamic/textarea/YamlFieldReaderTextArea';
import { YamlFieldReaderDuration } from '../../../model/cedar/field/dynamic/duration/YamlFieldReaderDuration';
import { YamlFieldReaderBoolean } from '../../../model/cedar/field/dynamic/boolean/YamlFieldReaderBoolean';
import { YamlFieldReaderTemporal } from '../../../model/cedar/field/dynamic/temporal/YamlFieldReaderTemporal';
import { YamlFieldReaderNumeric } from '../../../model/cedar/field/dynamic/numeric/YamlFieldReaderNumeric';
import { YamlFieldReaderAttributeValue } from '../../../model/cedar/field/dynamic/attribute-value/YamlFieldReaderAttributeValue';
import { YamlFieldReaderPageBreak } from '../../../model/cedar/field/static/page-break/YamlFieldReaderPageBreak';
import { YamlFieldReaderLink } from '../../../model/cedar/field/dynamic/link/YamlFieldReaderLink';
import { YamlFieldReaderSectionBreak } from '../../../model/cedar/field/static/section-break/YamlFieldReaderSectionBreak';
import { YamlFieldReaderImage } from '../../../model/cedar/field/static/image/YamlFieldReaderImage';
import { YamlFieldReaderRichText } from '../../../model/cedar/field/static/rich-text/YamlFieldReaderRichText';
import { YamlFieldReaderYoutube } from '../../../model/cedar/field/static/youtube/YamlFieldReaderYoutube';
import { YamlFieldReaderPhoneNumber } from '../../../model/cedar/field/dynamic/phone-number/YamlFieldReaderPhoneNumber';
import { YamlFieldReaderCheckbox } from '../../../model/cedar/field/dynamic/checkbox/YamlFieldReaderCheckbox';
import { YamlFieldReaderSingleSelectList } from '../../../model/cedar/field/dynamic/list-single-choice/YamlFieldReaderSingleSelectList';
import { YamlFieldReaderMultiSelectList } from '../../../model/cedar/field/dynamic/list-multiple-choice/YamlFieldReaderMultiSelectList';
import { YamlFieldReaderRadio } from '../../../model/cedar/field/dynamic/radio/YamlFieldReaderRadio';
import { YamlFieldReaderControlledTerm } from '../../../model/cedar/field/dynamic/controlled-term/YamlFieldReaderControlledTerm';
import { YamlArtifactParsingResult } from '../../../model/cedar/util/compare/YamlArtifactParsingResult';
import { YamlFieldReaderExtRor } from '../../../model/cedar/field/dynamic/ext-ror/YamlFieldReaderExtRor';
import { YamlFieldReaderExtOrcid } from '../../../model/cedar/field/dynamic/ext-orcid/YamlFieldReaderExtOrcid';
import { YamlFieldReaderExtPfas } from '../../../model/cedar/field/dynamic/ext-pfas/YamlFieldReaderExtPfas';
import { YamlFieldReaderExtPubmed } from '../../../model/cedar/field/dynamic/ext-pubmed/YamlFieldReaderExtPubmed';
import { YamlFieldReaderExtRrid } from '../../../model/cedar/field/dynamic/ext-rrid/YamlFieldReaderExtRrid';
import { YamlFieldReaderExtNihGrantId } from '../../../model/cedar/field/dynamic/ext-nih-grant-id/YamlFieldReaderExtNihGrantId';
import { YamlFieldReaderExtDoi } from '../../../model/cedar/field/dynamic/ext-doi/YamlFieldReaderExtDoi';
import { ControlledTermFieldImpl } from '../../../model/cedar/field/dynamic/controlled-term/ControlledTermFieldImpl';
import { TextFieldImpl } from '../../../model/cedar/field/dynamic/textfield/TextFieldImpl';
import { NumericFieldImpl } from '../../../model/cedar/field/dynamic/numeric/NumericFieldImpl';
import { FieldRulesValidator } from '../../../model/cedar/field/FieldRulesValidator';
import { NumericDefaultValueValidator } from '../../../model/cedar/field/dynamic/numeric/NumericDefaultValueValidator';
import { ValueConstraintReference } from '../../../model/cedar/value-constraint/ValueConstraintReference';
import { SchemaVersion } from '../../../model/cedar/types/wrapped-types/SchemaVersion';

const BINDABLE_YAML_FIELD_TYPES: ReadonlySet<YamlArtifactType> = new Set([
  YamlArtifactType.TEXTFIELD,
  YamlArtifactType.NUMERIC,
  YamlArtifactType.CONTROLLED_TERM,
  YamlArtifactType.DURATION,
  YamlArtifactType.BOOLEAN,
  YamlArtifactType.TEMPORAL,
]);

// Legacy temporal references retain their precision and zone. Resolution checks ownership.
const FORBIDDEN_INLINE_KEYS_WHEN_BOUND: ReadonlyMap<YamlArtifactType, ReadonlyArray<string>> = new Map([
  [
    YamlArtifactType.DURATION,
    [YamlKeys.datatype, YamlKeys.minValue, YamlKeys.maxValue, YamlKeys.coarsestGranularity, YamlKeys.finestGranularity],
  ],
  [YamlArtifactType.BOOLEAN, [YamlKeys.datatype]],
  [YamlArtifactType.TEMPORAL, [YamlKeys.datatype]],
  [YamlArtifactType.TEXTFIELD, [YamlKeys.datatype, YamlKeys.minLength, YamlKeys.maxLength, YamlKeys.regex]],
  [YamlArtifactType.NUMERIC, [YamlKeys.datatype, YamlKeys.unit, YamlKeys.minValue, YamlKeys.maxValue, YamlKeys.decimalPlaces]],
  [YamlArtifactType.CONTROLLED_TERM, [YamlKeys.datatype, YamlKeys.values, YamlKeys.exclude, YamlKeys.actions]],
]);

export class YamlTemplateFieldReader extends YamlAbstractArtifactReader {
  protected knownArtifactType: CedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

  private constructor(isCompact: boolean) {
    super(isCompact);
  }

  public static getStrict(): YamlTemplateFieldReader {
    return new YamlTemplateFieldReader(false);
  }

  /**
   * A reader for the compact form, which omits the model version and the rest of what the system
   * records about an artifact. Asking for it is the only way to read that form.
   */
  public static getStrictForCompact(): YamlTemplateFieldReader {
    return new YamlTemplateFieldReader(true);
  }

  /** The reader of the compact form where `isCompact`, and of the full form otherwise. */
  public static getForForm(isCompact: boolean): YamlTemplateFieldReader {
    return new YamlTemplateFieldReader(isCompact);
  }

  static readonly readerMap: ReadonlyMap<YamlArtifactType, YamlTemplateFieldTypeSpecificReader> = ModelCopies.snapshot(
    new Map<YamlArtifactType, YamlTemplateFieldTypeSpecificReader>([
      [YamlArtifactType.TEXTFIELD, new YamlFieldReaderTextField()],
      [YamlArtifactType.TEXTAREA, new YamlFieldReaderTextArea()],
      [YamlArtifactType.CONTROLLED_TERM, new YamlFieldReaderControlledTerm()],
      [YamlArtifactType.LINK, new YamlFieldReaderLink()],
      [YamlArtifactType.EXT_ROR, new YamlFieldReaderExtRor()],
      [YamlArtifactType.EXT_ORCID, new YamlFieldReaderExtOrcid()],
      [YamlArtifactType.EXT_PFAS, new YamlFieldReaderExtPfas()],
      [YamlArtifactType.EXT_PUBMED, new YamlFieldReaderExtPubmed()],
      [YamlArtifactType.EXT_RRID, new YamlFieldReaderExtRrid()],
      [YamlArtifactType.EXT_NIH_GRANT_ID, new YamlFieldReaderExtNihGrantId()],
      [YamlArtifactType.EXT_DOI, new YamlFieldReaderExtDoi()],
      [YamlArtifactType.DURATION, new YamlFieldReaderDuration()],
      [YamlArtifactType.BOOLEAN, new YamlFieldReaderBoolean()],
      [YamlArtifactType.TEMPORAL, new YamlFieldReaderTemporal()],
      [YamlArtifactType.EMAIL, new YamlFieldReaderEmail()],
      [YamlArtifactType.NUMERIC, new YamlFieldReaderNumeric()],
      [YamlArtifactType.PHONE_NUMBER, new YamlFieldReaderPhoneNumber()],
      [YamlArtifactType.RADIO, new YamlFieldReaderRadio()],
      [YamlArtifactType.CHECKBOX, new YamlFieldReaderCheckbox()],
      [YamlArtifactType.SINGLE_SELECT_LIST, new YamlFieldReaderSingleSelectList()],
      [YamlArtifactType.MULTI_SELECT_LIST, new YamlFieldReaderMultiSelectList()],
      [YamlArtifactType.ATTRIBUTE_VALUE, new YamlFieldReaderAttributeValue()],
      [YamlArtifactType.PAGE_BREAK, new YamlFieldReaderPageBreak()],
      [YamlArtifactType.SECTION_BREAK, new YamlFieldReaderSectionBreak()],
      [YamlArtifactType.IMAGE, new YamlFieldReaderImage()],
      [YamlArtifactType.RICH_TEXT, new YamlFieldReaderRichText()],
      [YamlArtifactType.YOUTUBE, new YamlFieldReaderYoutube()],
    ]),
  );

  public readFromString(fieldSourceString: string): YamlTemplateFieldReaderResult {
    const fieldObject = YamlSourcePolicy.parse(fieldSourceString);
    return this.readFromObject(fieldObject, ChildDeploymentInfo.empty(), new JsonPath());
  }

  public readFromObject(sourceObject: JsonNode, childInfo: ChildDeploymentInfo, path: JsonPath): YamlTemplateFieldReaderResult {
    return YamlKeyTracking.read(sourceObject, path.toPointer(), (fieldSourceObject) => {
      // A child is part of a document whose walk has already reached it.
      if (path.getLastComponent() === null) {
        YamlTemplateFieldReader.refuseNullAndEmptySchemaValues(fieldSourceObject, path);
      }
      const parsingResult: YamlArtifactParsingResult = new YamlArtifactParsingResult();
      const field: TemplateField = ModelDrafts.create(() =>
        YamlTemplateFieldReader.readFieldSpecificAttributes(fieldSourceObject, childInfo, parsingResult, path),
      );
      // As in Java, probe optional extensions first and record the key only when reading its value.
      if (YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.constraint)) {
        const yamlType = YamlArtifactType.forValue(ReaderUtil.getString(fieldSourceObject, YamlKeys.type));
        if (!BINDABLE_YAML_FIELD_TYPES.has(yamlType)) {
          throw new Error(
            `Field type "${yamlType.getValue()}" does not support "${YamlKeys.constraint}" at ${path.add(YamlKeys.constraint).toPointer()}.`,
          );
        }
        const forbiddenKeys = FORBIDDEN_INLINE_KEYS_WHEN_BOUND.get(yamlType) ?? [];
        for (const forbidden of forbiddenKeys) {
          if (Object.hasOwn(fieldSourceObject, forbidden)) {
            throw new Error(
              `Cannot combine inline rule "${forbidden}" with "${YamlKeys.constraint}" at ${path.add(forbidden).toPointer()}.`,
            );
          }
        }
        const ref = ValueConstraintReference.fromNode(fieldSourceObject[YamlKeys.constraint], path.add(YamlKeys.constraint).toPointer());
        mutable(field).valueConstraintRef = ref;
        mutable(field).valueConstraintResolved = false;
      }
      // Java's reader refuses an integer datatype that states decimal places.
      if (field instanceof NumericFieldImpl && !field.isUnresolvedValueConstraint()) {
        NumericDefaultValueValidator.assertDecimalPlacesFitDatatype(field.valueConstraints, path.add(YamlKeys.decimalPlaces).toPointer());
      }
      if (!field.hasValueConstraintRef()) {
        FieldRulesValidator.assertYaml(field, fieldSourceObject, path);
      }
      this.assertSchemaMetadata(fieldSourceObject, path);
      this.assertBindingVersion(fieldSourceObject, path, field.hasValueConstraintRef());
      // A child's `id` may be a temporary one the server replaces on a write.
      if (path.getLastComponent() === null) {
        YamlTemplateFieldReader.refuseEmptyUri(fieldSourceObject, YamlKeys.id);
        ReaderUtil.getIdentifier(fieldSourceObject, YamlKeys.id);
      }
      this.readNonReportableAttributes(field, fieldSourceObject, path);
      if (field.hasValueConstraintRef() && field.schema_schemaVersion === SchemaVersion.NULL) {
        mutable(field).schema_schemaVersion = SchemaVersion.EXTENDED;
      }
      applySchemaReaderDefaults(field, fieldSourceObject, path, 'yaml');
      this.readAnnotations(field, fieldSourceObject, parsingResult, path);
      return new YamlTemplateFieldReaderResult(field, parsingResult, sourceObject);
    });
  }

  protected readNonReportableAttributes(field: TemplateField, fieldSourceObject: JsonNode, path: JsonPath) {
    super.readNonReportableAttributes(field, fieldSourceObject, path);
    const isDocumentRoot = path.getLastComponent() === null;
    mutable(field).skos_prefLabel = ReaderUtil.getString(fieldSourceObject, YamlKeys.prefLabel);
    mutable(field).skos_altLabel = YamlTemplateFieldReader.readAltLabels(fieldSourceObject, path);
    // A standalone field carries its own presentation settings at top level; a nested child carries
    // them exclusively inside `configuration`, matching Java's reader. Each setting is read only for
    // field types that support it.
    const uiSource: JsonNode = isDocumentRoot ? fieldSourceObject : ReaderUtil.getNode(fieldSourceObject, YamlKeys.configuration);
    const uiPath = isDocumentRoot ? path : path.add(YamlKeys.configuration);
    const stated = <T>(read: () => T): T => positioned(uiPath.toPointer(), read);
    if (field instanceof ControlledTermFieldImpl || field instanceof TextFieldImpl) {
      mutable(field).valueRecommendationEnabled = stated(() => ReaderUtil.getBoolean(uiSource, YamlKeys.valueRecommendation));
    }
    mutable(field).hidden = stated(() => ReaderUtil.getBoolean(uiSource, YamlKeys.hidden));
    if (!field.cedarFieldType.isStaticField) {
      mutable(field).continuePreviousLine = stated(() => ReaderUtil.getBoolean(uiSource, YamlKeys.continuePreviousLine));
    }
    if (!isDocumentRoot && field.cedarFieldType.recordsRequirement) {
      mutable(field).requiredValue = stated(() => ReaderUtil.getBoolean(uiSource, YamlKeys.required));
      mutable(field).recommendedValue = stated(() => ReaderUtil.getBoolean(uiSource, YamlKeys.recommended));
    }
  }

  private static readFieldSpecificAttributes(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): TemplateField {
    const yamlArtifactType: YamlArtifactType = YamlArtifactType.forValue(ReaderUtil.getString(fieldSourceObject, YamlKeys.type));
    if (yamlArtifactType.isField()) {
      const reader: YamlTemplateFieldTypeSpecificReader | undefined = this.readerMap.get(yamlArtifactType);
      if (!reader) {
        throw new Error(`Unknown field type "${yamlArtifactType.getValue()}" at ${path.add(YamlKeys.type).toPointer()}.`);
      }
      const templateField: TemplateField = reader.read(fieldSourceObject, childInfo, parsingResult, path);
      let cedarArtifactType: CedarArtifactType = CedarArtifactType.NULL;
      if (yamlArtifactType.isStaticField()) {
        cedarArtifactType = CedarArtifactType.STATIC_TEMPLATE_FIELD;
      } else if (yamlArtifactType.isDynamicField()) {
        cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
      }
      mutable(templateField).cedarArtifactType = cedarArtifactType;
      return templateField;
    }

    // A type this library does not know is not a field it can carry. Returning a typeless field
    // instead reported success and left the artifact holding something no writer can write, so the
    // failure surfaced later and somewhere else. The Java library refuses the same input here.
    throw new Error(
      `Unknown field type "${ReaderUtil.getString(fieldSourceObject, YamlKeys.type)}" at ${path.add(YamlKeys.type).toPointer()}.`,
    );
  }
}
