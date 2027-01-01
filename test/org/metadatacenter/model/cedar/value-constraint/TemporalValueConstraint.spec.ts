import {
  BiboStatus,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  InstanceInflater,
  JsonNode,
  NumberType,
  RoundTrip,
  SchemaVersion,
  TemporalField,
  TemporalGranularity,
  TemporalType,
  TemplateField,
  TemplateValueValidator,
  TimeFormat,
  ValueConstraint,
  ValueConstraintDatatype,
  ValueConstraintReference,
  ValueConstraintResolutionError,
  ValueConstraintResolver,
  ValueConstraintUpdateError,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';
import { SchemaArtifactValidator } from '../../../../../../src/schema';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';

const DATE_VC_ID = 'https://repo.metadatacenter.org/value-constraints/50000000-0000-4000-8000-000000000001';
const TIME_VC_ID = 'https://repo.metadatacenter.org/value-constraints/50000000-0000-4000-8000-000000000002';
const DATETIME_VC_ID = 'https://repo.metadatacenter.org/value-constraints/50000000-0000-4000-8000-000000000003';
const TEXT_VC_ID = 'https://repo.metadatacenter.org/value-constraints/50000000-0000-4000-8000-000000000004';
const FIELD_ID = 'https://repo.metadatacenter.org/template-fields/60000000-0000-4000-8000-000000000001';

const jsonWriters = CedarWriters.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();
const jsonReaders = CedarReaders.json().getStrict();
const yamlReaders = CedarReaders.yaml().getStrict();
const compactYamlReaders = CedarReaders.yaml().getStrictForCompact();

function asObject(value: unknown, label: string): JsonNode {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Expected ${label} to be a JSON object.`);
  }
  return value as JsonNode;
}

function temporalDefinition(
  id: string,
  datatype: ValueConstraintDatatype,
  status: BiboStatus = BiboStatus.PUBLISHED,
  version: string = '1.0.0',
): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(id)
    .withSchemaName(`Definition for ${datatype.getValue()}`)
    .withSchemaDescription('A temporal datatype shared by several questions.')
    .withStatus(status)
    .withVersion(version)
    .withDatatype(datatype)
    .build();
}

const dateDef = temporalDefinition(DATE_VC_ID, ValueConstraintDatatype.DATE);
const timeDef = temporalDefinition(TIME_VC_ID, ValueConstraintDatatype.TIME);
const dateTimeDef = temporalDefinition(DATETIME_VC_ID, ValueConstraintDatatype.DATETIME);
const textDef = CedarBuilders.valueConstraintBuilder()
  .withAtId(TEXT_VC_ID)
  .withSchemaName('Specimen identifier')
  .withSchemaDescription('Study specimen codes.')
  .withStatus(BiboStatus.PUBLISHED)
  .withVersion('1.0.0')
  .withDatatype(ValueConstraintDatatype.STRING)
  .withMinLength(6)
  .build();
let registry: ReturnType<typeof ValueConstraintResolver.registryFrom>;
beforeEach(() => {
  registry = ValueConstraintResolver.registryFrom([dateDef, timeDef, dateTimeDef, textDef]);
});

/** One bound use per datatype, each with its own presentation and default. */
interface TemporalCase {
  readonly label: string;
  readonly definition: ValueConstraint;
  readonly datatype: string;
  /** Field-local YAML lines: granularity, presentation and default. */
  readonly local: ReadonlyArray<string>;
  readonly ui: JsonNode;
  readonly defaultValue: string;
}

const CASES: ReadonlyArray<TemporalCase> = [
  {
    label: 'xsd:date',
    definition: dateDef,
    datatype: 'xsd:date',
    local: ['granularity: day', 'default: "2026-07-01"'],
    ui: { temporalGranularity: 'day' },
    defaultValue: '2026-07-01',
  },
  {
    label: 'xsd:time',
    definition: timeDef,
    datatype: 'xsd:time',
    local: ['granularity: minute', 'inputTimeFormat: 12h', 'timezoneEnabled: true', 'default: "14:30"'],
    ui: { temporalGranularity: 'minute', inputTimeFormat: '12h', timezoneEnabled: true },
    defaultValue: '14:30',
  },
  {
    label: 'xsd:dateTime',
    definition: dateTimeDef,
    datatype: 'xsd:dateTime',
    local: ['granularity: second', 'inputTimeFormat: 24h', 'timezoneEnabled: false', 'default: "2026-07-01T14:30:00"'],
    ui: { temporalGranularity: 'second', inputTimeFormat: '24h', timezoneEnabled: false },
    defaultValue: '2026-07-01T14:30:00',
  },
];

function boundYaml(
  ref: ValueConstraintReference | { id: string; version: string },
  local: ReadonlyArray<string>,
  extra: string[] = [],
): string {
  const pair = ref instanceof ValueConstraintReference ? { id: ref.id.getValue(), version: ref.version.getValue() } : ref;
  return [
    'type: temporal-field',
    'name: Date of collection',
    'description: When the specimen was collected.',
    'constraint:',
    `  id: ${pair.id}`,
    `  version: ${pair.version}`,
    `id: ${FIELD_ID}`,
    'status: draft',
    'version: 0.0.1',
    'modelVersion: 1.7.0',
    ...local,
    ...extra,
  ].join('\n');
}

function inlineYaml(datatype: string, local: ReadonlyArray<string>): string {
  return [
    'type: temporal-field',
    'name: Date of collection',
    'description: When the specimen was collected.',
    `id: ${FIELD_ID}`,
    'status: draft',
    'version: 0.0.1',
    'modelVersion: 1.6.0',
    `datatype: ${datatype}`,
    ...local,
  ].join('\n');
}

function readYamlField(yaml: string): TemplateField {
  return yamlReaders.getTemplateFieldReader().readFromString(yaml).field;
}

function fieldJson(field: TemplateField): JsonNode {
  return jsonWriters.getFieldWriterForField(field).getAsJsonNode(field);
}

function resolutionError(fn: () => unknown): ValueConstraintResolutionError {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(ValueConstraintResolutionError);
    return error as ValueConstraintResolutionError;
  }
  throw new Error('Expected a ValueConstraintResolutionError.');
}

describe('Temporal value constraints', () => {
  describe('the temporal datatype family', () => {
    it.each([
      ['xsd:date', ValueConstraintDatatype.DATE, TemporalType.DATE],
      ['xsd:time', ValueConstraintDatatype.TIME, TemporalType.TIME],
      ['xsd:dateTime', ValueConstraintDatatype.DATETIME, TemporalType.DATETIME],
    ])('recognizes %p as a temporal datatype', (raw, expected, temporalType) => {
      const datatype = ValueConstraintDatatype.forValue(raw);
      expect(datatype).toBe(expected);
      expect(datatype.family).toBe('temporal');
      expect(datatype.isTemporal()).toBe(true);
      expect(datatype.isText() || datatype.isNumeric() || datatype.isIri()).toBe(false);
      expect(datatype.toTemporalType()).toBe(temporalType);
      expect(datatype.toNumberType()).toBeNull();
      expect(ValueConstraintDatatype.fromTemporalType(temporalType)).toBe(expected);
    });

    it('gives no other datatype a temporal type', () => {
      for (const datatype of ValueConstraintDatatype.values().filter((dt) => !dt.isTemporal())) {
        expect(datatype.toTemporalType()).toBeNull();
      }
      expect(() => ValueConstraintDatatype.fromTemporalType(TemporalType.NULL)).toThrow(/Unsupported temporal datatype/);
    });

    it.each([['XSD:DATE'], ['xsd:Date'], ['xsd:TIME'], ['xsd:datetime'], ['XSD:DATETIME'], ['xsd:date '], ['date']])(
      'refuses %p, which is not the exact spelling of a temporal datatype',
      (raw) => {
        expect(() => ValueConstraintDatatype.forValue(raw)).toThrow(`Unsupported value constraint datatype "${raw}" at "datatype".`);
      },
    );

    it.each([['XSD:STRING'], ['Xsd:Decimal'], ['IRI']])('refuses %p, matching Java exact-case datatypes', (raw) => {
      expect(() => ValueConstraintDatatype.forValue(raw)).toThrow(`Unsupported value constraint datatype "${raw}" at "datatype".`);
    });
  });

  describe('standalone definitions', () => {
    it.each(CASES.map((c) => [c.label, c] as const))(
      'round-trips a %s definition through JSON, full, compact and minimal YAML',
      (_label, c) => {
        const def = c.definition;
        expect(def.rules.datatype.getValue()).toBe(c.datatype);
        expect(TemplateValueValidator.validate(def).canSave).toBe(true);

        const jsonWriter = jsonWriters.getValueConstraintWriter();
        const json = jsonWriter.getAsJsonNode(def);
        expect(json._valueConstraints).toEqual({ datatype: c.datatype });
        expect(SchemaArtifactValidator.structure(json, 'value-constraint').findings).toEqual([]);
        expect(json['schema:schemaVersion']).toBe('1.7.0');
        const jsonResult = jsonReaders.getValueConstraintReader().readFromString(jsonWriter.getAsJsonString(def));
        expect(jsonResult.valueConstraint.equals(def)).toBe(true);
        expect(RoundTrip.compare(jsonResult, jsonWriter).getBlueprintComparisonErrorCount()).toBe(0);

        const yamlWriter = yamlWriters.getValueConstraintWriter();
        const fullYaml = yamlWriter.getAsYamlString(def, false);
        const parsedFull = YamlSourcePolicy.parse(fullYaml);
        expect(parsedFull.datatype).toBe(c.datatype);
        for (const key of ['granularity', 'default', 'inputTimeFormat', 'timezoneEnabled', 'inputTimeZone', 'minLength', 'values']) {
          expect(Object.hasOwn(parsedFull, key)).toBe(false);
        }
        expect(yamlReaders.getValueConstraintReader().readFromString(fullYaml).valueConstraint.equals(def)).toBe(true);

        const compactYaml = yamlWriter.getAsYamlString(def, true);
        expect(compactYamlReaders.getValueConstraintReader().readFromString(compactYaml).valueConstraint.rules.equals(def.rules)).toBe(
          true,
        );

        const minimalYaml = yamlWriter.getAsMinimalYamlString(def);
        expect(YamlSourcePolicy.parse(minimalYaml).datatype).toBe(c.datatype);
        expect(compactYamlReaders.getValueConstraintReader().readFromString(minimalYaml).valueConstraint.rules.equals(def.rules)).toBe(
          true,
        );
      },
    );

    it('builds a definition from a temporal type or its exact spelling', () => {
      const base = () => CedarBuilders.valueConstraintBuilder().withSchemaName('When');
      expect(base().withDatatype(TemporalType.TIME).build().rules.datatype).toBe(ValueConstraintDatatype.TIME);
      expect(base().withDatatype('xsd:dateTime').build().rules.datatype).toBe(ValueConstraintDatatype.DATETIME);
      expect(() => base().withDatatype('xsd:DateTime')).toThrow(/Unsupported value constraint datatype/);
      expect(() => base().withDatatype(TemporalType.NULL)).toThrow(/Unsupported temporal datatype/);
    });

    it.each<[string, (builder: ReturnType<typeof CedarBuilders.valueConstraintBuilder>) => void, RegExp]>([
      ['a length', (b) => b.withMinLength(1), /Text or numeric rule keys are not permitted on a temporal value constraint/],
      ['a pattern', (b) => b.withRegex('^2026'), /Text or numeric rule keys/],
      ['a bound', (b) => b.withMinValue(0), /Text or numeric rule keys/],
      ['a unit', (b) => b.withUnit('d'), /Text or numeric rule keys/],
      ['a precision', (b) => b.withDecimalPlaces(0), /Text or numeric rule keys/],
    ])('refuses to build a temporal definition with %s', (_label, mutate, message) => {
      const builder = CedarBuilders.valueConstraintBuilder().withSchemaName('When').withDatatype(ValueConstraintDatatype.DATE);
      mutate(builder);
      expect(() => builder.build()).toThrow(message);
    });

    it.each([
      ['minLength', 1],
      ['regex', '^2026'],
      ['unit', 'd'],
      ['minValue', 0],
      ['decimalPlaces', 0],
      ['values', []],
      ['temporalType', 'xsd:date'],
      ['temporalGranularity', 'day'],
      ['granularity', 'hour'],
      ['inputTimeFormat', '24h'],
      ['timezoneEnabled', true],
      ['defaultValue', '2026-07-01'],
      ['requiredValue', false],
    ])('refuses a JSON temporal definition that adds %p to its rules', (key, value) => {
      const json = structuredClone(jsonWriters.getValueConstraintWriter().getAsJsonNode(dateDef));
      asObject(json._valueConstraints, '_valueConstraints')[key] = value as never;
      expect(() => jsonReaders.getValueConstraintReader().readFromObject(json)).toThrow(
        key === 'granularity' || key === 'timezoneEnabled'
          ? /granularity/
          : `Unexpected key "${key}" in value constraint rules at /_valueConstraints/${key}.`,
      );
    });

    it.each(['XSD:DATE', 'xsd:datetime', 'xsd:Time'])('refuses a JSON definition whose datatype is spelled %p', (raw) => {
      const json = structuredClone(jsonWriters.getValueConstraintWriter().getAsJsonNode(dateDef));
      asObject(json._valueConstraints, '_valueConstraints').datatype = raw;
      expect(() => jsonReaders.getValueConstraintReader().readFromObject(json)).toThrow(
        `Unsupported value constraint datatype "${raw}" at "/_valueConstraints/datatype".`,
      );
    });

    it.each([
      ['granularity: hour'],
      ['default: "2026-07-01"'],
      ['inputTimeFormat: 24h'],
      ['timezoneEnabled: true'],
      ['inputTimeZone: true'],
      ['minLength: 1'],
      ['unit: d'],
      ['values: []'],
    ])('refuses a YAML temporal definition that adds %p', (line) => {
      const yaml = yamlWriters.getValueConstraintWriter().getAsYamlString(dateDef) + line + '\n';
      expect(() => yamlReaders.getValueConstraintReader().readFromString(yaml)).toThrow();
    });

    it('refuses a YAML definition whose temporal datatype is not spelled exactly', () => {
      const yaml = yamlWriters
        .getValueConstraintWriter()
        .getAsYamlString(dateTimeDef)
        .replace('datatype: xsd:dateTime', 'datatype: xsd:DATETIME');
      expect(yaml).toContain('datatype: xsd:DATETIME');
      expect(() => yamlReaders.getValueConstraintReader().readFromString(yaml)).toThrow(
        /Unsupported value constraint datatype "xsd:DATETIME"/,
      );
    });
  });

  describe('bound temporal fields', () => {
    it.each(CASES.map((c) => [c.label, c] as const))(
      'projects a %s binding and keeps the presentation, default and flags local',
      (_label, c) => {
        const unresolved = readYamlField(boundYaml(c.definition.toReference(), c.local));
        expect(unresolved.hasValueConstraintRef()).toBe(true);
        expect(unresolved.isUnresolvedValueConstraint()).toBe(true);
        expect(unresolved.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
        expect(() => fieldJson(unresolved)).toThrow(/unresolved/i);
        expect(TemplateValueValidator.validate(unresolved).canSave).toBe(false);

        // The unresolved field writes back the reference without an inline datatype.
        const unresolvedYaml = YamlSourcePolicy.parse(yamlWriters.getFieldWriterForField(unresolved).getAsYamlString(unresolved));
        expect(unresolvedYaml.constraint).toEqual({ id: c.definition.at_id.getValue(), version: '1.0.0' });
        expect(Object.hasOwn(unresolvedYaml, 'datatype')).toBe(false);

        const resolved = ValueConstraintResolver.resolveField(unresolved, registry) as TemporalField;
        expect(resolved.isUnresolvedValueConstraint()).toBe(false);
        expect(resolved.valueConstraints.temporalType).toBe(c.definition.rules.datatype.toTemporalType());
        expect(resolved.valueConstraints.defaultValue).toBe(c.defaultValue);
        expect(resolved.schema_name).toBe('Date of collection');
        expect(TemplateValueValidator.validate(resolved).canSave).toBe(true);

        // Effective JSON: an ordinary temporalType projection beside the exact reference.
        const json = fieldJson(resolved);
        expect(json['schema:schemaVersion']).toBe('1.7.0');
        expect(json._valueConstraintRef).toEqual({ id: c.definition.at_id.getValue(), version: '1.0.0' });
        expect(json._valueConstraints).toEqual({ requiredValue: false, temporalType: c.datatype, defaultValue: c.defaultValue });
        expect(json._ui).toMatchObject({ inputType: 'temporal', ...c.ui });

        // JSON re-read verifies against the definition and writes identical JSON.
        const reRead = jsonReaders.getTemplateFieldReader().readFromObject(structuredClone(json)).field;
        expect(reRead.isUnresolvedValueConstraint()).toBe(false);
        expect(() => ValueConstraintResolver.verifyFieldProjection(reRead, registry)).not.toThrow();
        expect(fieldJson(reRead)).toEqual(json);

        // Full YAML states the reference and the local settings, never the datatype.
        const fullYaml = yamlWriters.getFieldWriterForField(reRead).getAsYamlString(reRead);
        const parsedFull = YamlSourcePolicy.parse(fullYaml);
        expect(parsedFull.constraint).toEqual({ id: c.definition.at_id.getValue(), version: '1.0.0' });
        expect(parsedFull.modelVersion).toBe('1.7.0');
        expect(Object.hasOwn(parsedFull, 'datatype')).toBe(false);
        expect(parsedFull.granularity).toBe(c.ui.temporalGranularity);
        expect(parsedFull.default).toBe(c.defaultValue);
        if (c.ui.inputTimeFormat !== undefined) expect(parsedFull.inputTimeFormat).toBe(c.ui.inputTimeFormat);
        if (c.ui.timezoneEnabled !== undefined) expect(parsedFull.timezoneEnabled).toBe(c.ui.timezoneEnabled);

        // Full YAML -> resolve reproduces the effective JSON.
        const fromFull = ValueConstraintResolver.resolveField(readYamlField(fullYaml), registry);
        expect(fieldJson(fromFull)).toEqual(json);

        // Compact YAML keeps the nested version after the root lifecycle metadata is removed.
        const compactYaml = yamlWriters.getFieldWriterForField(reRead).getAsYamlString(reRead, true);
        const parsedCompact = YamlSourcePolicy.parse(compactYaml);
        expect(parsedCompact.constraint).toEqual({ id: c.definition.at_id.getValue(), version: '1.0.0' });
        expect(Object.hasOwn(parsedCompact, 'modelVersion')).toBe(false);
        expect(Object.hasOwn(parsedCompact, 'datatype')).toBe(false);
        const fromCompact = compactYamlReaders.getTemplateFieldReader().readFromString(compactYaml).field;
        const resolvedCompact = ValueConstraintResolver.resolveField(fromCompact, registry) as TemporalField;
        expect(resolvedCompact.valueConstraints.temporalType).toBe(resolved.valueConstraints.temporalType);
        expect(resolvedCompact.temporalGranularity).toBe(resolved.temporalGranularity);
        expect(resolvedCompact.valueConstraints.defaultValue).toBe(c.defaultValue);
      },
    );

    it.each(CASES.map((c) => [c.label, c] as const))(
      'projects a %s binding to the same rules and presentation as the equivalent inline field',
      (_label, c) => {
        const inline = readYamlField(inlineYaml(c.datatype, c.local));
        expect(inline.hasValueConstraintRef()).toBe(false);
        const inlineJson = fieldJson(inline);
        expect(inlineJson['schema:schemaVersion']).toBe('1.6.0');
        expect(Object.hasOwn(inlineJson, '_valueConstraintRef')).toBe(false);

        const bound = ValueConstraintResolver.resolveField(readYamlField(boundYaml(c.definition.toReference(), c.local)), registry);
        const boundJson = fieldJson(bound);
        const inlineField = inline as TemporalField;
        const boundField = bound as TemporalField;
        expect(boundField.valueConstraints.temporalType).toBe(inlineField.valueConstraints.temporalType);
        expect(boundField.valueConstraints.defaultValue).toBe(inlineField.valueConstraints.defaultValue);
        expect(boundField.temporalGranularity).toBe(inlineField.temporalGranularity);
        expect(boundField.timezoneEnabled).toBe(inlineField.timezoneEnabled);
        expect(boundField.inputTimeFormat).toBe(inlineField.inputTimeFormat);
        expect(boundJson.properties).toEqual(inlineJson.properties);
      },
    );

    it('binds two differently presented fields to one definition without sharing their settings', () => {
      const daily = ValueConstraintResolver.resolveField(
        readYamlField(boundYaml(dateTimeDef.toReference(), ['granularity: day', 'default: "2026-07-01"'])),
        registry,
      ) as TemporalField;
      const precise = ValueConstraintResolver.resolveField(
        readYamlField(
          boundYaml(dateTimeDef.toReference(), ['granularity: fractional-second', 'inputTimeFormat: 12h', 'timezoneEnabled: true']),
        ),
        registry,
      ) as TemporalField;
      expect(daily.valueConstraints.temporalType).toBe(TemporalType.DATETIME);
      expect(precise.valueConstraints.temporalType).toBe(TemporalType.DATETIME);
      expect(daily.temporalGranularity).toBe(TemporalGranularity.DAY);
      expect(precise.temporalGranularity).toBe(TemporalGranularity.DECIMAL_SECOND);
      expect(daily.valueConstraints.defaultValue).toBe('2026-07-01');
      expect(precise.valueConstraints.defaultValue).toBeNull();
      expect(precise.inputTimeFormat).toBe(TimeFormat.H12);
      expect(precise.timezoneEnabled).toBe(true);
      expect(daily.inputTimeFormat).toBe(TimeFormat.NULL);
    });

    it('builds a bound temporal field from a published definition or a bare reference', () => {
      const built = CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Time of dosing')
        .withSchemaDescription('Clock time of the dose.')
        .withTemporalGranularity(TemporalGranularity.MINUTE)
        .withInputTimeFormat(TimeFormat.H24)
        .withDefaultValue('08:15')
        .withBoundValueConstraint(timeDef)
        .build();
      expect(built.isUnresolvedValueConstraint()).toBe(false);
      expect(built.valueConstraints.temporalType).toBe(TemporalType.TIME);
      expect(built.schema_schemaVersion).toBe(SchemaVersion.EXTENDED);
      expect(() => ValueConstraintResolver.verifyFieldProjection(built, registry)).not.toThrow();

      const referenced = CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Time of dosing')
        .withTemporalGranularity(TemporalGranularity.MINUTE)
        .withValueConstraintRef(timeDef.toReference())
        .build();
      expect(referenced.isUnresolvedValueConstraint()).toBe(true);
      const resolved = ValueConstraintResolver.resolveField(referenced, registry) as TemporalField;
      expect(resolved.valueConstraints.temporalType).toBe(TemporalType.TIME);
    });
  });

  describe('binding refusals', () => {
    it('refuses an inline datatype beside a reference in YAML, even an identical one', () => {
      for (const c of CASES) {
        const yaml = boundYaml(c.definition.toReference(), c.local, [`datatype: ${c.datatype}`]);
        expect(() => readYamlField(yaml)).toThrow(/Cannot combine inline rule "datatype" with "constraint"/);
      }
    });

    it('refuses an inline datatype beside a reference in the builder', () => {
      expect(() =>
        CedarBuilders.temporalFieldBuilder()
          .withSchemaName('When')
          .withTemporalGranularity(TemporalGranularity.DAY)
          .withTemporalType(TemporalType.DATE)
          .withBoundValueConstraint(dateDef)
          .build(),
      ).toThrow(/Cannot combine an inline temporal datatype with a value constraint reference/);
    });

    it('refuses an incompatible family in either direction', () => {
      const temporalBoundToText = readYamlField(boundYaml(textDef.toReference(), ['granularity: day']));
      expect(resolutionError(() => ValueConstraintResolver.resolveField(temporalBoundToText, registry)).reason).toBe(
        'INCOMPATIBLE_DATATYPE',
      );

      for (const type of ['text-field', 'numeric-field', 'controlled-term-field']) {
        const yaml = `type: ${type}\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${DATE_VC_ID}\n  version: 1.0.0\n`;
        const field = readYamlField(yaml);
        expect(resolutionError(() => ValueConstraintResolver.resolveField(field, registry)).reason).toBe('INCOMPATIBLE_DATATYPE');
      }

      expect(() => CedarBuilders.temporalFieldBuilder().withBoundValueConstraint(textDef)).toThrow(/Cannot bind a xsd:string/);
      expect(() => CedarBuilders.textFieldBuilder().withBoundValueConstraint(dateDef)).toThrow(/Cannot bind a xsd:date/);
      expect(() => CedarBuilders.numericFieldBuilder().withBoundValueConstraint(timeDef)).toThrow(/Cannot bind a xsd:time/);
    });

    it('still refuses a binding on a field family that has no mapping', () => {
      const yaml = `type: email-field\nname: X\nmodelVersion: 1.7.0\nconstraint:\n  id: ${DATE_VC_ID}\n  version: 1.0.0\n`;
      expect(() => readYamlField(yaml)).toThrow(/does not support "constraint"/);
    });

    it('refuses a draft and a different version, and names the version first when a draft has another', () => {
      const draft = temporalDefinition(DATE_VC_ID, ValueConstraintDatatype.DATE, BiboStatus.DRAFT, '0.0.1');
      const withDraft = ValueConstraintResolver.registryFrom([dateDef, draft]);
      const draftField = readYamlField(boundYaml({ id: DATE_VC_ID, version: '0.0.1' }, ['granularity: day']));
      expect(resolutionError(() => ValueConstraintResolver.resolveField(draftField, withDraft)).reason).toBe('NOT_PUBLISHED');

      const otherVersion = readYamlField(boundYaml({ id: DATE_VC_ID, version: '1.0.1' }, ['granularity: day']));
      expect(resolutionError(() => ValueConstraintResolver.resolveField(otherVersion, registry)).reason).toBe('VERSION_MISMATCH');
      const onlyDraft = ValueConstraintResolver.registryFrom([draft]);
      for (const refused of [
        () => ValueConstraintResolver.resolveField(otherVersion, onlyDraft),
        () => ValueConstraintResolver.projectToField(otherVersion, draft),
      ]) {
        const error = resolutionError(refused);
        expect([error.reason, error.path]).toEqual(['VERSION_MISMATCH', '/_valueConstraintRef/version']);
      }
      const unknown = readYamlField(boundYaml({ id: DATE_VC_ID, version: '1.0.0' }, ['granularity: day']));
      expect(resolutionError(() => ValueConstraintResolver.resolveField(unknown, ValueConstraintResolver.registryFrom([]))).reason).toBe(
        'UNKNOWN_REFERENCE',
      );
    });

    it.each<[string, ValueConstraint, string[]]>([
      ['a time default for a date', dateDef, ['granularity: day', 'default: "14:30"']],
      ['a date default for a time', timeDef, ['granularity: minute', 'default: "2026-07-01"']],
      ['a granularity the datatype cannot have', timeDef, ['granularity: day', 'default: "14:30"']],
      ['an offset without an enabled time zone', dateTimeDef, ['granularity: second', 'default: "2026-07-01T14:30:00Z"']],
    ])('refuses %s once the datatype is projected', (_label, def, local) => {
      const field = readYamlField(boundYaml(def.toReference(), local));
      const error = resolutionError(() => ValueConstraintResolver.resolveField(field, registry));
      expect(error.reason).toBe('INVALID_DEFAULT');
      expect(error.path).toBe('/_valueConstraints/defaultValue');
    });

    it('refuses a JSON binding whose projected datatype is not spelled exactly or is missing', () => {
      const bound = ValueConstraintResolver.resolveField(readYamlField(boundYaml(dateDef.toReference(), ['granularity: day'])), registry);
      const json = fieldJson(bound);

      const misspelled = structuredClone(json);
      asObject(misspelled._valueConstraints, '_valueConstraints').temporalType = 'XSD:DATE';
      expect(() => jsonReaders.getTemplateFieldReader().readFromObject(misspelled)).toThrow(
        /A bound temporal field must state its projected temporalType exactly, got "XSD:DATE" at \/_valueConstraints\/temporalType/,
      );

      const missing = structuredClone(json);
      delete asObject(missing._valueConstraints, '_valueConstraints').temporalType;
      expect(() => jsonReaders.getTemplateFieldReader().readFromObject(missing)).toThrow(/got none/);

      const oldVersion = structuredClone(json);
      oldVersion['schema:schemaVersion'] = '1.6.0';
      expect(() => jsonReaders.getTemplateFieldReader().readFromObject(oldVersion)).toThrow(/1\.7\.0/);
    });

    it('refuses a JSON snapshot whose projected datatype differs from the definition', () => {
      const bound = ValueConstraintResolver.resolveField(
        readYamlField(boundYaml(dateDef.toReference(), ['granularity: day', 'default: "2026-07-01"'])),
        registry,
      );
      const json = fieldJson(bound);
      asObject(json._valueConstraints, '_valueConstraints').temporalType = 'xsd:dateTime';
      const tampered = jsonReaders.getTemplateFieldReader().readFromObject(json).field;
      let caught: unknown;
      try {
        ValueConstraintResolver.verifyFieldProjection(tampered, registry);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(ValueConstraintVerificationError);
      expect((caught as ValueConstraintVerificationError).path).toBe('/_valueConstraints/temporalType');
    });

    it('refuses silent detachment and allows a local presentation edit', () => {
      const bound = ValueConstraintResolver.resolveField(readYamlField(boundYaml(dateDef.toReference(), ['granularity: day'])), registry);
      const json = fieldJson(bound);

      const regranulated = structuredClone(json);
      asObject(regranulated._ui, '_ui').temporalGranularity = 'month';
      const edited = jsonReaders.getTemplateFieldReader().readFromObject(regranulated).field;
      expect((edited as TemporalField).temporalGranularity).toBe(TemporalGranularity.MONTH);
      expect(() => ValueConstraintResolver.assertBindingsPreserved(bound, edited)).not.toThrow();
      expect(() => ValueConstraintResolver.verifyFieldProjection(edited, registry)).not.toThrow();

      const stripped = structuredClone(json);
      delete stripped._valueConstraintRef;
      stripped['schema:schemaVersion'] = '1.6.0';
      const detached = jsonReaders.getTemplateFieldReader().readFromObject(stripped).field;
      expect(() => ValueConstraintResolver.assertBindingsPreserved(bound, detached)).toThrow(ValueConstraintUpdateError);
    });
  });

  describe('ordinary inline temporal fields', () => {
    it.each(CASES.map((c) => [c.label, c] as const))('keeps an inline %s field at 1.6.0 with its datatype written inline', (_label, c) => {
      const inline = readYamlField(inlineYaml(c.datatype, c.local));
      const yaml = YamlSourcePolicy.parse(yamlWriters.getFieldWriterForField(inline).getAsYamlString(inline));
      expect(yaml.modelVersion).toBe('1.6.0');
      expect(yaml.datatype).toBe(c.datatype);
      expect(Object.hasOwn(yaml, 'constraint')).toBe(false);
      expect(TemplateValueValidator.validate(inline).canSave).toBe(true);
    });

    it('reads an inline datatype spelled as its name, and no other case', () => {
      const inline = readYamlField(inlineYaml('xsd:date', ['granularity: day'])) as TemporalField;
      expect(inline.valueConstraints.temporalType).toBe(TemporalType.DATE);
      expect(() => readYamlField(inlineYaml('XSD:DATE', ['granularity: day']))).toThrow('it is written "xsd:date"');
    });

    it('still refuses an inline default that does not fit the inline datatype', () => {
      expect(() => readYamlField(inlineYaml('xsd:date', ['granularity: day', 'default: "14:30"']))).toThrow(/Temporal default "14:30"/);
    });

    it('still builds an inline field with the default datatype and no reference', () => {
      const field = CedarBuilders.temporalFieldBuilder()
        .withSchemaName('When')
        .withTemporalGranularity(TemporalGranularity.SECOND)
        .withTemporalType(TemporalType.DATETIME)
        .build();
      expect(field.hasValueConstraintRef()).toBe(false);
      expect(fieldJson(field)['schema:schemaVersion']).toBe('1.6.0');
    });
  });

  describe('nested schemas', () => {
    it('raises enclosing schemas to 1.7.0, keeps an inline temporal sibling at 1.6.0 and round-trips', () => {
      const boundCollection = CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Collection date')
        .withDescription('Collection date field schema generated by the CEDAR Artifact Library')
        .withSchemaDescription('Date on the tube.')
        .withTemporalGranularity(TemporalGranularity.DAY)
        .withValueConstraintRef(dateDef.toReference())
        .build();
      const boundReceipt = CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Receipt time')
        .withDescription('Receipt time field schema generated by the CEDAR Artifact Library')
        .withSchemaDescription('Arrival at the laboratory.')
        .withTemporalGranularity(TemporalGranularity.MINUTE)
        .withTimezoneEnabled(true)
        .withValueConstraintRef(dateTimeDef.toReference())
        .build();
      const inlineSibling = CedarBuilders.temporalFieldBuilder()
        .withSchemaName('Shipment date')
        .withDescription('Shipment date field schema generated by the CEDAR Artifact Library')
        .withSchemaDescription('Inline temporal field.')
        .withConstraintRules()
        .withTemporalGranularity(TemporalGranularity.DAY)
        .withTemporalType(TemporalType.DATE)
        .build();

      const element = CedarBuilders.templateElementBuilder()
        .withSchemaName('Specimen dates')
        .withSchemaDescription('Repeated group')
        .addChild(
          boundCollection,
          boundCollection
            .createDeploymentBuilder('collected')
            .withIri('https://example.org/properties/collected')
            .withMultiInstance(true)
            .withMinItems(1)
            .build(),
        )
        .addChild(inlineSibling, inlineSibling.createDeploymentBuilder('shipped').withIri('https://example.org/properties/shipped').build())
        .build();
      const template = CedarBuilders.templateBuilder()
        .withSchemaName('Specimen timeline')
        .withSchemaDescription('Bound and inline temporal fields.')
        .addChild(element, element.createDeploymentBuilder('dates').withIri('https://example.org/properties/dates').build())
        .addChild(boundReceipt, boundReceipt.createDeploymentBuilder('received').withIri('https://example.org/properties/received').build())
        .build();

      expect(ValueConstraintResolver.collectReferences(template)).toHaveLength(2);
      const empty = CedarBuilders.templateInstanceBuilder().build();
      expect(() => InstanceInflater.inflated(empty, template)).toThrow(/Resolve the field value constraint/);
      const resolved = ValueConstraintResolver.resolveTemplate(template, registry);
      expect(() => InstanceInflater.inflated(empty, resolved)).not.toThrow();
      const json = jsonWriters.getTemplateWriter().getAsJsonNode(resolved);
      const props = asObject(json.properties, 'properties');
      const dates = asObject(props.dates, 'dates');
      const dateProps = asObject(dates.properties, 'dates.properties');
      const collected = asObject(asObject(dateProps.collected, 'collected').items, 'collected.items');
      const shipped = asObject(dateProps.shipped, 'shipped');
      const received = asObject(props.received, 'received');

      expect(json['schema:schemaVersion']).toBe('1.7.0');
      expect(dates['schema:schemaVersion']).toBe('1.7.0');
      expect(collected['schema:schemaVersion']).toBe('1.7.0');
      expect(asObject(collected._valueConstraints, 'collected._valueConstraints').temporalType).toBe('xsd:date');
      expect(received['schema:schemaVersion']).toBe('1.7.0');
      expect(asObject(received._valueConstraints, 'received._valueConstraints').temporalType).toBe('xsd:dateTime');
      expect(asObject(received._ui, 'received._ui').timezoneEnabled).toBe(true);
      expect(shipped['schema:schemaVersion']).toBe('1.6.0');
      expect(Object.hasOwn(shipped, '_valueConstraintRef')).toBe(false);

      const reReadJson = jsonReaders.getTemplateReader().readFromObject(structuredClone(json)).template;
      ValueConstraintResolver.verifyArtifactProjections(reReadJson, registry);
      expect(TemplateValueValidator.validate(reReadJson).canSave).toBe(true);

      const yaml = yamlWriters.getTemplateWriter().getAsYamlString(reReadJson);
      const fromYaml = ValueConstraintResolver.resolveTemplate(yamlReaders.getTemplateReader().readFromString(yaml).template, registry);
      ValueConstraintResolver.verifyArtifactProjections(fromYaml, registry);
      const again = jsonWriters.getTemplateWriter().getAsJsonNode(fromYaml);
      const againProps = asObject(again.properties, 'properties');
      const againDates = asObject(asObject(againProps.dates, 'dates').properties, 'dates.properties');
      expect(again['schema:schemaVersion']).toBe('1.7.0');
      expect(asObject(againDates.collected, 'collected').items).toEqual(collected);
      expect(againDates.shipped).toEqual(shipped);
      expect(againProps.received).toEqual(received);
    });
  });

  describe('handwritten server rules for bound temporal JSON', () => {
    const serverFindings = (json: JsonNode) =>
      SchemaArtifactValidator.structure(json, 'field').findings.filter((finding) => finding.code === 'valueShape');

    it('accepts an exact projection and refuses an inexact or extra rule', () => {
      for (const c of CASES) {
        const bound = ValueConstraintResolver.resolveField(readYamlField(boundYaml(c.definition.toReference(), c.local)), registry);
        const json = fieldJson(bound);
        expect(SchemaArtifactValidator.structure(json, 'field').findings).toEqual([]);

        const misspelled = structuredClone(json);
        asObject(misspelled._valueConstraints, '_valueConstraints').temporalType = c.datatype.toUpperCase();
        expect(serverFindings(misspelled).map((f) => f.path)).toContain('/_valueConstraints/temporalType');

        const extra = structuredClone(json);
        asObject(extra._valueConstraints, '_valueConstraints').minLength = 1;
        expect(serverFindings(extra).map((f) => f.path)).toContain('/_valueConstraints/minLength');
      }
    });

    it('still refuses a binding on a field family without a mapping', () => {
      const bound = ValueConstraintResolver.resolveField(readYamlField(boundYaml(dateDef.toReference(), ['granularity: day'])), registry);
      const json = fieldJson(bound);
      asObject(json._ui, '_ui').inputType = 'email';
      expect(serverFindings(json).map((f) => f.path)).toContain('/_valueConstraintRef');
    });
  });

  it('keeps numeric definitions independent of the temporal family', () => {
    const numeric = CedarBuilders.valueConstraintBuilder().withSchemaName('Count').withDatatype(NumberType.INT).build();
    expect(numeric.rules.datatype.isTemporal()).toBe(false);
    expect(numeric.rules.datatype.toTemporalType()).toBeNull();
  });
});
