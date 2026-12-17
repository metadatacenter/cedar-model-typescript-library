import { immutableValue } from '../../ModelCopies';
import { UiInputType } from '../wrapped-types/UiInputType';
import { YamlArtifactType } from '../wrapped-types/YamlArtifactType';

export const CedarFieldTypeValues = {
  TEXTFIELD: 'DYNAMIC-textfield',
  TEXTAREA: 'DYNAMIC-textarea',
  CONTROLLED_TERM: 'DYNAMIC-controlled-term',
  LINK: 'DYNAMIC-link',
  EXT_ROR: 'DYNAMIC-ext-ror',
  EXT_ORCID: 'DYNAMIC-ext-orcid',
  EXT_PFAS: 'DYNAMIC-ext-pfas',
  EXT_PUBMED: 'DYNAMIC-ext-pubmed',
  EXT_RRID: 'DYNAMIC-ext-rrid',
  EXT_NIH_GRANT_ID: 'DYNAMIC-ext-nih-grant-id',
  EXT_DOI: 'DYNAMIC-ext-doi',
  DURATION: 'DYNAMIC-duration',
  BOOLEAN: 'DYNAMIC-boolean',
  TEMPORAL: 'DYNAMIC-temporal',
  EMAIL: 'DYNAMIC-email',
  NUMERIC: 'DYNAMIC-numeric',
  PHONE_NUMBER: 'DYNAMIC-phone-number',
  RADIO: 'DYNAMIC-radio',
  CHECKBOX: 'DYNAMIC-checkbox',
  SINGLE_SELECT_LIST: 'DYNAMIC-single-select-list',
  MULTIPLE_SELECT_LIST: 'DYNAMIC-multiple-select-list',
  ATTRIBUTE_VALUE: 'DYNAMIC-attribute-value',

  STATIC_PAGE_BREAK: 'STATIC-page-break',
  STATIC_SECTION_BREAK: 'STATIC-section-break',
  STATIC_IMAGE: 'STATIC-image',
  STATIC_RICH_TEXT: 'STATIC-rich_text',
  STATIC_YOUTUBE: 'STATIC-youtube',
} as const;

export type CedarFieldTypeValue = (typeof CedarFieldTypeValues)[keyof typeof CedarFieldTypeValues] | null;

export class CedarFieldType {
  private readonly value: CedarFieldTypeValue | null;
  private readonly _uiInputType: UiInputType;
  private readonly _yamlType: YamlArtifactType;
  private readonly staticField;

  private constructor(value: CedarFieldTypeValue, uiInputType: UiInputType, yamlType: YamlArtifactType, staticField: boolean) {
    this.value = value;
    this._uiInputType = uiInputType;
    this._yamlType = yamlType;
    this.staticField = staticField;

    immutableValue(this);
  }

  public getValue(): CedarFieldTypeValue {
    return this.value;
  }

  public getUiInputType(): UiInputType {
    return this._uiInputType;
  }

  public getYamlType(): YamlArtifactType {
    return this._yamlType;
  }

  get isStaticField() {
    return this.staticField;
  }

  /**
   * Whether the type records a requirement.
   *
   * CEDAR keeps a requirement in the field's own `_valueConstraints`, and two
   * kinds of field have none. A static field shows something rather than
   * collecting it. An attribute-value field describes fields whose names a
   * form-filler supplies, so the template has no property to constrain and
   * carries `additionalProperties` in place of one.
   *
   * Asked by the YAML writer and reader, because YAML keeps a requirement on the
   * child rather than in the field, so it has a slot for one where JSON has none.
   * Recording it there would say a field was required in one serialization and
   * not in the other, and the JSON is what the artifact server stores — so a form
   * built from the stored template would not enforce what the YAML claimed.
   */
  get recordsRequirement(): boolean {
    return !this.staticField && this.value !== CedarFieldTypeValues.ATTRIBUTE_VALUE;
  }

