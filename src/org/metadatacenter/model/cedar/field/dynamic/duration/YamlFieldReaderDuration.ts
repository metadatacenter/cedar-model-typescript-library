import { positioned } from '../../../../../io/reader/yaml/YamlRefusals';
import { isGranularityKey, readYamlGranularity } from '../../../constants/YamlGranularity';
import { durationKeys } from '../../../../../policy/DurationPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { mutable } from '../../../ModelCopies';
import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { assertSingleDatatype, optionalText } from '../../../../../io/reader/yaml/YamlFieldValues';
import { YamlKeys } from '../../../constants/YamlKeys';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { DurationField } from './DurationField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { DurationFieldImpl } from './DurationFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';

export class YamlFieldReaderDuration extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): DurationField {
    const field = DurationFieldImpl.buildEmpty();
    const source = fieldSourceObject;
    if (!YamlKeyTracking.hasExtension(source, YamlKeys.constraint)) assertSingleDatatype(source, 'xsd:duration', path);
    for (const key of [...durationKeys, 'defaultValue'] as const) {
      const wire = key === 'defaultValue' ? 'default' : key;
      const value = optionalText(source, wire, path);
      if (value === null) continue;
      mutable(field.valueConstraints)[key] = isGranularityKey(key)
        ? positioned(path.add(wire).toPointer(), () => readYamlGranularity(value))
        : value;
    }
    const failure = FieldValuePolicy.inconsistency({ _ui: { inputType: 'duration' }, _valueConstraints: { ...field.valueConstraints } });
    if (failure) {
      const rule = failure.path.slice(failure.path.lastIndexOf('/') + 1);
      const key = rule === 'defaultValue' ? YamlKeys.default : rule;
      const at = Object.hasOwn(source, key) ? path.add(key) : path;
      throw new Error(`${failure.message.replace(/\.$/, '')} at ${at.toPointer() || '/'}.`);
    }
    return field;
  }
}
