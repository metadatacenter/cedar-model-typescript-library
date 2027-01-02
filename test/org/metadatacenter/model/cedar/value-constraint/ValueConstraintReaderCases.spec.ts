import {
  BiboStatus,
  BioportalTermType,
  CedarArtifactId,
  CedarBuilders,
  CedarReaders,
  CedarValueConstraintId,
  CedarWriters,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  Iri,
  JsonNode,
  JsonValueConstraintReader,
  Language,
  NumericPolicy,
  PavVersion,
  SchemaVersion,
  ValueConstraint,
  ValueConstraintBuilder,
  ValueConstraintDatatype,
  ValueConstraintReference,
  ValueConstraintRules,
  YamlSourcePolicy,
  YamlValueConstraintReader,
} from '../../../../../../src/index';
import type { ValueConstraintCodedEntry, ValueConstraintRulesInit } from '../../../../../../src/index';

const TEXT_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000001';
const NUMERIC_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000002';
const PREVIOUS_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000010';
const DERIVED_VC_ID = 'https://repo.metadatacenter.org/value-constraints/20000000-0000-4000-8000-000000000011';
const FIELD_ID = 'https://repo.metadatacenter.org/template-fields/40000000-0000-4000-8000-000000000001';

const jsonWriter = CedarWriters.json().getStrict().getValueConstraintWriter();
const yamlWriter = CedarWriters.yaml().getStrict().getValueConstraintWriter();
const jsonReader = CedarReaders.json().getStrict().getValueConstraintReader();
const yamlReader = CedarReaders.yaml().getStrict().getValueConstraintReader();
const compactReader = CedarReaders.yaml().getStrictForCompact().getValueConstraintReader();

function vcOf(node: JsonNode): JsonNode {
  const vc = node._valueConstraints;
  if (vc === null || typeof vc !== 'object' || Array.isArray(vc)) {
    throw new Error('Expected _valueConstraints to be an object.');
  }
  return vc as JsonNode;
}

function textBuilder(): ValueConstraintBuilder {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(TEXT_VC_ID)
    .withSchemaName('Specimen identifier')
    .withSchemaDescription('Study specimen codes.')
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion('1.2.2')
    .withDatatype(ValueConstraintDatatype.STRING)
    .withMinLength(6)
    .withMaxLength(16);
}

function numericBuilder(): ValueConstraintBuilder {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(NUMERIC_VC_ID)
    .withSchemaName('Percentage')
    .withSchemaDescription('Zero through one hundred.')
    .withStatus(BiboStatus.PUBLISHED)
    .withVersion('1.0.0')
    .withDatatype(ValueConstraintDatatype.DECIMAL)
    .withUnit('%')
    .withMinValue(0)
    .withMaxValue(100)
    .withDecimalPlaces(1);
}

function neuronClass(label: string = 'Neuron') {
  return new ControlledTermClassBuilder()
    .withSource('CL')
    .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000540'))
    .withType(BioportalTermType.ONTOLOGY_CLASS)
    .withPrefLabel('neuron')
    .withLabel(label)
    .withSourceSystem('bioportal')
    .build();
}

function cellBranch() {
  return new ControlledTermBranchBuilder()
    .withSource('Cell Ontology')
    .withAcronym('CL')
    .withName('cell')
    .withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000000'))
    .withMaxDepth(1)
    .withSourceSystem('bioportal')
    .build();
}

function textJson(): JsonNode {
  return structuredClone(jsonWriter.getAsJsonNode(textBuilder().build()));
}

function numericJson(): JsonNode {
  return structuredClone(jsonWriter.getAsJsonNode(numericBuilder().build()));
}

const BASE_TEXT_YAML: ReadonlyArray<string> = [
  'type: value-constraint',
  'name: Specimen identifier',
  'description: Study specimen codes.',
  `id: ${TEXT_VC_ID}`,
  'status: published',
  'version: 1.2.2',
  'modelVersion: 1.7.0',
  'datatype: xsd:string',
  'minLength: 6',
  'maxLength: 16',
];

/** Build a YAML document from the base text form; a null override removes the key, a string replaces or adds it. */
function yamlDoc(overrides: Record<string, string | null> = {}, extraLines: string[] = []): string {
  const lines: string[] = [];
  const seen = new Set<string>();
  for (const line of BASE_TEXT_YAML) {
    const key = line.slice(0, line.indexOf(':'));
    seen.add(key);
    if (Object.hasOwn(overrides, key)) {
      const value = overrides[key];
      if (value !== null) lines.push(`${key}: ${value}`);
    } else {
      lines.push(line);
    }
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (!seen.has(key) && value !== null) lines.push(`${key}: ${value}`);
  }
  return [...lines, ...extraLines].join('\n') + '\n';
}

describe('ValueConstraintDatatype', () => {
  it('lists fourteen datatypes in six families with matching number types', () => {
    const all = ValueConstraintDatatype.values();
    expect(all.map((dt) => dt.getValue())).toEqual([
      'xsd:string',
      'xsd:decimal',
      'xsd:int',
      'xsd:long',
      'xsd:byte',
      'xsd:short',
      'xsd:float',
      'xsd:double',
      'iri',
      'xsd:date',
      'xsd:time',
      'xsd:dateTime',
      'xsd:duration',
      'xsd:boolean',
    ]);
    for (const dt of all) {
      const flags = [dt.isText(), dt.isNumeric(), dt.isIri(), dt.isTemporal(), dt.isDuration(), dt.isBoolean()];
      expect(flags.filter(Boolean)).toHaveLength(1);
      expect(dt.toString()).toBe(dt.getValue());
      expect(dt.equals(dt)).toBe(true);
      if (dt.isNumeric()) {
        expect(dt.family).toBe('numeric');
        const numberType = dt.toNumberType();
        expect(numberType).not.toBeNull();
        expect(ValueConstraintDatatype.fromNumberType(numberType!)).toBe(dt);
      } else {
        expect(dt.toNumberType()).toBeNull();
      }
    }
    expect(ValueConstraintDatatype.STRING.family).toBe('text');
    expect(ValueConstraintDatatype.IRI.family).toBe('iri');
  });

  it.each([
    ['xsd:string', ValueConstraintDatatype.STRING],
    ['xsd:decimal', ValueConstraintDatatype.DECIMAL],
    ['xsd:long', ValueConstraintDatatype.LONG],
    ['iri', ValueConstraintDatatype.IRI],
  ])('resolves %p by exact spelling', (raw, expected) => {
    expect(ValueConstraintDatatype.forValue(raw)).toBe(expected);
  });

  it.each([[''], [42], [null], [undefined], [true], [['xsd:string']]])('refuses missing or non-string datatype %p', (raw) => {
    expect(() => ValueConstraintDatatype.forValue(raw)).toThrow('Missing or invalid value constraint datatype at "datatype".');
    expect(() => ValueConstraintDatatype.forValue(raw, '/x/datatype')).toThrow(/at "\/x\/datatype"/);
  });

  it.each([['xsd:anyURI'], ['string'], ['xsd:datetime'], ['iri '], ['XSD:BOOLEAN'], ['xsd:Boolean']])(
    'refuses unsupported datatype %p',
    (raw) => {
      expect(() => ValueConstraintDatatype.forValue(raw)).toThrow(`Unsupported value constraint datatype "${raw}" at "datatype".`);
    },
  );

  it('distinguishes datatypes by value and refuses foreign objects', () => {
    expect(ValueConstraintDatatype.INT.equals(ValueConstraintDatatype.LONG)).toBe(false);
    expect(ValueConstraintDatatype.STRING.equals('xsd:string')).toBe(false);
    expect(ValueConstraintDatatype.STRING.equals(null)).toBe(false);
  });
});

