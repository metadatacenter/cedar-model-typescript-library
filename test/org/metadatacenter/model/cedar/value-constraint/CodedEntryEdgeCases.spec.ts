import {
  BioportalTermType,
  CedarWriters,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermOntologyBuilder,
  ControlledTermValueSetBuilder,
  ControlledTermVersion,
  Iri,
  ValueConstraintDatatype,
} from '../../../../../../src/index';
import { ValueConstraintCodedEntryCodec } from '../../../../../../src/org/metadatacenter/model/cedar/value-constraint/ValueConstraintCodedEntryCodec';
import {
  codedEntryEquals,
  numericValueEquals,
  ValueConstraintCodedEntry,
  ValueConstraintRules,
  ValueConstraintRulesInit,
} from '../../../../../../src/org/metadatacenter/model/cedar/value-constraint/ValueConstraintRules';
import { JsonPath } from '../../../../../../src/org/metadatacenter/model/cedar/util/path/JsonPath';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';
import { ControlledTermOntology } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { ControlledTermValueSet } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/value-set/ControlledTermValueSet';

type Format = 'json' | 'yaml';
type Entry = Record<string, unknown>;

const FORMATS: Format[] = ['json', 'yaml'];
const VALUES_PATH = new JsonPath('values');
const ENTRY_PATH = VALUES_PATH.add(0);
const PIN = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const INT_RANGE = 'Expected an integer from -2147483648 to 2147483647.';

const CL_NEURON = 'http://purl.obolibrary.org/obo/CL_0000540';
const CL_EPITHELIAL = 'http://purl.obolibrary.org/obo/CL_0000066';
const VS_SPECIMEN = 'https://example.org/vs/specimen-types';

function classEntry(overrides: Entry = {}): Entry {
  return { type: 'class', sourceAcronym: 'CL', termIri: CL_NEURON, termType: 'class', termLabel: 'neuron', ...overrides };
}

function branchEntry(overrides: Entry = {}): Entry {
  return {
    type: 'branch',
    sourceAcronym: 'CL',
    sourceName: 'Cell Ontology',
    termBaseIri: CL_EPITHELIAL,
    termBaseLabel: 'epithelial cell',
    ...overrides,
  };
}

function ontologyEntry(overrides: Entry = {}): Entry {
  return { type: 'ontology', sourceAcronym: 'OBI', sourceName: 'Ontology for Biomedical Investigations', ...overrides };
}

function valueSetEntry(overrides: Entry = {}): Entry {
  return { type: 'valueSet', sourceAcronym: 'CADSR', termBaseIri: VS_SPECIMEN, termBaseLabel: 'Specimen types', ...overrides };
}

const FACTORIES: Record<string, (overrides?: Entry) => Entry> = {
  class: classEntry,
  branch: branchEntry,
  ontology: ontologyEntry,
  valueSet: valueSetEntry,
};

function read(entry: unknown, format: Format): ValueConstraintCodedEntry {
  return ValueConstraintCodedEntryCodec.readEntry(entry, ENTRY_PATH, format);
}

/** Parse a YAML mapping so the codec sees the number spellings the YAML source recorded. */
function yamlEntry(source: string): Entry {
  return YamlSourcePolicy.parse(source) as Entry;
}

function buildClass(): ControlledTermClass {
  return new ControlledTermClassBuilder()
    .withSource('CL')
    .withUri(new Iri(CL_NEURON))
    .withType(BioportalTermType.ONTOLOGY_CLASS)
    .withPrefLabel('neuron')
    .withLabel('neuron')
    .build();
}

function buildBranch(maxDepth: number = 0): ControlledTermBranch {
  return new ControlledTermBranchBuilder()
    .withSource('Cell Ontology')
    .withAcronym('CL')
    .withName('epithelial cell')
    .withUri(new Iri(CL_EPITHELIAL))
    .withMaxDepth(maxDepth)
    .build();
}

function buildOntology(): ControlledTermOntology {
  return new ControlledTermOntologyBuilder()
    .withAcronym('OBI')
    .withName('Ontology for Biomedical Investigations')
    .withUri(new Iri('https://data.bioontology.org/ontologies/OBI'))
    .build();
}

function buildValueSet(): ControlledTermValueSet {
  return new ControlledTermValueSetBuilder().withVsCollection('CADSR').withName('Specimen types').withUri(new Iri(VS_SPECIMEN)).build();
}

