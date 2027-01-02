import { CedarReaders } from '../../../../../src';

/**
 * What the readers say of a YAML document they refuse. Each message states the rule in the words of the YAML form and
 * ends with, or holds, the place it applies to. Java's reader is held to the same documents by YamlRefusalMessageTest.
 */
const INSTANCE = "type: instance\nname: I\nisBasedOn: 'https://example.org/t'\n";
const TERM_FIELD = 'type: controlled-term-field\nname: F\ndatatype: iri\n';
const ONTOLOGY = 'type: ontology, vocabulary: {acronym: CL, system: bioportal, name: CL}';
const ACTION = "{action: delete, termIri: 'https://e.org/t', vocabulary: {acronym: CL, system: bioportal, serviceUri: 'https://e.org/s'}}";
const CONSTRAINT =
  "type: value-constraint\nname: C\nid: 'https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000001'\n" +
  'status: draft\nversion: 0.0.1\nmodelVersion: 1.7.0\n';
const child = (type: string, keys: string) => `type: template\nname: T\nchildren:\n- {key: F, type: ${type}, name: F, ${keys}}\n`;

const readers = CedarReaders.yaml().getStrictForCompact();
const read = (yaml: string): unknown => {
  if (yaml.startsWith('type: instance')) return readers.getTemplateInstanceReader().readFromString(yaml);
  if (yaml.startsWith('type: template')) return readers.getTemplateReader().readFromString(yaml);
  if (yaml.startsWith('type: value-constraint')) return readers.getValueConstraintReader().readFromString(yaml);
  return readers.getTemplateFieldReader().readFromString(yaml);
};

test.each<[string, string, string]>([
  ['a list for a string', 'type: text-field\nname: [F]\n', 'Expected a string, not a list at /name.'],
  ['a mapping for a string', 'type: text-field\nname: F\ndescription: {a: b}\n', 'Expected a string, not a mapping at /description.'],
  [
    'a date that is not one',
    INSTANCE + 'createdOn: yesterday\n',
    'Expected a date and time with a UTC offset, such as 2026-05-01T09:30:00-07:00, not "yesterday" at /createdOn.',
  ],
  [
    'an unknown key inside a child',
    child('text-field', 'colour: red'),
    'Unknown key "colour" at /children/F/colour; it is not part of this artifact\'s YAML form.',
  ],
  [
    'bounds the wrong way round',
    child('checkbox-field', 'values: [{label: a}], configuration: {minItems: 3, maxItems: 2}'),
    'minItems must be less than or equal to maxItems in F at /children/F.',
  ],
  [
    'bounds on a child that does not repeat',
    child('text-field', 'configuration: {minItems: 1}'),
    'Only a child that repeats takes minItems; a repeating child states multiple: true at /children/F/configuration/minItems.',
  ],
  [
    'a flag that is not a Boolean',
    child('text-field', "configuration: {required: 'yes'}"),
    'Value at /children/F/configuration/required must be a boolean.',
  ],
  [
    'a child with no key',
    'type: template\nname: T\nchildren:\n- {type: text-field, name: F}\n',
    'Missing required key at /children/0/key.',
  ],
  ['a child with no type', 'type: template\nname: T\nchildren:\n- {key: F, name: F}\n', 'Missing required key at /children/F/type.'],
  [
    "a term's preferred label in an answer",
    INSTANCE + "children:\n  F: {id: 'https://e.org/t', prefLabel: t}\n",
    "An answer takes no prefLabel; a field definition states a term's preferred label under termLabel at /children/F/prefLabel.",
  ],
  [
    'a system that is not a token',
    INSTANCE + "children:\n  F: {id: 'https://e.org/t', vocabulary: {system: BioPortal}}\n",
    'A vocabulary system is a lowercase letter followed by lowercase letters, digits or hyphens, such as bioportal at /children/F/vocabulary/system.',
  ],
  [
    'an attribute that holds an IRI',
    INSTANCE + "children:\n  G:\n    a: {id: 'https://e.org/t'}\n",
    'An attribute takes a value, not an IRI at /children/G/a/id.',
  ],
  [
    "an attribute named as the instance's own metadata",
    INSTANCE + "children:\n  G:\n    '@id': {value: x}\n",
    'Child name "@id" is reserved for CEDAR instance metadata at /children/G.',
  ],
  [
    'a repeated instance type',
    INSTANCE + "instanceType: ['https://e.org/T', 'https://e.org/T']\n",
    'Instance type https://e.org/T occurs more than once at /instanceType.',
  ],
  [
    'an entry with no type',
    TERM_FIELD + "values:\n- {termIri: 'https://e.org/t', termLabel: t}\n",
    'An entry states its type: ontology, term or branch at /values/0/type.',
  ],
  [
    'a term with no label',
    TERM_FIELD + "values:\n- {type: term, termIri: 'https://e.org/t'}\n",
    'Missing required key at /values/0/termLabel.',
  ],
  [
    'a prefixed name among exclusions',
    TERM_FIELD + `values:\n- {${ONTOLOGY}, exclusions: ['obo:CL_1']}\n`,
    'Excluded term "obo:CL_1" must be an IRI written in full, not a prefixed name such as schema:name at /values/0/exclusions/0.',
  ],
  [
    'a repeated action',
    TERM_FIELD + `values:\n- {${ONTOLOGY}}\nactions:\n- ${ACTION}\n- ${ACTION}\n`,
    'This action repeats an earlier one at /actions/1.',
  ],
  ['a repeated alternate label', 'type: text-field\nname: F\naltLabels: [a, b, a]\n', '"a" occurs more than once at /altLabels/2.'],
  [
    'a duration minimum above its maximum',
    CONSTRAINT + 'datatype: xsd:duration\nminValue: PT2H\nmaxValue: PT1H\n',
    'Duration minimum exceeds maximum',
  ],
  [
    'negative decimal places',
    'type: numeric-field\nname: N\ndatatype: xsd:decimal\ndecimalPlaces: -1\n',
    'decimalPlaces must be a nonnegative integer',
  ],
  ['a key stated twice', 'type: text-field\nname: F\nname: G\n', 'Duplicate mapping key "name" on line 3'],
  ...['radio-field', 'single-select-list-field'].map((type): [string, string, string] => [
    `a default other than the selected option of a ${type}`,
    `type: ${type}\nname: F\nvalues: [{label: a, selected: true}, {label: b}]\ndefault: b\n`,
    'The default of a single-choice field must be its selected option at /default.',
  ]),
])('%s', (_label, yaml, message) => {
  let stated = '';
  try {
    read(yaml);
  } catch (error) {
    stated = (error as Error).message;
  }
  expect(stated).toContain(message);
  expect(stated).not.toMatch(/_valueConstraints|_ui|durationType|decimalPlace\b/);
});

test.each([
  'type: radio-field\nname: F\nvalues: [{label: a, selected: true}, {label: b}]\ndefault: a\n',
  'type: radio-field\nname: F\nvalues: [{label: a}, {label: b}]\ndefault: b\n',
  'type: checkbox-field\nname: F\nvalues: [{label: a, selected: true}, {label: b, selected: true}]\ndefault: b\n',
])('a choice field whose default and selection agree is read: %j', (yaml) => {
  expect(() => read(yaml)).not.toThrow();
});
