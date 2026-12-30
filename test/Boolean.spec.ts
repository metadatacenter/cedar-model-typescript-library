import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BiboStatus,
  BooleanField,
  BooleanPolicy,
  resolveYamlSchema,
  CedarBuilders as B,
  CedarFieldType,
  CedarReaders,
  CedarWriters,
  FieldValuePolicy,
  InstanceDataBooleanAtom,
  InstanceDataTypedAtom,
  InstanceInflater,
  InstanceValidator,
  JsonNode,
  ModelCopies,
  NumberType,
  Template,
  TemplateField,
  TemplateInstance,
  ValidationPolicy,
  ValueConstraintDatatype,
  ValueConstraintResolver as V,
} from '../src';
import { UiInputType } from '../src/org/metadatacenter/model/cedar/types/wrapped-types/UiInputType';
import { YamlArtifactType } from '../src/org/metadatacenter/model/cedar/types/wrapped-types/YamlArtifactType';

const jr = CedarReaders.json().getStrict(),
  yr = CedarReaders.yaml().getStrict(),
  ycr = CedarReaders.yaml().getStrictForCompact(),
  jw = CedarWriters.json().getStrict(),
  yw = CedarWriters.yaml().getStrict();
const vcId = 'https://repo.metadatacenter.org/value-constraints/50000000-0000-4000-8000-000000000042';
const fieldId = 'https://repo.metadatacenter.org/template-fields/50000000-0000-4000-8000-000000000142';
const templateId = 'https://repo.metadatacenter.org/templates/50000000-0000-4000-8000-000000000242';
const QUESTION = 'Frozen before extraction';

const definition = (datatype = 'xsd:boolean', version = '1.2.2') =>
  B.valueConstraintBuilder()
    .withAtId(vcId)
    .withVersion(version)
    .withStatus(BiboStatus.PUBLISHED)
    .withSchemaName('Binary observation')
    .withSchemaDescription('Records whether a stated condition holds.')
    .withDatatype(datatype);
const binary = definition().build();
const question = () =>
  B.booleanFieldBuilder()
    .withAtId(fieldId)
    .withSchemaName(QUESTION)
    .withSchemaDescription('Was the specimen frozen before extraction?')
    .withDescription('Was the specimen frozen before extraction?');
const json = (field: TemplateField): JsonNode => jw.getFieldWriterForField(field).getAsJsonNode(field);
// The keys the Boolean contract owns. YAML carries no JSON Schema description, for any field kind.
const CONTRACT_KEYS = [
  '_ui',
  '_valueConstraints',
  '_valueConstraintRef',
  'properties',
  'required',
  'schema:schemaVersion',
  'schema:name',
  'schema:description',
];
const contract = (node: JsonNode) =>
  Object.fromEntries(CONTRACT_KEYS.filter((key) => Object.hasOwn(node, key)).map((key) => [key, node[key]]));
const yamlForms = (field: TemplateField): string[] => {
  const writer = yw.getFieldWriterForField(field);
  return [writer.getAsYamlString(field), writer.getAsYamlString(field, true), writer.getAsMinimalYamlString(field)];
};

interface AnswerCase {
  id: string;
  required: boolean;
  nodes: unknown[];
  valid: boolean;
  canSave: boolean;
  finding: string | null;
}
// Offline working cases until cedar-test-artifacts/contracts/boolean is published.
const fixture: {
  answers: AnswerCase[];
  yamlScalars: Array<{ text: string; answer: boolean | 'text' }>;
  xsdLexical: { accepted: Record<string, boolean>; refused: string[] };
} = JSON.parse(readFileSync(join(__dirname, 'fixtures/boolean-cases.json'), 'utf8'));

describe('Boolean policy boundaries', () => {
  test('only Boolean IRIs compact and only field-specific rules are admitted', () => {
    const expanded = 'http://www.w3.org/2001/XMLSchema#boolean';
    expect(BooleanPolicy.DATATYPE).toBe('xsd:boolean');
    expect(BooleanPolicy.isDatatype(expanded)).toBe(true);
    expect(BooleanPolicy.compact(expanded)).toBe('xsd:boolean');
    expect(BooleanPolicy.compact('xsd:string')).toBe('xsd:string');
    expect([...BooleanPolicy.fieldKeys].sort()).toEqual(['booleanType', 'defaultValue', 'recommendedValue', 'requiredValue']);
  });

  test('absence is allowed for defaults and a null answer leaves requiredness to the field', () => {
    for (const value of [true, false, null, undefined]) expect(() => BooleanPolicy.assertDefault(value)).not.toThrow();
    for (const value of [true, false, null]) expect(BooleanPolicy.validate(value)).toEqual([]);
    for (const value of [0, 1, 'false', 'true', '', {}]) {
      expect(() => BooleanPolicy.assertDefault(value)).toThrow('A Boolean default must be true or false.');
      expect(BooleanPolicy.validate(value)).toEqual([
        expect.objectContaining({ code: 'valueShape', path: '', message: 'A Boolean answer must be true or false.' }),
      ]);
    }
    expect(BooleanPolicy.validate(0, '/Frozen')[0].path).toBe('/Frozen');
    expect(() => BooleanPolicy.fromXsdLexical('No')).toThrow('Not an xsd:boolean lexical form: "No".');
  });
});