describe('ValueConstraintCodedEntryCodec edge cases', () => {
  describe('readEntries list guard', () => {
    it.each([
      ['a string', 'ontology'],
      ['null', null],
      ['an object', { type: 'class' }],
      ['an empty list', []],
    ])('refuses %s in place of a nonempty values list', (_label, raw) => {
      expect(() => ValueConstraintCodedEntryCodec.readEntries(raw, new JsonPath('_valueConstraints', 'values'), 'json')).toThrow(
        'An IRI value constraint requires a nonempty "values" list at /_valueConstraints/values.',
      );
    });

    it('falls back to /values in the message when the path is the root', () => {
      expect(() => ValueConstraintCodedEntryCodec.readEntries([], new JsonPath(), 'yaml')).toThrow(
        'An IRI value constraint requires a nonempty "values" list at /values.',
      );
    });

    it('reads each entry in order and reports the failing index', () => {
      const entries = ValueConstraintCodedEntryCodec.readEntries([classEntry(), branchEntry(), valueSetEntry()], VALUES_PATH, 'json');
      expect(entries.map((entry) => entry.className)).toEqual(['ControlledTermClass', 'ControlledTermBranch', 'ControlledTermValueSet']);
      expect(() => ValueConstraintCodedEntryCodec.readEntries([classEntry(), 'bad'], VALUES_PATH, 'json')).toThrow(
        'Value constraint entry must be an object at /values/1.',
      );
    });
  });

  describe('entry shape and type guards', () => {
    it.each([
      ['null', null],
      ['a string', 'class'],
      ['a number', 7],
      ['a list', [classEntry()]],
    ])('refuses %s as an entry in both formats', (_label, raw) => {
      for (const format of FORMATS) {
        expect(() => read(raw, format)).toThrow('Value constraint entry must be an object at /values/0.');
      }
    });

    it.each([
      ['an absent type', {}],
      ['an empty type', { type: '' }],
      ['a numeric type', { type: 3 }],
      ['a null type', { type: null }],
      ['an inherited type', Object.create({ type: 'class' }) as Entry],
    ])('refuses %s', (_label, raw) => {
      expect(() => read(raw, 'json')).toThrow('Missing or invalid "type" at /values/0/type.');
    });

    it.each(['intersection', 'reference'])('refuses the composition operator %s before any key check', (type) => {
      for (const format of FORMATS) {
        expect(() => read({ type, of: [] }, format)).toThrow(
          `Composition operator "${type}" is not supported in this release at /values/0/type.`,
        );
      }
    });

    it.each(['Class', 'ValueSet', 'union', 'value-set'])('refuses the unknown type spelling %s', (type) => {
      expect(() => read({ type }, 'yaml')).toThrow(
        `Invalid value constraint type "${type}" at /values/0/type. Expected one of ontology, class, branch or valueSet.`,
      );
    });
  });

  describe('JSON key whitelist, which YAML does not apply', () => {
    it.each([
      ['class', 'termMaxDepth', 2],
      ['class', 'exclusions', []],
      ['class', 'sourceName', 'Cell Ontology'],
      ['branch', 'termType', 'class'],
      ['branch', 'termCount', 4],
      ['branch', 'termDisplayLabel', 'Epithelium'],
      ['ontology', 'termIri', CL_NEURON],
      ['ontology', 'termBaseLabel', 'x'],
      ['valueSet', 'sourceUri', 'https://example.org/sets'],
      ['valueSet', 'termMaxDepth', 1],
      ['valueSet', 'sourceName', 'caDSR'],
    ])('a %s entry refuses %s in JSON but YAML reads the entry', (type, key, value) => {
      const entry = FACTORIES[type]({ [key]: value });
      expect(() => read(entry, 'json')).toThrow(`Unexpected key "${key}" in ${type} entry at /values/0/${key}.`);
      expect(read(entry, 'yaml').className).toMatch(/^ControlledTerm/);
    });

    it.each(['class', 'branch', 'ontology', 'valueSet'])('a %s entry accepts every shared key in JSON', (type) => {
      const entry = FACTORIES[type]({
        sourceSystem: 'ols',
        sourceIri: 'https://example.org/ontology/source',
        version: { id: PIN },
        links: { landingPage: 'https://example.org/landing' },
      });
      const result = read(entry, 'json');
      expect(result.sourceSystem).toBe('ols');
      expect(result.iri?.getValue()).toBe('https://example.org/ontology/source');
      expect(result.version?.id).toBe(PIN);
      expect(result.links).toEqual({ landingPage: 'https://example.org/landing' });
    });

    it('escapes a key holding a slash in the reported pointer', () => {
      expect(() => read(classEntry({ 'a/b': 1 }), 'json')).toThrow('Unexpected key "a/b" in class entry at /values/0/a~1b.');
    });
  });

  describe('ontology entries', () => {
    it.each([
      ['absent', {}],
      ['empty', { sourceAcronym: '' }],
      ['not a string', { sourceAcronym: 12 }],
    ])('refuses an %s sourceAcronym', (_label, overrides) => {
      const entry = ontologyEntry();
      delete entry.sourceAcronym;
      expect(() => read({ ...entry, ...overrides }, 'json')).toThrow(
        'Ontology entry requires a non-empty sourceAcronym at /values/0/sourceAcronym.',
      );
    });

    it('requires a source name through the ontology builder', () => {
      const entry = ontologyEntry();
      delete entry.sourceName;
      expect(() => read(entry, 'yaml')).toThrow('An ontology constraint requires a name.');
    });

    it.each([
      ['absent', {}],
      ['null', { sourceUri: null }],
      ['not a string', { sourceUri: 5 }],
    ])('derives the BioPortal address from the acronym when sourceUri is %s', (_label, overrides) => {
      const ontology = read(ontologyEntry(overrides), 'json') as ControlledTermOntology;
      expect(ontology).toBeInstanceOf(ControlledTermOntology);
      expect(ontology.uri.getValue()).toBe('https://data.bioontology.org/ontologies/OBI');
      expect(ontology.numTerms).toBeNull();
      expect(ontology.exclusions).toEqual([]);
      expect(ontology.iri).toBeNull();
      expect(ontology.sourceSystem).toBeNull();
      expect(ontology.version).toBeNull();
      expect(ontology.links).toBeNull();
    });

    it('keeps a stated sourceUri in both formats', () => {
      for (const format of FORMATS) {
        const ontology = read(ontologyEntry({ sourceUri: 'https://ols.example.org/obi', termCount: 4200 }), format) as ControlledTermOntology;
        expect(ontology.uri.getValue()).toBe('https://ols.example.org/obi');
        expect(ontology.numTerms).toBe(4200);
      }
    });

    it.each([
      ['empty', ''],
      ['blank', '  '],
    ])('YAML refuses an %s sourceUri as an optional key', (_label, value) => {
      expect(() => read(ontologyEntry({ sourceUri: value }), 'yaml')).toThrow(
        'An empty string is not a URI at "sourceUri"; omit the key if the value is unknown.',
      );
    });

    it('JSON refuses an empty sourceUri with the JSON advice', () => {
      expect(() => read(ontologyEntry({ sourceUri: '' }), 'json')).toThrow(
        'An empty string is not a URI at "sourceUri"; write null or leave the key out where there is no value.',
      );
    });

    it('refuses a relative sourceUri as an identifier', () => {
      expect(() => read(ontologyEntry({ sourceUri: 'ontologies/OBI' }), 'json')).toThrow(
        'Invalid URI at "sourceUri": an identifier must be an absolute IRI.',
      );
    });
  });

  describe('class entries', () => {
    it.each([
      ['class', BioportalTermType.ONTOLOGY_CLASS],
      ['value', BioportalTermType.VALUE],
    ])('maps termType %s to its term type', (termType, expected) => {
      const cls = read(classEntry({ termType }), 'json') as ControlledTermClass;
      expect(cls).toBeInstanceOf(ControlledTermClass);
      expect(cls.type).toBe(expected);
    });

    it.each([
      ['absent', undefined],
      ['the JSON spelling', 'OntologyClass'],
      ['upper case', 'CLASS'],
      ['not a string', 1],
    ])('refuses a termType that is %s', (_label, termType) => {
      const entry = classEntry({ termType });
      if (termType === undefined) delete entry.termType;
      expect(() => read(entry, 'json')).toThrow('A class constraint requires a term type.');
    });

    it('uses termLabel as the display label when termDisplayLabel is absent or not a string', () => {
      expect((read(classEntry(), 'json') as ControlledTermClass).label).toBe('neuron');
      expect((read(classEntry({ termDisplayLabel: 4 }), 'yaml') as ControlledTermClass).label).toBe('neuron');
      const displayed = read(classEntry({ termDisplayLabel: 'Neuron (display)' }), 'json') as ControlledTermClass;
      expect(displayed.label).toBe('Neuron (display)');
      expect(displayed.prefLabel).toBe('neuron');
    });

    it('keeps a stated empty termDisplayLabel, which the builder refuses', () => {
      expect(() => read(classEntry({ termDisplayLabel: '' }), 'json')).toThrow('A class constraint requires a label.');
    });

    it.each([
      ['termLabel', 'A class constraint requires a label.'],
      ['sourceAcronym', 'A class constraint requires a source.'],
    ])('requires %s through the class builder', (key, message) => {
      const entry = classEntry();
      delete entry[key];
      expect(() => read(entry, 'json')).toThrow(message);
    });

    it.each([
      ['empty', ''],
      ['blank', ' \t'],
    ])('YAML refuses an %s termIri as a required key', (_label, value) => {
      expect(() => read(classEntry({ termIri: value }), 'yaml')).toThrow('An empty string is not a URI at "termIri"; the key requires one.');
    });

    it.each([
      ['empty', { termIri: '' }],
      ['null', { termIri: null }],
      ['absent', { termIri: undefined }],
    ])('JSON refuses an %s termIri with the JSON advice', (_label, overrides) => {
      const entry = classEntry(overrides);
      if (overrides.termIri === undefined) delete entry.termIri;
      expect(() => read(entry, 'json')).toThrow(
        'An empty string is not a URI at "termIri"; write null or leave the key out where there is no value.',
      );
    });

    it('an absent termIri passes the YAML blank guard and fails the identifier check', () => {
      const entry = classEntry();
      delete entry.termIri;
      expect(() => read(entry, 'yaml')).toThrow('An empty string is not a URI at "termIri"; write null');
    });

    it('JSON refuses a blank termIri as an invalid URI rather than an empty one', () => {
      expect(() => read(classEntry({ termIri: '  ' }), 'json')).toThrow('Invalid URI/IRI at "termIri"');
    });

    it('refuses a relative termIri', () => {
      expect(() => read(classEntry({ termIri: 'CL_0000540' }), 'yaml')).toThrow(
        'Invalid URI at "termIri": an identifier must be an absolute IRI.',
      );
    });
  });

  describe('branch entries', () => {
    it('defaults termMaxDepth to 0 when absent or null', () => {
      for (const format of FORMATS) {
        expect((read(branchEntry(), format) as ControlledTermBranch).maxDepth).toBe(0);
        expect((read(branchEntry({ termMaxDepth: null }), format) as ControlledTermBranch).maxDepth).toBe(0);
      }
    });

    it.each([0, 1, 7, 2147483647])('keeps termMaxDepth %d', (depth) => {
      const branch = read(branchEntry({ termMaxDepth: depth }), 'json') as ControlledTermBranch;
      expect(branch).toBeInstanceOf(ControlledTermBranch);
      expect(branch.maxDepth).toBe(depth);
      expect(branch.source).toBe('Cell Ontology');
      expect(branch.acronym).toBe('CL');
      expect(branch.name).toBe('epithelial cell');
      expect(branch.uri.getValue()).toBe(CL_EPITHELIAL);
    });

    it.each([-1, -2147483648])('refuses the negative termMaxDepth %d in both formats', (depth) => {
      for (const format of FORMATS) {
        expect(() => read(branchEntry({ termMaxDepth: depth }), format)).toThrow(
          'Branch termMaxDepth must be a nonnegative integer at /values/0/termMaxDepth.',
        );
      }
    });

    it.each([
      ['a fraction', 1.5],
      ['past the int range', 2147483648],
      ['a string', '2'],
      ['a boolean', true],
      ['a list', [1]],
    ])('refuses a termMaxDepth that is %s as a Java int', (_label, depth) => {
      expect(() => read(branchEntry({ termMaxDepth: depth }), 'json')).toThrow(
        new RegExp(`^Invalid termMaxDepth .+ at /values/0/termMaxDepth\\. ${INT_RANGE.replace(/\./g, '\\.')}$`),
      );
    });

    it('YAML refuses a termMaxDepth written as a float and accepts one written in hexadecimal', () => {
      const floatEntry = yamlEntry(
        `type: branch\nsourceAcronym: CL\nsourceName: Cell Ontology\ntermBaseIri: ${CL_EPITHELIAL}\ntermBaseLabel: epithelial cell\ntermMaxDepth: 2.0\n`,
      );
      expect(() => read(floatEntry, 'yaml')).toThrow(`Invalid termMaxDepth 2.0 at /values/0/termMaxDepth. ${INT_RANGE}`);

      const hexEntry = yamlEntry(
        `type: branch\nsourceAcronym: CL\nsourceName: Cell Ontology\ntermBaseIri: ${CL_EPITHELIAL}\ntermBaseLabel: epithelial cell\ntermMaxDepth: 0x2\n`,
      );
      expect((read(hexEntry, 'yaml') as ControlledTermBranch).maxDepth).toBe(2);
    });

    it.each([
      ['sourceName', 'A branch constraint requires a source.'],
      ['sourceAcronym', 'A branch constraint requires an acronym.'],
      ['termBaseLabel', 'A branch constraint requires a name.'],
    ])('requires %s through the branch builder', (key, message) => {
      const entry = branchEntry();
      delete entry[key];
      expect(() => read(entry, 'json')).toThrow(message);
    });

    it('YAML refuses an empty termBaseIri, while JSON gives the JSON advice', () => {
      expect(() => read(branchEntry({ termBaseIri: '' }), 'yaml')).toThrow(
        'An empty string is not a URI at "termBaseIri"; the key requires one.',
      );
      expect(() => read(branchEntry({ termBaseIri: '' }), 'json')).toThrow(
        'An empty string is not a URI at "termBaseIri"; write null or leave the key out where there is no value.',
      );
    });
  });

  describe('valueSet entries', () => {
    it('reads the collection, label, count and exclusions', () => {
      const valueSet = read(
        valueSetEntry({ termCount: 12, exclusions: ['https://example.org/vs/specimen-types#blood'] }),
        'json',
      ) as ControlledTermValueSet;
      expect(valueSet).toBeInstanceOf(ControlledTermValueSet);
      expect(valueSet.vsCollection).toBe('CADSR');
      expect(valueSet.name).toBe('Specimen types');
      expect(valueSet.numTerms).toBe(12);
      expect(valueSet.uri.getValue()).toBe(VS_SPECIMEN);
      expect(valueSet.exclusions).toEqual(['https://example.org/vs/specimen-types#blood']);
    });

    it('leaves termCount null when absent', () => {
      expect((read(valueSetEntry(), 'yaml') as ControlledTermValueSet).numTerms).toBeNull();
    });

    it('YAML refuses a termCount written as a float', () => {
      const entry = yamlEntry(`type: valueSet\nsourceAcronym: CADSR\ntermBaseIri: ${VS_SPECIMEN}\ntermBaseLabel: Specimen types\ntermCount: 3.0\n`);
      expect(() => read(entry, 'yaml')).toThrow(`Invalid termCount 3.0 at /values/0/termCount. ${INT_RANGE}`);
    });

    it('YAML reads a termCount written as an integer', () => {
      const entry = yamlEntry(`type: valueSet\nsourceAcronym: CADSR\ntermBaseIri: ${VS_SPECIMEN}\ntermBaseLabel: Specimen types\ntermCount: 3\n`);
      expect((read(entry, 'yaml') as ControlledTermValueSet).numTerms).toBe(3);
    });

    it('JSON refuses a termCount stated as a string', () => {
      expect(() => read(valueSetEntry({ termCount: '12' }), 'json')).toThrow(/^Invalid termCount .+ at \/values\/0\/termCount\./);
    });

    it.each([
      ['sourceAcronym', 'A value-set constraint requires a value-set collection.'],
      ['termBaseLabel', 'A value-set constraint requires a name.'],
    ])('requires %s through the value-set builder', (key, message) => {
      const entry = valueSetEntry();
      delete entry[key];
      expect(() => read(entry, 'json')).toThrow(message);
    });

    it('YAML refuses a blank termBaseIri as a required key', () => {
      expect(() => read(valueSetEntry({ termBaseIri: '   ' }), 'yaml')).toThrow(
        'An empty string is not a URI at "termBaseIri"; the key requires one.',
      );
    });
  });

  describe('per-source exclusions', () => {
    it.each(['ontology', 'valueSet'])('a %s entry reads absent and null exclusions as none', (type) => {
      for (const format of FORMATS) {
        const absent = read(FACTORIES[type](), format) as ControlledTermOntology | ControlledTermValueSet;
        const stated = read(FACTORIES[type]({ exclusions: null }), format) as ControlledTermOntology | ControlledTermValueSet;
        expect(absent.exclusions).toEqual([]);
        expect(stated.exclusions).toEqual([]);
      }
    });

    it.each([
      ['a string', 'https://example.org/x'],
      ['an object', { 0: 'https://example.org/x' }],
      ['a number', 1],
    ])('refuses exclusions stated as %s', (_label, exclusions) => {
      expect(() => read(ontologyEntry({ exclusions }), 'json')).toThrow('Expected a list of strings at /values/0/exclusions.');
    });

    it.each([
      ['an empty string', ''],
      ['a number', 3],
      ['null', null],
    ])('refuses an exclusion that is %s and reports its index', (_label, item) => {
      expect(() => read(valueSetEntry({ exclusions: ['https://example.org/vs/a', item] }), 'yaml')).toThrow(
        'Expected a non-empty string at /values/0/exclusions/1.',
      );
    });

    it('keeps exclusions in their stated order', () => {
      const ontology = read(ontologyEntry({ exclusions: ['https://e.org/b', 'https://e.org/a'] }), 'json') as ControlledTermOntology;
      expect(ontology.exclusions).toEqual(['https://e.org/b', 'https://e.org/a']);
    });
  });

  describe('source identity, source system, links and version pin', () => {
    it.each(['', undefined])('JSON reads a sourceIri of %p as no source identity', (sourceIri) => {
      const entry = classEntry({ sourceIri });
      if (sourceIri === undefined) delete entry.sourceIri;
      expect(read(entry, 'json').iri).toBeNull();
    });

    it.each([
      ['empty', ''],
      ['blank', '\t'],
    ])('YAML refuses an %s sourceIri as an optional key', (_label, sourceIri) => {
      for (const type of Object.keys(FACTORIES)) {
        expect(() => read(FACTORIES[type]({ sourceIri }), 'yaml')).toThrow(
          'An empty string is not a URI at "sourceIri"; omit the key if the value is unknown.',
        );
      }
    });

    it('JSON refuses a blank sourceIri as an invalid URI', () => {
      expect(() => read(branchEntry({ sourceIri: ' ' }), 'json')).toThrow('at "sourceIri"');
    });

    it('reads a sourceSystem that is not a string as none', () => {
      expect(read(valueSetEntry({ sourceSystem: 7 }), 'json').sourceSystem).toBeNull();
      expect(read(valueSetEntry({ sourceSystem: 'bioportal' }), 'json').sourceSystem).toBe('bioportal');
    });

    it('reads links into a frozen copy holding only the stated URLs', () => {
      const links = read(classEntry({ links: { icon: 'https://example.org/icon.svg' } }), 'json').links;
      expect(links).toEqual({ icon: 'https://example.org/icon.svg' });
      expect(Object.hasOwn(links ?? {}, 'landingPage')).toBe(false);
      expect(Object.isFrozen(links)).toBe(true);
    });

    it.each([
      ['a string', 'https://example.org'],
      ['an unknown key', { homepage: 'https://example.org' }],
    ])('refuses links stated as %s', (_label, links) => {
      expect(() => read(branchEntry({ links }), 'yaml')).toThrow('links must contain only optional landingPage and icon HTTP(S) URLs');
    });

    it('reads a full version triple and a version holding only an id', () => {
      const full = read(
        ontologyEntry({ version: { id: PIN, effectiveDate: '2026-07-01', declaredVersion: 'v2026' } }),
        'json',
      ).version as ControlledTermVersion;
      expect(full).toBeInstanceOf(ControlledTermVersion);
      expect([full.id, full.effectiveDate, full.declaredVersion]).toEqual([PIN, '2026-07-01', 'v2026']);

      const idOnly = read(ontologyEntry({ version: { id: PIN, effectiveDate: null } }), 'yaml').version as ControlledTermVersion;
      expect([idOnly.id, idOnly.effectiveDate, idOnly.declaredVersion]).toEqual([PIN, null, null]);
    });

    it.each(['json', 'yaml'] as const)('reads the literal latest as an unpinned source in %s', (format) => {
      expect(read(branchEntry({ version: 'latest' }), format).version).toBeNull();
      expect(() => read(branchEntry({ version: 'Latest' }), format)).toThrow('A pinned source version must be an object');
    });

    it('reads an absent version as no pin', () => {
      expect(read(classEntry(), 'json').version).toBeNull();
    });

    it.each([
      ['null', null],
      ['a string', PIN],
      ['a list', [PIN]],
      ['a number', 1],
    ])('refuses a version stated as %s', (_label, version) => {
      expect(() => read(classEntry({ version }), 'json')).toThrow('A pinned source version must be an object at /values/0/version.');
    });

    it('refuses an unknown key in the version', () => {
      expect(() => read(classEntry({ version: { id: PIN, released: '2026' } }), 'json')).toThrow(
        'Unexpected key "released" in source version at /values/0/version/released.',
      );
    });

    it.each([
      ['absent', {}],
      ['empty', { id: '' }],
      ['a number', { id: 42 }],
      ['null', { id: null }],
    ])('refuses a version id that is %s', (_label, version) => {
      expect(() => read(branchEntry({ version }), 'yaml')).toThrow('A pinned version needs a non-empty string at "/values/0/version/id".');
    });

    it.each([' ', '\t\n'])('refuses the blank version id %p', (id) => {
      expect(() => read(valueSetEntry({ version: { id } }), 'json')).toThrow(
        'A pinned version\'s id at "/values/0/version/id" must not be blank.',
      );
    });

    it.each([
      ['effectiveDate', 20260701],
      ['declaredVersion', true],
    ])('refuses a version %s that is not text', (key, value) => {
      expect(() => read(classEntry({ version: { id: PIN, [key]: value } }), 'json')).toThrow(`Value at "${key}" must be a string.`);
    });
  });

  describe('writeEntries', () => {
    const yamlWriters = CedarWriters.yaml().getStrict();

    it('writes no nodes for no entries', () => {
      expect(ValueConstraintCodedEntryCodec.writeEntries([], yamlWriters)).toEqual([]);
    });

    it('writes all four kinds so that both readers restore equal entries', () => {
      const pinned = new ControlledTermVersion(PIN, '2026-07-01', null);
      const entries: ValueConstraintCodedEntry[] = [
        new ControlledTermOntologyBuilder()
          .withAcronym('OBI')
          .withName('Ontology for Biomedical Investigations')
          .withUri(new Iri('https://ols.example.org/obi'))
          .withNumTerms(10)
          .withExclusions(['https://e.org/x'])
          .build(),
        new ControlledTermClassBuilder()
          .withSource('CL')
          .withUri(new Iri(CL_NEURON))
          .withType(BioportalTermType.VALUE)
          .withPrefLabel('neuron')
          .withLabel('Nerve cell')
          .withSourceSystem('ols')
          .build(),
        new ControlledTermBranchBuilder()
          .withSource('Cell Ontology')
          .withAcronym('CL')
          .withName('epithelial cell')
          .withUri(new Iri(CL_EPITHELIAL))
          .withMaxDepth(3)
          .withIri(new Iri('http://purl.obolibrary.org/obo/cl.owl'))
          .withVersion(pinned)
          .build(),
        new ControlledTermValueSetBuilder()
          .withVsCollection('CADSR')
          .withName('Specimen types')
          .withUri(new Iri(VS_SPECIMEN))
          .withNumTerms(25)
          .withLinks({ landingPage: 'https://example.org/vs' })
          .build(),
      ];

      const nodes = ValueConstraintCodedEntryCodec.writeEntries(entries, yamlWriters);
      expect(nodes.map((node) => node.type)).toEqual(['ontology', 'class', 'branch', 'valueSet']);
      expect(nodes[0].sourceUri).toBe('https://ols.example.org/obi');

      for (const format of FORMATS) {
        const restored = ValueConstraintCodedEntryCodec.readEntries(structuredClone(nodes), VALUES_PATH, format);
        expect(restored).toHaveLength(entries.length);
        restored.forEach((entry, index) => expect(codedEntryEquals(entry, entries[index])).toBe(true));
      }
    });

    it('omits the BioPortal address for the entry acronym, which the reader derives again', () => {
      const ontology = buildOntology();
      const [node] = ValueConstraintCodedEntryCodec.writeEntries([ontology], yamlWriters);
      expect(Object.hasOwn(node, 'sourceUri')).toBe(false);
      const restored = read(node, 'json') as ControlledTermOntology;
      expect(restored.uri.getValue()).toBe('https://data.bioontology.org/ontologies/OBI');
      expect(codedEntryEquals(restored, ontology)).toBe(true);
    });
  });
});

