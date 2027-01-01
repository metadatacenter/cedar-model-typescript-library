import { SchemaArtifactValidator } from '../src/schema';
import {
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  JsonSourcePolicy,
  ChildDeploymentInfoAlwaysMultipleBuilder,
  ControlledTermOntologyBuilder,
} from '../src';
import { schemaFormats } from '../src/org/metadatacenter/model/cedar/validation/SchemaFormats';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const writers = CedarWriters.json().getStrict();
const source = () =>
  writers
    .getTemplateWriter()
    .getAsJsonNode(CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema definition').build()) as any;

test('validates a raw document without dropping retained content', () => {
  const artifact = source();
  expect(SchemaArtifactValidator.structure(artifact)).toMatchObject({ canSave: true, findings: [] });
  artifact._ui.pages = [];
  const before = JsonSourcePolicy.stringify(artifact);
  expect(SchemaArtifactValidator.structure(artifact).findings).toEqual(
    expect.arrayContaining([expect.objectContaining({ path: '/_ui/pages', code: 'schema.additionalProperties' })]),
  );
  expect(JsonSourcePolicy.stringify(artifact)).toBe(before);
});

test('checks field and element roots and refuses a mismatched requested kind', () => {
  const element = writers
    .getTemplateElementWriter()
    .getAsJsonNode(CedarBuilders.templateElementBuilder().withSchemaName('Sample').withDescription('Schema definition').build());
  const model = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema definition').build();
  const field = writers.getFieldWriterForField(model).getAsJsonNode(model);
  expect(SchemaArtifactValidator.structure(element, 'element').canSave).toBe(true);
  expect(SchemaArtifactValidator.structure(field, 'field').canSave).toBe(true);
  expect(SchemaArtifactValidator.structure(element, 'template').canSave).toBe(false);
  expect(SchemaArtifactValidator.structure(field, 'element').canSave).toBe(false);
});

test.each([null, [], {}, { '@type': 'foreign' }])('refuses incomplete input %j', (value) => {
  expect(SchemaArtifactValidator.structure(value).canSave).toBe(false);
});

test('refuses non-JSON numbers and cycles without mutating the document', () => {
  const artifact = source();
  artifact.extra = NaN;
  expect(SchemaArtifactValidator.structure(artifact).canSave).toBe(false);
  artifact.extra = artifact;
  expect(SchemaArtifactValidator.structure(artifact).canSave).toBe(false);
});

test('checks original exact numbers without rounding the artifact', () => {
  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema definition').build();
  const field = CedarBuilders.numericFieldBuilder().withSchemaName('Value').withDescription('Schema definition').build();
  template = template.withChild(field, field.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build());
  const artifact: any = writers.getTemplateWriter().getAsJsonNode(template);
  const text = JsonSourcePolicy.stringify(artifact).replace('"requiredValue":false', '"requiredValue":false,"maxValue":9007199254740993.1');
  const exact = JsonSourcePolicy.parse(text);
  expect(SchemaArtifactValidator.structure(exact).canSave).toBe(true);
  expect(JsonSourcePolicy.stringify(exact)).toBe(text);
});

test.each([2147483648, 9007199254740992, 1.5, -1])('refuses occurrence %s in both raw schemas and the model', (limit) => {
  const field = CedarBuilders.checkboxFieldBuilder()
    .withSchemaName('Value')
    .withDescription('Schema definition')
    .addCheckboxOption('A')
    .build();
  expect(() => (field.createDeploymentBuilder('Value') as ChildDeploymentInfoAlwaysMultipleBuilder).withMaxItems(limit).build()).toThrow();
  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema definition').build();
  template = template.withChild(
    field,
    (field.createDeploymentBuilder('Value') as ChildDeploymentInfoAlwaysMultipleBuilder)
      .withIri('https://example.org/properties/value')
      .withMaxItems(2147483647)
      .build(),
  );
  const artifact: any = writers.getTemplateWriter().getAsJsonNode(template);
  expect(SchemaArtifactValidator.structure(artifact).canSave).toBe(true);
  artifact.properties.Value.maxItems = limit;
  expect(SchemaArtifactValidator.structure(artifact).canSave).toBe(false);
  expect(() => CedarReaders.json().getStrict().getTemplateReader().readFromObject(artifact)).toThrow();
});

test('runs raw default-value checks after structural validation', () => {
  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema definition').build();
  const field = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema definition').build();
  template = template.withChild(field, field.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build());
  const artifact: any = writers.getTemplateWriter().getAsJsonNode(template);
  Object.assign(artifact.properties.Value._valueConstraints, { minLength: 3, defaultValue: 'a' });
  expect(SchemaArtifactValidator.structure(artifact).canSave).toBe(true);
  expect(SchemaArtifactValidator.validate(artifact).canSave).toBe(false);
});

test('formats accept the shared Java reader forms and reject malformed values', () => {
  expect(schemaFormats.uri.validate('https://example.org/x')).toBe(true);
  expect(schemaFormats.uri.validate('')).toBe(true);
  expect(schemaFormats.uri.validate('a b')).toBe(false);
  expect(schemaFormats['date-time'].validate('2026-10-22T12:34:56Z')).toBe(true);
  expect(schemaFormats['date-time'].validate('2026-10-22T12:34:56.123456789+01:00')).toBe(true);
  expect(schemaFormats['date-time'].validate('2026-10-22')).toBe(false);
});

test('a duplicate ontology does not implicate the controlled default or require duration rules', () => {
  const field = CedarBuilders.controlledTermFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  const template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
  const artifact: any = writers
    .getTemplateWriter()
    .getAsJsonNode(
      template.withChild(field, field.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build()),
    );
  const rules = artifact.properties.Value._valueConstraints;
  const ontology = { acronym: 'DOID', name: 'Disease Ontology', uri: 'https://data.bioontology.org/ontologies/DOID' };
  rules.ontologies = [ontology];
  rules.defaultValue = { termUri: 'http://purl.obolibrary.org/obo/DOID_162', 'rdfs:label': 'cancer' };
  expect(SchemaArtifactValidator.structure(artifact).findings).toEqual([]);
  rules.ontologies.push({ ...ontology });
  const result = SchemaArtifactValidator.structure(artifact);
  expect(result.canSave).toBe(false);
  expect(result.findings).toEqual([
    expect.objectContaining({ path: '/properties/Value/_valueConstraints/ontologies', code: 'schema.uniqueItems' }),
  ]);
});

test('a Boolean default reports its own type error without errors from other field types', () => {
  const field = CedarBuilders.booleanFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  const artifact: any = writers.getFieldWriterForField(field).getAsJsonNode(field);
  expect(SchemaArtifactValidator.structure(artifact).canSave).toBe(true);
  artifact._valueConstraints.defaultValue = 'false';
  const result = SchemaArtifactValidator.structure(artifact);
  expect(result.canSave).toBe(false);
  expect(result.findings).toEqual([expect.objectContaining({ path: '/_valueConstraints/defaultValue', code: 'schema.type' })]);
});

test('a malformed duration bound reports only the duration rule and still blocks saving', () => {
  const field = CedarBuilders.durationFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  const artifact: any = writers.getFieldWriterForField(field).getAsJsonNode(field);
  artifact._valueConstraints.minValue = 45;
  const result = SchemaArtifactValidator.structure(artifact);
  expect(result.canSave).toBe(false);
  expect(result.findings).toEqual([expect.objectContaining({ path: '/_valueConstraints/minValue', code: 'schema.type' })]);
});

test('a nested language error reports only the applicable field schema, not every oneOf alternative', () => {
  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
  const field = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  template = template.withChild(field, field.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build());
  const artifact: any = writers.getTemplateWriter().getAsJsonNode(template);
  artifact.properties.Value['@context']['@language'] = 42;
  expect(SchemaArtifactValidator.structure(artifact).findings).toEqual([
    expect.objectContaining({ path: '/properties/Value/@context/@language', code: 'schema.type' }),
  ]);
});

// The meta-schemas take any string here. Java's reader refuses one that is not an IRI reference, and the
// server applies the reader to every write.
test('a malformed language cannot be saved, wherever the artifact states it', () => {
  const text = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  const element = CedarBuilders.templateElementBuilder().withSchemaName('Part').withDescription('Schema').build();
  const part = element.withChild(text, text.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build());
  const template = CedarBuilders.templateBuilder()
    .withSchemaName('Study')
    .withDescription('Schema')
    .build()
    .withChild(part, part.createDeploymentBuilder('Part').withIri('https://example.org/properties/part').build());
  const stated = (language: string) => {
    const artifact: any = writers.getTemplateWriter().getAsJsonNode(template);
    const places = [artifact, artifact.properties.Part, artifact.properties.Part.properties.Value];
    for (const place of places) place['@context']['@language'] = language;
    return SchemaArtifactValidator.structure(artifact);
  };
  expect(stated('a b').findings.map(({ path }) => path)).toEqual([
    '/@context/@language',
    '/properties/Part/@context/@language',
    '/properties/Part/properties/Value/@context/@language',
  ]);
  for (const language of ['a b', 'en ', 'a\u00a0b']) expect(stated(language).canSave).toBe(false);
  for (const language of ['en', 'en-GB', 'zh-Hant-TW']) expect(stated(language)).toMatchObject({ canSave: true, findings: [] });
});

test('a literal field must declare required and @value, while controlled-term textfields use the IRI schema', () => {
  const model = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  const base: any = structuredClone(writers.getFieldWriterForField(model).getAsJsonNode(model));

  // Missing required on literal field is refused standalone, in an element, and in a template.
  const noRequired: any = structuredClone(base);
  delete noRequired.required;
  expect(SchemaArtifactValidator.structure(noRequired, 'field').canSave).toBe(false);

  // @id without @value on an unconstrained literal textfield is refused standalone, in an element, and in a template.
  const idOnly: any = structuredClone(base);
  delete idOnly.properties['@value'];
  idOnly.properties['@id'] = { type: 'string', format: 'uri' };
  expect(SchemaArtifactValidator.structure(idOnly, 'field').canSave).toBe(false);

  // Adding a controlled-term constraint routes the textfield to iri-field-meta-schema (required optional, @id valid, @value disallowed).
  const controlled: any = structuredClone(idOnly);
  delete controlled.required;
  delete controlled.properties['@language'];
  controlled._valueConstraints.classes = [
    {
      uri: 'http://purl.obolibrary.org/obo/DOID_4',
      prefLabel: 'disease',
      type: 'OntologyClass',
      label: 'disease',
      source: 'DOID',
    },
  ];
  expect(SchemaArtifactValidator.structure(controlled, 'field').canSave).toBe(true);
  const controlledWithValue: any = structuredClone(controlled);
  controlledWithValue.properties['@value'] = { type: ['string', 'null'] };
  expect(SchemaArtifactValidator.structure(controlledWithValue, 'field').canSave).toBe(false);

  // Verify the same rules nested in an element and in a template.
  let element = CedarBuilders.templateElementBuilder().withSchemaName('Part').withDescription('Schema').build();
  element = element.withChild(model, model.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build());
  const elMissingReq: any = structuredClone(writers.getTemplateElementWriter().getAsJsonNode(element));
  delete elMissingReq.properties.Value.required;
  expect(SchemaArtifactValidator.structure(elMissingReq, 'element').canSave).toBe(false);
  const elIdOnly: any = structuredClone(writers.getTemplateElementWriter().getAsJsonNode(element));
  delete elIdOnly.properties.Value.properties['@value'];
  elIdOnly.properties.Value.properties['@id'] = { type: 'string', format: 'uri' };
  expect(SchemaArtifactValidator.structure(elIdOnly, 'element').canSave).toBe(false);
  const elControlled: any = structuredClone(writers.getTemplateElementWriter().getAsJsonNode(element));
  elControlled.properties.Value = structuredClone(controlled);
  expect(SchemaArtifactValidator.structure(elControlled, 'element').canSave).toBe(true);

  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
  template = template.withChild(model, model.createDeploymentBuilder('Value').withIri('https://example.org/properties/value').build());
  const tplMissingReq: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
  delete tplMissingReq.properties.Value.required;
  expect(SchemaArtifactValidator.structure(tplMissingReq, 'template').canSave).toBe(false);
  const tplIdOnly: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
  delete tplIdOnly.properties.Value.properties['@value'];
  tplIdOnly.properties.Value.properties['@id'] = { type: 'string', format: 'uri' };
  expect(SchemaArtifactValidator.structure(tplIdOnly, 'template').canSave).toBe(false);
  const tplControlled: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
  tplControlled.properties.Value = structuredClone(controlled);
  expect(SchemaArtifactValidator.structure(tplControlled, 'template').canSave).toBe(true);
});

// The Java validator's verdicts in ReaderRuleValidationTest: a static field's identifier is text, and its
// alternative labels are a list of text, because the Java reader refuses any other value there.
test.each([
  ['schema:identifier', 'S-1', true],
  ['schema:identifier', 3, false],
  ['schema:identifier', 3.5, false],
  ['schema:identifier', true, false],
  ['skos:altLabel', [], true],
  ['skos:altLabel', ['Part one', 'Opening'], true],
  ['skos:altLabel', 3, false],
  ['skos:altLabel', [3], false],
  ['skos:altLabel', ['Part one', 3], false],
])('a static field whose %s is %j can be saved: %s', (key, value, valid) => {
  const model = CedarBuilders.sectionBreakFieldBuilder().withSchemaName('Part').withDescription('Schema').build();
  const standalone: any = structuredClone(writers.getFieldWriterForField(model).getAsJsonNode(model));
  standalone[key] = value;
  expect(SchemaArtifactValidator.structure(standalone, 'field').canSave).toBe(valid);

  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
  template = template.withChild(model, model.createDeploymentBuilder('Part').build());
  const nested: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
  nested.properties.Part[key] = value;
  expect(SchemaArtifactValidator.structure(nested).canSave).toBe(valid);
});

// Java's meta-schemas, vendored under their lock, list the input types each field schema admits.
describe('a field is held to the meta-schema its input type belongs to', () => {
  const inputTypes = (name: string): string[] =>
    JSON.parse(readFileSync(join(__dirname, '../itest/resources/meta-schemas', `${name}-field-meta-schema.json`), 'utf8')).definitions[
      `${name}FieldUIContent`
    ].properties.inputType.enum;
  const text = CedarBuilders.textFieldBuilder().withSchemaName('Answer').build();
  const literalField = () => JSON.parse(writers.getFieldWriterForField(text).getAsJsonString(text));
  const missingIdentifier = (inputType: string): boolean => {
    const field = literalField();
    field._ui.inputType = inputType;
    return SchemaArtifactValidator.structure(field, 'field').findings.some(
      (finding) => finding.code === 'schema.required' && finding.path === '/properties/@id',
    );
  };

  test.each(inputTypes('iri').filter((t) => t !== 'textfield'))('a literal field relabelled %s must declare @id', (inputType) => {
    expect(missingIdentifier(inputType)).toBe(true);
  });

  test.each(inputTypes('literal'))('a literal field relabelled %s need not declare @id', (inputType) => {
    expect(missingIdentifier(inputType)).toBe(false);
  });
});

test('reports invalid nested pav:derivedFrom with the exact JSON pointer', () => {
  let template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
  const field = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
  template = template.withChild(field, field.createDeploymentBuilder('Value').build());
  const artifact: any = writers.getTemplateWriter().getAsJsonNode(template);
  artifact.properties.Value['pav:derivedFrom'] = 'not a uri';
  expect(SchemaArtifactValidator.structure(artifact).findings).toEqual(
    expect.arrayContaining([expect.objectContaining({ path: '/properties/Value/pav:derivedFrom', code: 'valueShape' })]),
  );
});

// The Java validator's verdicts, measured. Java's dot stops at U+0085 and JavaScript's does not. Java's \s
// matches ASCII whitespace alone, so a no-break space may stand in a link's address.
describe('the meta-schema patterns mean what they mean in Java', () => {
  // The meta-schema's name pattern takes some of these names, but an annotation key is an absolute IRI,
  // which none of them is, so the server refuses every one.
  test.each(['a b', 'a\u000bb', '', 'a\nb', 'a\r', 'a\u0085b', '\u0085', 'a\u2028b', 'a\u2029b'])(
    'a template annotation named %j cannot be saved',
    (name) => {
      const template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
      const json: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
      json['@context']._annotations = '@nest';
      json._annotations = { [name]: { '@value': 'value' } };
      const report = SchemaArtifactValidator.structure(json);
      expect(report.canSave).toBe(false);
      expect(report.findings).toContainEqual(
        expect.objectContaining({
          code: 'valueShape',
          path: `/_annotations/${name}`,
          message: 'An annotation key must be an absolute IRI.',
        }),
      );
    },
  );

  test('a template annotation keyed by an absolute IRI and nested by its @context can be saved', () => {
    const template = CedarBuilders.templateBuilder().withSchemaName('Study').withDescription('Schema').build();
    const json: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
    json['@context']._annotations = '@nest';
    json._annotations = { 'https://example.org/a': { '@value': 'value' } };
    expect(SchemaArtifactValidator.structure(json).canSave).toBe(true);
  });

  test.each([
    ['https://example.org/a', true],
    ['https://example.org/a\u00a0b', true],
    ['https://example.org/a\u2003b', true],
    ['https://example.org/a\ufeffb', true],
    ['https://example.org/a b', false],
    ['https://example.org/a\tb', false],
    ['https://example.org/a[b', false],
    ['https://user@example.org/a', false],
  ])('a landing page of %j can be saved: %s', (landingPage, valid) => {
    const field = CedarBuilders.controlledTermFieldBuilder()
      .withSchemaName('Disease')
      .withDescription('Schema')
      .addOntology(new ControlledTermOntologyBuilder().withAcronym('DOID').withName('Diseases').build())
      .build();
    const json: any = structuredClone(writers.getFieldWriterForField(field).getAsJsonNode(field));
    json._valueConstraints.ontologies[0].links = { landingPage };
    expect(SchemaArtifactValidator.structure(json, 'field').canSave).toBe(valid);
  });
});

describe('closes top-level additionalProperties and custom @context prefixes', () => {
  test('rejects undeclared top-level keys and custom @context prefixes across all schema artifact kinds', () => {
    const template: any = source();
    template.unexpectedKey = 'x';
    expect(SchemaArtifactValidator.structure(template, 'template').findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/unexpectedKey', code: 'schema.additionalProperties' })]),
    );
    delete template.unexpectedKey;
    template['@context'].openminds = 'https://openminds.om-i.org/vocab/';
    expect(SchemaArtifactValidator.structure(template, 'template').findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/@context/openminds', code: 'schema.additionalProperties' })]),
    );

    const element: any = structuredClone(
      writers
        .getTemplateElementWriter()
        .getAsJsonNode(CedarBuilders.templateElementBuilder().withSchemaName('Sample').withDescription('Schema').build()),
    );
    element.unexpectedKey = 'x';
    expect(SchemaArtifactValidator.structure(element, 'element').findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/unexpectedKey', code: 'schema.additionalProperties' })]),
    );
    delete element.unexpectedKey;
    element['@context'].openminds = 'https://openminds.om-i.org/vocab/';
    expect(SchemaArtifactValidator.structure(element, 'element').findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/@context/openminds', code: 'schema.additionalProperties' })]),
    );

    const literalModel = CedarBuilders.textFieldBuilder().withSchemaName('Value').withDescription('Schema').build();
    const literalField: any = structuredClone(writers.getFieldWriterForField(literalModel).getAsJsonNode(literalModel));
    literalField.unexpectedKey = 'x';
    expect(SchemaArtifactValidator.structure(literalField, 'field').canSave).toBe(false);
    delete literalField.unexpectedKey;
    literalField['@context'].openminds = 'https://openminds.om-i.org/vocab/';
    expect(SchemaArtifactValidator.structure(literalField, 'field').canSave).toBe(false);

    const iriModel = CedarBuilders.linkFieldBuilder().withSchemaName('Link').withDescription('Schema').build();
    const iriField: any = structuredClone(writers.getFieldWriterForField(iriModel).getAsJsonNode(iriModel));
    iriField.unexpectedKey = 'x';
    expect(SchemaArtifactValidator.structure(iriField, 'field').canSave).toBe(false);
    delete iriField.unexpectedKey;
    iriField['@context'].openminds = 'https://openminds.om-i.org/vocab/';
    expect(SchemaArtifactValidator.structure(iriField, 'field').canSave).toBe(false);

    const staticModel = CedarBuilders.sectionBreakFieldBuilder().withSchemaName('Break').withDescription('Schema').build();
    const staticField: any = structuredClone(writers.getFieldWriterForField(staticModel).getAsJsonNode(staticModel));
    staticField.unexpectedKey = 'x';
    expect(SchemaArtifactValidator.structure(staticField, 'field').canSave).toBe(false);
    delete staticField.unexpectedKey;
    staticField['@context'].openminds = 'https://openminds.om-i.org/vocab/';
    expect(SchemaArtifactValidator.structure(staticField, 'field').canSave).toBe(false);

    const attrModel = CedarBuilders.attributeValueFieldBuilder().withSchemaName('Attrs').withDescription('Schema').build();
    const templateWithNested = CedarBuilders.templateBuilder()
      .withSchemaName('Study')
      .withDescription('Schema')
      .addChild(attrModel, attrModel.createDeploymentBuilder('Attrs').build())
      .addChild(
        literalModel,
        literalModel.createDeploymentBuilder('Many').withIri('https://example.org/properties/many').withMultiInstance(true).build(),
      )
      .build();
    const withNested: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(templateWithNested));
    expect(SchemaArtifactValidator.structure(withNested, 'template').canSave).toBe(true);

    withNested.properties.Attrs.unexpectedKey = 'x';
    expect(SchemaArtifactValidator.structure(withNested, 'template').canSave).toBe(false);
    delete withNested.properties.Attrs.unexpectedKey;

    withNested.properties.Many.unexpectedWrapperKey = 'x';
    expect(SchemaArtifactValidator.structure(withNested, 'template').canSave).toBe(false);
  });
});