describe('field identity', () => {
  test('the three type registries name the Boolean field', () => {
    expect(CedarFieldType.BOOLEAN.getValue()).toBe('DYNAMIC-boolean');
    expect(CedarFieldType.forUiInputType(UiInputType.forValue('boolean'))).toBe(CedarFieldType.BOOLEAN);
    expect(YamlArtifactType.forValue('boolean-field')).toBe(YamlArtifactType.BOOLEAN);
    expect(ValueConstraintDatatype.forValue('xsd:boolean')).toBe(ValueConstraintDatatype.BOOLEAN);
    expect(ValueConstraintDatatype.forValue('http://www.w3.org/2001/XMLSchema#boolean')).toBe(ValueConstraintDatatype.BOOLEAN);
    expect(ValueConstraintDatatype.BOOLEAN.isBoolean()).toBe(true);
    expect(() => ValueConstraintDatatype.forValue('XSD:BOOLEAN')).toThrow();
  });
});

describe('inline field', () => {
  test('writes inputType boolean, booleanType, a nullable Boolean value and model 1.6.0', () => {
    const node = json(question().build());
    expect(node._ui).toEqual({ inputType: 'boolean' });
    expect(node._valueConstraints).toEqual({ booleanType: 'xsd:boolean', requiredValue: false });
    expect(node.properties).toEqual({ '@type': { type: 'string', format: 'uri' }, '@value': { type: ['boolean', 'null'] } });
    expect(node.required).toEqual(['@value', '@type']);
    expect(node['schema:schemaVersion']).toBe('1.6.0');
    expect(node).not.toHaveProperty('_valueConstraintRef');
  });

  test.each([
    [null, undefined],
    [true, true],
    [false, false],
  ] as const)('default %p survives JSON and every YAML form', (value, written) => {
    const field = question().withDefaultValue(value).build();
    expect(field.valueConstraints.defaultValue).toBe(value);
    const node = json(field);
    expect((node._valueConstraints as JsonNode).defaultValue).toBe(written);
    expect(Object.hasOwn(node._valueConstraints as JsonNode, 'defaultValue')).toBe(written !== undefined);
    const reread = jr.getTemplateFieldReader().readFromObject(node).field as BooleanField;
    expect(reread.cedarFieldType).toBe(CedarFieldType.BOOLEAN);
    expect(reread.valueConstraints.defaultValue).toBe(value);
    for (const text of yamlForms(field)) {
      expect(text).toContain('type: boolean-field');
      expect(text).toContain('datatype: xsd:boolean');
      if (written === undefined) expect(text).not.toMatch(/^default:/m);
      else expect(text).toMatch(new RegExp(`^default: ${String(written)}$`, 'm'));
      const fromYaml = ycr.getTemplateFieldReader().readFromString(text).field as BooleanField;
      expect(fromYaml.valueConstraints.defaultValue).toBe(value);
      expect(contract(json(fromYaml))).toEqual(contract(node));
    }
  });

  test('the agreed inline YAML example reads as an unanswered question with no default', () => {
    const text = `type: boolean-field\nname: "${QUESTION}"\ndescription: "Was the specimen frozen before extraction?"\ndatatype: xsd:boolean\nmodelVersion: 1.6.0\n`;
    const field = yr.getTemplateFieldReader().readFromString(text).field as BooleanField;
    expect(field.valueConstraints.defaultValue).toBeNull();
    expect(field.schema_schemaVersion.getValue()).toBe('1.6.0');
  });

  test.each(['false', 'true', 0, 1, '', 'no'])('builder refuses the non-Boolean default %p', (value) => {
    expect(() =>
      question()
        .withDefaultValue(value as unknown as boolean)
        .build(),
    ).toThrow(/true or false/);
  });

  test.each(['"false"', 'no', 'yes', '0', 'off'])('YAML reader refuses default: %s', (scalar) => {
    const text = `type: boolean-field\nname: "Q"\ndatatype: xsd:boolean\ndefault: ${scalar}\n`;
    expect(() => ycr.getTemplateFieldReader().readFromString(text)).toThrow(/true or false/);
  });

  test.each(['false', 0, 'no', ''])('JSON reader refuses defaultValue %p', (value) => {
    const node = json(question().build());
    (node._valueConstraints as JsonNode).defaultValue = value;
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow();
  });

  test('a stated null default and multipleChoice are refused, as Java refuses them', () => {
    const node = json(question().build());
    (node._valueConstraints as JsonNode).defaultValue = null;
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow(/true or false/);
    delete (node._valueConstraints as JsonNode).defaultValue;
    for (const value of [true, false]) {
      (node._valueConstraints as JsonNode).multipleChoice = value;
      expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow();
    }
  });

  test.each(['inputTimeFormat', 'temporalGranularity', 'timezoneEnabled'])('refuses the clock setting _ui/%s', (key) => {
    const node = json(question().build());
    (node._ui as JsonNode)[key] = key === 'timezoneEnabled' ? false : 'minute';
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow();
  });

  test.each([
    ['minLength', 1],
    ['regex', '.*'],
    ['minValue', 0],
    ['unitOfMeasure', 'mm'],
    ['decimalPlace', 0],
    ['coarsestGranularity', 'day'],
    ['temporalType', 'xsd:date'],
    ['numberType', 'xsd:int'],
    ['literals', [{ label: 'Yes' }]],
  ])('refuses the irrelevant rule %s', (key, value) => {
    const node = json(question().build());
    (node._valueConstraints as JsonNode)[key] = value;
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow();
    const findings = FieldValuePolicy.validateConfiguration(node);
    expect(findings.map((f) => f.path)).toContain(`/_valueConstraints/${key}`);
  });

  test('refuses a missing or wrong booleanType and a datatype the YAML field does not state', () => {
    const node = json(question().build());
    delete (node._valueConstraints as JsonNode).booleanType;
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow(/booleanType/);
    (node._valueConstraints as JsonNode).booleanType = 'xsd:string';
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow();
    expect(() => ycr.getTemplateFieldReader().readFromString('type: boolean-field\nname: "Q"\n')).toThrow(/xsd:boolean/);
    expect(() => ycr.getTemplateFieldReader().readFromString('type: boolean-field\nname: "Q"\ndatatype: xsd:string\n')).toThrow();
  });

  test('booleanType on a field of another kind is refused', () => {
    const node = json(B.textFieldBuilder().withSchemaName('T').build());
    (node._valueConstraints as JsonNode).booleanType = 'xsd:boolean';
    expect(FieldValuePolicy.validateConfiguration(node).map((f) => f.path)).toContain('/_valueConstraints/booleanType');
  });

  test('a false default survives an immutable copy and a draft edit', () => {
    const field = question().withDefaultValue(false).build();
    expect(Object.isFrozen(field.valueConstraints)).toBe(true);
    const copy = ModelCopies.withChanges(field, { schema_name: 'Renamed' } as never) as BooleanField;
    expect(copy.valueConstraints.defaultValue).toBe(false);
    const cleared = ModelCopies.withChanges(field, {
      valueConstraints: ModelCopies.withChanges(field.valueConstraints, { defaultValue: null }),
    } as never) as BooleanField;
    expect(cleared.valueConstraints.defaultValue).toBeNull();
    expect(field.valueConstraints.defaultValue).toBe(false);
    expect(json(cleared)._valueConstraints).not.toHaveProperty('defaultValue');
  });
});

