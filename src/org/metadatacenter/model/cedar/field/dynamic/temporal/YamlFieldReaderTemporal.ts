import { mutable } from '../../../ModelCopies';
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
    const bound = Object.hasOwn(fieldSourceObject, YamlKeys.constraint);
    const hasZone = Object.hasOwn(fieldSourceObject, 'timezoneEnabled');
    const marked = Object.hasOwn(fieldSourceObject, YamlKeys.temporalRules);
    // Both profiles use granularity. A date has no timezone key to identify the inline rule profile.
    if (
      marked &&
      (fieldSourceObject[YamlKeys.temporalRules] !== true || bound || hasZone || Object.hasOwn(fieldSourceObject, YamlKeys.inputTimeZone))
    ) {
      throw new Error('Expected temporalRules: true only on inline fields without a timezone setting.');
    }
    const migrated = hasZone || marked;
    if (bound && hasZone) throw new Error('Cannot override timezoneEnabled on a reference.');
    if (!bound || Object.hasOwn(fieldSourceObject, 'granularity')) {
      const precision = TemporalGranularity.forGranularity(granularity);
      if (migrated) mutable(field.valueConstraints).temporalGranularity = precision;
      else field.temporalGranularity = precision;
    }
    const inputTimeFormat = Object.hasOwn(fieldSourceObject, YamlKeys.inputTimeFormat) ? fieldSourceObject[YamlKeys.inputTimeFormat] : null;
    if (inputTimeFormat !== null) {
      field.inputTimeFormat = TimeFormat.forInputTimeFormat(inputTimeFormat);
    }
    // The writer writes the key whenever the field states it, false included, so an absent key states
    // nothing, as an absent `timezoneEnabled` states nothing in the JSON.
    const legacy = ReaderUtil.getBooleanOrNull(fieldSourceObject, YamlKeys.inputTimeZone);
    if (hasZone) {
      const zone = fieldSourceObject.timezoneEnabled;
      if (typeof zone !== 'boolean' || (Object.hasOwn(fieldSourceObject, 'inputTimeZone') && legacy !== zone))
        throw new Error('Invalid or conflicting timezoneEnabled and inputTimeZone.');
      mutable(field.valueConstraints).timezoneEnabled = zone;
    } else if (!marked) {
      if (bound && legacy !== null && granularity === null) throw new Error('inputTimeZone requires legacy granularity.');
      field.timezoneEnabled = legacy;
    }

    // A bound field takes its datatype from the definition it names. The field reader refuses an inline
    // datatype beside the reference, and resolution checks the default against the projected datatype.

    if (!bound) {
      const temporalType = Object.hasOwn(fieldSourceObject, YamlKeys.datatype) ? fieldSourceObject[YamlKeys.datatype] : null;
      if (temporalType !== null) {
        mutable(field.valueConstraints).temporalType = TemporalType.forDatatype(temporalType);
      }
    }
    mutable(field.valueConstraints).defaultValue = ReaderUtil.getText(fieldSourceObject, YamlKeys.default);
    // The Java YAML reader refuses an empty default, and neither YAML writer states one.
    if (field.valueConstraints.defaultValue === '') {
      throw new Error(`A default value at "${YamlKeys.default}" must not be empty; leave the key out where there is none.`);
    }
    if (bound) {
      return field;
    }

    TemporalDefaultValueValidator.assertField(field);
    return field;
  }
}
