import { immutableValue } from '../../ModelCopies';
export const UiInputTypeValues = {
  TEXTFIELD: 'textfield',
  TEXTAREA: 'textarea',
  LINK: 'link',
  EXT_ROR: 'ext-ror',
  EXT_ORCID: 'ext-orcid',
  EXT_PFAS: 'ext-pfas',
  EXT_PUBMED: 'ext-pubmed',
  EXT_RRID: 'ext-rrid',
  EXT_NIH_GRANT_ID: 'ext-nih-grant-id',
  EXT_DOI: 'ext-doi',
  DURATION: 'duration',
  BOOLEAN: 'boolean',
  TEMPORAL: 'temporal',
  EMAIL: 'email',
  NUMERIC: 'numeric',
  PHONE_NUMBER: 'phone-number',
  LIST: 'list',
  CHECKBOX: 'checkbox',
  RADIO: 'radio',
  ATTRIBUTE_VALUE: 'attribute-value',

  PAGE_BREAK: 'page-break',
  SECTION_BREAK: 'section-break',
  IMAGE: 'image',
  RICH_TEXT: 'richtext',
  YOUTUBE: 'youtube',
} as const;

export type UiInputTypeValue = (typeof UiInputTypeValues)[keyof typeof UiInputTypeValues] | null;

export class UiInputType {
  private readonly value: UiInputTypeValue | null;

  private constructor(value: UiInputTypeValue) {
    this.value = value;

    immutableValue(this);
  }

  public getValue(): UiInputTypeValue {
    return this.value;
  }

  public static TEXTFIELD = new UiInputType(UiInputTypeValues.TEXTFIELD);
  public static TEXTAREA = new UiInputType(UiInputTypeValues.TEXTAREA);
  public static LINK = new UiInputType(UiInputTypeValues.LINK);
  public static EXT_ROR = new UiInputType(UiInputTypeValues.EXT_ROR);
  public static EXT_ORCID = new UiInputType(UiInputTypeValues.EXT_ORCID);
  public static EXT_PFAS = new UiInputType(UiInputTypeValues.EXT_PFAS);
  public static EXT_PUBMED = new UiInputType(UiInputTypeValues.EXT_PUBMED);
  public static EXT_RRID = new UiInputType(UiInputTypeValues.EXT_RRID);
  public static EXT_NIH_GRANT_ID = new UiInputType(UiInputTypeValues.EXT_NIH_GRANT_ID);
  public static EXT_DOI = new UiInputType(UiInputTypeValues.EXT_DOI);
  public static DURATION = new UiInputType(UiInputTypeValues.DURATION);
  public static BOOLEAN = new UiInputType(UiInputTypeValues.BOOLEAN);
  public static TEMPORAL = new UiInputType(UiInputTypeValues.TEMPORAL);
  public static EMAIL = new UiInputType(UiInputTypeValues.EMAIL);
  public static NUMERIC = new UiInputType(UiInputTypeValues.NUMERIC);
  public static PHONE_NUMBER = new UiInputType(UiInputTypeValues.PHONE_NUMBER);
  public static LIST = new UiInputType(UiInputTypeValues.LIST);
  public static CHECKBOX = new UiInputType(UiInputTypeValues.CHECKBOX);
  public static RADIO = new UiInputType(UiInputTypeValues.RADIO);
  public static ATTRIBUTE_VALUE = new UiInputType(UiInputTypeValues.ATTRIBUTE_VALUE);

  public static PAGE_BREAK = new UiInputType(UiInputTypeValues.PAGE_BREAK);
  public static SECTION_BREAK = new UiInputType(UiInputTypeValues.SECTION_BREAK);
  public static IMAGE = new UiInputType(UiInputTypeValues.IMAGE);
  public static RICH_TEXT = new UiInputType(UiInputTypeValues.RICH_TEXT);
  public static YOUTUBE = new UiInputType(UiInputTypeValues.YOUTUBE);

  public static NULL = new UiInputType(null);

  public static values(): UiInputType[] {
    return [
      UiInputType.TEXTFIELD,
      UiInputType.TEXTAREA,
      UiInputType.LINK,
      UiInputType.EXT_ROR,
      UiInputType.EXT_ORCID,
      UiInputType.EXT_PFAS,
      UiInputType.EXT_PUBMED,
      UiInputType.EXT_RRID,
      UiInputType.EXT_NIH_GRANT_ID,
      UiInputType.EXT_DOI,
      UiInputType.DURATION,
      UiInputType.BOOLEAN,
      UiInputType.TEMPORAL,
      UiInputType.EMAIL,
      UiInputType.NUMERIC,
      UiInputType.PHONE_NUMBER,
      UiInputType.LIST,
      UiInputType.CHECKBOX,
      UiInputType.RADIO,
      UiInputType.ATTRIBUTE_VALUE,

      UiInputType.PAGE_BREAK,
      UiInputType.SECTION_BREAK,
      UiInputType.IMAGE,
      UiInputType.RICH_TEXT,
      UiInputType.YOUTUBE,

      UiInputType.NULL,
    ];
  }

  public static forValue(value: string | null): UiInputType {
    for (const temporalType of UiInputType.values()) {
      if (temporalType.getValue() === value) {
        return temporalType;
      }
    }
    return this.NULL;
  }
}