describe('reusable definition and binding', () => {
  test('a datatype-only definition round trips through JSON and YAML', () => {
    const node = jw.getValueConstraintWriter().getAsJsonNode(binary);
    expect(node._valueConstraints).toEqual({ datatype: 'xsd:boolean' });
    expect(jr.getValueConstraintReader().readFromObject(node).valueConstraint.rules.equals(binary.rules)).toBe(true);
    const writer = yw.getValueConstraintWriter();
    for (const text of [writer.getAsYamlString(binary), writer.getAsYamlString(binary, true), writer.getAsMinimalYamlString(binary)]) {
      expect(text).toContain('datatype: xsd:boolean');
      expect(ycr.getValueConstraintReader().readFromString(text).valueConstraint.rules.equals(binary.rules)).toBe(true);
    }
  });

  test('the agreed published-definition YAML reads', () => {
    const text = [
      'type: value-constraint',
      'name: "Binary observation"',
      'description: "Records whether a stated condition holds."',
      `id: "${vcId}"`,
      'modelVersion: 1.7.0',
      'version: 1.2.2',
      'status: published',
      'datatype: xsd:boolean',
      '',
    ].join('\n');
    const read = yr.getValueConstraintReader().readFromString(text).valueConstraint;
    expect(read.rules.datatype).toBe(ValueConstraintDatatype.BOOLEAN);
    expect(read.isPublished()).toBe(true);
  });

  test.each<[string, (b: ReturnType<typeof definition>) => unknown]>([
    ['minLength', (b) => b.withMinLength(1)],
    ['regex', (b) => b.withRegex('t')],
    ['minValue', (b) => b.withMinValue(0)],
    ['unit', (b) => b.withUnit('mm')],
    ['granularity', (b) => b.withGranularity('day')],
    ['finestGranularity', (b) => b.withFinestGranularity('minute')],
  ])('a Boolean definition refuses %s', (_key, add) => {
    const builder = definition();
    add(builder);
    expect(() => builder.build()).toThrow();
  });

  test('readers refuse extra rules on a Boolean definition', () => {
    const node = jw.getValueConstraintWriter().getAsJsonNode(binary);
    (node._valueConstraints as JsonNode).minLength = 1;
    expect(() => jr.getValueConstraintReader().readFromObject(node)).toThrow(/minLength/);
    const text = yw.getValueConstraintWriter().getAsYamlString(binary);
    expect(() => yr.getValueConstraintReader().readFromString(text + 'regex: "t"\n')).toThrow();
  });

  test('a bound field writes the reference, the projection and model 1.7.0, and keeps its own default', () => {
    const field = question().withDefaultValue(false).withBoundValueConstraint(binary).build();
    const node = json(field);
    expect(node._valueConstraintRef).toEqual({ id: vcId, version: '1.2.2' });
    expect(node._valueConstraints).toEqual({ booleanType: 'xsd:boolean', defaultValue: false, requiredValue: false });
    expect(node['schema:schemaVersion']).toBe('1.7.0');
    const registry = V.registryFrom([binary]);
    V.verifyFieldProjection(jr.getTemplateFieldReader().readFromObject(node).field, registry);
    for (const text of yamlForms(field)) {
      expect(text).not.toContain('datatype:');
      expect(text).toContain(`id: "${vcId}"`);
      expect(text).toMatch(/^default: false$/m);
      const pending = ycr.getTemplateFieldReader().readFromString(text).field as BooleanField;
      expect(pending.isUnresolvedValueConstraint()).toBe(true);
      expect(() => V.resolveField(pending, V.registryFrom([]))).toThrow();
      const resolved = V.resolveField(pending, registry);
      expect(contract(json(resolved))).toEqual(contract(node));
      expect(() => ycr.getTemplateFieldReader().readFromString(text + 'datatype: xsd:boolean\n')).toThrow();
    }
  });

  test('the agreed bound YAML example reads and resolves', () => {
    const text = `type: boolean-field\nname: "${QUESTION}"\ndescription: "Was the specimen frozen before extraction?"\nmodelVersion: 1.7.0\nconstraint:\n  id: "${vcId}"\n  version: 1.2.2\n`;
    const pending = yr.getTemplateFieldReader().readFromString(text).field;
    const resolved = V.resolveField(pending, V.registryFrom([binary])) as BooleanField;
    expect(resolved.valueConstraints.defaultValue).toBeNull();
    expect(json(resolved)._valueConstraintRef).toEqual({ id: vcId, version: '1.2.2' });
  });

  test('two fields share one revision with different defaults and requiredness', () => {
    const a = question().withDefaultValue(true).withBoundValueConstraint(binary).build();
    const b = B.booleanFieldBuilder()
      .withSchemaName('Include draft records')
      .withDefaultValue(false)
      .withBoundValueConstraint(binary)
      .build();
    const template = B.templateBuilder()
      .withAtId(templateId)
      .withSchemaName('Study')
      .addChild(a, a.createDeploymentBuilder('frozen').withIri('https://example.org/properties/frozen').withRequiredValue(true).build())
      .addChild(b, b.createDeploymentBuilder('drafts').withIri('https://example.org/properties/drafts').build())
      .build();
    const node = jw.getTemplateWriter().getAsJsonNode(template) as JsonNode;
    const props = node.properties as JsonNode;
    expect((props.frozen as JsonNode)._valueConstraints).toEqual({ booleanType: 'xsd:boolean', defaultValue: true, requiredValue: true });
    expect((props.drafts as JsonNode)._valueConstraints).toEqual({ booleanType: 'xsd:boolean', defaultValue: false, requiredValue: false });
    expect(node['schema:schemaVersion']).toBe('1.7.0');
    V.verifyArtifactProjections(jr.getTemplateReader().readFromObject(node).template, V.registryFrom([binary]));
  });

  test('a template of inline Boolean fields stays at model 1.6.0', () => {
    const f = question().withDefaultValue(false).build();
    const template = B.templateBuilder()
      .withAtId(templateId)
      .withSchemaName('Study')
      .addChild(f, f.createDeploymentBuilder('frozen').withIri('https://example.org/properties/frozen').build())
      .build();
    expect((jw.getTemplateWriter().getAsJsonNode(template) as JsonNode)['schema:schemaVersion']).toBe('1.6.0');
  });

  test('incompatible bindings are refused in both directions', () => {
    const text = definition('xsd:string').build();
    expect(() => question().withBoundValueConstraint(text).build()).toThrow(/xsd:string/);
    expect(() => B.textFieldBuilder().withSchemaName('T').withBoundValueConstraint(binary).build()).toThrow();
    expect(() => V.projectToField(question().build(), text)).toThrow(/Boolean field cannot bind/);
    const draft = definition().withStatus(BiboStatus.DRAFT).build();
    expect(() => question().withBoundValueConstraint(draft).build()).toThrow(/published/);
  });

  test('rebinding to a successor revision keeps the field default and changes only the pin', () => {
    const old = question().withDefaultValue(false).withBoundValueConstraint(binary).build();
    const successor = definition('xsd:boolean', '1.3.0').build();
    const next = V.rebindField(old, successor) as BooleanField;
    expect(next.valueConstraintRef?.version.getValue()).toBe('1.3.0');
    expect(next.valueConstraints.defaultValue).toBe(false);
    expect(old.valueConstraintRef?.version.getValue()).toBe('1.2.2');
  });

  test('a forged projection is refused', () => {
    const node = json(question().withBoundValueConstraint(binary).build());
    (node._valueConstraints as JsonNode).minLength = 3;
    expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow();
  });
});

