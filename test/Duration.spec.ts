import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  BiboStatus,
  CedarBuilders as B,
  CedarReaders,
  CedarWriters,
  DurationPolicy,
  DurationRules,
  FieldValuePolicy,
  InstanceDataTypedAtom,
  InstanceValidator,
  JsonNode,
  TemplateField,
  ModelCopies,
  TemporalField,
  TemporalGranularity,
  TemporalType,
  TimeFormat,
  ValidationPolicy,
  ValueConstraintDatatype,
  ValueConstraintResolver as V,
} from '../src';
import { SchemaArtifactValidator } from '../src/schema';

const jr = CedarReaders.json().getStrict(),
  yr = CedarReaders.yaml().getStrict(),
  jw = CedarWriters.json().getStrict(),
  yw = CedarWriters.yaml().getStrict();
const id = 'https://repo.metadatacenter.org/value-constraints/40000000-0000-4000-8000-000000000042';
const fid = 'https://repo.metadatacenter.org/template-fields/40000000-0000-4000-8000-000000000142';
const definition = (type = 'xsd:duration') =>
  B.valueConstraintBuilder()
    .withAtId(id)
    .withVersion('1.0.0')
    .withStatus(BiboStatus.PUBLISHED)
    .withSchemaName('Rules')
    .withSchemaDescription('Shared rules')
    .withDatatype(type);
const duration = () =>
  B.durationFieldBuilder().withSchemaName('Duration').withDescription('Elapsed time').withSchemaDescription('Elapsed time').withAtId(fid);
const json = (field: TemplateField) => jw.getFieldWriterForField(field).getAsJsonNode(field);
test('duration rejects choice settings and empty defaults but preserves an untouched decimal', () => {
  const wire = json(duration().withDefaultValue('PT01.500S').build());
  const read = () => jr.getTemplateFieldReader().readFromObject(wire).field;
  expect(json(read())._valueConstraints).toMatchObject({ defaultValue: 'PT01.500S' });
  const rules = wire._valueConstraints as JsonNode;
  for (const flag of [false, true]) {
    rules.multipleChoice = flag;
    expect(read).toThrow();
  }
  delete rules.multipleChoice;
  rules.defaultValue = '';
  expect(read).toThrow();
});
const minutes = definition().withCoarsestGranularity('minute').withFinestGranularity('minute').build();
const time = definition('xsd:time').withGranularity('minute').withTimezoneEnabled(true).build();
const profiles: Record<string, DurationRules> = {
  offset: {},
  duration: { minValue: 'PT0S', coarsestGranularity: 'hour', finestGranularity: 'minute' },
  minutes: minutes.rules.durationRules(),
  calendar: { maxValue: 'P1M' },
  window: { minValue: 'PT1H', maxValue: 'PT2H' },
};
const temporal: Record<string, [string, string, boolean | null]> = {
  time: ['xsd:time', 'minute', true],
  date: ['xsd:date', 'day', null],
  'date-time': ['xsd:dateTime', 'second', false],
};
// Offline snapshot of cedar-test-artifacts/contracts/duration/cases.json.
const cases: Array<{
  id: string;
  profile: string;
  modes: string[];
  values: unknown[];
  rules: DurationRules;
  required?: boolean;
  datatype?: string;
  valid: boolean;
  canSave: boolean;
  finding: string;
}> = JSON.parse(readFileSync(join(__dirname, 'fixtures/duration-cases.json'), 'utf8'));
const codes: Record<string, string> = {
  below: 'minValue',
  above: 'maxValue',
  granularity: 'durationGranularity',
  malformed: 'durationType',
  datatype: 'valueType',
  incomplete: 'required',
  precision: 'temporalGranularity',
  timezone: 'timezone',
};
test.each(cases.flatMap((c) => c.modes.map((mode) => ({ ...c, mode }))))('$mode $id preserves validity and draft eligibility', (c) => {
  let field: TemplateField;
  let type = 'xsd:duration';
  if (temporal[c.profile]) {
    const [dt, g, z] = temporal[c.profile];
    type = dt;
    const builder = B.temporalFieldBuilder().withSchemaName('When');
    if (c.mode === 'inline' && z !== null) builder.withTimezoneEnabled(z);
    field =
      c.mode === 'bound'
        ? builder.withBoundValueConstraint(definition(dt).withGranularity(g).withTimezoneEnabled(z).build()).build()
        : builder
            .withConstraintRules()
            .withTemporalType(TemporalType.forDatatype(dt))
            .withTemporalGranularity(TemporalGranularity.forGranularity(g))

            .build();
  } else {
    const {
      minValue = null,
      maxValue = null,
      coarsestGranularity = null,
      finestGranularity = null,
    } = { ...profiles[c.profile], ...c.rules };
    const builder = c.mode === 'bound' ? definition() : duration();
    const rules = builder
      .withMinValue(minValue)
      .withMaxValue(maxValue)
      .withCoarsestGranularity(coarsestGranularity)
      .withFinestGranularity(finestGranularity)
      .build();
    field = 'rules' in rules ? duration().withBoundValueConstraint(rules).build() : rules;
  }
  const schema = json(field);
  expect(schema['schema:schemaVersion']).toBe(c.mode === 'bound' ? '1.7.0' : '1.6.0');
  (schema._valueConstraints as JsonNode).requiredValue = !!c.required;
  for (const value of c.values) {
    const report = ValidationPolicy.summarize(
      FieldValuePolicy.validateNode(schema, { '@type': c.datatype ?? type, '@value': value }),
      'instance',
    );
    expect(report).toMatchObject({ isValid: c.valid, canSave: c.canSave });
    if (c.finding === 'indeterminate') expect(report.findings[0].message).toMatch(/incomparable/);
    else if (c.finding !== 'none') expect(report.findings.map((f) => f.code)).toContain(codes[c.finding]);
  }
});

