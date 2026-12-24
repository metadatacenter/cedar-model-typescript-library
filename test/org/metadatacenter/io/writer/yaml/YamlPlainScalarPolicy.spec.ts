import { BRANCH_OPERATORS } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import YAML from 'yaml';
import { SimpleYamlSerializer } from '../../../../../../src/org/metadatacenter/io/writer/yaml/SimpleYamlSerializer';
import {
  plainScalarNeedsQuoting,
  yamlPlainScalarFields,
} from '../../../../../../src/org/metadatacenter/io/writer/yaml/YamlPlainScalarPolicy';
import { YamlValues } from '../../../../../../src/org/metadatacenter/model/cedar/constants/YamlValues';
import { BioportalTermTypeYamlValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/bioportal-types/BioportalTermType';
import { BiboStatusYamlValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/BiboStatus';
import { NumberTypeValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/NumberType';
import { TemporalGranularityValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/TemporalGranularity';
import { TemporalTypeValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/TemporalType';
import { TimeFormatValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/TimeFormat';
import { YamlArtifactTypeValues } from '../../../../../../src/org/metadatacenter/model/cedar/types/wrapped-types/YamlArtifactType';
import { JsonNode } from '../../../../../../src/org/metadatacenter/model/cedar/types/basic-types/JsonNode';

const members: ReadonlyArray<readonly [string, string]> = [
  ...[
    ...Object.values(YamlArtifactTypeValues),
    'element-instance',
    YamlValues.Controlled.class,
    BioportalTermTypeYamlValues.VALUE,
    YamlValues.Controlled.ontology,
    YamlValues.Controlled.branch,
    YamlValues.Controlled.valueSet,
    YamlValues.Controlled.reference,
    YamlValues.Controlled.intersection,
  ].map((value) => ['type', value] as const),
  ...['0.0.1', '1.6.0', '2147483647.2147483647.2147483647'].flatMap((value) => [
    ['version', value] as const,
    ['modelVersion', value] as const,
  ]),
  ...Object.values(BiboStatusYamlValues).map((value) => ['status', value] as const),
  ...[
    'xsd:duration',
    'xsd:string',
    'xsd:anyURI',
    ...Object.values(TemporalTypeValues),
    ...Object.values(NumberTypeValues),
    YamlValues.iri,
  ].map((value) => ['datatype', value] as const),
  ...['move', 'delete'].map((value) => ['action', value] as const),
  ...['granularity', 'coarsestGranularity', 'finestGranularity'].flatMap((key) =>
    Object.values(TemporalGranularityValues).map((value) => [key, value] as const),
  ),
  ...Object.values(BioportalTermTypeYamlValues).map((value) => ['termType', value] as const),
  ...Object.values(TimeFormatValues).map((value) => ['inputTimeFormat', value] as const),
  ...BRANCH_OPERATORS.map((value) => ['operator', value] as const),
];

describe('the CEDAR-owned YAML plain-scalar policy', () => {
  test('contains exactly the structural fields', () => {
    expect(yamlPlainScalarFields).toEqual(
      new Set([
        'type',
        'modelVersion',
        'status',
        'version',
        'datatype',
        'action',
        'granularity',
        'coarsestGranularity',
        'finestGranularity',
        'termType',
        'inputTimeFormat',
        'operator',
      ]),
    );
  });

  test.each(members)('%s: %s is plain and returns as a string', (field, value) => {
    const yaml = SimpleYamlSerializer.serialize({ [field]: value } as JsonNode);

    expect(yaml).toBe(`${field}: ${value}\n`);
    expect(YAML.parse(yaml)[field]).toBe(value);
    expect(typeof YAML.parse(yaml)[field]).toBe('string');
  });

  test.each([
    ['sourceSystem', 'bioportal'],
    ['id', 'https://repo.metadatacenter.org/templates/example'],
    ['createdOn', '2026-08-18T08:00:00-07:00'],
    ['language', 'no'],
    ['type', 'object'],
    ['type', 'no'],
    ['status', 'archived'],
    ['datatype', 'xsd:integer'],
    ['action', 'replace'],
    ['granularity', 'week'],
    ['termType', 'ontology'],
    ['inputTimeFormat', 'am/pm'],
    ['version', '1.0'],
    ['modelVersion', '1.6.0-rc1'],
    // A version the Java library refuses stays quoted, as its YamlPlainScalarPolicy leaves it.
    ['version', '0.0.0'],
    ['modelVersion', '0.0.0'],
    ['version', '01.2.3'],
    ['version', '1.02.3'],
    ['version', '1.2.03'],
    ['modelVersion', '2147483648.0.0'],
    ['version', '0.2147483648.0'],
    ['version', '0.0.12345678901'],
    // Only a version or model version is plain for having a version's shape.
    ['identifier', '1.2.3'],
    ['name', '1.6.0'],
  ])('%s: %s remains quoted', (field, value) => {
    expect(SimpleYamlSerializer.serialize({ [field]: value } as JsonNode)).toBe(`${field}: "${value}"\n`);
  });

  test('applies at nested and sequence mapping positions without changing open strings', () => {
    const yaml = SimpleYamlSerializer.serialize({
      type: 'template',
      name: 'published',
      children: [
        {
          type: 'temporal-field',
          name: '12h',
          configuration: { granularity: 'second', inputTimeFormat: '12h' },
        },
      ],
    } as JsonNode);

    expect(yaml).toBe(
      'type: template\n' +
        'name: "published"\n' +
        'children:\n' +
        '  - type: temporal-field\n' +
        '    name: "12h"\n' +
        '    configuration:\n' +
        '      granularity: second\n' +
        '      inputTimeFormat: 12h\n',
    );
  });
});

it.each(['true', 'null', 'yes', '2026-09-21', 'a: b', '#value'])('quotes ambiguous key %s', (key) => {
  const text = SimpleYamlSerializer.serialize({ [key]: 'value' } as JsonNode);
  expect(text.startsWith(`"${key}":`)).toBe(true);
});

describe('a plain scalar some YAML reader would not return as the same string', () => {
  test.each([
    // YAML 1.1 timestamps, also as the start of a longer key.
    '2026-09-21',
    '2026-9-1',
    '2026-09-21T08:00:00',
    '2026-09-21t08',
    '2026-09-21 08:00',
    // Booleans and nulls of either version.
    'y',
    'Yes',
    'OFF',
    'False',
    'null',
    'NULL',
    '~',
    '<<',
    '=',
    // Integers in every base, signed and with digit separators.
    '7',
    '-12_3',
    '+0x1F',
    '0Xab_',
    '-0b101',
    '0B1',
    '0o17',
    '+017',
    '0O7_',
    // Floats, exponents, infinities and sexagesimals.
    '1.5',
    '1.25',
    '.5',
    '2.5e10',
    '-1_0.5e3',
    '1E-7',
    '+.inf',
    '-.Inf',
    '.NAN',
    '1:30',
    '190:20:30.15',
    '-1:5',
  ])('%j is quoted for what a reader resolves it to', (text) => {
    expect(plainScalarNeedsQuoting(text)).toBe(true);
  });

  test.each([
    '\t',
    'a\rb',
    '\u0000',
    '\u001f',
    '\u007f',
    '\u0085',
    ' ',
    ' ',
    ' ',
    ' ',
    ' ',
    ' ',
    ' ',
    ' ',
    '　',
    '﻿',
    '\ud800',
    '\udfff',
    '￾',
    '￿',
    ' leading',
    'trailing ',
    'before \nbreak',
    '',
  ])('%j is quoted for a character a plain scalar cannot carry', (text) => {
    expect(plainScalarNeedsQuoting(text)).toBe(true);
  });

  test.each([
    'draft',
    'xsd:string',
    '12h',
    '1.6.0',
    '2026-09',
    '2026-09-21x',
    'yess',
    'nulls',
    '==',
    '0x',
    '0xg',
    '0b2',
    '0o8',
    '1e',
    '.infinity',
    '1:60',
    '1:3a',
    'a\nb',
    'in side',
    '¡',
    '῿',
    '​',
    '‧',
    '‮',
    '‰',
    '⁞',
    '⁠',
    '⿿',
    '、',
    '﻾',
    '퟿',
    '',
    '�',
    '\u{1f600}',
    // A number or timestamp claims only the whole text, not a text that starts or ends with one.
    'x2026-09-21',
    'x0x1F',
    '0x1Fz',
    'x0b101',
    '0b101z',
    'x017',
    '017z',
    'x.inf',
    '.infz',
    'x1:30',
    '1:30z',
  ])('%j is safe as a plain scalar', (text) => {
    expect(plainScalarNeedsQuoting(text)).toBe(false);
  });
});