describe('answer validation and save policy', () => {
  const policyCases = fixture.answers.flatMap((c) => c.nodes.map((node, index) => ({ ...c, node, index })));
  test.each(['inline', 'bound'].flatMap((mode) => policyCases.map((c) => ({ ...c, mode }))))(
    '$mode $id #$index',
    ({ mode, required, node, valid, canSave, finding }) => {
      const builder = question();
      if (mode === 'bound') builder.withBoundValueConstraint(binary);
      const schema = json(builder.build());
      (schema._valueConstraints as JsonNode).requiredValue = required;
      const report = ValidationPolicy.summarize(FieldValuePolicy.validateNode(schema, node), 'instance');
      expect({ valid: report.isValid, canSave: report.canSave }).toEqual({ valid, canSave });
      if (finding === null) expect(report.findings).toEqual([]);
      else expect(report.findings.map((f) => f.code)).toContain(finding);
    },
  );

  test('a default never changes a verdict', () => {
    for (const value of [null, true, false]) {
      const schema = json(question().withDefaultValue(value).build());
      (schema._valueConstraints as JsonNode).requiredValue = true;
      expect(FieldValuePolicy.validateNode(schema, { '@type': 'xsd:boolean', '@value': null }).map((f) => f.code)).toEqual(['required']);
      expect(FieldValuePolicy.validateNode(schema, { '@type': 'xsd:boolean', '@value': false })).toEqual([]);
    }
  });

  test('changing false to "false" breaks an otherwise valid answer', () => {
    const schema = json(question().build());
    expect(FieldValuePolicy.validateNode(schema, { '@type': 'xsd:boolean', '@value': false })).toEqual([]);
    expect(ValidationPolicy.summarize(FieldValuePolicy.validateNode(schema, { '@type': 'xsd:boolean', '@value': 'false' })).canSave).toBe(
      false,
    );
  });

  test('a default is judged by type, never by truthiness', () => {
    const schema = json(question().build());
    for (const value of [true, false]) {
      (schema._valueConstraints as JsonNode).defaultValue = value;
      expect(FieldValuePolicy.validateDefault(schema)).toEqual([]);
    }
    for (const value of ['false', 0, '']) {
      (schema._valueConstraints as JsonNode).defaultValue = value;
      expect(ValidationPolicy.summarize(FieldValuePolicy.validateDefault(schema), 'template').canSave).toBe(false);
    }
  });
});