describe('requires absolute child property IRIs on ordinary fields and elements', () => {
  test('refuses missing property IRI on ordinary child field, nested element, and standalone element child while exempting static and attribute-value children', () => {
    const text = CedarBuilders.textFieldBuilder().withSchemaName('Title').withDescription('Schema').build();
    const element = CedarBuilders.templateElementBuilder()
      .withSchemaName('Address')
      .withDescription('Schema')
      .addChild(text, text.createDeploymentBuilder('Street').withIri('https://example.org/properties/street').build())
      .build();
    const staticField = CedarBuilders.sectionBreakFieldBuilder().withSchemaName('Section').withDescription('Schema').build();
    const avField = CedarBuilders.attributeValueFieldBuilder().withSchemaName('Extra').withDescription('Schema').build();

    const validTemplate = CedarBuilders.templateBuilder()
      .withSchemaName('Study')
      .withDescription('Schema')
      .addChild(text, text.createDeploymentBuilder('Title').withIri('https://example.org/properties/title').build())
      .addChild(element, element.createDeploymentBuilder('Address').withIri('https://example.org/properties/address').build())
      .addChild(staticField, staticField.createDeploymentBuilder('Section').build())
      .addChild(avField, avField.createDeploymentBuilder('Extra').build())
      .build();
    const validJson: any = structuredClone(writers.getTemplateWriter().getAsJsonNode(validTemplate));
    expect(SchemaArtifactValidator.structure(validJson, 'template')).toMatchObject({ canSave: true, findings: [] });

    const missingFieldIri: any = structuredClone(validJson);
    delete missingFieldIri.properties['@context'].properties.Title;
    expect(SchemaArtifactValidator.structure(missingFieldIri, 'template').findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/properties/@context/properties/Title', code: 'valueShape' })]),
    );

    const missingElementIri: any = structuredClone(validJson);
    delete missingElementIri.properties['@context'].properties.Address;
    expect(SchemaArtifactValidator.structure(missingElementIri, 'template').findings).toEqual(
      expect.arrayContaining([expect.objectContaining({ path: '/properties/@context/properties/Address', code: 'valueShape' })]),
    );

    const missingNestedIri: any = structuredClone(validJson);
    delete missingNestedIri.properties.Address.properties['@context'].properties.Street;
    expect(SchemaArtifactValidator.structure(missingNestedIri, 'template').findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: '/properties/Address/properties/@context/properties/Street', code: 'valueShape' }),
      ]),
    );

    // Explicit attribute-value IRI is allowed if absolute and refused if relative.
    const explicitAvValid: any = structuredClone(validJson);
    explicitAvValid.properties['@context'].properties.Extra = { enum: ['https://example.org/properties/extra'] };
    expect(SchemaArtifactValidator.structure(explicitAvValid, 'template').canSave).toBe(true);

    const explicitAvInvalid: any = structuredClone(validJson);
    explicitAvInvalid.properties['@context'].properties.Extra = { enum: ['relative/extra'] };
    expect(SchemaArtifactValidator.structure(explicitAvInvalid, 'template').canSave).toBe(false);
  });
});

