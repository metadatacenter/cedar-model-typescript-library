import { TextFieldBuilder } from '../../model/cedar/field/dynamic/textfield/TextFieldBuilder';
import { DurationFieldBuilder } from '../../model/cedar/field/dynamic/duration/DurationFieldBuilder';
import { TemporalFieldBuilder } from '../../model/cedar/field/dynamic/temporal/TemporalFieldBuilder';
import { PhoneNumberFieldBuilder } from '../../model/cedar/field/dynamic/phone-number/PhoneNumberFieldBuilder';
import { NumericFieldBuilder } from '../../model/cedar/field/dynamic/numeric/NumericFieldBuilder';
import { EmailFieldBuilder } from '../../model/cedar/field/dynamic/email/EmailFieldBuilder';
import { AttributeValueFieldBuilder } from '../../model/cedar/field/dynamic/attribute-value/AttributeValueFieldBuilder';
import { StaticYoutubeFieldBuilder } from '../../model/cedar/field/static/youtube/StaticYoutubeFieldBuilder';
import { StaticSectionBreakFieldBuilder } from '../../model/cedar/field/static/section-break/StaticSectionBreakFieldBuilder';
import { StaticRichTextFieldBuilder } from '../../model/cedar/field/static/rich-text/StaticRichTextFieldBuilder';
import { StaticPageBreakFieldBuilder } from '../../model/cedar/field/static/page-break/StaticPageBreakFieldBuilder';
import { StaticImageFieldBuilder } from '../../model/cedar/field/static/image/StaticImageFieldBuilder';
import { LinkFieldBuilder } from '../../model/cedar/field/dynamic/link/LinkFieldBuilder';
import { RadioFieldBuilder } from '../../model/cedar/field/dynamic/radio/RadioFieldBuilder';
import { CheckboxFieldBuilder } from '../../model/cedar/field/dynamic/checkbox/CheckboxFieldBuilder';
import { ControlledTermFieldBuilder } from '../../model/cedar/field/dynamic/controlled-term/ControlledTermFieldBuilder';
import { TemplateBuilder } from '../../model/cedar/template/TemplateBuilder';
import { TemplateElementBuilder } from '../../model/cedar/element/TemplateElementBuilder';
import { TemplateInstanceBuilder } from '../../model/cedar/template-instance/TemplateInstanceBuilder';
import { TextFieldBuilderImpl } from '../../model/cedar/field/dynamic/textfield/TextFieldBuilderImpl';
import { TextAreaBuilderImpl } from '../../model/cedar/field/dynamic/textarea/TextAreaBuilderImpl';
import { TextAreaBuilder } from '../../model/cedar/field/dynamic/textarea/TextAreaBuilder';
import { DurationFieldBuilderImpl } from '../../model/cedar/field/dynamic/duration/DurationFieldBuilderImpl';
import { BooleanFieldBuilder } from '../../model/cedar/field/dynamic/boolean/BooleanFieldBuilder';
import { BooleanFieldBuilderImpl } from '../../model/cedar/field/dynamic/boolean/BooleanFieldBuilderImpl';
import { TemporalFieldBuilderImpl } from '../../model/cedar/field/dynamic/temporal/TemporalFieldBuilderImpl';
import { RadioFieldBuilderImpl } from '../../model/cedar/field/dynamic/radio/RadioFieldBuilderImpl';
import { PhoneNumberFieldBuilderImpl } from '../../model/cedar/field/dynamic/phone-number/PhoneNumberFieldBuilderImpl';
import { NumericFieldBuilderImpl } from '../../model/cedar/field/dynamic/numeric/NumericFieldBuilderImpl';
import { LinkFieldBuilderImpl } from '../../model/cedar/field/dynamic/link/LinkFieldBuilderImpl';
import { EmailFieldBuilderImpl } from '../../model/cedar/field/dynamic/email/EmailFieldBuilderImpl';
import { AttributeValueFieldBuilderImpl } from '../../model/cedar/field/dynamic/attribute-value/AttributeValueFieldBuilderImpl';
import { CheckboxFieldBuilderImpl } from '../../model/cedar/field/dynamic/checkbox/CheckboxFieldBuilderImpl';
import { ControlledTermFieldBuilderImpl } from '../../model/cedar/field/dynamic/controlled-term/ControlledTermFieldBuilderImpl';
import { StaticImageFieldBuilderImpl } from '../../model/cedar/field/static/image/StaticImageFieldBuilderImpl';
import { StaticPageBreakFieldBuilderImpl } from '../../model/cedar/field/static/page-break/StaticPageBreakFieldBuilderImpl';
import { StaticRichTextFieldBuilderImpl } from '../../model/cedar/field/static/rich-text/StaticRichTextFieldBuilderImpl';
import { StaticSectionBreakFieldBuilderImpl } from '../../model/cedar/field/static/section-break/StaticSectionBreakFieldBuilderImpl';
import { StaticYoutubeFieldBuilderImpl } from '../../model/cedar/field/static/youtube/StaticYoutubeFieldBuilderImpl';
import { SingleChoiceListFieldBuilder } from '../../model/cedar/field/dynamic/list-single-choice/SingleChoiceListFieldBuilder';
import { SingleChoiceListFieldBuilderImpl } from '../../model/cedar/field/dynamic/list-single-choice/SingleChoiceListFieldBuilderImpl';
import { MultipleChoiceListFieldBuilder } from '../../model/cedar/field/dynamic/list-multiple-choice/MultipleChoiceListFieldBuilder';
import { MultipleChoiceListFieldBuilderImpl } from '../../model/cedar/field/dynamic/list-multiple-choice/MultipleChoiceListFieldBuilderImpl';
import { ExtRorFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-ror/ExtRorFieldBuilderImpl';
import { ExtOrcidFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-orcid/ExtOrcidFieldBuilderImpl';
import { ExtPfasFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-pfas/ExtPfasFieldBuilderImpl';
import { ExtPubmedFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-pubmed/ExtPubmedFieldBuilderImpl';
import { ExtRridFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-rrid/ExtRridFieldBuilderImpl';
import { ExtNihGrantIdFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-nih-grant-id/ExtNihGrantIdFieldBuilderImpl';
import { ExtDoiFieldBuilderImpl } from '../../model/cedar/field/dynamic/ext-doi/ExtDoiFieldBuilderImpl';
import { ValueConstraintBuilder } from '../../model/cedar/value-constraint/ValueConstraintBuilder';

export abstract class CedarBuilders {
  static templateBuilder(): TemplateBuilder {
    return new TemplateBuilder();
  }

  static templateElementBuilder(): TemplateElementBuilder {
    return new TemplateElementBuilder();
  }

  static templateInstanceBuilder(): TemplateInstanceBuilder {
    return new TemplateInstanceBuilder();
  }

  static valueConstraintBuilder(): ValueConstraintBuilder {
    return ValueConstraintBuilder.create();
  }

  static textFieldBuilder(): TextFieldBuilder {
    return TextFieldBuilderImpl.create();
  }

  static textAreaBuilder(): TextAreaBuilder {
    return TextAreaBuilderImpl.create();
  }

  static durationFieldBuilder(): DurationFieldBuilder {
    return DurationFieldBuilderImpl.create();
  }
  static booleanFieldBuilder(): BooleanFieldBuilder {
    return BooleanFieldBuilderImpl.create();
  }
  static temporalFieldBuilder(): TemporalFieldBuilder {
    return TemporalFieldBuilderImpl.create();
  }

  static phoneNumberFieldBuilder(): PhoneNumberFieldBuilder {
    return PhoneNumberFieldBuilderImpl.create();
  }

  static numericFieldBuilder(): NumericFieldBuilder {
    return NumericFieldBuilderImpl.create();
  }

  static emailFieldBuilder(): EmailFieldBuilder {
    return EmailFieldBuilderImpl.create();
  }

  static attributeValueFieldBuilder(): AttributeValueFieldBuilder {
    return AttributeValueFieldBuilderImpl.create();
  }

  static youtubeFieldBuilder(): StaticYoutubeFieldBuilder {
    return StaticYoutubeFieldBuilderImpl.create();
  }

  static sectionBreakFieldBuilder(): StaticSectionBreakFieldBuilder {
    return StaticSectionBreakFieldBuilderImpl.create();
  }

  static richTextFieldBuilder(): StaticRichTextFieldBuilder {
    return StaticRichTextFieldBuilderImpl.create();
  }

  static pageBreakFieldBuilder(): StaticPageBreakFieldBuilder {
    return StaticPageBreakFieldBuilderImpl.create();
  }

  static imageFieldBuilder(): StaticImageFieldBuilder {
    return StaticImageFieldBuilderImpl.create();
  }

  static linkFieldBuilder(): LinkFieldBuilder {
    return LinkFieldBuilderImpl.create();
  }

  static extRorFieldBuilder(): LinkFieldBuilder {
    return ExtRorFieldBuilderImpl.create();
  }

  static extOrcidFieldBuilder(): LinkFieldBuilder {
    return ExtOrcidFieldBuilderImpl.create();
  }

  static extPfasFieldBuilder(): LinkFieldBuilder {
    return ExtPfasFieldBuilderImpl.create();
  }

  static extPubmedFieldBuilder(): LinkFieldBuilder {
    return ExtPubmedFieldBuilderImpl.create();
  }

  static extRridFieldBuilder(): LinkFieldBuilder {
    return ExtRridFieldBuilderImpl.create();
  }

  static extNihGrantIdFieldBuilder(): LinkFieldBuilder {
    return ExtNihGrantIdFieldBuilderImpl.create();
  }

  static extDoiFieldBuilder(): LinkFieldBuilder {
    return ExtDoiFieldBuilderImpl.create();
  }

  static singleChoiceListFieldBuilder(): SingleChoiceListFieldBuilder {
    return SingleChoiceListFieldBuilderImpl.create();
  }

  static multipleChoiceListFieldBuilder(): MultipleChoiceListFieldBuilder {
    return MultipleChoiceListFieldBuilderImpl.create();
  }

  static radioFieldBuilder(): RadioFieldBuilder {
    return RadioFieldBuilderImpl.create();
  }

  static checkboxFieldBuilder(): CheckboxFieldBuilder {
    return CheckboxFieldBuilderImpl.create();
  }

  static controlledTermFieldBuilder(): ControlledTermFieldBuilder {
    return ControlledTermFieldBuilderImpl.create();
  }
}
