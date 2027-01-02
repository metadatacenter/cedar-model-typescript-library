import { CedarBuilders, CedarReaders, CedarWriters, JsonNode, NumberType, TemplateField } from '../../../../src';
import { ReaderUtil } from '../../../../src/org/metadatacenter/io/reader/ReaderUtil';

/**
 * Alternate labels, numeric bounds and numeric defaults as the JSON readers read them, held to
 * what the Java readers make of the same document.
 *
 * Java reads `skos:altLabel` as a list of strings that leaves out empty ones, and reads a single
 * string stated in its place as the list's one entry. This reader dropped that string, so the two
 * libraries built different models from one document. Java reads a numeric bound only as a JSON
 * number and a stated null as no bound, and a numeric default as a number or a numeric string, with
 * the empty string meaning none.
 */

const atId = (n: number) => `https://repo.metadatacenter.org/template-fields/00000000-0000-0000-0000-00000000000${n}`;

const text: TemplateField = CedarBuilders.textFieldBuilder()
  .withAtId(atId(1))
  .withSchemaName('Sample')
  .withSchemaDescription('d')
  .withAlternateLabels(['Alternate'])
  .build();

const numeric: TemplateField = CedarBuilders.numericFieldBuilder()
  .withAtId(atId(2))
  .withSchemaName('Count')
  .withSchemaDescription('d')
  .withNumberType(NumberType.DECIMAL)
  .withMinValue(1)
  .withMaxValue(5)
  .build();

const element = CedarBuilders.templateElementBuilder()
  .withAtId('https://repo.metadatacenter.org/template-elements/00000000-0000-0000-0000-000000000003')
  .withSchemaName('Group')
  .withSchemaDescription('d')
  .build();

const fieldJson = (field: TemplateField): JsonNode => CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonNode(field);
const elementJson = (): JsonNode => JSON.parse(CedarWriters.json().getStrict().getTemplateElementWriter().getAsJsonString(element));

const readField = (json: JsonNode) => CedarReaders.json().getStrict().getTemplateFieldReader().readFromString(JSON.stringify(json)).field;
const readElement = (json: JsonNode) =>
  CedarReaders.json().getStrict().getTemplateElementReader().readFromString(JSON.stringify(json)).element;

const withKey = (json: JsonNode, key: string, value: unknown): JsonNode => ({ ...json, [key]: value }) as JsonNode;
const withConstraint = (json: JsonNode, key: string, value: unknown): JsonNode =>
  ({ ...json, _valueConstraints: { ...(json._valueConstraints as JsonNode), [key]: value } }) as JsonNode;

describe('alternate labels', () => {
  test.each<[string, unknown, string[]]>([
    ['a list', ['One', 'Two'], ['One', 'Two']],
    ['a list with an empty entry', ['', 'One'], ['One']],
    ['a single string', 'One', ['One']],
    ['the empty string', '', []],
    ['null', null, []],
  ])('stated as %s are read as Java reads them', (_what, stated, read) => {
    expect(readField(withKey(fieldJson(text), 'skos:altLabel', stated)).skos_altLabel).toStrictEqual(read);
    expect(readElement(withKey(elementJson(), 'skos:altLabel', stated)).skos_altLabel).toStrictEqual(read);
  });

  test('stated as a number or an object are refused', () => {
    for (const stated of [5, true, { label: 'One' }]) {
      expect(() => readField(withKey(fieldJson(text), 'skos:altLabel', stated))).toThrow('Value at "skos:altLabel" must be a string.');
    }
  });

  test('a single string is written back as a list', () => {
    const field = readField(withKey(fieldJson(text), 'skos:altLabel', 'One'));
    expect(fieldJson(field)['skos:altLabel']).toStrictEqual(['One']);
  });
});

describe('numeric bounds', () => {
  test.each(['minValue', 'maxValue'])('%s stated as anything but a number is refused', (key) => {
    for (const stated of ['5', true, 'x']) {
      expect(() => readField(withConstraint(fieldJson(numeric), key, stated))).toThrow(`Numeric bound at "${key}" must be a number.`);
    }
  });

  test.each(['minValue', 'maxValue'])('%s stated as null is no bound', (key) => {
    const written = fieldJson(readField(withConstraint(fieldJson(numeric), key, null)));
    expect(Object.hasOwn(written._valueConstraints as JsonNode, key)).toBe(false);
  });

  test('a fractional bound is read as stated', () => {
    const written = fieldJson(readField(withConstraint(fieldJson(numeric), 'minValue', 1.5)));
    expect((written._valueConstraints as JsonNode).minValue).toBe(1.5);
  });
});

describe('a numeric default', () => {
  test('stated as null is none', () => {
    const written = fieldJson(readField(withConstraint(fieldJson(numeric), 'defaultValue', null)));
    expect(Object.hasOwn(written._valueConstraints as JsonNode, 'defaultValue')).toBe(false);
  });

  test('stated as the empty string is refused', () => {
    expect(() => readField(withConstraint(fieldJson(numeric), 'defaultValue', ''))).toThrow('must not be empty');
  });

  test('stated as a numeric string is kept', () => {
    const written = fieldJson(readField(withConstraint(fieldJson(numeric), 'defaultValue', '2')));
    expect((written._valueConstraints as JsonNode).defaultValue).toBe('2');
  });

  test('stated with surrounding whitespace is refused', () => {
    expect(() => readField(withConstraint(fieldJson(numeric), 'defaultValue', ' 2'))).toThrow(
      'Numeric default must be a finite decimal number without surrounding whitespace.',
    );
  });

  test('stated as a boolean is refused', () => {
    expect(() => readField(withConstraint(fieldJson(numeric), 'defaultValue', true))).toThrow(
      'Numeric default at "defaultValue" must be a number or numeric string.',
    );
  });
});

describe('deepFreeze', () => {
  test('freezes every object and list it reaches, and returns what it was given', () => {
    const tree = { list: [{ leaf: 1 }], nested: { deeper: { leaf: 2 } }, nothing: null };
    expect(ReaderUtil.deepFreeze(tree)).toBe(tree);
    for (const node of [tree, tree.list, tree.list[0], tree.nested, tree.nested.deeper]) {
      expect(Object.isFrozen(node)).toBe(true);
    }
  });
});