  public static values(): CedarFieldType[] {
    return [
      CedarFieldType.TEXT,
      CedarFieldType.TEXTAREA,
      CedarFieldType.CONTROLLED_TERM,
      CedarFieldType.LINK,
      CedarFieldType.EXT_ROR,
      CedarFieldType.EXT_ORCID,
      CedarFieldType.EXT_PFAS,
      CedarFieldType.EXT_PUBMED,
      CedarFieldType.EXT_RRID,
      CedarFieldType.EXT_NIH_GRANT_ID,
      CedarFieldType.EXT_DOI,
      CedarFieldType.DURATION,
      CedarFieldType.BOOLEAN,
      CedarFieldType.TEMPORAL,
      CedarFieldType.EMAIL,
      CedarFieldType.NUMERIC,
      CedarFieldType.PHONE_NUMBER,
      CedarFieldType.RADIO,
      CedarFieldType.CHECKBOX,
      CedarFieldType.SINGLE_SELECT_LIST,
      CedarFieldType.MULTIPLE_SELECT_LIST,
      CedarFieldType.ATTRIBUTE_VALUE,
      CedarFieldType.STATIC_PAGE_BREAK,
      CedarFieldType.STATIC_SECTION_BREAK,
      CedarFieldType.STATIC_IMAGE,
      CedarFieldType.STATIC_RICH_TEXT,
      CedarFieldType.STATIC_YOUTUBE,
    ];
  }

  public static TEXT = new CedarFieldType(CedarFieldTypeValues.TEXTFIELD, UiInputType.TEXTFIELD, YamlArtifactType.TEXTFIELD, false);
  public static TEXTAREA = new CedarFieldType(CedarFieldTypeValues.TEXTAREA, UiInputType.TEXTAREA, YamlArtifactType.TEXTAREA, false);
  public static CONTROLLED_TERM = new CedarFieldType(
    CedarFieldTypeValues.CONTROLLED_TERM,
    UiInputType.TEXTFIELD,
    YamlArtifactType.CONTROLLED_TERM,
    false,
  );
  public static LINK = new CedarFieldType(CedarFieldTypeValues.LINK, UiInputType.LINK, YamlArtifactType.LINK, false);
  public static EXT_ROR = new CedarFieldType(CedarFieldTypeValues.EXT_ROR, UiInputType.EXT_ROR, YamlArtifactType.EXT_ROR, false);
  public static EXT_ORCID = new CedarFieldType(CedarFieldTypeValues.EXT_ORCID, UiInputType.EXT_ORCID, YamlArtifactType.EXT_ORCID, false);
  public static EXT_PFAS = new CedarFieldType(CedarFieldTypeValues.EXT_PFAS, UiInputType.EXT_PFAS, YamlArtifactType.EXT_PFAS, false);
  public static EXT_PUBMED = new CedarFieldType(
    CedarFieldTypeValues.EXT_PUBMED,
    UiInputType.EXT_PUBMED,
    YamlArtifactType.EXT_PUBMED,
    false,
  );
  public static EXT_RRID = new CedarFieldType(CedarFieldTypeValues.EXT_RRID, UiInputType.EXT_RRID, YamlArtifactType.EXT_RRID, false);
  public static EXT_NIH_GRANT_ID = new CedarFieldType(
    CedarFieldTypeValues.EXT_NIH_GRANT_ID,
    UiInputType.EXT_NIH_GRANT_ID,
    YamlArtifactType.EXT_NIH_GRANT_ID,
    false,
  );
  public static EXT_DOI = new CedarFieldType(CedarFieldTypeValues.EXT_DOI, UiInputType.EXT_DOI, YamlArtifactType.EXT_DOI, false);
  public static DURATION = new CedarFieldType(CedarFieldTypeValues.DURATION, UiInputType.DURATION, YamlArtifactType.DURATION, false);
  public static BOOLEAN = new CedarFieldType(CedarFieldTypeValues.BOOLEAN, UiInputType.BOOLEAN, YamlArtifactType.BOOLEAN, false);
  public static TEMPORAL = new CedarFieldType(CedarFieldTypeValues.TEMPORAL, UiInputType.TEMPORAL, YamlArtifactType.TEMPORAL, false);
  public static EMAIL = new CedarFieldType(CedarFieldTypeValues.EMAIL, UiInputType.EMAIL, YamlArtifactType.EMAIL, false);
  public static NUMERIC = new CedarFieldType(CedarFieldTypeValues.NUMERIC, UiInputType.NUMERIC, YamlArtifactType.NUMERIC, false);
  public static PHONE_NUMBER = new CedarFieldType(
    CedarFieldTypeValues.PHONE_NUMBER,
    UiInputType.PHONE_NUMBER,
    YamlArtifactType.PHONE_NUMBER,
    false,
  );
  public static RADIO = new CedarFieldType(CedarFieldTypeValues.RADIO, UiInputType.RADIO, YamlArtifactType.RADIO, false);
  public static CHECKBOX = new CedarFieldType(CedarFieldTypeValues.CHECKBOX, UiInputType.CHECKBOX, YamlArtifactType.CHECKBOX, false);
  public static SINGLE_SELECT_LIST = new CedarFieldType(
    CedarFieldTypeValues.SINGLE_SELECT_LIST,
    UiInputType.LIST,
    YamlArtifactType.SINGLE_SELECT_LIST,
    false,
  );
  public static MULTIPLE_SELECT_LIST = new CedarFieldType(
    CedarFieldTypeValues.MULTIPLE_SELECT_LIST,
    UiInputType.LIST,
    YamlArtifactType.MULTI_SELECT_LIST,
    false,
  );
  public static ATTRIBUTE_VALUE = new CedarFieldType(
    CedarFieldTypeValues.ATTRIBUTE_VALUE,
    UiInputType.ATTRIBUTE_VALUE,
    YamlArtifactType.ATTRIBUTE_VALUE,
    false,
  );