test.each([
  ['P1M', 'P30D', null],
  ['P1Y', 'P12M', 0],
  ['-P1M', '-P32D', 1],
  ['-P0D', 'PT0S', 0],
  ['PT0.00000000000000000000001S', 'PT0S', 1],
  ['P400000000000000000000Y', 'P146097000000000000000000D', 0],
] as const)('compares %s and %s exactly', (a, b, order) => expect(DurationPolicy.compare(a, b)).toBe(order));
test.each(['P', 'PT', 'P1DT', 'PT1.5H', 'P6W', 'PT1S\n', '+P1D', 'P-1D', 'PT.S', ''])('rejects malformed %p on construction', (value) => {
  expect(() => InstanceDataTypedAtom.duration(value)).toThrow();
  expect(() => duration().withDefaultValue(value).build()).toThrow();
  expect(() => definition().withMinValue(value).build()).toThrow();
});
test.each([
  { minValue: 'P1M', maxValue: 'P30D' },
  { minValue: 'PT1H', maxValue: 'PT30M' },
  { finestGranularity: 'week' },
  { coarsestGranularity: 'minute', finestGranularity: 'day' },
])('rejects bad rules %p', (rules) => expect(() => DurationPolicy.assertRules(rules)).toThrow());
test('duration projections preserve spelling, verify exact pins and reject overrides', () => {
  const def = definition().withMinValue('PT0S').withMaxValue('PT2H').withFinestGranularity('minute').build();
  const registry = V.registryFrom([def]);
  expect(def.rules.clone().equals(def.rules)).toBe(true);
  expect(() => duration().withBoundValueConstraint(def).withMinValue('PT0S').build()).toThrow();
  expect(() => duration().withBoundValueConstraint(time).build()).toThrow();
  expect(() => duration().withBoundValueConstraint(def).withDefaultValue('-P2D').build()).toThrow();
  expect(() => V.rebindField(duration().withDefaultValue('PT30S').build(), def)).toThrow();
  const field = duration().withDefaultValue('PT90M').withBoundValueConstraint(def).build();
  expect(Object.isFrozen(field.valueConstraints)).toBe(true);
  const wire = json(field);
  expect(SchemaArtifactValidator.validate(wire, 'field').findings).toEqual([]);
  expect(wire._valueConstraints).toMatchObject({ durationType: 'xsd:duration', minValue: 'PT0S', maxValue: 'PT2H', defaultValue: 'PT90M' });
  const reread = jr.getTemplateFieldReader().readFromObject(wire).field;
  V.verifyFieldProjection(reread, registry);
  const writer = yw.getFieldWriterForField(field);
  for (const text of [writer.getAsYamlString(field), writer.getAsYamlString(field, true), writer.getAsMinimalYamlString(field)]) {
    expect(text).not.toMatch(/datatype:|minValue:|finestGranularity:/);
    const pending = CedarReaders.yaml().getStrictForCompact().getTemplateFieldReader().readFromString(text).field;
    expect(pending.isUnresolvedValueConstraint()).toBe(true);
    expect(() => V.resolveField(pending, V.registryFrom([]))).toThrow();
    expect(json(V.resolveField(pending, registry))._valueConstraints).toEqual(wire._valueConstraints);
    expect(() => yr.getTemplateFieldReader().readFromString(text + 'minValue: PT0S\n')).toThrow();
  }
  (wire._valueConstraints as JsonNode).maxValue = 'PT3H';
  expect(() => V.verifyFieldProjection(jr.getTemplateFieldReader().readFromObject(wire).field, registry)).toThrow(/maxValue/);
});
test.each([
  minutes,
  time,
  definition('xsd:date').withGranularity('day').build(),
  definition('xsd:dateTime').withGranularity('second').build(),
])('standalone rules round trip %#', (def) => {
  const node = jw.getValueConstraintWriter().getAsJsonNode(def);
  expect(SchemaArtifactValidator.validate(node, 'value-constraint').findings).toEqual([]);
  expect(jr.getValueConstraintReader().readFromObject(node).valueConstraint.rules.equals(def.rules)).toBe(true);
  const writer = yw.getValueConstraintWriter();
  for (const text of [writer.getAsYamlString(def), writer.getAsYamlString(def, true), writer.getAsMinimalYamlString(def)]) {
    expect(
      CedarReaders.yaml().getStrictForCompact().getValueConstraintReader().readFromString(text).valueConstraint.rules.equals(def.rules),
    ).toBe(true);
  }
});
test.each([
  [TemporalType.DATE, TemporalGranularity.YEAR],
  [TemporalType.DATE, TemporalGranularity.MONTH],
  [TemporalType.DATE, TemporalGranularity.DAY],
  [TemporalType.DATETIME, TemporalGranularity.DAY],
] as const)('date precision keeps its rule location through YAML for %p %p', (type, precision) => {
  const node = json(
    B.temporalFieldBuilder()
      .withAtId(fid)
      .withSchemaName('Date')
      .withSchemaDescription('When')
      .withTemporalType(type)
      .withTemporalGranularity(precision)
      .withConstraintRules()
      .build(),
  );
  const date = jr.getTemplateFieldReader().readFromObject(node).field;
  const writer = yw.getFieldWriterForField(date);
  const reader = CedarReaders.yaml().getStrictForCompact().getTemplateFieldReader();
  for (const text of [writer.getAsYamlString(date), writer.getAsYamlString(date, true), writer.getAsMinimalYamlString(date)]) {
    expect(text).not.toContain('temporalRules:');
    expect(text).toContain('granularity: ' + precision.getValue());
    expect(text).not.toMatch(/timezoneEnabled:|inputTimeZone:/);
    const restored = json(reader.readFromString(text).field);
    expect(restored['schema:schemaVersion']).toBe('1.6.0');
    expect(restored._valueConstraints).toEqual(node._valueConstraints);
    expect(restored._ui).toEqual(node._ui);
  }
});
test('retired temporalRules key is refused in YAML', () => {
  const reader = CedarReaders.yaml().getStrictForCompact().getTemplateFieldReader();
  const field = 'type: temporal-field\nname: Date\n';
  const inline = field + 'datatype: xsd:date\ngranularity: day\n';
  for (const extra of ['true', 'false', '"true"']) {
    expect(() => reader.readFromString(inline + 'temporalRules: ' + extra)).toThrow(/temporalRules/);
  }
  const bound = field + `constraint:\n  id: ${id}\n  version: 1.0.0\n`;
  expect(() => reader.readFromString(bound + 'granularity: day\ntemporalRules: true')).toThrow(/temporalRules/);
  const date = B.temporalFieldBuilder()
    .withSchemaName('Date')
    .withBoundValueConstraint(definition('xsd:date').withGranularity('day').build())
    .build();
  expect(yw.getFieldWriterForField(date).getAsYamlString(date)).not.toMatch(/granularity:|temporalRules:/);
});
test('migrated clocks retain false, reject conflicts and keep clock display local', () => {
  const field = B.temporalFieldBuilder()
    .withAtId(fid)
    .withSchemaName('Clock')
    .withSchemaDescription('When')
    .withTemporalType(TemporalType.TIME)
    .withTemporalGranularity(TemporalGranularity.MINUTE)
    .withInputTimeFormat(TimeFormat.H12)
    .withConstraintRules()
    .build();
  const node = json(field);
  expect(node._ui).toEqual({ inputType: 'temporal', inputTimeFormat: '12h' });
  expect(node._valueConstraints).toMatchObject({ timezoneEnabled: false, temporalGranularity: 'minute' });
  const ui = node._ui as JsonNode;
  ui.timezoneEnabled = false;
  expect(json(jr.getTemplateFieldReader().readFromObject(node).field)._ui).not.toHaveProperty('timezoneEnabled');
  ui.timezoneEnabled = true;
  expect(() => jr.getTemplateFieldReader().readFromObject(node)).toThrow(/_valueConstraints.*_ui/);
  const text = yw.getFieldWriterForField(field).getAsYamlString(field);
  expect(text).toContain('timezoneEnabled: false');
  expect(text).not.toContain('temporalRules:');
  expect(() => yr.getTemplateFieldReader().readFromString(text + 'inputTimeZone: true\n')).toThrow(/inputTimeZone/);
  expect(() => yr.getTemplateFieldReader().readFromString(text + 'inputTimeZone: false\n')).toThrow(/inputTimeZone/);
});
test('rebind checks padded defaults without changing the old revision', () => {
  const old = definition('xsd:time').withVersion('0.9.0').build();
  const build = (v: string) =>
    B.temporalFieldBuilder()
      .withAtId(fid)
      .withSchemaName('When')
      .withSchemaDescription('Clock')
      .withBoundValueConstraint(old)
      .withTemporalGranularity(TemporalGranularity.SECOND)
      .withDefaultValue(v)
      .build();
  const before = build('14:35:00');
  const next = V.rebindField(before, time);
  expect(next.temporalGranularity).toBe(TemporalGranularity.MINUTE);
  expect(before.temporalGranularity).toBe(TemporalGranularity.SECOND);
  expect(() => V.rebindField(build('14:35:12'), time)).toThrow();
  const text = yw.getFieldWriterForField(next).getAsYamlString(next);
  expect(text).not.toMatch(/granularity:|timezoneEnabled:|inputTimeZone:/);
  const registry = V.registryFrom([time]);
  const resolved = V.resolveField(yr.getTemplateFieldReader().readFromString(text).field, registry);
  expect(json(resolved)._valueConstraints).toMatchObject({ defaultValue: '14:35:00', timezoneEnabled: true });
  const forged = json(next);
  (forged._valueConstraints as JsonNode).timezoneEnabled = false;
  expect(() => V.verifyFieldProjection(jr.getTemplateFieldReader().readFromObject(forged).field, registry)).toThrow(/timezoneEnabled/);
});
test.each([
  ['PT90M', true, true],
  ['P1M', false, true],
  ['PT1.5H', false, false],
  [null, false, true],
] as const)('repeated nested answers %p', (value, isValid, canSave) => {
  const field = duration().withBoundValueConstraint(minutes).build();
  const group = B.templateElementBuilder()
    .withSchemaName('Visit')
    .addChild(field, field.createDeploymentBuilder('times').withRequiredValue(true).withMultiInstance(true).build())
    .build();
  const template = B.templateBuilder()
    .withSchemaName('Study')
    .addChild(group, group.createDeploymentBuilder('groups').withMultiInstance(true).build())
    .build();
  const atom = (v: string | null) => ({ '@type': 'xsd:duration', '@value': v });
  const inst = CedarReaders.json()
    .getFebruary2024()
    .getTemplateInstanceReader()
    .readFromObject({ '@context': {}, groups: [{ '@context': {}, times: [atom('PT0S'), atom(value)] }] }, undefined as never).instance;
  const result = InstanceValidator.validateReport(inst, template);
  expect(result).toMatchObject({ isValid, canSave });
  if (!isValid) expect(result.findings[0].path).toBe('/groups/0/times/1/@value');
});

