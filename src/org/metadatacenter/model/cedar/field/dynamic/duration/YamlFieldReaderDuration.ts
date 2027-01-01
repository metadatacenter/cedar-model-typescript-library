import { isGranularityKey, readYamlGranularity } from '../../../constants/YamlGranularity';
import { durationKeys } from '../../../../../policy/DurationPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { mutable } from '../../../ModelCopies';
import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { assertSingleDatatype } from '../../../../../io/reader/yaml/YamlFieldValues';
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
      if (!Object.hasOwn(source, wire)) continue;
      if (typeof source[wire] !== 'string') throw new Error('Expected string at ' + wire);
      mutable(field.valueConstraints)[key] = isGranularityKey(key) ? readYamlGranularity(source[wire]) : source[wire];
    }
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'duration' }, _valueConstraints: { ...field.valueConstraints } });
    return field;
  }
}