describe('neighboring fields keep their contracts', () => {
  test('text keeps "false" as text and refuses a native Boolean', () => {
    const schema = json(B.textFieldBuilder().withSchemaName('Note').build());
    expect(FieldValuePolicy.validateNode(schema, { '@value': 'false' })).toEqual([]);
    expect(FieldValuePolicy.validateNode(schema, { '@value': false }).map((f) => f.code)).toEqual(['valueShape']);
  });

  test('a numeric zero stays a typed numeric string and refuses a native Boolean', () => {
    const schema = json(B.numericFieldBuilder().withSchemaName('Count').withNumberType(NumberType.INT).build());
    expect(FieldValuePolicy.validateNode(schema, { '@type': 'xsd:int', '@value': '0' })).toEqual([]);
    expect(FieldValuePolicy.validateNode(schema, { '@type': 'xsd:int', '@value': false }).length).toBeGreaterThan(0);
  });

  test('a checkbox with no selection is not a Boolean answer', () => {
    const box = B.checkboxFieldBuilder().withSchemaName('Flags').addCheckboxOption('Frozen').build();
    expect(json(box)._ui).toMatchObject({ inputType: 'checkbox' });
    expect(json(box)._valueConstraints).not.toHaveProperty('booleanType');
  });
});

describe('XML Schema lexical import', () => {
  test.each(Object.entries(fixture.xsdLexical.accepted))('accepts %p', (text, value) =>
    expect(BooleanPolicy.fromXsdLexical(text)).toBe(value),
  );
  test.each(fixture.xsdLexical.refused)('refuses %p', (text) => expect(() => BooleanPolicy.fromXsdLexical(text)).toThrow());
});

