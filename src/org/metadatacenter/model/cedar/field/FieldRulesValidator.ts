import { FieldValuePolicy } from '../../../policy/FieldValuePolicy';
import { BoundedRegex } from '../../../policy/BoundedRegex';
import { ValidationPolicy } from '../../../policy/ValidationPolicy';
import { ReaderUtil } from '../../../io/reader/ReaderUtil';
import { yamlNumberSpelling } from '../../../io/reader/yaml/YamlSourcePolicy';
import { CedarModel } from '../constants/CedarModel';
import { YamlKeys } from '../constants/YamlKeys';
import { JsonNode } from '../types/basic-types/JsonNode';
import { CedarFieldType } from '../types/cedar-types/CedarFieldType';
import { JsonPath } from '../util/path/JsonPath';
import { DefaultValueSerialization } from './DefaultValueSerialization';
import { TemplateField } from './TemplateField';
import { NumericField } from './dynamic/numeric/NumericField';

/**
 * Refuses a text or numeric field whose rules contradict each other or whose default breaks them.
 *
 * Java's reader refuses one as it builds the field's constraints, by the rules its validator applies, and
 * the strict readers here apply the same rules. The compatibility reader does not: an editor opens a
 * stored template with it, so that the author can see such a rule and repair it.
 *
 * A pattern is judged only where `BoundedRegex` answers. Java judges any other pattern under a work
 * limit, which a browser cannot impose while a document is being read, so that one is left to the
 * validation report.
 */
export class FieldRulesValidator {
  private static readonly lengthTypes = new Set([
    CedarFieldType.TEXT,
    CedarFieldType.TEXTAREA,
    CedarFieldType.EMAIL,
    CedarFieldType.PHONE_NUMBER,
  ]);
  private static readonly choiceTypes = new Set([
    CedarFieldType.RADIO,
    CedarFieldType.CHECKBOX,
    CedarFieldType.SINGLE_SELECT_LIST,
    CedarFieldType.MULTIPLE_SELECT_LIST,
  ]);

  /** JSON states every rule in one block, so any field that takes text is held to all of them. */
  static assertJson(field: TemplateField, valueConstraints: JsonNode, path: JsonPath): void {
    if (field.cedarFieldType === CedarFieldType.NUMERIC) this.assertNumeric(field as NumericField, path);
    if (!this.lengthTypes.has(field.cedarFieldType) && !this.choiceTypes.has(field.cedarFieldType)) return;
    const at = path.add(CedarModel.valueConstraints);
    this.assertRules(
      'textfield',
      {
        minLength: ReaderUtil.getJsonJavaIntOrNull(valueConstraints, CedarModel.minLength, at),
        maxLength: ReaderUtil.getJsonJavaIntOrNull(valueConstraints, CedarModel.maxLength, at),
        literals: ReaderUtil.getNodeList(valueConstraints, CedarModel.literals),
        defaultValue: DefaultValueSerialization.literalFromNode(valueConstraints, CedarModel.defaultValue),
      },
      path,
      ReaderUtil.getText(valueConstraints, CedarModel.regex),
    );
  }

  /** YAML states a rule only on the types that take it: a length on text, and a pattern on a text field. */
  static assertYaml(field: TemplateField, source: JsonNode, path: JsonPath): void {
    if (field.cedarFieldType === CedarFieldType.NUMERIC) this.assertNumeric(field as NumericField, path);
    if (!this.lengthTypes.has(field.cedarFieldType)) return;
    const length = (key: string) => ReaderUtil.getJavaIntOrNull(source, key, path, yamlNumberSpelling(source, key));
    this.assertRules(
      'textfield',
      {
        minLength: length(YamlKeys.minLength),
        maxLength: length(YamlKeys.maxLength),
        defaultValue: DefaultValueSerialization.literalFromYaml(source, YamlKeys.default),
      },
      path,
      field.cedarFieldType === CedarFieldType.TEXT ? ReaderUtil.getText(source, YamlKeys.regex) : null,
    );
  }

  private static assertNumeric(field: NumericField, path: JsonPath): void {
    const { numberType, minValue, maxValue, decimalPlaces, defaultValue } = field.valueConstraints;
    this.assertRules('numeric', { numberType: numberType.getValue(), minValue, maxValue, decimalPlace: decimalPlaces, defaultValue }, path);
  }

  private static assertRules(inputType: string, rules: Record<string, unknown>, path: JsonPath, regex: string | null = null): void {
    const stated = Object.fromEntries(Object.entries(rules).filter(([, value]) => value !== null));
    const field = { _ui: { inputType }, _valueConstraints: stated };
    const refuse = (message: string) => {
      throw new Error(`${message.replace(/\.$/, '')}, at ${path.toPointer() || '/'}.`);
    };
    const failure = [...FieldValuePolicy.validateConfiguration(field), ...FieldValuePolicy.validateDefault(field)].find((finding) =>
      ValidationPolicy.blocksSave(finding, 'template'),
    );
    if (failure) refuse(failure.message);
    if (!regex) return;
    const value = typeof rules.defaultValue === 'string' && rules.defaultValue !== '' ? rules.defaultValue : null;
    const verdict = BoundedRegex.verdict(regex, value);
    if (verdict === 'invalid') refuse('The field pattern is invalid.');
    if (verdict === 'mismatch') refuse('The default value does not match the field pattern.');
  }
}
