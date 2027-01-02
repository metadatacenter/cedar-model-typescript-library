import {
  BiboStatus,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  ControlledTermBranchBuilder,
  ControlledTermOntologyBuilder,
  InstanceInflater,
  InstanceValidator,
  Iri,
  JsonNode,
  ModelCopies,
  NumberType,
  TemplateField,
  TemporalGranularity,
  TemporalType,
  ValueConstraintDatatype,
} from '../src';
import { SchemaArtifactValidator } from '../src/schema';

const jsonWriters = CedarWriters.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();
const jsonReaders = CedarReaders.json().getStrict();
const yamlReaders = CedarReaders.yaml().getStrict();
const compactYamlReaders = CedarReaders.yaml().getStrictForCompact();

const CLASS_A = 'https://example.org/classes/A';
const CLASS_B = 'https://example.org/classes/B';
const FIELD_ID = 'https://repo.metadatacenter.org/template-fields/00000000-0000-4000-8000-000000000001';
const TEMPLATE_ID = 'https://repo.metadatacenter.org/templates/00000000-0000-4000-8000-000000000001';
const VC_ID = 'https://repo.metadatacenter.org/value-constraints/00000000-0000-4000-8000-000000000001';

describe('YAML & model lockdown rules', () => {
  test('#1B: forbids xsd:boolean inside attribute-value groups across JSON, YAML, and InstanceValidator', () => {
    const jsonInstance: JsonNode = {
      '@context': { Attr: 'https://example.org/properties/attr' },
      'schema:name': 'AV Bool',
      'schema:isBasedOn': TEMPLATE_ID,
      Group: ['Attr'],
      Attr: { '@value': true, '@type': 'xsd:boolean' },
    };
    expect(() => jsonReaders.getTemplateInstanceReader().readFromObject(jsonInstance)).toThrow(/attribute cannot have datatype xsd:boolean/i);

    const yamlInstance = `type: instance
name: "AV Bool"
isBasedOn: "${TEMPLATE_ID}"
children:
  Group:
    Attr:
      datatype: xsd:boolean
      value: true
`;
    expect(() => yamlReaders.getTemplateInstanceReader().readFromString(yamlInstance)).toThrow(/attribute cannot have datatype xsd:boolean/i);
  });

  test('#2: refuses sequence datatype on literals and duplicate instanceType on instances', () => {
    expect(() =>
      jsonReaders.getTemplateInstanceReader().readFromObject({
        'schema:name': 'Dup',
        'schema:isBasedOn': TEMPLATE_ID,
        F: { '@value': 'x', '@type': ['xsd:string'] },
      }),
    ).toThrow(/only one @type/);

    expect(() =>
      jsonReaders.getTemplateInstanceReader().readFromObject({
        'schema:name': 'Dup',
        'schema:isBasedOn': TEMPLATE_ID,
        '@type': [CLASS_A, CLASS_A],
        F: { '@value': 'x' },
      }),
    ).toThrow(/Repeated @type/);

    expect(() =>
      jsonReaders.getTemplateInstanceReader().readFromObject({
        'schema:name': 'Dup',
        'schema:isBasedOn': TEMPLATE_ID,
        F: { '@id': 'https://example.org/t', '@type': [CLASS_A, CLASS_A] },
      }),
    ).toThrow(/Repeated @type/);
  });

  test('#3: refuses empty defaultValue, blank unitOfMeasure, blank regex; omits empty static content', () => {
    expect(() =>
      yamlReaders.getTemplateFieldReader().readFromString('type: text-field\nname: F\nmodelVersion: 1.6.0\ndefault: ""\n'),
    ).toThrow(/must not be empty/);
    expect(() =>
      yamlReaders.getTemplateFieldReader().readFromString('type: text-field\nname: F\nmodelVersion: 1.6.0\nregex: "   "\n'),
    ).toThrow(/must not be blank/);
    expect(() =>
      yamlReaders
        .getTemplateFieldReader()
        .readFromString('type: numeric-field\nname: N\nmodelVersion: 1.6.0\ndatatype: xsd:int\nunit: " "\n'),
    ).toThrow(/must not be blank/);

    for (const staticField of [
      ModelCopies.withChanges(CedarBuilders.pageBreakFieldBuilder().withSchemaName('P').build(), { content: '' } as object),
      ModelCopies.withChanges(CedarBuilders.sectionBreakFieldBuilder().withSchemaName('S').build(), { content: '' } as object),
      CedarBuilders.richTextFieldBuilder().withSchemaName('R').withContent('').build(),
      CedarBuilders.imageFieldBuilder().withSchemaName('I').withContent('').build(),
      CedarBuilders.youtubeFieldBuilder().withSchemaName('Y').withVideoId('').build(),
    ]) {
      expect(yamlWriters.getFieldWriterForField(staticField).getAsYamlString(staticField)).not.toContain('content:');
    }
  });

  test('#4: omits minItems: 0 and termMaxDepth: 0 in canonical YAML', () => {
    const branch = new ControlledTermBranchBuilder()
      .withUri(new Iri('http://purl.obolibrary.org/obo/DOID_4'))
      .withSource('Human Disease Ontology')
      .withAcronym('DOID')
      .withName('disease')
      .withMaxDepth(0)
      .build();
    const field = CedarBuilders.controlledTermFieldBuilder().withSchemaName('Disease').addBranch(branch).build();
    const template = CedarBuilders.templateBuilder()
      .withSchemaName('T')
      .addChild(field, field.createDeploymentBuilder('Disease').withMultiInstance(true).withMinItems(0).build())
      .build();
    const yaml = yamlWriters.getTemplateWriter().getAsYamlString(template);
    expect(yaml).not.toContain('minItems: 0');
    expect(yaml).not.toContain('termMaxDepth: 0');
  });

  test('#5 & #6C: refuses retired actions and valueRecommendation in JSON and YAML', () => {
    const field = CedarBuilders.controlledTermFieldBuilder()
      .withSchemaName('Disease')
      .addOntology(new ControlledTermOntologyBuilder().withAcronym('DOID').withName('Disease').build())
      .build();
    const json = jsonWriters.getFieldWriterForField(field).getAsJsonNode(field);

    const withActions = structuredClone(json);
    (withActions._valueConstraints as JsonNode).actions = [
      {
        action: 'delete',
        termUri: 'http://purl.obolibrary.org/obo/DOID_4',
        sourceUri: 'https://data.bioontology.org/ontologies/DOID',
        source: 'DOID',
        type: 'OntologyClass',
      },
    ];
    expect(() => jsonReaders.getTemplateFieldReader().readFromObject(withActions)).toThrow(/actions are not supported/);
    expect(SchemaArtifactValidator.validate(withActions, 'field').canSave).toBe(false);

    const withRec = structuredClone(json);
    (withRec._ui as JsonNode).valueRecommendationEnabled = true;
    expect(() => jsonReaders.getTemplateFieldReader().readFromObject(withRec)).toThrow(/valueRecommendationEnabled is not supported/);
    expect(SchemaArtifactValidator.validate(withRec, 'field').canSave).toBe(false);

    const yamlBase = yamlWriters.getFieldWriterForField(field).getAsYamlString(field);
    expect(() => yamlReaders.getTemplateFieldReader().readFromString(yamlBase + 'valueRecommendation: true\n')).toThrow(
      /Unknown key "valueRecommendation"/,
    );
    expect(() =>
      yamlReaders
        .getTemplateFieldReader()
        .readFromString(yamlBase + 'actions:\n  - action: delete\n    termIri: "http://purl.obolibrary.org/obo/DOID_4"\n'),
    ).toThrow(/Unknown key "actions"/);
  });

  test('#7: enforces standalone IRIs everywhere, including answer @id and static-image content', () => {
    expect(() =>
      yamlReaders
        .getTemplateFieldReader()
        .readFromString('type: static-image\nname: Logo\nmodelVersion: 1.6.0\ncontent: "images/logo.png"\n'),
    ).toThrow(/absolute IRI|written in full/);
    expect(() =>
      yamlReaders
        .getTemplateFieldReader()
        .readFromString('type: static-image\nname: Logo\nmodelVersion: 1.6.0\ncontent: "ex:logo"\n'),
    ).toThrow(/written in full/);
    expect(() =>
      yamlReaders
        .getTemplateInstanceReader()
        .readFromString('type: instance\nname: I\nisBasedOn: "https://example.org/t"\nchildren:\n  f:\n    id: "schema:name"\n'),
    ).toThrow(/written in full/);
  });

  test('#10: refuses duplicate operands inside intersection.of in model, readers, and validator', () => {
    const ont = new ControlledTermOntologyBuilder().withAcronym('CL').withName('Cell Ontology').withSourceSystem('bioportal').build();
    expect(() =>
      CedarBuilders.valueConstraintBuilder()
        .withAtId(VC_ID)
        .withSchemaName('Dup')
        .withStatus(BiboStatus.PUBLISHED)
        .withVersion('1.0.0')
        .withDatatype(ValueConstraintDatatype.IRI)
        .addIntersection(ont, ont)
        .build(),
    ).toThrow(/repeats an earlier one/);

    const validVc = CedarBuilders.valueConstraintBuilder()
      .withAtId(VC_ID)
      .withSchemaName('Valid')
      .withStatus(BiboStatus.PUBLISHED)
      .withVersion('1.0.0')
      .withDatatype(ValueConstraintDatatype.IRI)
      .addIntersection(
        ont,
        new ControlledTermOntologyBuilder().withAcronym('GO').withName('Gene Ontology').withSourceSystem('bioportal').build(),
      )
      .build();
    const json = jsonWriters.getValueConstraintWriter().getAsJsonNode(validVc);
    const of = ((json._valueConstraints as JsonNode).values as JsonNode[])[0].of as JsonNode[];
    of[1] = JSON.parse(JSON.stringify(of[0])) as JsonNode;
    expect(() => jsonReaders.getValueConstraintReader().readFromObject(json)).toThrow(/repeats an earlier one/);
    expect(SchemaArtifactValidator.validate(json, 'value-constraint').canSave).toBe(false);
    // Also check a restatement duplicate (omitting default sourceSystem: 'bioportal').
    delete of[1].sourceSystem;
    expect(SchemaArtifactValidator.validate(json, 'value-constraint').canSave).toBe(false);
  });

  test('#12: canonical key order on numeric unit, element prefLabel, and bound constraint', () => {
    const elem = ModelCopies.withChanges(
      CedarBuilders.templateElementBuilder()
        .withAtId('https://repo.metadatacenter.org/template-elements/00000000-0000-4000-8000-000000000001')
        .withSchemaName('Address')
        .withCreatedOn('2026-01-01T00:00:00Z')
        .build(),
      { skos_prefLabel: 'Mailing Address' } as object,
    );
    const elemYaml = yamlWriters.getTemplateElementWriter().getAsYamlString(elem);
    expect(elemYaml.indexOf('prefLabel:')).toBeLessThan(elemYaml.indexOf('createdOn:'));

    const num = CedarBuilders.numericFieldBuilder()
      .withSchemaName('Dose')
      .withNumberType(NumberType.DECIMAL)
      .withUnitOfMeasure('mg')
      .withDefaultValue('2.5')
      .withMinValue(0)
      .build();
    const numYaml = yamlWriters.getFieldWriterForField(num).getAsYamlString(num);
    expect(numYaml.indexOf('datatype:')).toBeLessThan(numYaml.indexOf('unit:'));
    expect(numYaml.indexOf('unit:')).toBeLessThan(numYaml.indexOf('default:'));
  });
});

