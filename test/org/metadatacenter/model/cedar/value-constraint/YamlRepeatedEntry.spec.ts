import { CedarReaders } from '../../../../../../src/index';

// A YAML list of controlled terms states each entry once. The Java library's YamlRepeatedEntryTest holds the same cases.
const readers = CedarReaders.yaml().getStrictForCompact();
const FIELD = 'type: controlled-term-field\nname: F\ndatatype: iri\nvalues:\n';
const DEFINITION = 'type: value-constraint\nname: V\ndatatype: iri\nvalues:\n';
const ONTOLOGY = '{type: ontology, vocabulary: {acronym: CL, system: bioportal, name: CL}}';
const OTHER = '{type: ontology, vocabulary: {acronym: GO, system: bioportal, name: GO}}';
const branch = (stated = ''): string =>
  `{type: branch, termBaseIri: 'https://e.org/b', termBaseLabel: b, vocabulary: {acronym: CL, system: bioportal, name: CL}${stated}}`;
const term = (stated = ''): string => `{type: term, termIri: 'https://e.org/t', termLabel: t${stated}}`;
const list = (...entries: string[]): string => `- ${entries.join('\n- ')}\n`;

const readField = (entries: string) => () => readers.getTemplateFieldReader().readFromString(FIELD + entries);
const readDefinition = (source: string) => () => readers.getValueConstraintReader().readFromString(source);

function expectRefused(entries: string, repeat: number): void {
  const message = (key: string): string => `This entry repeats an earlier one at /${key}/${repeat}.`;
  expect(readField(entries)).toThrow(message('values'));
  expect(readDefinition(DEFINITION + entries)).toThrow(message('values'));
  expect(readDefinition(`${DEFINITION}${list(OTHER)}exclude:\n${entries}`)).toThrow(message('exclude'));
}

test('refuses an identical entry', () => {
  expectRefused(list(ONTOLOGY, ONTOLOGY), 1);
  expectRefused(list(ONTOLOGY, branch(), branch()), 2);
});

test.each([', operator: is-a', ', termMaxDepth: 0', ', termMaxDepth: 0, operator: is-a'])(
  'refuses a branch that only states a default: %s',
  (stated) => {
    expectRefused(list(branch(), branch(stated)), 1);
    expectRefused(list(branch(stated), branch()), 1);
  },
);

test.each([', source: CEDAR', ', termDisplayLabel: t'])('refuses a term that only states a default: %s', (stated) => {
  expectRefused(list(term(), term(stated)), 1);
});

test('refuses a stated latest version', () => {
  expectRefused(list(ONTOLOGY, ONTOLOGY.replace('name: CL', 'name: CL, version: latest')), 1);
});

test.each([
  list(ONTOLOGY, OTHER),
  list(ONTOLOGY, ONTOLOGY.replace('name: CL', "name: CL, version: {id: '2026'}")),
  list(branch(), branch(', operator: descendant-of')),
  list(branch(), branch(', termMaxDepth: 1')),
  list(term(), term(', source: LOCAL')),
  list(term(), term(', termDisplayLabel: T')),
])('reads entries that differ: %s', (entries) => {
  expect(readField(entries)).not.toThrow();
  expect(readDefinition(DEFINITION + entries)).not.toThrow();
});

test('refuses an intersection whose members repeat', () => {
  const repeatedMembers = `{type: intersection, of: [${ONTOLOGY}, ${ONTOLOGY}]}`;
  expect(readDefinition(DEFINITION + list(repeatedMembers))).toThrow('This entry repeats an earlier one at /values/0/of/1.');
  const distinctMembers = `{type: intersection, of: [${ONTOLOGY}, ${OTHER}]}`;
  expect(readDefinition(DEFINITION + list(distinctMembers, distinctMembers))).toThrow(
    'This entry repeats an earlier one at /values/1.',
  );
});