describe('codedEntryEquals', () => {
  it('holds for the same reference and for separately built equal entries', () => {
    const cls = buildClass();
    expect(codedEntryEquals(cls, cls)).toBe(true);
    expect(codedEntryEquals(buildClass(), buildClass())).toBe(true);
    expect(codedEntryEquals(buildBranch(2), buildBranch(2))).toBe(true);
    expect(codedEntryEquals(buildOntology(), buildOntology())).toBe(true);
    expect(codedEntryEquals(buildValueSet(), buildValueSet())).toBe(true);
  });

  it('distinguishes entries of different kinds', () => {
    expect(codedEntryEquals(buildClass(), buildBranch())).toBe(false);
    expect(codedEntryEquals(buildOntology(), buildValueSet())).toBe(false);
  });

  it('treats a null source identity and an empty one as the same', () => {
    const withEmpty = new ControlledTermClassBuilder()
      .withSource('CL')
      .withUri(new Iri(CL_NEURON))
      .withType(BioportalTermType.ONTOLOGY_CLASS)
      .withPrefLabel('neuron')
      .withLabel('neuron')
      .withIri(Iri.empty())
      .build();
    expect(codedEntryEquals(withEmpty, buildClass())).toBe(true);
    expect(codedEntryEquals(buildClass(), withEmpty)).toBe(true);
  });

  const classBase = () =>
    new ControlledTermClassBuilder()
      .withSource('CL')
      .withUri(new Iri(CL_NEURON))
      .withType(BioportalTermType.ONTOLOGY_CLASS)
      .withPrefLabel('neuron')
      .withLabel('neuron');

  it.each<[string, () => ValueConstraintCodedEntry]>([
    ['source identity', () => classBase().withIri(new Iri('https://example.org/cl')).build()],
    ['source system', () => classBase().withSourceSystem('ols').build()],
    ['version presence', () => classBase().withVersion(new ControlledTermVersion(PIN)).build()],
    ['links presence', () => classBase().withLinks({ icon: 'https://example.org/i.svg' }).build()],
    ['label', () => classBase().withLabel('Nerve cell').build()],
    ['preferred label', () => classBase().withPrefLabel('nerve cell').build()],
    ['source', () => classBase().withSource('UBERON').build()],
    ['term type', () => classBase().withType(BioportalTermType.VALUE).build()],
    ['term URI', () => classBase().withUri(new Iri('http://purl.obolibrary.org/obo/CL_0000541')).build()],
  ])('a class differing only in %s is unequal', (_label, variant) => {
    expect(codedEntryEquals(buildClass(), variant())).toBe(false);
    expect(codedEntryEquals(variant(), buildClass())).toBe(false);
  });

  it.each<[string, ControlledTermVersion, ControlledTermVersion]>([
    ['id', new ControlledTermVersion(PIN), new ControlledTermVersion('b'.repeat(64))],
    ['effective date', new ControlledTermVersion(PIN, '2026-07-01'), new ControlledTermVersion(PIN, '2026-08-01')],
    ['declared version', new ControlledTermVersion(PIN, null, 'v1'), new ControlledTermVersion(PIN, null, 'v2')],
  ])('pins differing in %s are unequal, and equal pins match', (_label, left, right) => {
    const pinned = (version: ControlledTermVersion) => classBase().withVersion(version).build();
    expect(codedEntryEquals(pinned(left), pinned(right))).toBe(false);
    expect(codedEntryEquals(pinned(left), pinned(left))).toBe(true);
  });

  it('compares links by landing page and icon', () => {
    const linked = (landingPage: string, icon?: string) =>
      classBase()
        .withLinks(icon === undefined ? { landingPage } : { landingPage, icon })
        .build();
    expect(codedEntryEquals(linked('https://e.org/a'), linked('https://e.org/a'))).toBe(true);
    expect(codedEntryEquals(linked('https://e.org/a'), linked('https://e.org/b'))).toBe(false);
    expect(codedEntryEquals(linked('https://e.org/a', 'https://e.org/i.svg'), linked('https://e.org/a'))).toBe(false);
  });

  it.each<[string, () => ControlledTermBranch]>([
    ['source', () => new ControlledTermBranchBuilder().withSource('CL ontology').withAcronym('CL').withName('epithelial cell').withUri(new Iri(CL_EPITHELIAL)).build()],
    ['acronym', () => new ControlledTermBranchBuilder().withSource('Cell Ontology').withAcronym('CLO').withName('epithelial cell').withUri(new Iri(CL_EPITHELIAL)).build()],
    ['name', () => new ControlledTermBranchBuilder().withSource('Cell Ontology').withAcronym('CL').withName('epithelium').withUri(new Iri(CL_EPITHELIAL)).build()],
    ['depth', () => buildBranch(1)],
    ['base URI', () => new ControlledTermBranchBuilder().withSource('Cell Ontology').withAcronym('CL').withName('epithelial cell').withUri(new Iri(CL_NEURON)).build()],
  ])('a branch differing only in %s is unequal', (_label, variant) => {
    expect(codedEntryEquals(buildBranch(0), variant())).toBe(false);
  });

  const ontologyBase = () =>
    new ControlledTermOntologyBuilder()
      .withAcronym('OBI')
      .withName('Ontology for Biomedical Investigations')
      .withUri(new Iri('https://data.bioontology.org/ontologies/OBI'));

  it.each<[string, () => ControlledTermOntology]>([
    ['acronym', () => ontologyBase().withAcronym('OBIB').build()],
    ['name', () => ontologyBase().withName('OBI').build()],
    ['term count', () => ontologyBase().withNumTerms(1).build()],
    ['address', () => ontologyBase().withUri(new Iri('https://ols.example.org/obi')).build()],
    ['exclusion count', () => ontologyBase().withExclusions(['https://e.org/x']).build()],
  ])('an ontology differing only in %s is unequal', (_label, variant) => {
    expect(codedEntryEquals(buildOntology(), variant())).toBe(false);
  });

  it('compares ontology exclusions by position', () => {
    const excluding = (exclusions: string[]) => ontologyBase().withExclusions(exclusions).build();
    expect(codedEntryEquals(excluding(['https://e.org/a', 'https://e.org/b']), excluding(['https://e.org/a', 'https://e.org/b']))).toBe(true);
    expect(codedEntryEquals(excluding(['https://e.org/a', 'https://e.org/b']), excluding(['https://e.org/b', 'https://e.org/a']))).toBe(false);
  });

  const valueSetBase = () => new ControlledTermValueSetBuilder().withVsCollection('CADSR').withName('Specimen types').withUri(new Iri(VS_SPECIMEN));

  it.each<[string, () => ControlledTermValueSet]>([
    ['collection', () => valueSetBase().withVsCollection('NCIT').build()],
    ['name', () => valueSetBase().withName('Specimens').build()],
    ['term count', () => valueSetBase().withNumTerms(0).build()],
    ['URI', () => valueSetBase().withUri(new Iri('https://example.org/vs/other')).build()],
    ['exclusions', () => valueSetBase().withExclusions(['https://e.org/x']).build()],
  ])('a value set differing only in %s is unequal', (_label, variant) => {
    expect(codedEntryEquals(buildValueSet(), variant())).toBe(false);
  });

  it('compares value-set exclusions of equal length by content', () => {
    const excluding = (exclusion: string) => valueSetBase().withExclusions([exclusion]).build();
    expect(codedEntryEquals(excluding('https://e.org/a'), excluding('https://e.org/a'))).toBe(true);
    expect(codedEntryEquals(excluding('https://e.org/a'), excluding('https://e.org/b'))).toBe(false);
  });
});

