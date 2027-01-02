import { CedarReaders, CedarWriters } from '../../../../../src';

/**
 * The `datatype` of an inline field. A stated datatype is one the field type allows, and a field type with one
 * datatype or a default can leave it out. Java's `YamlFieldDatatypeTest` reads the same rows.
 */
const json = (fields: string): string => {
  const source = `name: Field\n${fields.replaceAll('; ', '\n')}\n`;
  const field = CedarReaders.yaml().getStrictForCompact().getTemplateFieldReader().readFromString(source).field;
  return CedarWriters.json().getStrict().getFieldWriterForField(field).getAsJsonString(field);
};

test.each([
  ['type: text-field', 'xsd:string'],
  ['type: boolean-field', 'xsd:boolean'],
  ['type: duration-field', 'xsd:duration'],
  ['type: controlled-term-field', 'iri'],
  ['type: numeric-field', 'xsd:decimal'],
  ['type: temporal-field; granularity: minute', 'xsd:dateTime'],
])('%s can leave out %s', (fields, datatype) => {
  expect(json(fields)).toBe(json(`${fields}; datatype: ${datatype}`));
});

test.each([
  ['type: text-field', 'xsd:int'],
  ['type: text-field', 'xsd:boolean'],
  ['type: text-field', 'iri'],
  ['type: text-field', 'string'],
  ['type: text-field', "''"],
  ['type: text-field', 'null'],
  ['type: boolean-field', 'xsd:string'],
  ['type: boolean-field', "''"],
  ['type: boolean-field', 'null'],
  ['type: duration-field', 'xsd:dateTime'],
  ['type: duration-field', 'null'],
  ['type: controlled-term-field', 'xsd:string'],
  ['type: numeric-field', 'xsd:string'],
  ['type: temporal-field; granularity: minute', 'xsd:string'],
  ['type: text-area-field', 'xsd:string'],
  ['type: link-field', 'iri'],
])('%s refuses %s', (fields, datatype) => {
  expect(() => json(`${fields}; datatype: ${datatype}`)).toThrow(/datatype/);
});