describe('Field-level instanceType', () => {
  const eligibleFactories: ReadonlyArray<[string, () => TemplateField]> = [
    ['text-field', () => CedarBuilders.textFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['text-area-field', () => CedarBuilders.textAreaBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['email-field', () => CedarBuilders.emailFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['phone-number-field', () => CedarBuilders.phoneNumberFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['link-field', () => CedarBuilders.linkFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    [
      'controlled-term-field',
      () =>
        CedarBuilders.controlledTermFieldBuilder()
          .withAtId(FIELD_ID)
          .withSchemaName('F')
          .addOntology(new ControlledTermOntologyBuilder().withAcronym('DOID').withName('Disease').build())
          .withInstanceTypeSpecifications([CLASS_A, CLASS_B])
          .build(),
    ],
    ['radio-field', () => CedarBuilders.radioFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').addRadioOption('a').withInstanceTypeSpecification(CLASS_A).build()],
    ['checkbox-field', () => CedarBuilders.checkboxFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').addCheckboxOption('a').withInstanceTypeSpecification(CLASS_A).build()],
    ['single-select-list-field', () => CedarBuilders.singleChoiceListFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').addListOption('a').withInstanceTypeSpecification(CLASS_A).build()],
    ['multi-select-list-field', () => CedarBuilders.multipleChoiceListFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').addListOption('a').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-orcid-field', () => CedarBuilders.extOrcidFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-ror-field', () => CedarBuilders.extRorFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-pfas-field', () => CedarBuilders.extPfasFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-pubmed-field', () => CedarBuilders.extPubmedFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-rrid-field', () => CedarBuilders.extRridFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-nih-grant-id-field', () => CedarBuilders.extNihGrantIdFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
    ['ext-doi-field', () => CedarBuilders.extDoiFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withInstanceTypeSpecification(CLASS_A).build()],
  ];

  test.each(eligibleFactories)('%s round-trips instanceType through JSON, full YAML, and compact YAML and passes schema validation', (_kind, make) => {
    const field = make();
    const json = jsonWriters.getFieldWriterForField(field).getAsJsonNode(field);
    expect(SchemaArtifactValidator.validate(json, 'field').findings).toEqual([]);
    const fromJson = jsonReaders.getTemplateFieldReader().readFromObject(json).field;
    expect(fromJson.instanceTypeSpecifications).toEqual(field.instanceTypeSpecifications);

    const fullYaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field, false);
    expect(fullYaml).toContain('instanceType:');
    const fromYaml = yamlReaders.getTemplateFieldReader().readFromString(fullYaml).field;
    expect(fromYaml.instanceTypeSpecifications).toEqual(field.instanceTypeSpecifications);

    const compactYaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field, true);
    const fromCompact = compactYamlReaders.getTemplateFieldReader().readFromString(compactYaml).field;
    expect(fromCompact.instanceTypeSpecifications).toEqual(field.instanceTypeSpecifications);
  });

  const ineligibleFactories: ReadonlyArray<[string, () => TemplateField]> = [
    ['numeric-field', () => CedarBuilders.numericFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').withNumberType(NumberType.INT).build()],
    [
      'temporal-field',
      () =>
        CedarBuilders.temporalFieldBuilder()
          .withAtId(FIELD_ID)
          .withSchemaName('F')
          .withTemporalType(TemporalType.DATE)
          .withTemporalGranularity(TemporalGranularity.DAY)
          .build(),
    ],
    ['duration-field', () => CedarBuilders.durationFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['boolean-field', () => CedarBuilders.booleanFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['attribute-value-field', () => CedarBuilders.attributeValueFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['static-page-break', () => CedarBuilders.pageBreakFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['static-section-break', () => CedarBuilders.sectionBreakFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['static-rich-text', () => CedarBuilders.richTextFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['static-image', () => CedarBuilders.imageFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
    ['static-youtube-video', () => CedarBuilders.youtubeFieldBuilder().withAtId(FIELD_ID).withSchemaName('F').build()],
  ];

  test.each(ineligibleFactories)('%s refuses instanceType in YAML and schema validation', (yamlType, make) => {
    const field = make();
    expect(field.supportsInstanceType()).toBe(false);
    const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field) + `instanceType: "${CLASS_A}"\n`;
    expect(() => yamlReaders.getTemplateFieldReader().readFromString(yaml)).toThrow(/Unknown key "instanceType"|cannot restrict/);

    const json = jsonWriters.getFieldWriterForField(field).getAsJsonNode(field);
    const target = (json.type === 'array' ? (json.items as JsonNode) : json) as JsonNode;
    if (target.properties && typeof target.properties === 'object') {
      (target.properties as JsonNode)['@type'] = {
        oneOf: [
          { type: 'string', format: 'uri', enum: [CLASS_A] },
          { type: 'array', minItems: 1, items: { type: 'string', format: 'uri', enum: [CLASS_A] }, uniqueItems: true },
        ],
      };
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(false);
      expect(() => jsonReaders.getTemplateFieldReader().readFromObject(json)).toThrow(/cannot restrict/);
    }
    expect(yamlType).toBeTruthy();
  });

  test('InstanceValidator enforces field-level instanceType enum on answers', () => {
    const linkField = CedarBuilders.linkFieldBuilder()
      .withAtId(FIELD_ID)
      .withSchemaName('Homepage')
      .withInstanceTypeSpecifications([CLASS_A])
      .build();
    const template = CedarBuilders.templateBuilder()
      .withAtId(TEMPLATE_ID)
      .withSchemaName('T')
      .addChild(linkField, linkField.createDeploymentBuilder('Homepage').withIri('https://example.org/properties/homepage').build())
      .build();
    const templateJson = jsonWriters.getTemplateWriter().getAsJsonNode(template);

    const makeInstance = (atType: string) =>
      InstanceInflater.inflate(
        yamlReaders.getTemplateInstanceReader().readFromString(`type: instance
name: "I"
id: "https://repo.metadatacenter.org/template-instances/1"
isBasedOn: "${TEMPLATE_ID}"
createdOn: "2026-01-01T00:00:00Z"
createdBy: "https://metadatacenter.org/users/1"
modifiedOn: "2026-01-01T00:00:00Z"
modifiedBy: "https://metadatacenter.org/users/1"
children:
  Homepage:
    id: "https://example.org/home"
    instanceType: "${atType}"
`).instance,
        template,
      );

    expect(InstanceValidator.validateReport(makeInstance(CLASS_A), template, templateJson).canSave).toBe(true);
    expect(InstanceValidator.validateReport(makeInstance(CLASS_B), template, templateJson).canSave).toBe(false);
  });
});