test('an answer that is not a duration keeps its spelling through YAML and is invalid', () => {
  const field = duration().build();
  const template = B.templateBuilder().withSchemaName('Study').addChild(field, field.createDeploymentBuilder('elapsed').build()).build();
  const text =
    'type: instance\nname: "I"\nisBasedOn: "https://example.org/t"\nchildren:\n  elapsed:\n    value: "1 day"\n    datatype: xsd:duration\n';
  const { instance } = yr.getTemplateInstanceReader().readFromString(text);
  expect(yw.getTemplateInstanceWriter().getAsYamlString(instance)).toContain('value: "1 day"');
  const result = InstanceValidator.validateReport(instance, template);
  expect(result.isValid).toBe(false);
  expect(result.findings.map(({ path }) => path)).toContain('/elapsed/@value');
});

describe.each(['JSON', 'YAML'])('%s clock edits', (format) => {
  // Each revision has an id of its own.
  const revision = (digit: string) => definition('xsd:time').withAtId(id.slice(0, -1) + digit);
  const legacy = revision('3').withVersion('0.9.0').build();
  const local = revision('4').withVersion('1.1.0').withGranularity('minute').withTimezoneEnabled(false).build();
  const registry = () => V.registryFrom([legacy, time, local]);
  const read = (field: TemporalField): TemporalField => {
    if (format === 'JSON') return jr.getTemplateFieldReader().readFromObject(json(field)).field as TemporalField;
    const text = yw.getFieldWriterForField(field).getAsYamlString(field);
    return V.resolveField(yr.getTemplateFieldReader().readFromString(text).field, registry()) as TemporalField;
  };
  const clock = () =>
    B.temporalFieldBuilder()
      .withAtId(fid)
      .withSchemaName('Time')
      .withSchemaDescription('Collection time')
      .withInputTimeFormat(TimeFormat.H12);
  const findings = (field: TemporalField, value: string) =>
    FieldValuePolicy.validateNode(json(field), { '@type': 'xsd:time', '@value': value }).map((f) => f.code);

  test.each([true, false])('inline precision and offset edits preserve profile (current %s)', (current) => {
    const field = read(
      clock()
        .withTemporalType(TemporalType.TIME)
        .withConstraintRules(current)
        .withTemporalGranularity(TemporalGranularity.SECOND)
        .withTimezoneEnabled(true)
        .build(),
    );
    const edited = read(ModelCopies.withChanges(field, { temporalGranularity: TemporalGranularity.MINUTE, timezoneEnabled: false }));
    const wire = json(edited);
    const inConstraints = format === 'YAML' || current;
    expect(wire[inConstraints ? '_valueConstraints' : '_ui']).toMatchObject({ temporalGranularity: 'minute', timezoneEnabled: false });
    expect(wire[inConstraints ? '_ui' : '_valueConstraints']).not.toHaveProperty('timezoneEnabled');
    expect(yw.getFieldWriterForField(edited).getAsYamlString(edited)).toContain('timezoneEnabled: false');
    expect(findings(field, '14:35:12Z')).toEqual([]);
    expect(findings(edited, '14:35:00')).toEqual([]);
    expect(findings(edited, '14:35:12')).toContain('temporalGranularity');
    expect(findings(edited, '14:35:00Z')).toContain('timezone');
  });

  test.each(['14:35:00', '14:35:12', '14:35:00Z'])('rechecks the default %s at each pinned revision', (value) => {
    const original = read(
      clock()
        .withBoundValueConstraint(legacy)
        .withTemporalGranularity(TemporalGranularity.SECOND)
        .withTimezoneEnabled(true)
        .withDefaultValue(value)
        .build(),
    );
    if (value === '14:35:12') {
      expect(() => V.rebindField(original, time)).toThrow();
      return;
    }
    const current = read(V.rebindField(original, time));
    expect(current.valueConstraints.defaultValue).toBe(value);
    expect(current.inputTimeFormat).toBe(TimeFormat.H12);
    expect(findings(current, '14:35:00Z')).toEqual([]);
    if (value.endsWith('Z')) expect(() => V.rebindField(current, local)).toThrow();
    else {
      const disabled = read(V.rebindField(current, local));
      V.verifyFieldProjection(disabled, registry());
      expect(disabled.timezoneEnabled).toBe(false);
      expect(findings(disabled, '14:35:00Z')).toContain('timezone');
      expect(findings(disabled, '14:35:12')).toContain('temporalGranularity');
    }
    expect(original.temporalGranularity).toBe(TemporalGranularity.SECOND);
  });

  test('datatype-only revisions retain local settings on rebind', () => {
    const current = read(clock().withBoundValueConstraint(local).withDefaultValue('14:00').build());
    const previous = read(V.rebindField(current, legacy));
    expect(json(previous)._ui).toMatchObject({ temporalGranularity: 'minute', timezoneEnabled: false });
    expect(() =>
      clock().withBoundValueConstraint(legacy).withTemporalGranularity(TemporalGranularity.MINUTE).withDefaultValue('14:35:00').build(),
    ).toThrow();
  });
});