describe('instance atom', () => {
  test('holds true, false or a blank and refuses anything else', () => {
    expect(InstanceDataBooleanAtom.of(false).value).toBe(false);
    expect(InstanceDataBooleanAtom.of(false).isAnswered()).toBe(true);
    expect(InstanceDataBooleanAtom.of(null).isAnswered()).toBe(false);
    expect(InstanceDataBooleanAtom.of(true).type).toBe('xsd:boolean');
    expect(new InstanceDataBooleanAtom(false, 'http://www.w3.org/2001/XMLSchema#boolean').type).toBe('xsd:boolean');
    expect(Object.isFrozen(InstanceDataBooleanAtom.of(false))).toBe(true);
    for (const bad of ['false', 0, 1, '', undefined]) expect(() => new InstanceDataBooleanAtom(bad as never)).toThrow();
    expect(() => new InstanceDataBooleanAtom(null, 'xsd:string')).toThrow();
  });

  test('a new occurrence takes the default once; absence of a default is a blank', () => {
    expect(InstanceDataBooleanAtom.newOccurrence(question().build()).value).toBeNull();
    expect(InstanceDataBooleanAtom.newOccurrence(question().withDefaultValue(false).build()).value).toBe(false);
    expect(InstanceDataBooleanAtom.newOccurrence(question().withDefaultValue(true).build()).value).toBe(true);
  });
});

// The three specimens of the contract, plus a repeated field and a nested element.
function study(defaultValue: boolean | null, required = false): Template {
  const frozen = question().withDefaultValue(defaultValue).build();
  const repeated = B.booleanFieldBuilder().withSchemaName('Aliquot frozen').withDefaultValue(defaultValue).build();
  const nested = B.booleanFieldBuilder().withSchemaName('Thawed').build();
  const group = B.templateElementBuilder()
    .withSchemaName('Aliquot')
    .addChild(nested, nested.createDeploymentBuilder('thawed').withIri('https://schema.metadatacenter.org/properties/thawed').build())
    .build();
  return B.templateBuilder()
    .withAtId(templateId)
    .withSchemaName('Specimens')
    .addChild(
      frozen,
      frozen
        .createDeploymentBuilder(QUESTION)
        .withIri('https://schema.metadatacenter.org/properties/frozen')
        .withRequiredValue(required)
        .build(),
    )
    .addChild(
      repeated,
      repeated
        .createDeploymentBuilder('aliquots')
        .withIri('https://schema.metadatacenter.org/properties/aliquots')
        .withMultiInstance(true)
        .withMinItems(0)
        .build(),
    )
    .addChild(
      group,
      group
        .createDeploymentBuilder('groups')
        .withIri('https://schema.metadatacenter.org/properties/groups')
        .withMultiInstance(true)
        .withMinItems(0)
        .build(),
    )
    .build();
}

const answer = (value: unknown) => ({ '@type': 'xsd:boolean', '@value': value });
function document(frozen: unknown, aliquots: unknown[], thawed: unknown[]): JsonNode {
  return {
    '@context': {
      schema: 'http://schema.org/',
      xsd: 'http://www.w3.org/2001/XMLSchema#',
      [QUESTION]: 'https://schema.metadatacenter.org/properties/frozen',
      aliquots: 'https://schema.metadatacenter.org/properties/aliquots',
      groups: 'https://schema.metadatacenter.org/properties/groups',
    },
    '@id': 'https://repo.metadatacenter.org/template-instances/50000000-0000-4000-8000-000000000342',
    'schema:isBasedOn': templateId,
    'schema:name': 'Specimen',
    'schema:description': '',
    ...(frozen === undefined ? {} : { [QUESTION]: frozen }),
    aliquots,
    groups: thawed.map((value) => ({
      '@context': { thawed: 'https://schema.metadatacenter.org/properties/thawed' },
      '@id': 'https://repo.metadatacenter.org/template-element-instances/50000000-0000-4000-8000-000000000442',
      thawed: value,
    })),
  } as JsonNode;
}
const readJson = (node: JsonNode): TemplateInstance =>
  CedarReaders.json().getFebruary2024().getTemplateInstanceReader().readFromObject(node).instance;
const writeJson = (instance: TemplateInstance): JsonNode => jw.getTemplateInstanceWriter().getAsJsonNode(instance) as JsonNode;
const values = (node: JsonNode) => ({
  frozen: node[QUESTION],
  aliquots: node.aliquots,
  thawed: (node.groups as JsonNode[]).map((g) => g.thawed),
});

