import { mutable } from '../../../ModelCopies';
import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { ReaderUtil } from '../../../../../io/reader/ReaderUtil';
import { TemporalField } from './TemporalField';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { YamlKeys } from '../../../constants/YamlKeys';
import { TemporalFieldImpl } from './TemporalFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { TemporalDefaultValueValidator } from './TemporalDefaultValueValidator';

export class YamlFieldReaderTemporal extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    _path: JsonPath,
  ): TemporalField {
    const field = TemporalFieldImpl.buildEmpty();

    const granularity = Object.hasOwn(fieldSourceObject, YamlKeys.granularity) ? fieldSourceObject[YamlKeys.granularity] : null;
    field.temporalGranularity = TemporalGranularity.forGranularity(granularity);
    const inputTimeFormat = Object.hasOwn(fieldSourceObject, YamlKeys.inputTimeFormat) ? fieldSourceObject[YamlKeys.inputTimeFormat] : null;
    if (inputTimeFormat !== null) {
      field.inputTimeFormat = TimeFormat.forInputTimeFormat(inputTimeFormat);
    }
    // The writer writes the key whenever the field states it, false included, so an absent key states
    // nothing, as an absent `timezoneEnabled` states nothing in the JSON.
    field.timezoneEnabled = ReaderUtil.getBooleanOrNull(fieldSourceObject, YamlKeys.inputTimeZone);

    // A bound field takes its datatype from the definition it names. The field reader refuses an inline
    // datatype beside the reference, and resolution checks the default against the projected datatype.
    const bound = YamlKeyTracking.hasExtension(fieldSourceObject, YamlKeys.constraint);
    if (!bound) {
      const temporalType = Object.hasOwn(fieldSourceObject, YamlKeys.datatype) ? fieldSourceObject[YamlKeys.datatype] : null;
      if (temporalType !== null) {
        mutable(field.valueConstraints).temporalType = TemporalType.forDatatype(temporalType);
      }
    }
    mutable(field.valueConstraints).defaultValue = ReaderUtil.getString(fieldSourceObject, YamlKeys.default);
    // The Java YAML reader refuses an empty default, and neither YAML writer states one.
    if (field.valueConstraints.defaultValue === '') {
      throw new Error(`A default value at "${YamlKeys.default}" must not be empty; leave the key out where there is none.`);
    }
    if (bound) {
      return field;
    }
    TemporalDefaultValueValidator.assertValid(
      field.valueConstraints.temporalType,
      field.temporalGranularity,
      field.valueConstraints.defaultValue,
    );
    return field;
  }
}