describe('a field that holds a list of answers is declared as an array', () => {
  const described = <T extends { withDescription(text: string): T; withSchemaName(name: string): T }>(builder: T, name: string): T =>
    builder.withSchemaName(name).withDescription('Schema definition');
  const checkbox = described(CedarBuilders.checkboxFieldBuilder(), 'Checks').addCheckboxOption('A').build();
  const multiple = described(CedarBuilders.multipleChoiceListFieldBuilder(), 'Multiple').addListOption('A').build();
  const single = described(CedarBuilders.singleChoiceListFieldBuilder(), 'Single').addListOption('A').build();
  const attributes = described(CedarBuilders.attributeValueFieldBuilder(), 'Attributes').build();
  const iri = (name: string) => `https://example.org/properties/${name.toLowerCase()}`;
  /** The three kinds and a single-choice list, in a template's own children and in those of an element it holds. */
  const document = (): any => {
    const fill = (container: any): any =>
      container
        .addChild(checkbox, checkbox.createDeploymentBuilder('Checks').withIri(iri('Checks')).build())
        .addChild(multiple, multiple.createDeploymentBuilder('Multiple').withIri(iri('Multiple')).build())
        .addChild(single, single.createDeploymentBuilder('Single').withIri(iri('Single')).build())
        .addChild(attributes, attributes.createDeploymentBuilder('Attributes').build());
    const element = fill(described(CedarBuilders.templateElementBuilder(), 'Group')).build();
    const template = fill(described(CedarBuilders.templateBuilder(), 'Study'))
      .addChild(element, element.createDeploymentBuilder('Group').withIri(iri('Group')).withMultiInstance(true).withMinItems(0).build())
      .build();
    return structuredClone(writers.getTemplateWriter().getAsJsonNode(template));
  };
  const paths = (artifact: any, kind: 'template' | 'element' = 'template') =>
    SchemaArtifactValidator.validate(artifact, kind)
      .findings.filter((finding) => finding.message.includes('must be declared as arrays'))
      .map((finding) => finding.path);

  test('the document as written can be saved', () => {
    expect(SchemaArtifactValidator.validate(document(), 'template')).toMatchObject({ canSave: true, findings: [] });
  });

  test.each(['Checks', 'Multiple', 'Attributes'])('%s declared as a single value is refused at every depth', (name) => {
    const top = document();
    top.properties[name] = top.properties[name].items;
    expect(paths(top)).toEqual([`/properties/${name}/type`]);
    expect(SchemaArtifactValidator.validate(top, 'template').canSave).toBe(false);
    const nested = document();
    const group = nested.properties.Group.items;
    group.properties[name] = group.properties[name].items;
    expect(paths(nested)).toEqual([`/properties/Group/properties/${name}/type`]);
    expect(paths(group, 'element')).toEqual([`/properties/${name}/type`]);
  });

  test('a list is judged by its multipleChoice, not by its input type', () => {
    const artifact = document();
    expect(paths(artifact)).toEqual([]);
    artifact.properties.Single._valueConstraints.multipleChoice = true;
    expect(paths(artifact)).toEqual(['/properties/Single/type']);
    artifact.properties.Multiple = artifact.properties.Multiple.items;
    artifact.properties.Multiple._valueConstraints.multipleChoice = false;
    expect(paths(artifact)).toEqual(['/properties/Single/type']);
  });

  test.each([checkbox, multiple])('a standalone field stays an object', (field) => {
    const artifact = structuredClone(writers.getFieldWriterForField(field as any).getAsJsonNode(field as any));
    expect(SchemaArtifactValidator.validate(artifact, 'field')).toMatchObject({ canSave: true, findings: [] });
  });

  const minimumPaths = (artifact: any, kind: 'template' | 'element' | 'field') => {
    const verdict = SchemaArtifactValidator.validate(artifact, kind);
    return verdict.findings.filter((finding) => finding.message.includes('minItems must be 0')).map((finding) => finding.path);
  };

  test('an attribute-value list with a minimum above 0 is refused at every depth, as the server refuses it', () => {
    const artifact = document();
    artifact.properties.Attributes.minItems = 1;
    artifact.properties.Group.items.properties.Attributes.minItems = 2;
    expect(minimumPaths(artifact, 'template')).toEqual([
      '/properties/Attributes/minItems',
      '/properties/Group/properties/Attributes/minItems',
    ]);
    expect(SchemaArtifactValidator.validate(artifact, 'template').canSave).toBe(false);
    expect(minimumPaths(artifact.properties.Group.items, 'element')).toEqual(['/properties/Attributes/minItems']);
  });

  test('a minimum of 0 on an attribute-value list, and one above 0 on the other lists, can be saved', () => {
    const artifact = document();
    artifact.properties.Attributes.minItems = 0;
    for (const name of ['Checks', 'Multiple']) artifact.properties[name].minItems = 1;
    expect(SchemaArtifactValidator.validate(artifact, 'template')).toMatchObject({ canSave: true, findings: [] });
  });

  test('a standalone attribute-value field inside a list takes the same minimum', () => {
    const field = document().properties.Attributes.items;
    const listed = (minItems: number) => ({ type: 'array', minItems, items: field });
    expect(SchemaArtifactValidator.validate(listed(0), 'field')).toMatchObject({ canSave: true, findings: [] });
    expect(minimumPaths(listed(1), 'field')).toEqual(['/minItems']);
  });
});
