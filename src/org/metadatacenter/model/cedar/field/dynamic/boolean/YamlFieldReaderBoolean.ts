import { BooleanPolicy } from '../../../../../policy/BooleanPolicy';
import { mutable } from '../../../ModelCopies';
import { YamlKeyTracking } from '../../../../../io/reader/yaml/YamlKeyTracking';
import { JsonNode } from '../../../types/basic-types/JsonNode';
import { JsonPath } from '../../../util/path/JsonPath';
import { BooleanField } from './BooleanField';
import { ChildDeploymentInfo } from '../../../deployment/ChildDeploymentInfo';
import { YamlTemplateFieldTypeSpecificReader } from '../../../../../io/reader/yaml/YamlTemplateFieldTypeSpecificReader';
import { BooleanFieldImpl } from './BooleanFieldImpl';
import { YamlArtifactParsingResult } from '../../../util/compare/YamlArtifactParsingResult';
import { YamlKeys } from '../../../constants/YamlKeys';

export class YamlFieldReaderBoolean extends YamlTemplateFieldTypeSpecificReader {
  override read(
    fieldSourceObject: JsonNode,
    _childInfo: ChildDeploymentInfo,
    _parsingResult: YamlArtifactParsingResult,
    path: JsonPath,
  ): BooleanField {
    const field = BooleanFieldImpl.buildEmpty();
    const source = fieldSourceObject;
    // An inline field states its datatype. A bound one takes it from the definition it names.
    if (!YamlKeyTracking.hasExtension(source, YamlKeys.constraint) && !BooleanPolicy.isDatatype(source[YamlKeys.datatype]))
      throw new Error(`Expected datatype xsd:boolean at ${path.add(YamlKeys.datatype).toPointer()}.`);
    // The YAML 1.2 core schema reads only true and false spellings as Booleans, so "yes" or a quoted
    // "false" arrives here as a string and is refused. An absent key states no default.
    if (Object.hasOwn(source, YamlKeys.default)) {
      const value: unknown = source[YamlKeys.default];
      if (!BooleanPolicy.isAnswer(value))
        throw new Error(`A Boolean default must be true or false at ${path.add(YamlKeys.default).toPointer()}.`);
      mutable(field.valueConstraints).defaultValue = value;
    }
    return field;
  }
}
