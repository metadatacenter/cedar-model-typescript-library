import { positioned } from '../../../../../io/reader/yaml/YamlRefusals';
import { assertDatatypeName } from '../../../../../io/reader/yaml/YamlFieldValues';
import { readYamlGranularity } from '../../../constants/YamlGranularity';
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
    path: JsonPath,
  ): TemporalField {
    const field = TemporalFieldImpl.buildEmpty();

    const hasGranularity = Object.hasOwn(fieldSourceObject, YamlKeys.granularity);
    const granularity = hasGranularity ? fieldSourceObject[YamlKeys.granularity] : null;
    const bound = Object.hasOwn(fieldSourceObject, YamlKeys.constraint);
    const hasZone = Object.hasOwn(fieldSourceObject, YamlKeys.timezoneEnabled);
    if (hasZone && typeof fieldSourceObject[YamlKeys.timezoneEnabled] !== 'boolean') {
      throw new Error('Expected a Boolean at "timezoneEnabled".');
    }
    const zone: boolean | null = hasZone ? (fieldSourceObject[YamlKeys.timezoneEnabled] as boolean) : null;
    // A year, month or day has no time to format, so `inputTimeFormat` is read only where the precision has one.
    let hasTime = true;
    if (bound && !hasGranularity) {
      if (hasZone) {
        throw new Error('Cannot override timezoneEnabled on a reference at "timezoneEnabled".');
      }
    } else {
      const at = path.add(YamlKeys.granularity).toPointer();
      if (!hasGranularity) throw new Error(`Missing required key at ${at}.`);
      const precision = positioned(at, () =>
        TemporalGranularity.forGranularity(typeof granularity === 'string' ? readYamlGranularity(granularity) : granularity),
      );
      const isDatePrecision =
        precision === TemporalGranularity.YEAR || precision === TemporalGranularity.MONTH || precision === TemporalGranularity.DAY;
      hasTime = !isDatePrecision;
      if (!bound && !isDatePrecision && fieldSourceObject[YamlKeys.datatype] === TemporalType.DATE.getValue())
        throw new Error(`A date cannot have clock precision at ${at}.`);
      if (!bound && (isDatePrecision || hasZone)) {
        mutable(field.valueConstraints).temporalGranularity = precision;
        mutable(field.valueConstraints).timezoneEnabled = zone;
      } else {
        field.temporalGranularity = precision;
        field.timezoneEnabled = isDatePrecision ? null : zone;
      }
    }
    const inputTimeFormat =
      hasTime && Object.hasOwn(fieldSourceObject, YamlKeys.inputTimeFormat) ? fieldSourceObject[YamlKeys.inputTimeFormat] : null;
    if (inputTimeFormat !== null) {
      field.inputTimeFormat = positioned(path.add(YamlKeys.inputTimeFormat).toPointer(), () =>
        TimeFormat.forInputTimeFormat(inputTimeFormat),
      );
    }

    // A bound field takes its datatype from the definition it names. The field reader refuses an inline
    // datatype beside the reference, and resolution checks the default against the projected datatype.

    if (!bound) {
      const temporalType = Object.hasOwn(fieldSourceObject, YamlKeys.datatype) ? fieldSourceObject[YamlKeys.datatype] : null;
      if (temporalType !== null) {
        const type = TemporalType.forDatatype(temporalType, path.add(YamlKeys.datatype));
        assertDatatypeName(fieldSourceObject, type.getValue(), path);
        mutable(field.valueConstraints).temporalType = type;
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
