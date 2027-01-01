import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { mutable } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { CedarModel } from '../../../constants/CedarModel';
import { TemporalField } from './TemporalField';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { TemporalFieldImpl } from './TemporalFieldImpl';
import { TemporalDefaultValueValidator } from './TemporalDefaultValueValidator';
import { DefaultValueSerialization } from '../../DefaultValueSerialization';

export class JsonFieldReaderTemporal extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): TemporalField {
    const field = TemporalFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);

    const vc = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    const migrated = vc != null && (Object.hasOwn(vc, 'temporalGranularity') || Object.hasOwn(vc, 'timezoneEnabled'));
    const uiNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.ui);
    if (uiNode != null) {
      const granularity = Object.hasOwn(uiNode, CedarModel.temporalGranularity) ? uiNode[CedarModel.temporalGranularity] : null;
      if (migrated) {
        const raw = { _ui: uiNode, _valueConstraints: vc };
        const error = FieldValuePolicy.validateConfiguration(raw)[0];
        if (error) throw new Error(error.message);

        mutable(field.valueConstraints).temporalGranularity = TemporalGranularity.forGranularity(vc.temporalGranularity ?? granularity);
        mutable(field.valueConstraints).timezoneEnabled = (vc.timezoneEnabled ?? uiNode.timezoneEnabled ?? null) as boolean | null;
      } else field.temporalGranularity = TemporalGranularity.forGranularity(granularity);
      const inputTimeFormat = Object.hasOwn(uiNode, CedarModel.inputTimeFormat) ? uiNode[CedarModel.inputTimeFormat] : null;
      if (inputTimeFormat !== null) {
        field.inputTimeFormat = TimeFormat.forInputTimeFormat(inputTimeFormat);
      }
      // A field may state that its values carry a time zone, state that they do not, or state nothing,
      // as some stored fields do. The three stay apart, so nothing is written back where nothing was stated.
      if (!migrated) field.timezoneEnabled = ReaderUtil.getBooleanOrNull(uiNode, CedarModel.timezoneEnabled);
    }

    const valueConstraints: JsonNode = ReaderUtil.getNode(fieldSourceObject, CedarModel.valueConstraints);
    if (valueConstraints != null) {
      const temporalType = Object.hasOwn(valueConstraints, CedarModel.temporalType) ? valueConstraints[CedarModel.temporalType] : null;
      if (temporalType !== null) {
        mutable(field.valueConstraints).temporalType = TemporalType.forDatatype(
          temporalType,
          path.add(CedarModel.valueConstraints, CedarModel.temporalType),
        );
      }
      mutable(field.valueConstraints).defaultValue = DefaultValueSerialization.literalFromNode(valueConstraints, CedarModel.defaultValue);
      TemporalDefaultValueValidator.assertField(field);
    }
    return field;
  }
}