describe('numericValueEquals', () => {
  it.each<[number | null, number | null, boolean]>([
    [null, null, true],
    [null, 0, false],
    [0, null, false],
    [1.5, 1.5, true],
    [1, 2, false],
    [-0, 0, true],
  ])('compares %p and %p as %p', (left, right, expected) => {
    expect(numericValueEquals(left, right)).toBe(expected);
  });
});

describe('ValueConstraintRules coded family', () => {
  const coded = (values: ValueConstraintCodedEntry[]) => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values });

  it('filters the coded values by kind in stated order and copies the input list', () => {
    const input: ValueConstraintCodedEntry[] = [buildBranch(1), buildClass(), buildValueSet(), buildBranch(2), buildOntology()];
    const rules = coded(input);
    input.pop();
    expect(rules.values).toHaveLength(5);
    expect(Object.isFrozen(rules)).toBe(true);
    expect(rules.branches.map((branch) => branch.maxDepth)).toEqual([1, 2]);
    expect(rules.classes).toHaveLength(1);
    expect(rules.valueSets).toHaveLength(1);
    expect(rules.ontologies).toHaveLength(1);
    expect([rules.minLength, rules.maxLength, rules.regex, rules.minValue, rules.maxValue, rules.decimalPlaces, rules.unit]).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
  });

  it('reports no coded values of any kind for text rules', () => {
    const rules = new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING });
    expect(rules.values).toEqual([]);
    expect([rules.ontologies, rules.classes, rules.branches, rules.valueSets]).toEqual([[], [], [], []]);
  });

  it.each<[string, Partial<ValueConstraintRulesInit>]>([
    ['minLength', { minLength: 1 }],
    ['maxLength', { maxLength: 0 }],
    ['an empty regex', { regex: '' }],
    ['minValue', { minValue: 0 }],
    ['maxValue', { maxValue: 10 }],
    ['decimalPlaces', { decimalPlaces: 0 }],
    ['an empty unit', { unit: '' }],
  ])('refuses %s on an IRI value constraint', (_label, extra) => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values: [buildClass()], ...extra })).toThrow(
      'Text or numeric rule keys are not permitted on an IRI value constraint at _valueConstraints.',
    );
  });

  it('refuses an IRI value constraint without values', () => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI })).toThrow(
      'An IRI value constraint requires a nonempty "values" list at _valueConstraints/values.',
    );
    expect(() => coded([])).toThrow('An IRI value constraint requires a nonempty "values" list at _valueConstraints/values.');
  });

  it.each([-1, 1.5, 2147483648, Number.NaN, Number.POSITIVE_INFINITY])('refuses a branch built with depth %p and names its index', (depth) => {
    expect(() => coded([buildClass(), buildBranch(depth)])).toThrow(
      'Branch termMaxDepth must be a nonnegative integer at _valueConstraints/values/1/termMaxDepth.',
    );
  });

  it.each([0, 2147483647])('accepts a branch depth of %d', (depth) => {
    expect(coded([buildBranch(depth)]).branches[0].maxDepth).toBe(depth);
  });

  it('refuses coded values on string and numeric datatypes', () => {
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING, values: [buildClass()] })).toThrow(
      'Coded "values" are not permitted on a string value constraint at _valueConstraints.',
    );
    for (const datatype of [ValueConstraintDatatype.INT, ValueConstraintDatatype.DECIMAL]) {
      expect(() => new ValueConstraintRules({ datatype, values: [buildBranch()] })).toThrow(
        'Coded "values" are not permitted on a numeric value constraint at _valueConstraints.',
      );
    }
  });

  it('prefixes the reported location with a caller path', () => {
    const shape = {
      datatype: ValueConstraintDatatype.IRI,
      minLength: null,
      maxLength: null,
      regex: null,
      minValue: null,
      maxValue: null,
      decimalPlaces: null,
      unit: null,
    };
    expect(() => ValueConstraintRules.assertValid({ ...shape, values: [] } as unknown as ValueConstraintRules, '/definitions/0')).toThrow(
      'An IRI value constraint requires a nonempty "values" list at /definitions/0/_valueConstraints/values.',
    );
    expect(() =>
      ValueConstraintRules.assertValid({ ...shape, values: [buildBranch(-3)] } as unknown as ValueConstraintRules, 'defs'),
    ).toThrow('Branch termMaxDepth must be a nonnegative integer at defs/_valueConstraints/values/0/termMaxDepth.');
    expect(() => ValueConstraintRules.assertValid(coded([buildClass()]), '/definitions/0')).not.toThrow();
  });

  it('clones to an equal, distinct, frozen copy', () => {
    const rules = coded([buildOntology(), buildBranch(2)]);
    const copy = rules.clone();
    expect(copy).not.toBe(rules);
    expect(copy.equals(rules)).toBe(true);
    expect(Object.isFrozen(copy)).toBe(true);
  });

  it('compares coded rules by datatype, value count and each entry in order', () => {
    const rules = coded([buildClass(), buildBranch(1)]);
    expect(rules.equals(coded([buildClass(), buildBranch(1)]))).toBe(true);
    expect(rules.equals(coded([buildBranch(1), buildClass()]))).toBe(false);
    expect(rules.equals(coded([buildClass()]))).toBe(false);
    expect(rules.equals(coded([buildClass(), buildBranch(2)]))).toBe(false);
    expect(rules.equals(new ValueConstraintRules({ datatype: ValueConstraintDatatype.STRING }))).toBe(false);
    expect(rules.equals({ datatype: ValueConstraintDatatype.IRI, values: rules.values })).toBe(false);
    expect(rules.equals(null)).toBe(false);
  });
});