describe('instance round trips', () => {
  test.each([
    ['A', true],
    ['B', false],
    ['C', null],
  ] as const)('specimen %s keeps %p through JSON, full YAML and compact YAML', (_name, value) => {
    const source = document(answer(value), [answer(false), answer(true), answer(false)], [answer(value)]);
    const instance = readJson(source);
    const atom = instance.dataContainer.values[QUESTION];
    expect(atom).toBeInstanceOf(InstanceDataBooleanAtom);
    expect((atom as InstanceDataBooleanAtom).value).toBe(value);
    const written = writeJson(instance);
    expect(values(written)).toEqual(values(source));
    const writer = yw.getTemplateInstanceWriter();
    for (const compact of [false, true]) {
      const text = writer.getAsYamlString(instance, compact);
      expect(text).toContain(`  ${QUESTION}:\n    datatype: xsd:boolean\n    value: ${String(value)}\n`);
      expect(text).not.toMatch(/value: "(?:true|false)"/);
      const reader = compact ? CedarReaders.yaml().getStrictForCompact() : yr;
      const back = writeJson(InstanceInflater.inflate(reader.getTemplateInstanceReader().readFromString(text).instance, study(null)));
      expect(values(back)).toEqual(values(source));
      expect(typeof (back[QUESTION] as JsonNode)['@value']).toBe(value === null ? 'object' : 'boolean');
    }
  });

  test('clearing the middle of three repeated answers keeps the two false answers in place', () => {
    const before = readJson(document(answer(false), [answer(false), answer(true), answer(false)], []));
    const list = [...(before.dataContainer.values.aliquots as InstanceDataBooleanAtom[])];
    list[1] = InstanceDataBooleanAtom.of(null);
    const edited = ModelCopies.withChanges(before, {
      dataContainer: ModelCopies.withChanges(before.dataContainer, { values: { ...before.dataContainer.values, aliquots: list } }),
    } as never) as TemplateInstance;
    expect(writeJson(edited).aliquots).toEqual([answer(false), answer(null), answer(false)]);
    expect(writeJson(before).aliquots).toEqual([answer(false), answer(true), answer(false)]);
    const deleted = list.filter((_, i) => i !== 1);
    const shorter = ModelCopies.withChanges(before, {
      dataContainer: ModelCopies.withChanges(before.dataContainer, { values: { ...before.dataContainer.values, aliquots: deleted } }),
    } as never) as TemplateInstance;
    expect(writeJson(shorter).aliquots).toEqual([answer(false), answer(false)]);
  });

  test.each([null, true, false])('completion fills a missing answer with a blank, never the default %p', (defaultValue) => {
    const template = study(defaultValue, true);
    const sparse = `type: instance\nname: "Specimen"\nisBasedOn: "${templateId}"\n`;
    const inflated = InstanceInflater.inflate(yr.getTemplateInstanceReader().readFromString(sparse).instance, template);
    const node = writeJson(inflated);
    expect(node[QUESTION]).toEqual(answer(null));
    const report = InstanceValidator.validateReport(inflated, template);
    expect(report).toMatchObject({ isValid: false, canSave: true });
    expect(report.findings.map((f) => f.code)).toEqual(['required']);
  });

  test('a saved blank stays blank under a template with a false default', () => {
    const template = study(false);
    const instance = readJson(document(answer(null), [answer(null)], [answer(null)]));
    const node = writeJson(InstanceInflater.inflate(instance, template));
    expect(values(node)).toEqual({ frozen: answer(null), aliquots: [answer(null)], thawed: [answer(null)] });
  });

  test('a required Boolean is complete with either answer and incomplete when blank', () => {
    const template = study(null, true);
    const report = (value: boolean | null) => InstanceValidator.validateReport(readJson(document(answer(value), [], [])), template);
    for (const value of [true, false]) expect(report(value)).toMatchObject({ isValid: true, canSave: true });
    expect(report(null)).toMatchObject({ isValid: false, canSave: true });
  });

  test.each<[unknown]>([['false'], [0], ['yes']])('an instance answering %p cannot be saved', (value) => {
    const report = InstanceValidator.validateReport(readJson(document(answer(value), [], [])), study(null));
    expect(report).toMatchObject({ isValid: false, canSave: false });
    expect(report.findings[0].path).toBe(`/${QUESTION}/@value`);
  });

  test('an absent child, a bare null child, an empty object and a missing @value are distinct', () => {
    const template = study(null, true);
    const verdict = (frozen: unknown) => {
      const report = InstanceValidator.validateReport(readJson(document(frozen, [], [])), template);
      return { canSave: report.canSave, codes: report.findings.map((f) => f.code) };
    };
    expect(verdict(undefined).canSave).toBe(false);
    expect(verdict(null).canSave).toBe(false);
    expect(verdict({}).codes).toContain('missingProperty');
    expect(verdict({ '@type': 'xsd:boolean' }).codes).toContain('missingProperty');
    expect(verdict(answer(null))).toEqual({ canSave: true, codes: ['required'] });
  });

  test.each(['xsd:boolean', 'http://www.w3.org/2001/XMLSchema#boolean'])('strict JSON checks %s before coercion', (type) => {
    const read = (value: unknown) => jr.getTemplateInstanceReader().readFromObject(document({ '@type': type, '@value': value }, [], []));
    for (const value of ['false', 'true', 0, 1, '']) expect(() => read(value)).toThrow(/xsd:boolean.*@value/);
    for (const value of [false, true, null]) expect(writeJson(read(value).instance)[QUESTION]).toMatchObject({ '@value': value });
  });

  test('a string answer stays a typed string atom, not a Boolean', () => {
    const instance = readJson(document(answer('false'), [], []));
    const atom = instance.dataContainer.values[QUESTION];
    expect(atom).toBeInstanceOf(InstanceDataTypedAtom);
    expect((atom as InstanceDataTypedAtom).value).toBe('false');
    expect(writeJson(instance)[QUESTION]).toEqual(answer('false'));
  });

  test('an untyped native Boolean keeps its existing reading', () => {
    const instance = readJson(document({ '@value': false }, [], []));
    expect(instance.dataContainer.values[QUESTION]).not.toBeInstanceOf(InstanceDataBooleanAtom);
    expect(writeJson(instance)[QUESTION]).toEqual({ '@value': false });
  });
});

