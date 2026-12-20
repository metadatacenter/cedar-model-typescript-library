import { durationKeys, DurationPolicy } from '../../../../../policy/DurationPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { mutable } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { DurationField } from './DurationField';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { DurationFieldImpl } from './DurationFieldImpl';

export class JsonFieldReaderDuration extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    _path: JsonPath,
  ): DurationField {
    const field = DurationFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);
    const source = fieldSourceObject._valueConstraints as JsonNode;
    FieldValuePolicy.assertConsistent({ _ui: fieldSourceObject._ui as JsonNode, _valueConstraints: source });
    if (!DurationPolicy.isDatatype(source?.durationType)) throw new Error('Expected xsd:duration.');
    for (const key of [...durationKeys, 'defaultValue'] as const) {
      const wire = key;
      if (!Object.hasOwn(source, wire)) continue;
      if (typeof source[wire] !== 'string') throw new Error('Expected string at ' + wire);
      mutable(field.valueConstraints)[key] = source[wire];
    }
    FieldValuePolicy.assertConsistent({ _ui: { inputType: 'duration' }, _valueConstraints: { ...field.valueConstraints } });
    return field;
  }
}