describe('ValueConstraintRules: construction, validation, cloning, and equality', () => {
  const v = (x: number) => NumericPolicy.value(x);

  it('accepts boundary-valid text rules and treats an empty regex as no pattern', () => {
    const rules = new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 0, maxLength: 0, regex: '' });
    expect(rules.minLength).toBe(0);
    expect(rules.maxLength).toBe(0);
    expect(rules.regex).toBe('');
    expect(rules.values).toEqual([]);
    const max = new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, maxLength: 2147483647 });
    expect(max.maxLength).toBe(2147483647);
    expect(max.minLength).toBeNull();
    expect(max.unit).toBeNull();
  });

  it.each([
    ['minValue', { minValue: v(1) }],
    ['maxValue', { maxValue: v(1) }],
    ['decimalPlaces', { decimalPlaces: 1 }],
    ['unit', { unit: '%' }],
  ])('refuses numeric key %s on a string constraint', (_key, extra) => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, ...extra })).toThrow(
      'Numeric rule keys are not permitted on a string value constraint at _valueConstraints.',
    );
  });

  it('refuses coded values on string and numeric constraints', () => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, values: [neuronClass()] })).toThrow(
      'Coded "values" are not permitted on a string value constraint at _valueConstraints.',
    );
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.INT, values: [neuronClass()] })).toThrow(
      'Coded "values" are not permitted on a numeric value constraint at _valueConstraints.',
    );
  });

  it.each([
    ['minLength', -1],
    ['minLength', 1.5],
    ['minLength', 2147483648],
    ['minLength', Number.NaN],
    ['maxLength', -1],
    ['maxLength', 2.5],
    ['maxLength', 2147483648],
  ])('refuses %s = %p', (key, value) => {
    const init = { datatype: ValueConstraintDatatype.STRING, [key]: value } as ValueConstraintRulesInit;
    expect(() => new ValueConstraintRules(init)).toThrow(`${key} must be a nonnegative integer at _valueConstraints/${key}.`);
  });

  it('refuses inverted lengths but accepts equal lengths', () => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 5, maxLength: 4 })).toThrow(
      'Minimum length exceeds maximum length at _valueConstraints/maxLength.',
    );
    expect(new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 5, maxLength: 5 }).minLength).toBe(5);
  });

  it.each([
    ['minLength', { minLength: 1 }],
    ['maxLength', { maxLength: 1 }],
    ['regex', { regex: '^a$' }],
    ['empty regex', { regex: '' }],
  ])('refuses text key %s on a numeric constraint', (_key, extra) => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, ...extra })).toThrow(
      'Text rule keys are not permitted on a numeric value constraint at _valueConstraints.',
    );
  });

  it.each([[-1], [0.5], [2147483648]])('refuses decimalPlaces = %p', (decimalPlaces) => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, decimalPlaces })).toThrow(
      'decimalPlaces must be a nonnegative integer at _valueConstraints/decimalPlaces.',
    );
  });

  it('refuses an inverted numeric range and accepts a degenerate one', () => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, minValue: v(10), maxValue: v(5) })).toThrow(
      /Minimum value/,
    );
    const point = new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, minValue: v(5), maxValue: v(5) });
    expect(NumericPolicy.compare(point.minValue!, point.maxValue!)).toBe(0);
  });

  it.each([
    ['minLength', { minLength: 1 }],
    ['maxLength', { maxLength: 1 }],
    ['regex', { regex: 'x' }],
    ['minValue', { minValue: v(1) }],
    ['maxValue', { maxValue: v(1) }],
    ['decimalPlaces', { decimalPlaces: 1 }],
    ['unit', { unit: 'mm' }],
  ])('refuses %s on an IRI constraint', (_key, extra) => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values: [neuronClass()], ...extra })).toThrow(
      'Text or numeric rule keys are not permitted on an IRI value constraint at _valueConstraints.',
    );
  });

  it('requires a nonempty values list on an IRI constraint', () => {
    for (const init of [{}, { values: [] }]) {
      expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, ...init })).toThrow(
        'An IRI value constraint requires a nonempty "values" list at _valueConstraints/values.',
      );
    }
  });

  it('copies the values array, filters by kind, and clones to an equal but distinct object', () => {
    const source = [neuronClass(), cellBranch()];
    const rules = new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values: source });
    source.pop();
    expect(rules.values).toHaveLength(2);
    expect(rules.classes).toHaveLength(1);
    expect(rules.branches).toHaveLength(1);
    expect(rules.ontologies).toHaveLength(0);
    const copy = rules.clone();
    expect(copy).not.toBe(rules);
    expect(copy.equals(rules)).toBe(true);
  });

  it('distinguishes rules by each property', () => {
    const base = new ValueConstraintRules({
      datatype: ValueConstraintDatatype.DECIMAL,
      minValue: v(0),
      maxValue: v(10),
      decimalPlaces: 1,
      unit: '%',
    });
    const same = new ValueConstraintRules({
      datatype: ValueConstraintDatatype.DECIMAL,
      minValue: v(0),
      maxValue: v(10),
      decimalPlaces: 1,
      unit: '%',
    });
    expect(base.equals(same)).toBe(true);
    const variants: ValueConstraintRules[] = [
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.DOUBLE, minValue: v(0), maxValue: v(10), decimalPlaces: 1, unit: '%' }),
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, minValue: v(1), maxValue: v(10), decimalPlaces: 1, unit: '%' }),
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, maxValue: v(10), decimalPlaces: 1, unit: '%' }),
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, minValue: v(0), maxValue: v(11), decimalPlaces: 1, unit: '%' }),
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.DECIMAL, minValue: v(0), maxValue: v(10), decimalPlaces: 2, unit: '%' }),
      new ValueConstraintRules({
        datatype: ValueConstraintDatatype.DECIMAL,
        minValue: v(0),
        maxValue: v(10),
        decimalPlaces: 1,
        unit: 'mm',
      }),
    ];
    for (const variant of variants) {
      expect(base.equals(variant)).toBe(false);
      expect(variant.equals(base)).toBe(false);
    }
    expect(base.equals('rules')).toBe(false);
    expect(base.equals(null)).toBe(false);

    const text = new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 1, maxLength: 3, regex: '' });
    for (const other of [
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 2, maxLength: 3, regex: '' }),
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 1, maxLength: 4, regex: '' }),
      new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, minLength: 1, maxLength: 3 }),
    ]) {
      expect(text.equals(other)).toBe(false);
    }
  });

  it('compares coded values by count, kind, order, and content', () => {
    const rules = (...values: ValueConstraintCodedEntry[]) => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values });
    const base = rules(neuronClass(), cellBranch());
    expect(base.equals(rules(neuronClass(), cellBranch()))).toBe(true);
    expect(base.equals(rules(neuronClass()))).toBe(false);
    expect(base.equals(rules(cellBranch(), neuronClass()))).toBe(false);
    expect(base.equals(rules(neuronClass('Nerve cell'), cellBranch()))).toBe(false);
  });
});