test('component entry distinguishes blank, zero, whole weeks and fractional seconds', () => {
  expect(DurationPolicy.fromComponents({ days: '', seconds: '' })).toBeNull();
  expect(DurationPolicy.fromComponents({ negative: true, hours: '0' })).toBe('PT0S');
  expect(DurationPolicy.fromComponents({ weeks: '6' })).toBe('P42D');
  expect(DurationPolicy.fromComponents({ days: '1', hours: '2' })).toBe('P1DT2H');
  expect(DurationPolicy.fromComponents({ negative: true, minutes: '1', seconds: '0.250' })).toBe('-PT1M0.25S');
  for (const unit of ['years', 'months', 'weeks', 'days', 'hours', 'minutes']) {
    expect(() => DurationPolicy.fromComponents({ [unit]: '1.5' })).toThrow();
  }
});

test('same-revision rebinding verifies the original Duration snapshot', () => {
  const def = definition().withMinValue('PT0S').build();
  const stored = duration().withBoundValueConstraint(def).build();
  expect(V.rebindField(stored, def)).toBe(stored);
  const wire = json(stored);
  (wire._valueConstraints as JsonNode).minValue = '-P1D';
  const forged = jr.getTemplateFieldReader().readFromObject(wire).field;
  expect(() => V.rebindField(forged, def)).toThrow(/minValue/);
  const changed = definition().withVersion('2.0.0').withMinValue('PT1S').build();
  expect(json(V.rebindField(stored, changed))._valueConstraints).toMatchObject({ minValue: 'PT1S' });
});

test('a rebind without a default still checks precision against the new datatype', () => {
  const field = B.temporalFieldBuilder()
    .withAtId(fid)
    .withSchemaName('Time')
    .withSchemaDescription('Clock')
    .withBoundValueConstraint(time)
    .build();
  const date = definition('xsd:date').withVersion('2.0.0').build();
  expect(() => V.rebindField(field, date)).toThrow(/granularity/);
  const timestamp = definition('xsd:dateTime').withVersion('2.0.0').build();
  expect(json(V.rebindField(field, timestamp))._ui).toMatchObject({ temporalGranularity: 'minute', timezoneEnabled: true });
  expect(json(field)._valueConstraints).toMatchObject({ temporalType: 'xsd:time' });
});

test('Duration rejects date presentation settings', () => {
  expect(
    FieldValuePolicy.validateConfiguration({
      _ui: { inputType: 'duration', dateType: 'single-date' },
      _valueConstraints: { durationType: 'xsd:duration' },
    }),
  ).toMatchObject([{ code: 'templateConstraint', path: '/_ui/dateType' }]);
});
