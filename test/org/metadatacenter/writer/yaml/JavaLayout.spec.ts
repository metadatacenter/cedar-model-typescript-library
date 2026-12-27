import {
  AnnotationAtValue,
  Annotations,
  CedarArtifactId,
  CedarBuilders,
  CedarWriters,
  ControlledTermBranchBuilder,
  Iri,
  ModelDrafts,
  NumberType,
  SchemaExtensions,
  TemplateField,
} from '../../../../../src';

// The expected text is what the Java library writes for the same field.
const writers = CedarWriters.yaml().getStrict();
const json = CedarWriters.json().getStrict();
const yamlOf = (field: TemplateField) => writers.getFieldWriterForField(field).getAsYamlString(field, true);
const jsonOf = (field: TemplateField) => JSON.parse(json.getFieldWriterForField(field).getAsJsonString(field));
const lines = (...text: string[]) => text.join('\n') + '\n';

describe('YAML is laid out as the Java library lays it out', () => {
  test('a numeric default comes before the bounds', () => {
    const field = CedarBuilders.numericFieldBuilder()
      .withSchemaName('Dose')
      .withNumberType(NumberType.DECIMAL)
      .withMinValue(0)
      .withMaxValue(10)
      .withDecimalPlaces(1)
      .withUnitOfMeasure('mg')
      .withDefaultValue('2.5')
      .build();
    expect(yamlOf(field)).toBe(
      lines(
        'type: numeric-field',
        'name: "Dose"',
        'datatype: xsd:decimal',
        'default: 2.5',
        'minValue: 0',
        'maxValue: 10',
        'decimalPlaces: 1',
        'unit: "mg"',
      ),
    );
  });

  test('includeInactive follows the datatype, and a branch operator is a plain word', () => {
    const branch = new ControlledTermBranchBuilder()
      .withUri(new Iri('https://example.org/b'))
      .withName('Disease')
      .withAcronym('DOID')
      .withSource('DOID')
      .withMaxDepth(2)
      .withOperator('is-a')
      .build();
    const field = CedarBuilders.controlledTermFieldBuilder().withSchemaName('Term').addBranch(branch).withIncludeInactive(true).build();
    expect(yamlOf(field)).toBe(
      lines(
        'type: controlled-term-field',
        'name: "Term"',
        'datatype: iri',
        'includeInactive: true',
        'values:',
        '  - type: branch',
        '    sourceAcronym: "DOID"',
        '    sourceName: "DOID"',
        '    termBaseIri: "https://example.org/b"',
        '    termBaseLabel: "Disease"',
        '    termMaxDepth: 2',
        '    operator: is-a',
      ),
    );
  });

  test('a static field keeps the order of any other field, with its size last', () => {
    const image = CedarBuilders.imageFieldBuilder()
      .withSchemaName('Logo')
      .withContent('https://example.org/a.png')
      .withWidth(30)
      .withHeight(20)
      .withCreatedOn('2024-01-31T10:20:30Z')
      .withDerivedFrom(CedarArtifactId.forValue('https://example.org/derived'))
      .build()
      .withChanges({ pav_previousVersion: CedarArtifactId.forValue('https://example.org/previous') });
    const keys = [
      ...writers
        .getFieldWriterForField(image)
        .getAsYamlString(image)
        .matchAll(/^(\w+):/gm),
    ].map(([, key]) => key);
    expect(keys.slice(keys.indexOf('content'))).toEqual(['content', 'previousVersion', 'derivedFrom', 'createdOn', 'width', 'height']);
  });

  test('a key that is empty or holds a line break is written as an explicit key', () => {
    // An annotation key is an absolute IRI, which holds no line break, so it is written as a quoted key.
    const annotations = ModelDrafts.create(() => new Annotations());
    annotations.add(new AnnotationAtValue('https://example.org/terms/note', 'c'));
    const field = CedarBuilders.textFieldBuilder()
      .withSchemaName('F')
      .withExtensions(
        new SchemaExtensions({ ex: 'https://example.org/ns#' }, { 'ex:note': { '': 1, 'a\nb': { value: 'c' }, 'a\u2028b': ['c', 'd'] } }),
      )
      .build()
      .withChanges({ annotations });
    expect(yamlOf(field)).toBe(
      lines(
        'type: text-field',
        'name: "F"',
        'annotations:',
        '  "https://example.org/terms/note":',
        '    value: "c"',
        'extensions:',
        '  prefixes:',
        '    ex: "https://example.org/ns#"',
        '  properties:',
        '    "ex:note":',
        '      ? ""',
        '      : 1',
        '      ? "a\\nb"',
        '      : value: "c"',
        '      ? "a\\Lb"',
        '      :   - "c"',
        '          - "d"',
      ),
    );
  });

  test('a list held directly by a list is indented by four columns', () => {
    const field = CedarBuilders.textFieldBuilder()
      .withSchemaName('F')
      .withExtensions(new SchemaExtensions({ ex: 'https://example.org/ns#' }, { 'ex:note': [[1, [2, 3]], []] }))
      .build();
    expect(yamlOf(field)).toContain(lines('    "ex:note":', '      -   - 1', '          -   - 2', '              - 3', '      - []'));
  });
});

test.each([
  ['1.5E-7', '0.00000015'],
  ['1E+3', '1000'],
  ['1.10', '1.1'],
  ['1e21', '1000000000000000000000'],
])('a numeric default of %s is written in plain digits', (stated, written) => {
  const field = CedarBuilders.numericFieldBuilder().withSchemaName('N').withDefaultValue(stated).build();
  expect(jsonOf(field)._valueConstraints.defaultValue).toBe(written);
  expect(yamlOf(field)).toContain(`default: ${written}\n`);
});
