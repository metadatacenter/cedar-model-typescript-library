import { BooleanPolicy } from '../../../../../policy/BooleanPolicy';
import { FieldValuePolicy } from '../../../../../policy/FieldValuePolicy';
import { mutable } from '../../../ModelCopies';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonArtifactParsingResult } from '../../../util/compare/JsonArtifactParsingResult';
import { JsonPath } from '../../../util/path/JsonPath';
import { BooleanField } from './BooleanField';
import { JsonTemplateFieldTypeSpecificReader } from '../../../../../io/reader/json/JsonTemplateFieldTypeSpecificReader';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { BooleanFieldImpl } from './BooleanFieldImpl';

export class JsonFieldReaderBoolean extends JsonTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    childInfo: ChildDeploymentInfo,
    _parsingResult: JsonArtifactParsingResult,
    path: JsonPath,
  ): BooleanField {
    const field = BooleanFieldImpl.buildEmpty();
    this.readRequiredAndHidden(fieldSourceObject, childInfo);
    const source = (fieldSourceObject._valueConstraints ?? {}) as JsonNode;
    FieldValuePolicy.assertConsistent({ _ui: fieldSourceObject._ui as JsonNode, _valueConstraints: source });
    if (!BooleanPolicy.isDatatype(source.booleanType))
      throw new Error(`Expected booleanType xsd:boolean at ${path.add('_valueConstraints', 'booleanType').toPointer()}.`);
    // An absent key states no default. A stated one is true or false, never null, as Java's reader
    // requires. False is a default and is kept.
    if (Object.hasOwn(source, 'defaultValue')) {
      if (!BooleanPolicy.isAnswer(source.defaultValue))
        throw new Error(`A Boolean default must be true or false at ${path.add('_valueConstraints', 'defaultValue').toPointer()}.`);
      mutable(field.valueConstraints).defaultValue = source.defaultValue;
    }
    return field;
  }
}
