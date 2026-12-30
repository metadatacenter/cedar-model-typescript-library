import { BioportalTermType } from '../../../../../../src/org/metadatacenter/model/cedar/types/bioportal-types/BioportalTermType';
import { CedarArtifactType } from '../../../../../../src/org/metadatacenter/model/cedar/types/cedar-types/CedarArtifactType';
import { CedarFieldCategory } from '../../../../../../src/org/metadatacenter/model/cedar/types/cedar-types/CedarFieldCategory';
import { BiboStatus } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/BiboStatus';
import { NumberType } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/NumberType';
import { TemporalGranularity } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/TemporalGranularity';
import { TemporalType } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/TemporalType';
import { TimeFormat } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/TimeFormat';
import { UiInputType } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/UiInputType';
import { YamlArtifactType } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/YamlArtifactType';
import { SemVer } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/SemVer';
import { Template } from '../../../../../../src/org/metadatacenter/model/cedar/template/Template';
import { TemplateElement } from '../../../../../../src/org/metadatacenter/model/cedar/element/TemplateElement';
import { SchemaVersion } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/SchemaVersion';
import { PavVersion } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/PavVersion';

/** Each closed set finds every member by its own spelling, and finds nothing for any other. */
describe('a closed enumeration', () => {
  test.each<[string, () => { getValue(): unknown }[], (value: string | null) => unknown, unknown]>([
    ['CedarArtifactType', () => CedarArtifactType.values(), (value) => CedarArtifactType.forValue(value), CedarArtifactType.NULL],
    ['NumberType', () => NumberType.values(), (value) => NumberType.forValue(value), NumberType.NULL],
    ['TemporalType', () => TemporalType.values(), (value) => TemporalType.forValue(value), TemporalType.NULL],
    ['TemporalGranularity', () => TemporalGranularity.values(), (value) => TemporalGranularity.forValue(value), TemporalGranularity.NULL],
    ['TimeFormat', () => TimeFormat.values(), (value) => TimeFormat.forValue(value), TimeFormat.NULL],
    ['UiInputType', () => UiInputType.values(), (value) => UiInputType.forValue(value), UiInputType.NULL],
    ['YamlArtifactType', () => YamlArtifactType.values(), (value) => YamlArtifactType.forValue(value), YamlArtifactType.NULL],
  ])('%s finds each member by its value and nothing for an unknown one', (_name, values, lookup, none) => {
    const members = values().filter((member) => member.getValue() !== null);
    expect(members.length).toBeGreaterThan(1);
    for (const member of members) expect(lookup(member.getValue() as string)).toBe(member);
    expect(lookup('no such value')).toBe(none);
    expect(lookup(null)).toBe(none);
  });

  test('of term types finds each member by its JSON and by its YAML spelling', () => {
    for (const termType of BioportalTermType.values()) {
      expect(BioportalTermType.forJsonValue(termType.getJsonValue())).toBe(termType);
      expect(BioportalTermType.forYamlValue(termType.getYamlValue())).toBe(termType);
    }
    expect(BioportalTermType.forJsonValue('OntologyClass')).toBe(BioportalTermType.ONTOLOGY_CLASS);
    expect(BioportalTermType.forJsonValue('ontologyclass')).toBe(BioportalTermType.NULL);
    expect(BioportalTermType.forYamlValue('no such value')).toBe(BioportalTermType.NULL);
    expect(BioportalTermType.forJsonValue(null)).toBe(BioportalTermType.NULL);
  });

  test('of statuses finds each member by its JSON and by its YAML spelling', () => {
    for (const status of BiboStatus.values()) {
      expect(BiboStatus.forJsonValue(status.getJsonValue())).toBe(status);
      expect(BiboStatus.forYamlValue(status.getYamlValue())).toBe(status);
    }
    expect(BiboStatus.forJsonValue('bibo:Draft')).toBe(BiboStatus.NULL);
    expect(BiboStatus.forYamlValue('archived')).toBe(BiboStatus.NULL);
  });

  test('of field categories holds the three categories, each with its own value', () => {
    expect(CedarFieldCategory.values().map((category) => category.getValue())).toEqual(['STATIC-field', 'DYNAMIC-field', 'NONE']);
    expect(CedarFieldCategory.NULL.getValue()).toBeNull();
  });

  test('of granularities says which carry a time', () => {
    expect(TemporalGranularity.values().filter((granularity) => TemporalGranularity.hasTime(granularity))).toEqual(
      TemporalGranularity.valuesWithTimes(),
    );
    expect(TemporalGranularity.hasTime(TemporalGranularity.DAY)).toBe(false);
    expect(TemporalGranularity.hasTime(TemporalGranularity.HOUR)).toBe(true);
  });
});

describe('a version', () => {
  test.each([
    ['0.0.1', true],
    ['1.6.0', true],
    ['2147483647.2147483647.2147483647', true],
    ['0.0.0', false],
    ['01.0.0', false],
    ['1.00.0', false],
    ['1.0.00', false],
    ['2147483648.0.0', false],
    ['0.2147483648.0', false],
    ['0.0.2147483648', false],
    ['0.0.00000000001', false],
    ['1.0', false],
    ['1.0.0-rc1', false],
    ['v1.0.0', false],
  ])('%s is valid: %s', (text, valid) => {
    expect(SemVer.isValid(text)).toBe(valid);
    if (valid) expect(PavVersion.forValue(text).getValue()).toBe(text);
    else expect(() => PavVersion.forValue(text)).toThrow();
  });
});

describe('an empty schema artifact with default values', () => {
  test.each([
    ['template', () => Template.buildEmptyWithDefaultValues()],
    ['element', () => TemplateElement.buildEmptyWithDefaultValues()],
  ])('%s is a draft at the default version of the current model', (_kind, build) => {
    const artifact = build();
    expect(artifact.schema_schemaVersion).toBe(SchemaVersion.CURRENT);
    expect(artifact.bibo_status).toBe(BiboStatus.DRAFT);
    expect(artifact.pav_version).toBe(PavVersion.DEFAULT);
    expect(artifact.isMultiInstanceByDefinition()).toBe(false);
    expect(artifact.isSingleInstanceByDefinition()).toBe(false);
  });

  test('a template gives no deployment builder of its own', () => {
    expect(() => Template.buildEmptyWithDefaultValues().createDeploymentBuilder('child')).toThrow('Method not supported.');
  });
});