describe('YAML scalar resolution under xsd:boolean', () => {
  const doc = (scalar: string) =>
    `type: instance\nname: "Specimen"\nisBasedOn: "${templateId}"\nchildren:\n  ${JSON.stringify(QUESTION)}:\n    datatype: xsd:boolean\n    value: ${scalar}\n`;
  test.each(fixture.yamlScalars)('value: $text', ({ text, answer: expected }) => {
    if (expected === 'text') {
      expect(() => yr.getTemplateInstanceReader().readFromString(doc(text))).toThrow(/xsd:boolean/);
    } else {
      const instance = yr.getTemplateInstanceReader().readFromString(doc(text)).instance;
      const atom = instance.dataContainer.values[QUESTION];
      expect((atom as InstanceDataBooleanAtom).value).toBe(expected);
      expect(yw.getTemplateInstanceWriter().getAsYamlString(instance)).toContain(`    value: ${String(expected)}\n`);
    }
  });

  test('value: null is a blank only beside xsd:boolean', () => {
    const blank = yr.getTemplateInstanceReader().readFromString(doc('null')).instance;
    expect((blank.dataContainer.values[QUESTION] as InstanceDataBooleanAtom).value).toBeNull();
    const other = doc('null').replace('xsd:boolean', 'xsd:string');
    expect(() => yr.getTemplateInstanceReader().readFromString(other)).toThrow();
  });

  test('a plain Boolean under a text datatype keeps its text', () => {
    const text = doc('false').replace('xsd:boolean', 'xsd:string');
    const node = writeJson(yr.getTemplateInstanceReader().readFromString(text).instance);
    expect(node[QUESTION]).toEqual({ '@type': 'xsd:string', '@value': 'false' });
  });
});

describe('full YAML import for Designer', () => {
  const boundField = () => question().withDefaultValue(false).withBoundValueConstraint(binary).build();
  const definitionJson = jw.getValueConstraintWriter().getAsJsonNode(binary);
  test('rejects compact imports before lookup and keeps inline rules local', async () => {
    const lookup = jest.fn(async () => undefined);
    await expect(resolveYamlSchema(yamlForms(boundField())[1], lookup)).rejects.toThrow(/modelVersion/);
    const inline = question().withDefaultValue(false).build();
    expect(contract(await resolveYamlSchema(yamlForms(inline)[0], lookup))).toEqual(contract(json(inline)));
    expect(lookup).not.toHaveBeenCalled();
  });
  test('resolves only the requested revision and keeps the local false default', async () => {
    const field = boundField();
    const source = yamlForms(field)[0];
    const lookup = jest.fn(async () => JSON.stringify(definitionJson));
    const node = await resolveYamlSchema(source, lookup);
    expect(lookup).toHaveBeenCalledWith(vcId, '1.2.2');
    expect(contract(node)).toEqual(contract(json(field)));
    await expect(resolveYamlSchema(source, async () => undefined)).rejects.toThrow(/unavailable/);
    await expect(
      resolveYamlSchema(source, async () => {
        throw new Error('denied');
      }),
    ).rejects.toThrow('denied');
  });
  test.each([
    ['pav:version', '1.2.3'],
    ['@id', vcId.replace('042', '099')],
    ['bibo:status', 'bibo:draft'],
  ])('refuses a different %s', async (key, value) => {
    await expect(resolveYamlSchema(yamlForms(boundField())[0], async () => ({ ...definitionJson, [key]: value }))).rejects.toThrow();
  });
  test('resolves repeat occurrences once per import and never shares access between imports', async () => {
    const field = boundField();
    const element = B.templateElementBuilder()
      .withSchemaName('Sample')
      .addChild(field, field.createDeploymentBuilder('Frozen').withIri('https://example.org/properties/frozen').build())
      .build();
    const template = B.templateBuilder()
      .withSchemaName('Study')
      .addChild(element, element.createDeploymentBuilder('Specimen').withIri('https://example.org/properties/specimen').build())
      .addChild(field, field.createDeploymentBuilder('Control').withIri('https://example.org/properties/control').build())
      .build();
    const lookup = jest.fn(async () => definitionJson);
    const node = await resolveYamlSchema(yw.getTemplateWriter().getAsYamlString(template), lookup);
    expect(lookup).toHaveBeenCalledTimes(1);
    V.verifyArtifactProjections(jr.getTemplateReader().readFromObject(node).template, V.registryFrom([binary]));
    const nested = await resolveYamlSchema(yw.getTemplateElementWriter().getAsYamlString(element), lookup);
    expect(lookup).toHaveBeenCalledTimes(2);
    V.verifyArtifactProjections(jr.getTemplateElementReader().readFromObject(nested).element, V.registryFrom([binary]));
  });
});