  public static STATIC_PAGE_BREAK = new CedarFieldType(
    CedarFieldTypeValues.STATIC_PAGE_BREAK,
    UiInputType.PAGE_BREAK,
    YamlArtifactType.PAGE_BREAK,
    true,
  );
  public static STATIC_SECTION_BREAK = new CedarFieldType(
    CedarFieldTypeValues.STATIC_SECTION_BREAK,
    UiInputType.SECTION_BREAK,
    YamlArtifactType.SECTION_BREAK,
    true,
  );
  public static STATIC_IMAGE = new CedarFieldType(CedarFieldTypeValues.STATIC_IMAGE, UiInputType.IMAGE, YamlArtifactType.IMAGE, true);
  public static STATIC_RICH_TEXT = new CedarFieldType(
    CedarFieldTypeValues.STATIC_RICH_TEXT,
    UiInputType.RICH_TEXT,
    YamlArtifactType.RICH_TEXT,
    true,
  );
  public static STATIC_YOUTUBE = new CedarFieldType(
    CedarFieldTypeValues.STATIC_YOUTUBE,
    UiInputType.YOUTUBE,
    YamlArtifactType.YOUTUBE,
    true,
  );

  public static NULL = new CedarFieldType(null, UiInputType.NULL, YamlArtifactType.NULL, true);

  static forUiInputType(uiInputType: UiInputType): CedarFieldType {
    for (const fieldType of CedarFieldType.values()) {
      if (fieldType.getUiInputType() === uiInputType) {
        return fieldType;
      }
    }
    return this.NULL;
  }

  static forYamlArtifactType(yamlArtifactType: YamlArtifactType): CedarFieldType {
    for (const fieldType of CedarFieldType.values()) {
      if (fieldType.getYamlType() === yamlArtifactType) {
        return fieldType;
      }
    }
    return this.NULL;
  }
}
