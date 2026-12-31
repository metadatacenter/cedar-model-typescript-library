import { CedarReaders } from '../../../../../src';

const reader = CedarReaders.yaml().getStrictForCompact();

it.each([
  [
    'radio',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: radio-field\n    name: F\n    configuration: {multiple: true, maxItems: 3}\n    values: [{label: A}]',
  ],
  [
    'static',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: static-section-break\n    name: F\n    configuration: {multiple: true, maxItems: 3}',
  ],
  ['values', 'type: radio-field\nname: Choice\nvalues: [A, B]'],
  ['mixed', 'type: radio-field\nname: Choice\nvalues: [{label: A}, B]'],
  ['terms', 'type: controlled-term-field\nname: Term\ndatatype: iri\nvalues: [CL]'],
  ['actions', 'type: controlled-term-field\nname: Term\ndatatype: iri\nactions: [delete]'],
  ['alt', 'type: text-field\nname: F\naltLabels: A'],
  [
    'items',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: text-field\n    name: F\n    configuration: {multiple: true, minItems: 2.0}',
  ],
  ['date', 'type: temporal-field\nname: F\ndatatype: xsd:date\ngranularity: hour'],
  [
    'depth',
    'type: controlled-term-field\nname: F\nvalues: [{type: branch, vocabulary: {acronym: EX, system: bioportal, name: Test}, termBaseIri: urn:ex, termBaseLabel: Root, termMaxDepth: -1}]',
  ],
  ['count', 'type: controlled-term-field\nname: F\nvalues: [{type: ontology, vocabulary: {acronym: EX, system: bioportal, name: Test}, termCount: -1}]'],
  ['duplicate', 'type: radio-field\nname: Choice\nvalues: [{label: A}, {label: A}]'],
  ['mixed-labels', 'type: text-field\nname: F\naltLabels: [A, 2]'],
  ['wrong-shape', 'type: radio-field\nname: F\nvalues: {label: A}'],
  ['mixed-actions', 'type: controlled-term-field\nname: Term\ndatatype: iri\nactions: [{}]'],
  [
    'max-items',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: text-field\n    name: F\n    configuration: {multiple: true, maxItems: 2.0}',
  ],
  ['image-width', 'type: static-image\nname: F\nwidth: 2.0'],
  ['invalid-zone', 'type: temporal-field\nname: F\ndatatype: xsd:date\ngranularity: hour\ntimezoneEnabled: false'],
  [
    'element',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: element\n    name: F\n    configuration: {multiple: true, minItems: 2.0}',
  ],
  [
    'checkbox-field',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: checkbox-field\n    name: F\n    configuration: {multiple: true, minItems: 2.0}',
  ],
  [
    'single-select-list-field',
    'type: template\nname: T\nchildren:\n  - key: F\n    type: single-select-list-field\n    name: F\n    configuration: {multiple: true, minItems: 2.0}',
  ],
])('refuses invalid YAML before writing (%s)', (_name, yaml) => {
  const artifact = yaml.startsWith('type: template') ? reader.getTemplateReader() : reader.getTemplateFieldReader();
  expect(() => artifact.readFromString(yaml)).toThrow();
});

const choices = reader.getTemplateFieldReader();
const bothSelected = 'values: [{label: A, selected: true}, {label: B, selected: true}]';

it.each(['radio-field', 'single-select-list-field', 'multi-select-list-field', 'checkbox-field'])(
  '%s rejects repeated labels even if one states selected: false',
  (type) => {
    const yaml = 'type: ' + type + '\nname: Choice\nvalues: [{label: A, selected: false}, {label: B}, {label: A}]';
    expect(() => choices.readFromString(yaml)).toThrow(/Option labels must be unique/);
  },
);

it.each(['radio-field', 'single-select-list-field'])('%s rejects two selections', (type) => {
  expect(() => choices.readFromString('type: ' + type + '\nname: Choice\n' + bothSelected)).toThrow(/can select only one option/);
});

it('repeating a single-select list still allows just one selection per occurrence', () => {
  const yaml =
    'type: template\nname: Form\nchildren:\n  - key: F\n    type: single-select-list-field\n    name: F\n' +
    '    configuration: {multiple: true, maxItems: 3}\n    ' +
    bothSelected;
  expect(() => reader.getTemplateReader().readFromString(yaml)).toThrow(/can select only one option/);
});

it.each(['multi-select-list-field', 'checkbox-field'])('%s keeps multiple distinct selections', (type) => {
  const { field } = choices.readFromString('type: ' + type + '\nname: Choice\n' + bothSelected);
  expect(field.valueConstraints).toMatchObject({
    literals: [
      { label: 'A', selectedByDefault: true },
      { label: 'B', selectedByDefault: true },
    ],
  });
});