describe('ValueConstraintBuilder', () => {
  it('requires a datatype, a 1.7.0 model version, and a name that is not only whitespace', () => {
    expect(() => CedarBuilders.valueConstraintBuilder().withSchemaName('X').build()).toThrow('A value constraint requires a datatype.');
    expect(() => textBuilder().withSchemaVersion(SchemaVersion.forValue('1.6.0')).build()).toThrow(
      'A value constraint requires model version "1.7.0", got "1.6.0".',
    );
    for (const blank of [' ', '\t', '  \n ']) {
      expect(() => textBuilder().withSchemaName(blank).build()).toThrow(/made only of whitespace/);
    }
    expect(textBuilder().withSchemaName('').build().schema_name).toBe('');
    expect(textBuilder().withSchemaName(null).build().schema_name).toBeNull();
    expect(textBuilder().withSchemaVersion(SchemaVersion.EXTENDED).build().schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
  });

  it('applies documented defaults: draft status, default version, empty description, no id', () => {
    const def = CedarBuilders.valueConstraintBuilder().withSchemaName('Bare').withDatatype('xsd:string').build();
    expect(def.bibo_status).toBe(BiboStatus.DRAFT);
    expect(def.isPublished()).toBe(false);
    expect(def.pav_version).toBe(PavVersion.DEFAULT);
    expect(def.schema_description).toBe('');
    expect(def.valueConstraintId).toBe(CedarValueConstraintId.NULL);
    expect(def.skos_altLabel).toBeNull();
    expect(() => def.toReference()).toThrow('A value constraint must have both an id and a version to produce a reference.');
    expect(textBuilder().withSchemaDescription(null).build().schema_description).toBe('');
  });

  it('accepts the identity as a string, typed id, artifact id, or null, and refuses a non-constraint id', () => {
    const typed = CedarValueConstraintId.forValue(TEXT_VC_ID);
    for (const id of [TEXT_VC_ID, typed, CedarArtifactId.forValue(TEXT_VC_ID)]) {
      const def = textBuilder().withAtId(id).build();
      expect(def.at_id.getValue()).toBe(TEXT_VC_ID);
      expect(def.valueConstraintId.getValue()).toBe(TEXT_VC_ID);
    }
    expect(textBuilder().withAtId(null).build().at_id).toBe(CedarArtifactId.NULL);
    expect(textBuilder().withAtId(CedarArtifactId.NULL).build().at_id).toBe(CedarArtifactId.NULL);
    expect(() => textBuilder().withAtId(FIELD_ID)).toThrow(/value-constraints/);
    expect(() => textBuilder().withAtId(CedarArtifactId.forValue(FIELD_ID))).toThrow(/value-constraints/);
  });

  it('accepts previous and derived versions in every form', () => {
    const typed = CedarValueConstraintId.forValue(PREVIOUS_VC_ID);
    for (const prev of [PREVIOUS_VC_ID, typed, CedarArtifactId.forValue(PREVIOUS_VC_ID)]) {
      const def = textBuilder().withPreviousVersion(prev).withDerivedFrom(prev).build();
      expect(def.pav_previousVersion.getValue()).toBe(PREVIOUS_VC_ID);
      expect(def.pav_derivedFrom.getValue()).toBe(PREVIOUS_VC_ID);
    }
    const cleared = textBuilder().withPreviousVersion(PREVIOUS_VC_ID).withPreviousVersion(null).withDerivedFrom(null).build();
    expect(cleared.pav_previousVersion).toBe(CedarArtifactId.NULL);
    expect(cleared.pav_derivedFrom).toBe(CedarArtifactId.NULL);
  });

  it('accepts status as model, YAML spelling, or JSON spelling', () => {
    const jsonStatus = textJson()['bibo:status'];
    expect(typeof jsonStatus).toBe('string');
    expect(
      textBuilder()
        .withStatus(jsonStatus as string)
        .build().bibo_status,
    ).toBe(BiboStatus.PUBLISHED);
    expect(textBuilder().withStatus('published').build().bibo_status).toBe(BiboStatus.PUBLISHED);
    expect(textBuilder().withStatus('draft').build().bibo_status).toBe(BiboStatus.DRAFT);
    expect(textBuilder().withStatus(BiboStatus.DRAFT).build().isPublished()).toBe(false);
  });

  it('accepts datatype as model, number type, or string, and version as string or PavVersion', () => {
    for (const dt of ValueConstraintDatatype.values().filter((d) => d.isNumeric())) {
      expect(numericBuilder().withDecimalPlaces(null).withDatatype(dt.toNumberType()!).build().rules.datatype).toBe(dt);
      expect(numericBuilder().withDecimalPlaces(null).withDatatype(dt.getValue()).build().rules.datatype).toBe(dt);
    }
    expect(() => textBuilder().withDatatype('xsd:anyURI')).toThrow(/Unsupported value constraint datatype/);
    const version = PavVersion.forValue('3.1.4');
    expect(textBuilder().withVersion(version).build().pav_version).toBe(version);
  });

  it('builds alternate labels by list or by appending, and snapshots the list', () => {
    const labels = ['Specimen code'];
    const builder = textBuilder().withAlternateLabels(labels);
    labels.push('Mutated');
    expect(builder.build().skos_altLabel).toEqual(['Specimen code']);
    expect(textBuilder().addAlternateLabel('A').addAlternateLabel('B').build().skos_altLabel).toEqual(['A', 'B']);
    expect(textBuilder().withAlternateLabels(['A']).addAlternateLabel('B').build().skos_altLabel).toEqual(['A', 'B']);
    expect(textBuilder().withAlternateLabels(null).build().skos_altLabel).toBeNull();
  });

  it('clears rule keys with null and refuses rule violations at build time', () => {
    const cleared = textBuilder().withMinLength(null).withMaxLength(null).withRegex(null).build();
    expect(cleared.rules.minLength).toBeNull();
    expect(cleared.rules.maxLength).toBeNull();
    expect(cleared.rules.regex).toBeNull();
    const plain = numericBuilder().withMinValue(null).withMaxValue(null).withUnit(null).withDecimalPlaces(null).build();
    expect(plain.rules.minValue).toBeNull();
    expect(plain.rules.unit).toBeNull();
    expect(() => textBuilder().withMinLength(20).build()).toThrow(/Minimum length exceeds maximum length/);
    expect(() => textBuilder().withUnit('%').build()).toThrow(/Numeric rule keys/);
    expect(() => numericBuilder().withRegex('x').build()).toThrow(/Text rule keys/);
    expect(() => textBuilder().addClass(neuronClass()).build()).toThrow(/Coded "values"/);
    expect(() => CedarBuilders.valueConstraintBuilder().withSchemaName('IRI').withDatatype('iri').build()).toThrow(/nonempty "values"/);
  });

  it('builds IRI constraints with addValue and generic entries', () => {
    const def = CedarBuilders.valueConstraintBuilder()
      .withSchemaName('Cells')
      .withDatatype(ValueConstraintDatatype.IRI)
      .addValue(neuronClass())
      .addValue(cellBranch())
      .build();
    expect(def.rules.values).toHaveLength(2);
    expect(def.rules.classes[0].label).toBe('Neuron');
    expect(def.rules.branches[0].maxDepth).toBe(1);
  });
});

describe('ValueConstraint equality and references', () => {
  const full = () =>
    textBuilder()
      .withSchemaIdentifier('SPEC-ID')
      .withPreferredLabel('Specimen ID')
      .withAlternateLabels(['Sample code'])
      .withLanguage('en')
      .withPreviousVersion(PREVIOUS_VC_ID)
      .withDerivedFrom(DERIVED_VC_ID);

  it('treats an empty alternate label list as equal to none', () => {
    expect(textBuilder().withAlternateLabels([]).build().equals(textBuilder().build())).toBe(true);
  });

  it.each<[string, (b: ValueConstraintBuilder) => ValueConstraintBuilder]>([
    ['id', (b) => b.withAtId(NUMERIC_VC_ID)],
    ['name', (b) => b.withSchemaName('Other')],
    ['description', (b) => b.withSchemaDescription('Other')],
    ['version', (b) => b.withVersion('9.9.9')],
    ['status', (b) => b.withStatus(BiboStatus.DRAFT)],
    ['identifier', (b) => b.withSchemaIdentifier('OTHER')],
    ['preferred label', (b) => b.withPreferredLabel('Other')],
    ['alternate labels length', (b) => b.addAlternateLabel('Second')],
    ['alternate label content', (b) => b.withAlternateLabels(['Other'])],
    ['language', (b) => b.withLanguage('fr')],
    ['previous version', (b) => b.withPreviousVersion(null)],
    ['derived from', (b) => b.withDerivedFrom(PREVIOUS_VC_ID)],
    ['minLength rule', (b) => b.withMinLength(7)],
    ['regex rule', (b) => b.withRegex('^SP')],
  ])('distinguishes constraints that differ by %s', (_label, change) => {
    const base = full().build();
    expect(full().build().equals(base)).toBe(true);
    const changed = change(full()).build();
    expect(changed.equals(base)).toBe(false);
    expect(base.equals(changed)).toBe(false);
  });

  it('is never equal to a non-constraint', () => {
    const def = full().build();
    expect(def.equals(def.rules)).toBe(false);
    expect(def.equals(undefined)).toBe(false);
  });

  it('produces an exact reference to its own revision', () => {
    const ref = textBuilder().build().toReference();
    expect(ref.key()).toBe(`${TEXT_VC_ID}@1.2.2`);
    expect(ref.toJsonNode()).toEqual({ id: TEXT_VC_ID, version: '1.2.2' });
    expect(ref.equals(ValueConstraintReference.of(TEXT_VC_ID, '1.2.2'))).toBe(true);
    expect(ref.equals(ValueConstraintReference.of(TEXT_VC_ID, '1.2.3'))).toBe(false);
    expect(ref.equals(ValueConstraintReference.of(NUMERIC_VC_ID, '1.2.2'))).toBe(false);
    expect(ref.equals({ id: TEXT_VC_ID, version: '1.2.2' })).toBe(false);
    expect(ValueConstraintReference.JSON_KEY).toBe('_valueConstraintRef');
  });
});

describe('ValueConstraintReference parsing', () => {
  it.each([[null], [[]], ['ref'], [7]])('refuses non-object node %p', (node) => {
    expect(() => ValueConstraintReference.fromNode(node)).toThrow(
      'Value constraint reference at "constraint" must be an object with "id" and "version".',
    );
  });

  it.each<[string, Record<string, unknown>, string | RegExp]>([
    [
      'extra key',
      { id: TEXT_VC_ID, version: '1.0.0', note: 'x' },
      'Unexpected key "note" in value constraint reference at "constraint/note".',
    ],
    ['missing id', { version: '1.0.0' }, 'Missing "id" in value constraint reference at "constraint/id".'],
    ['null id', { id: null, version: '1.0.0' }, 'Missing "id" in value constraint reference at "constraint/id".'],
    ['missing version', { id: TEXT_VC_ID }, 'Missing "version" in value constraint reference at "constraint/version".'],
    ['null version', { id: TEXT_VC_ID, version: null }, 'Missing "version" in value constraint reference at "constraint/version".'],
    ['numeric id', { id: 5, version: '1.0.0' }, 'Value constraint reference "id" must be a string at "constraint/id".'],
    ['numeric version', { id: TEXT_VC_ID, version: 1 }, /must be a scalar version string at "constraint\/version"/],
    ['map version', { id: TEXT_VC_ID, version: { id: '1.0.0' } }, /must be a scalar version string/],
    [
      'empty version',
      { id: TEXT_VC_ID, version: '' },
      'Value constraint reference requires a non-empty scalar version at "constraint/version".',
    ],
    ['latest version', { id: TEXT_VC_ID, version: 'latest' }, /Invalid value constraint reference version at "constraint\/version"/],
    ['field id', { id: FIELD_ID, version: '1.0.0' }, /value-constraints|constraint\/id/],
  ])('refuses %s', (_label, node, message) => {
    expect(() => ValueConstraintReference.fromNode(node)).toThrow(message);
  });

  it('reports the caller location and refuses null identities, null versions, and non-string versions', () => {
    expect(() => ValueConstraintReference.of(TEXT_VC_ID, '', 'children/0/constraint')).toThrow(
      'Value constraint reference requires a non-empty scalar version at "children/0/constraint/version".',
    );
    expect(() => ValueConstraintReference.of(CedarValueConstraintId.NULL, '1.0.0')).toThrow(
      'Value constraint reference requires a non-null id at "constraint/id".',
    );
    expect(() => ValueConstraintReference.of(TEXT_VC_ID, PavVersion.NULL)).toThrow(
      'Value constraint reference requires a version at "constraint/version".',
    );
    expect(() => ValueConstraintReference.of(TEXT_VC_ID, 3 as unknown as string)).toThrow(
      'Value constraint reference version at "constraint/version" must be a scalar version string.',
    );
    const typed = ValueConstraintReference.of(CedarValueConstraintId.forValue(TEXT_VC_ID), PavVersion.forValue('2.0.0'));
    expect(typed.equals(ValueConstraintReference.fromNode({ id: TEXT_VC_ID, version: '2.0.0' }))).toBe(true);
  });
});

describe('JsonValueConstraintWriter and JsonValueConstraintReader', () => {
  it('writes only the keys of the datatype family and omits absent optional metadata', () => {
    const text = jsonWriter.getAsJsonNode(textBuilder().withMinLength(null).build());
    expect(vcOf(text)).toEqual({ datatype: 'xsd:string', maxLength: 16 });
    expect(Object.hasOwn(text, 'skos:prefLabel')).toBe(false);
    expect(Object.hasOwn(text, 'skos:altLabel')).toBe(false);
    expect(Object.hasOwn(text, 'pav:previousVersion')).toBe(false);
    expect(Object.hasOwn(text, 'schema:identifier')).toBe(false);
    expect(text['schema:schemaVersion']).toBe('1.7.0');

    const numeric = jsonWriter.getAsJsonNode(numericBuilder().build());
    expect(vcOf(numeric)).toEqual({ datatype: 'xsd:decimal', unit: '%', minValue: 0, maxValue: 100, decimalPlaces: 1 });
    const bare = jsonWriter.getAsJsonNode(
      numericBuilder().withUnit(null).withMinValue(null).withMaxValue(null).withDecimalPlaces(null).build(),
    );
    expect(vcOf(bare)).toEqual({ datatype: 'xsd:decimal' });

    const emptyIdentifier = jsonWriter.getAsJsonNode(textBuilder().withSchemaIdentifier('').build());
    expect(Object.hasOwn(emptyIdentifier, 'schema:identifier')).toBe(false);
  });

  it('round-trips full metadata, language, labels, lineage, and identifier', () => {
    const def = textBuilder()
      .withRegex('^SP-')
      .withSchemaIdentifier('SPEC-ID')
      .withPreferredLabel('Specimen ID')
      .withAlternateLabels(['Sample code', 'Tube code'])
      .withLanguage('en')
      .withPreviousVersion(PREVIOUS_VC_ID)
      .withDerivedFrom(DERIVED_VC_ID)
      .build();
    const node = jsonWriter.getAsJsonNode(def);
    expect(node['skos:prefLabel']).toBe('Specimen ID');
    expect(node['skos:altLabel']).toEqual(['Sample code', 'Tube code']);
    expect(node['schema:identifier']).toBe('SPEC-ID');
    expect(node['pav:previousVersion']).toBe(PREVIOUS_VC_ID);
    expect((node['@context'] as JsonNode)['@language']).toBe('en');

    for (const reader of [jsonReader, JsonValueConstraintReader.getFebruary2024()]) {
      const back = reader.readFromString(jsonWriter.getAsJsonString(def)).valueConstraint;
      expect(back.equals(def)).toBe(true);
      expect(back.language).toStrictEqual(Language.forValue('en'));
      expect(back.skos_altLabel).toEqual(['Sample code', 'Tube code']);
    }
  });

  it('round-trips a constraint without an id or description, and every numeric datatype', () => {
    const anonymous = textBuilder().withAtId(null).withSchemaDescription('').build();
    const back = jsonReader.readFromObject(jsonWriter.getAsJsonNode(anonymous)).valueConstraint;
    expect(back.equals(anonymous)).toBe(true);
    expect(back.valueConstraintId).toBe(CedarValueConstraintId.NULL);
    expect(back.schema_description).toBe('');

    for (const dt of ValueConstraintDatatype.values().filter((d) => d.isNumeric())) {
      const def = numericBuilder().withDatatype(dt).withDecimalPlaces(null).withMinValue(0).withMaxValue(10).build();
      expect(jsonReader.readFromObject(jsonWriter.getAsJsonNode(def)).valueConstraint.equals(def)).toBe(true);
    }
  });

  it('defaults a missing version to the default and a missing status to draft', () => {
    const node = textJson();
    delete node['pav:version'];
    delete node['bibo:status'];
    const back = jsonReader.readFromObject(node).valueConstraint;
    expect(back.pav_version).toBe(PavVersion.DEFAULT);
    expect(back.bibo_status).toBe(BiboStatus.DRAFT);
  });

  it.each([
    ['regex', 'xsd:string'],
    ['unit', 'xsd:int'],
  ])('refuses an empty %s, from JSON and from YAML, as Java does', (key, datatype) => {
    const node = textJson();
    node._valueConstraints = { datatype, [key]: '' };
    expect(() => jsonReader.readFromObject(node)).toThrow(`Expected a nonempty string at /_valueConstraints/${key}.`);
    const yaml = `type: value-constraint\nname: C\ndatatype: ${datatype}\n${key}: ""\n`;
    expect(() => YamlValueConstraintReader.getStrictForCompact().readFromString(yaml)).toThrow(`Expected a nonempty string at /${key}.`);
  });

  it('refuses non-canonical datatype case', () => {
    const node = textJson();
    vcOf(node).datatype = 'XSD:STRING';
    expect(() => jsonReader.readFromObject(node)).toThrow(
      'Unsupported value constraint datatype "XSD:STRING" at "/_valueConstraints/datatype".',
    );
  });

  it.each([[[]], [null], ['text'], [5]])('refuses a non-object document %p', (input) => {
    expect(() => jsonReader.readFromObject(input as unknown as JsonNode)).toThrow('A value constraint must be a JSON object.');
  });

  it.each<[string, (node: JsonNode) => void, string | RegExp]>([
    ['missing @type', (n) => delete n['@type'], /Unexpected value constraint JSON-LD @type undefined/],
    ['null @type', (n) => (n['@type'] = null), /Unexpected value constraint JSON-LD @type null/],
    [
      'field @type',
      (n) => (n['@type'] = 'https://schema.metadatacenter.org/core/TemplateField'),
      /Unexpected value constraint JSON-LD @type/,
    ],
    ['two @types', (n) => (n['@type'] = [n['@type'], n['@type']]), /Unexpected value constraint JSON-LD @type \[/],
    [
      'missing schemaVersion',
      (n) => delete n['schema:schemaVersion'],
      /requires model version 1\.7\.0, got none at \/schema:schemaVersion/,
    ],
    ['null schemaVersion', (n) => (n['schema:schemaVersion'] = null), /got none/],
    ['numeric schemaVersion', (n) => (n['schema:schemaVersion'] = 17), /requires model version 1\.7\.0, got 17/],
    ['missing name', (n) => delete n['schema:name'], 'A value constraint must have a non-empty schema:name at /.'],
    ['empty name', (n) => (n['schema:name'] = ''), /non-empty schema:name/],
    ['numeric name', (n) => (n['schema:name'] = 3), /non-empty schema:name/],
    ['missing description', (n) => delete n['schema:description'], 'A value constraint must state schema:description as a string at /.'],
    ['null description', (n) => (n['schema:description'] = null), /schema:description as a string/],
    ['unexpected root key', (n) => (n.title = 'X'), 'Unexpected key "title" on standalone value constraint at /title.'],
    ['field-local _ui', (n) => (n._ui = { inputType: 'textfield' }), /Unexpected key "_ui"/],
    ['numeric @id', (n) => (n['@id'] = 7), 'Invalid URI at "@id": expected a string.'],
    ['field @id', (n) => (n['@id'] = FIELD_ID), /value-constraints/],
    ['missing rules', (n) => delete n._valueConstraints, 'Missing or invalid _valueConstraints object at /_valueConstraints.'],
    ['null rules', (n) => (n._valueConstraints = null), /Missing or invalid _valueConstraints object/],
    ['array rules', (n) => (n._valueConstraints = []), /Missing or invalid _valueConstraints object/],
    [
      'unsupported datatype',
      (n) => (vcOf(n).datatype = 'xsd:anyURI'),
      'Unsupported value constraint datatype "xsd:anyURI" at "/_valueConstraints/datatype".',
    ],
    [
      'numeric datatype value',
      (n) => (vcOf(n).datatype = 1),
      'Missing or invalid value constraint datatype at "/_valueConstraints/datatype".',
    ],
    ['numeric key on text', (n) => (vcOf(n).unit = '%'), 'Unexpected key "unit" in value constraint rules at /_valueConstraints/unit.'],
    ['coded key on text', (n) => (vcOf(n).values = []), /Unexpected key "values" in value constraint rules/],
    ['legacy numberType', (n) => (vcOf(n).numberType = 'xsd:int'), /Unexpected key "numberType"/],
    ['string minLength', (n) => (vcOf(n).minLength = '6'), /minLength/],
    ['fractional maxLength', (n) => (vcOf(n).maxLength = 6.5), /maxLength/],
  ])('refuses text document with %s', (_label, mutate, message) => {
    const node = textJson();
    mutate(node);
    expect(() => jsonReader.readFromObject(node)).toThrow(message);
  });

  it.each<[string, (vc: JsonNode) => void, string | RegExp]>([
    ['text key', (vc) => (vc.regex = 'x'), 'Unexpected key "regex" in value constraint rules at /_valueConstraints/regex.'],
    ['legacy decimalPlace', (vc) => (vc.decimalPlace = 1), /Unexpected key "decimalPlace"/],
    ['fractional decimalPlaces', (vc) => (vc.decimalPlaces = 1.5), /decimalPlaces/],
    ['inverted range', (vc) => (vc.minValue = 200), /Minimum value/],
  ])('refuses numeric document with %s', (_label, mutate, message) => {
    const node = numericJson();
    mutate(vcOf(node));
    expect(() => jsonReader.readFromObject(node)).toThrow(message);
  });

  it('refuses text and numeric keys on an IRI document', () => {
    const def = CedarBuilders.valueConstraintBuilder().withSchemaName('Cells').withDatatype('iri').addClass(neuronClass()).build();
    for (const [key, value] of [
      ['minLength', 1],
      ['unit', '%'],
    ] as const) {
      const node = structuredClone(jsonWriter.getAsJsonNode(def));
      vcOf(node)[key] = value;
      expect(() => jsonReader.readFromObject(node)).toThrow(
        `Unexpected key "${key}" in value constraint rules at /_valueConstraints/${key}.`,
      );
    }
  });
});

describe('YamlValueConstraintWriter', () => {
  it('refuses to write a constraint without a name', () => {
    for (const def of [textBuilder().withSchemaName(null).build(), textBuilder().withSchemaName('').build()]) {
      expect(() => yamlWriter.getAsYamlString(def)).toThrow('A value constraint must have a name.');
      expect(() => yamlWriter.getAsMinimalYamlString(def)).toThrow('A value constraint must have a name.');
    }
  });

  it('writes metadata in full form and drops lifecycle and lineage in compact and minimal forms', () => {
    const def = textBuilder()
      .withSchemaIdentifier('SPEC-ID')
      .withPreferredLabel('Specimen ID')
      .withAlternateLabels(['Sample code'])
      .withLanguage('en')
      .withPreviousVersion(PREVIOUS_VC_ID)
      .build();

    const full = yamlWriter.getYamlAsJsonNode(def);
    expect(full).toMatchObject({
      type: 'value-constraint',
      language: 'en',
      name: 'Specimen identifier',
      description: 'Study specimen codes.',
      identifier: 'SPEC-ID',
      id: TEXT_VC_ID,
      status: 'published',
      version: '1.2.2',
      modelVersion: '1.7.0',
      prefLabel: 'Specimen ID',
      altLabels: ['Sample code'],
      datatype: 'xsd:string',
      minLength: 6,
      maxLength: 16,
      previousVersion: PREVIOUS_VC_ID,
    });
    expect(yamlReader.readFromString(yamlWriter.getAsYamlString(def)).valueConstraint.equals(def)).toBe(true);

    const compact = yamlWriter.getYamlAsJsonNode(def, true);
    expect(compact.id).toBe(TEXT_VC_ID);
    for (const key of ['status', 'version', 'modelVersion', 'previousVersion']) {
      expect(Object.hasOwn(compact, key)).toBe(false);
    }
    expect(compact.prefLabel).toBe('Specimen ID');

    const minimal = yamlWriter.getMinimalYamlAsJsonNode(def);
    expect(Object.hasOwn(minimal, 'id')).toBe(false);
    expect(Object.hasOwn(minimal, 'previousVersion')).toBe(false);
    expect(minimal.identifier).toBe('SPEC-ID');
  });

  it('omits an empty description, absent language, and empty labels', () => {
    const node = yamlWriter.getYamlAsJsonNode(textBuilder().withSchemaDescription('').withAlternateLabels([]).build());
    for (const key of ['description', 'language', 'identifier', 'prefLabel', 'altLabels']) {
      expect(Object.hasOwn(node, key)).toBe(false);
    }
  });

  it('writes numeric keys only when set and round-trips every numeric datatype', () => {
    expect(yamlWriter.getYamlAsJsonNode(numericBuilder().build())).toMatchObject({
      datatype: 'xsd:decimal',
      unit: '%',
      minValue: 0,
      maxValue: 100,
      decimalPlaces: 1,
    });
    const bare = yamlWriter.getYamlAsJsonNode(
      numericBuilder().withUnit(null).withMinValue(null).withMaxValue(null).withDecimalPlaces(null).build(),
    );
    for (const key of ['unit', 'minValue', 'maxValue', 'decimalPlaces', 'minLength', 'values']) {
      expect(Object.hasOwn(bare, key)).toBe(false);
    }
    for (const dt of ValueConstraintDatatype.values().filter((d) => d.isNumeric())) {
      const def = numericBuilder().withDatatype(dt).withDecimalPlaces(null).withMinValue(1).withMaxValue(9).build();
      expect(yamlReader.readFromString(yamlWriter.getAsYamlString(def)).valueConstraint.equals(def)).toBe(true);
      expect(compactReader.readFromString(yamlWriter.getAsMinimalYamlString(def)).valueConstraint.rules.equals(def.rules)).toBe(true);
    }
  });
});

describe('YamlValueConstraintReader', () => {
  it('reads the base document and accepts it with the compact reader too', () => {
    for (const reader of [yamlReader, compactReader]) {
      const def = reader.readFromString(yamlDoc()).valueConstraint;
      expect(def.equals(textBuilder().build())).toBe(true);
    }
  });

  it('applies defaults for compact documents without id, status, version, or model version', () => {
    const def = compactReader.readFromString(
      yamlDoc({ id: null, status: null, version: null, modelVersion: null, description: null }),
    ).valueConstraint;
    expect(def.at_id).toBe(CedarArtifactId.NULL);
    expect(def.bibo_status).toBe(BiboStatus.DRAFT);
    expect(def.pav_version).toBe(PavVersion.DEFAULT);
    expect(def.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
    expect(def.schema_description).toBe('');
  });

  it('reads an empty status as draft and refuses non-canonical datatype case', () => {
    const def = yamlReader.readFromString(yamlDoc({ status: '""', datatype: 'xsd:string' })).valueConstraint;
    expect(def.bibo_status).toBe(BiboStatus.DRAFT);
    expect(def.rules.datatype).toBe(ValueConstraintDatatype.STRING);
    expect(() => yamlReader.readFromString(yamlDoc({ status: '""', datatype: 'XSD:String' }))).toThrow(
      'Unsupported value constraint datatype "XSD:String" at /datatype.',
    );
  });

  it('reads labels, identifier, language, and lineage', () => {
    const def = yamlReader.readFromString(
      yamlDoc(
        {
          identifier: 'SPEC-ID',
          language: 'fr',
          prefLabel: 'Identifiant',
          previousVersion: PREVIOUS_VC_ID,
          derivedFrom: DERIVED_VC_ID,
        },
        ['altLabels:', '  - Code', '  - Tube'],
      ),
    ).valueConstraint;
    expect(def.schema_identifier).toBe('SPEC-ID');
    expect(def.language).toStrictEqual(Language.forValue('fr'));
    expect(def.skos_prefLabel).toBe('Identifiant');
    expect(def.skos_altLabel).toEqual(['Code', 'Tube']);
    expect(def.pav_previousVersion.getValue()).toBe(PREVIOUS_VC_ID);
    expect(def.pav_derivedFrom.getValue()).toBe(DERIVED_VC_ID);
  });

  it.each<[string, Record<string, string | null>, string[], string | RegExp]>([
    ['missing type', { type: null }, [], 'No type present. A value constraint states its type, "value-constraint" at /.'],
    [
      'field type',
      { type: 'text-field' },
      [],
      /Invalid artifact type "text-field" at \/type\. A value constraint has the type "value-constraint"\./,
    ],
    ['numeric type', { type: '5' }, [], 'Expected a string, not a number at /type.'],
    ['missing modelVersion', { modelVersion: null }, [], /No modelVersion present/],
    ['old modelVersion', { modelVersion: '1.6.0' }, [], /Invalid modelVersion "1\.6\.0" at \/modelVersion/],
    ['numeric modelVersion', { modelVersion: '1.7' }, [], 'Expected a string, not a number at /modelVersion.'],
    ['missing name', { name: null }, [], 'No name present. A value constraint must have a name at /.'],
    ['empty name', { name: '""' }, [], 'Expected a non-empty string at /name.'],
    ['numeric name', { name: '12' }, [], 'Expected a string, not a number at /name.'],
    ['null name', { name: 'null' }, [], /null is not a valid value at \/name/],
    ['numeric description', { description: '5' }, [], 'Expected a string, not a number at /description.'],
    ['numeric identifier', { identifier: '5' }, [], 'Expected a string, not a number at /identifier.'],
    ['numeric language', { language: '5' }, [], 'Expected a string, not a number at /language.'],
    ['numeric prefLabel', { prefLabel: '5' }, [], 'Expected a string, not a number at /prefLabel.'],
    ['boolean status', { status: 'true' }, [], 'Expected a string, not a Boolean at /status.'],
    ['unknown status', { status: 'retired' }, [], /Invalid status "retired" at \/status\. A status is one of/],
    ['numeric id', { id: '5' }, [], /Invalid URI at \/id: expected a string/],
    ['empty id', { id: '""' }, [], /id/],
    ['field id', { id: FIELD_ID }, [], /value-constraints/],
    ['empty previousVersion', { previousVersion: '""' }, [], /previousVersion/],
    ['empty createdBy', { createdBy: '""' }, [], /createdBy/],
    ['missing datatype', { datatype: null }, [], 'Missing or invalid value constraint datatype at /datatype.'],
    ['unsupported datatype', { datatype: 'xsd:anyURI' }, [], 'Unsupported value constraint datatype "xsd:anyURI" at /datatype.'],
    ['negative minLength', { minLength: '-1' }, [], /minLength/],
    ['fractional minLength', { minLength: '1.5' }, [], /minLength/],
    ['inverted lengths', { minLength: '20' }, [], /Minimum length exceeds maximum length/],
    ['non-string alternate label', {}, ['altLabels:', '  - Code', '  - 7'], 'Expected a string, not a number at /altLabels/1'],
    ['empty alternate label', {}, ['altLabels:', '  - Code', '  - ""'], 'Expected a nonempty string at /altLabels/1.'],
    ['empty alternate list', { altLabels: '[]' }, [], /An empty list \(\[\]\) is not a valid value at \/altLabels/],
    ['empty annotations', { annotations: '{}' }, [], /An empty mapping \(\{\}\) is not a valid value at \/annotations/],
    [
      'exclude on a string definition',
      {},
      ['exclude:', '  - https://example.org/x'],
      '"exclude" is permitted only on an IRI value constraint at /exclude.',
    ],
  ])('refuses %s', (_label, overrides, extraLines, message) => {
    expect(() => yamlReader.readFromString(yamlDoc(overrides, extraLines))).toThrow(message);
  });

  it('refuses an old modelVersion even in the compact reader', () => {
    expect(() => compactReader.readFromString(yamlDoc({ modelVersion: '1.6.0' }))).toThrow(/requires model version "1\.7\.0"/);
  });

  it.each<[string, Record<string, string | null>, string | RegExp]>([
    ['negative decimalPlaces', { decimalPlaces: '-1' }, /decimalPlaces/],
    ['inverted range', { minValue: '10', maxValue: '5' }, /Minimum value/],
  ])('refuses numeric document with %s', (_label, overrides, message) => {
    const base = {
      datatype: 'xsd:decimal',
      minLength: null,
      maxLength: null,
      unit: '"%"',
      minValue: '0',
      maxValue: '100',
      decimalPlaces: '1',
    };
    expect(yamlReader.readFromString(yamlDoc(base)).valueConstraint.rules.decimalPlaces).toBe(1);
    expect(() => yamlReader.readFromString(yamlDoc({ ...base, ...overrides }))).toThrow(message);
  });

  describe('annotations', () => {
    const withAnnotations = (...lines: string[]) => yamlReader.readFromString(yamlDoc({}, ['annotations:', ...lines])).valueConstraint;
    const noteHello = ['  https://example.org/terms/note:', '    value: hello'];
    const linkId = ['  https://example.org/terms/link:', '    id: https://example.org/annotations/link'];

    it('reads literal and IRI annotations and round-trips them through JSON and YAML', () => {
      const def = withAnnotations(...noteHello, ...linkId);
      expect(def.annotations?.getSize()).toBe(2);
      expect(jsonReader.readFromObject(jsonWriter.getAsJsonNode(def)).valueConstraint.equals(def)).toBe(true);
      expect(yamlReader.readFromString(yamlWriter.getAsYamlString(def)).valueConstraint.equals(def)).toBe(true);
      expect(def.equals(def.clone())).toBe(true);
    });

    it.each<[string, string[]]>([
      ['no annotations', []],
      ['a different literal', ['  https://example.org/terms/note:', '    value: bye']],
      ['an IRI instead of a literal', ['  https://example.org/terms/note:', '    id: https://example.org/annotations/note']],
      ['a different annotation name', ['  https://example.org/terms/other:', '    value: hello']],
      ['an extra annotation', [...noteHello, ...linkId]],
    ])('distinguishes a literal annotation from %s', (_label, lines) => {
      const base = withAnnotations(...noteHello);
      const other = lines.length === 0 ? yamlReader.readFromString(yamlDoc()).valueConstraint : withAnnotations(...lines);
      expect(base.equals(other)).toBe(false);
      expect(other.equals(base)).toBe(false);
    });

    it('distinguishes IRI annotations by IRI', () => {
      const link = (target: string) => withAnnotations('  https://example.org/terms/link:', `    id: ${target}`);
      const a = link('https://example.org/annotations/a');
      expect(a.equals(link('https://example.org/annotations/b'))).toBe(false);
      expect(a.equals(link('https://example.org/annotations/a'))).toBe(true);
    });

    const note = 'https://example.org/terms/note';
    it.each<[string, string[], string | RegExp]>([
      ['a scalar annotation', [`  ${note}: text`], `Expected map value for annotation at /annotations/${note}`],
      [
        'an annotation without value or id',
        [`  ${note}:`, '    other: x'],
        `Annotation must have either a value or id at /annotations/${note}`,
      ],
      ['a numeric literal', [`  ${note}:`, '    value: 5'], `Expected a string, not a number at /annotations/${note}/value.`],
      ['a bare annotation key', ['  note:', '    value: hello'], 'An annotation key must be an absolute IRI at /annotations/note'],
      [
        'a relative annotation key',
        ['  terms/note:', '    value: hello'],
        'An annotation key must be an absolute IRI at /annotations/terms/note',
      ],
      ['an annotation key with a space', ['  "https://example.org/a b":', '    value: hello'], /An annotation key must be an absolute IRI/],
    ])('refuses %s', (_label, lines, message) => {
      expect(() => withAnnotations(...lines)).toThrow(message);
    });

    it('refuses annotations that are not a mapping', () => {
      expect(() => yamlReader.readFromString(yamlDoc({}, ['annotations:', '  - note']))).toThrow('Expected a mapping at /annotations.');
    });
  });
});

describe('Cross-format consistency for standalone constraints', () => {
  it('produces equal models from JSON and YAML serializations of the same constraint', () => {
    const defs: ValueConstraint[] = [
      textBuilder().withRegex('^SP-[A-Z0-9]+$').withLanguage('en').build(),
      numericBuilder().withPreferredLabel('Percent').build(),
      CedarBuilders.valueConstraintBuilder()
        .withAtId(TEXT_VC_ID)
        .withSchemaName('Cells')
        .withDatatype(ValueConstraintDatatype.IRI)
        .addClass(neuronClass())
        .build(),
    ];
    for (const def of defs) {
      const fromJson = jsonReader.readFromString(jsonWriter.getAsJsonString(def, 0)).valueConstraint;
      const fromYaml = yamlReader.readFromString(yamlWriter.getAsYamlString(def)).valueConstraint;
      expect(fromJson.equals(fromYaml)).toBe(true);
      expect(fromJson.equals(def)).toBe(true);
      expect(YamlSourcePolicy.parse(yamlWriter.getAsYamlString(fromJson))).toEqual(YamlSourcePolicy.parse(yamlWriter.getAsYamlString(def)));
    }
  });

  it('matches Java reader strictness for datatype case, null rules, blank names, and YAML inputTimeZone', () => {
    for (const badDatatype of ['XSD:STRING', 'IRI', 'XSD:INT']) {
      expect(() => ValueConstraintDatatype.forValue(badDatatype)).toThrow(/Unsupported value constraint datatype/);
    }
    const baseJson = JSON.parse(jsonWriter.getAsJsonString(textBuilder().build(), 0)) as Record<string, unknown>;
    expect(() => jsonReader.readFromObject({ ...baseJson, 'schema:name': '   ' })).toThrow(/non-empty schema:name/);
    const withNullRule = {
      ...baseJson,
      _valueConstraints: { ...(baseJson._valueConstraints as Record<string, unknown>), minLength: null },
    };
    expect(() => jsonReader.readFromObject(withNullRule)).toThrow(/must not be null/);
    const dateWithAlias = [
      'type: value-constraint',
      'name: Date alias',
      'modelVersion: 1.7.0',
      'datatype: xsd:date',
      'granularity: day',
      'inputTimeZone: false',
    ].join('\n');
    expect(() => yamlReader.readFromString(dateWithAlias)).toThrow(/inputTimeZone/);
    const timeWithoutGranularity = [
      'type: value-constraint',
      'name: Time alias without granularity',
      'modelVersion: 1.7.0',
      'datatype: xsd:time',
      'inputTimeZone: true',
    ].join('\n');
    expect(() => yamlReader.readFromString(timeWithoutGranularity)).toThrow(/inputTimeZone/);
  });
});
