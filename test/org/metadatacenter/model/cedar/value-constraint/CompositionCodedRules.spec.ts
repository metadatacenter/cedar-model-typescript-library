import {
  BiboStatus,
  BioportalTermType,
  CedarBuilders,
  CedarReaders,
  CedarWriters,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermField,
  ControlledTermOntologyBuilder,
  Iri,
  JsonNode,
  JsonValueConstraintReader,
  ValueConstraint,
  ValueConstraintCodedEntry,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
  ValueConstraintCodedSnapshot,
  ValueConstraintDatatype,
  ValueConstraintRegistry,
  ValueConstraintResolutionError,
  ValueConstraintResolutionOptions,
  ValueConstraintResolver,
  ValueConstraintRules,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';
import { SchemaArtifactValidator } from '../../../../../../src/schema';
import { codedEntryEquals } from '../../../../../../src/org/metadatacenter/model/cedar/value-constraint/ValueConstraintRules';
import { ControlledTermClass } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';
import { VocabularySystem } from '../../../../../../src/org/metadatacenter/policy/VocabularySystem';

const BASE = 'https://repo.metadatacenter.org/value-constraints/';
const COMPOSED_ID = BASE + '10000000-0000-4000-8000-000000000003';
const APPROVED_ID = BASE + '10000000-0000-4000-8000-000000000004';
const WITHDRAWN_ID = BASE + '10000000-0000-4000-8000-000000000005';
const RETIRED_ID = BASE + '10000000-0000-4000-8000-000000000006';
const LABEL_ID = BASE + '10000000-0000-4000-8000-000000000007';
const FIELD_ID = 'https://repo.metadatacenter.org/template-fields/10000000-0000-4000-8000-000000000008';
const TEMPLATE_ID = 'https://repo.metadatacenter.org/templates/10000000-0000-4000-8000-000000000009';
const OBO = 'http://purl.obolibrary.org/obo/';

/**
 * Isolated copies of the drafted composition contract: a minimal YAML definition, and the
 * `_valueConstraints` its JSON form carries. The test owns them, so a change to the contract
 * repository cannot change what this suite asserts.
 */
const DRAFT_MINIMAL_YAML = `type: value-constraint
name: Approved epithelial cells and control
description: Restrict the branch to approved identifiers and remove withdrawals from the entire selection.
datatype: iri
values:
  - type: intersection
    of:
      - type: branch
        vocabulary:
          acronym: CL
          system: bioportal
          name: Cell Ontology
        termBaseIri: http://purl.obolibrary.org/obo/CL_0000066
        termBaseLabel: epithelial cell
        termMaxDepth: 0
      - type: reference
        id: https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000004
        version: 2.0.0
  - type: term
    vocabulary:
      acronym: CL
      system: bioportal
    termIri: http://purl.obolibrary.org/obo/CL_0000540
    termLabel: neuron
exclude:
  - type: reference
    id: https://repo.metadatacenter.org/value-constraints/10000000-0000-4000-8000-000000000005
    version: 1.1.0
`;

const DRAFT_FRAGMENT: JsonNode = {
  'schema:schemaVersion': '1.7.0',
  _valueConstraints: {
    datatype: 'iri',
    values: [
      {
        type: 'intersection',
        of: [
          {
            type: 'branch',
            sourceSystem: 'bioportal',
            sourceAcronym: 'CL',
            sourceName: 'Cell Ontology',
            termBaseIri: 'http://purl.obolibrary.org/obo/CL_0000066',
            termBaseLabel: 'epithelial cell',
            termMaxDepth: 0,
          },
          { type: 'reference', id: APPROVED_ID, version: '2.0.0' },
        ],
      },
      {
        type: 'class',
        sourceSystem: 'bioportal',
        sourceAcronym: 'CL',
        termIri: 'http://purl.obolibrary.org/obo/CL_0000540',
        termType: 'class',
        termLabel: 'neuron',
      },
    ],
    exclude: [{ type: 'reference', id: WITHDRAWN_ID, version: '1.1.0' }],
  },
};

const jsonWriters = CedarWriters.json().getStrict();
const yamlWriters = CedarWriters.yaml().getStrict();
const jsonReaders = CedarReaders.json().getStrict();
const yamlReaders = CedarReaders.yaml().getStrict();
const compactYamlReaders = CedarReaders.yaml().getStrictForCompact();

function cls(code: string, label: string): ControlledTermClass {
  return new ControlledTermClassBuilder()
    .withSource('CL')
    .withSourceSystem('bioportal')
    .withUri(new Iri(OBO + code))
    .withType(BioportalTermType.ONTOLOGY_CLASS)
    .withPrefLabel(label)
    .withLabel(label)
    .build();
}

function epithelialBranch(maxDepth: number = 0): ControlledTermBranch {
  return new ControlledTermBranchBuilder()
    .withSource('Cell Ontology')
    .withAcronym('CL')
    .withSourceSystem('bioportal')
    .withName('epithelial cell')
    .withUri(new Iri(OBO + 'CL_0000066'))
    .withMaxDepth(maxDepth)
    .build();
}

function ref(id: string, version: string): ValueConstraintCodedReference {
  return new ValueConstraintCodedReference(id, version);
}

interface DefinitionSpec {
  id: string;
  version: string;
  values: ValueConstraintCodedEntry[];
  exclude?: ValueConstraintCodedEntry[];
  includeInactive?: boolean;
  status?: BiboStatus;
  datatype?: ValueConstraintDatatype;
}

function define(spec: DefinitionSpec): ValueConstraint {
  const builder = CedarBuilders.valueConstraintBuilder()
    .withAtId(spec.id)
    .withSchemaName('Definition ' + spec.id.slice(-4))
    .withSchemaDescription('A definition for composition tests.')
    .withStatus(spec.status ?? BiboStatus.PUBLISHED)
    .withVersion(spec.version)
    .withDatatype(spec.datatype ?? ValueConstraintDatatype.IRI)
    .withIncludeInactive(spec.includeInactive ?? false)
    .withExclude(spec.exclude ?? []);
  spec.values.forEach((entry) => builder.addValue(entry));
  return builder.build();
}

/** Approved identifiers, which admit inactive terms. */
function approved(): ValueConstraint {
  return define({
    id: APPROVED_ID,
    version: '2.0.0',
    includeInactive: true,
    values: [cls('CL_0000082', 'epithelial cell of lung'), cls('CL_0000084', 'T cell')],
  });
}

/** Withdrawn identifiers, part of them through a further reference. */
function withdrawn(): ValueConstraint {
  return define({ id: WITHDRAWN_ID, version: '1.1.0', values: [cls('CL_0000099', 'interneuron'), ref(RETIRED_ID, '1.0.0')] });
}

function retired(): ValueConstraint {
  return define({ id: RETIRED_ID, version: '1.0.0', values: [epithelialBranch(1)] });
}

/** The drafted contract, published so that a field can bind to it. */
function composed(status: BiboStatus = BiboStatus.PUBLISHED): ValueConstraint {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(COMPOSED_ID)
    .withSchemaName('Approved epithelial cells and control')
    .withSchemaDescription('Restrict the branch to approved identifiers and remove withdrawals from the entire selection.')
    .withStatus(status)
    .withVersion('1.0.0')
    .withDatatype(ValueConstraintDatatype.IRI)
    .addIntersection(epithelialBranch(), ref(APPROVED_ID, '2.0.0'))
    .addClass(cls('CL_0000540', 'neuron'))
    .addExcludeReference(WITHDRAWN_ID, '1.1.0')
    .build();
}

/** A flat definition, which projects onto the grouped arrays alone. */
function flatDefinition(version: string = '1.0.0'): ValueConstraint {
  return define({ id: COMPOSED_ID, version, values: [cls('CL_0000540', 'neuron'), epithelialBranch(1)] });
}

const dependencies = (): ValueConstraint[] => [approved(), withdrawn(), retired()];
const registry = (): ValueConstraintRegistry => ValueConstraintResolver.registryFrom(dependencies());

function definitionJson(def: ValueConstraint): JsonNode {
  return structuredClone(jsonWriters.getValueConstraintWriter().getAsJsonNode(def));
}

function readJsonDefinition(json: JsonNode): ValueConstraint {
  return jsonReaders.getValueConstraintReader().readFromObject(json).valueConstraint;
}

function readYamlDefinition(yaml: string): ValueConstraint {
  return yamlReaders.getValueConstraintReader().readFromString(yaml).valueConstraint;
}

function readMinimalDefinition(source: string | JsonNode): ValueConstraint {
  const reader = compactYamlReaders.getValueConstraintReader();
  return (typeof source === 'string' ? reader.readFromString(source) : reader.readFromObject(source)).valueConstraint;
}

function fieldBuilder() {
  return CedarBuilders.controlledTermFieldBuilder()
    .withAtId(FIELD_ID)
    .withSchemaName('Cell type')
    .withSchemaDescription('The cell type observed.')
    .withDescription('Cell type field schema');
}

/** A field bound to `def`, projected through `reg`, or through no registry at all when `reg` is null. */
function boundField(def: ValueConstraint = composed(), reg: ValueConstraintRegistry | null = registry()): ControlledTermField {
  return fieldBuilder()
    .withBoundValueConstraint(def, reg ?? undefined)
    .build();
}

function fieldJson(field: ControlledTermField): JsonNode {
  return structuredClone(jsonWriters.getFieldWriterForField(field).getAsJsonNode(field));
}

function readJsonField(json: JsonNode): ControlledTermField {
  return jsonReaders.getTemplateFieldReader().readFromObject(json).field as ControlledTermField;
}

function readYamlField(yaml: string): ControlledTermField {
  return yamlReaders.getTemplateFieldReader().readFromString(yaml).field as ControlledTermField;
}

const vcOf = (json: JsonNode): JsonNode => json._valueConstraints as JsonNode;
const listOf = (node: unknown, key: string): JsonNode[] => (node as JsonNode)[key] as JsonNode[];

/** The error `action` throws, or a failure of the test if it throws none. */
function thrown(action: () => unknown): Error {
  try {
    action();
  } catch (error) {
    return error as Error;
  }
  throw new Error('Expected the action to throw.');
}

function expectResolutionError(action: () => unknown, reason: string, path?: string): void {
  const error = thrown(action);
  expect(error).toBeInstanceOf(ValueConstraintResolutionError);
  expect((error as ValueConstraintResolutionError).reason).toBe(reason);
  if (path !== undefined) expect((error as ValueConstraintResolutionError).path).toBe(path);
}

function entriesEqual(a: ReadonlyArray<ValueConstraintCodedEntry>, b: ReadonlyArray<ValueConstraintCodedEntry>): boolean {
  return a.length === b.length && a.every((entry, index) => codedEntryEquals(entry, b[index]));
}

describe('the drafted composition contract', () => {
  it('reads the minimal YAML as composed rules', () => {
    const rules = readMinimalDefinition(DRAFT_MINIMAL_YAML).rules;
    expect(rules.isComposed).toBe(true);
    expect(rules.values).toHaveLength(2);
    const intersection = rules.values[0] as ValueConstraintCodedIntersection;
    expect(intersection).toBeInstanceOf(ValueConstraintCodedIntersection);
    expect(intersection.of).toHaveLength(2);
    expect(intersection.of[0]).toBeInstanceOf(ControlledTermBranch);
    expect(intersection.of[1]).toBeInstanceOf(ValueConstraintCodedReference);
    const operand = intersection.of[1] as ValueConstraintCodedReference;
    expect([operand.id, operand.version, operand.resolved]).toEqual([APPROVED_ID, '2.0.0', null]);
    expect(rules.values[1]).toBeInstanceOf(ControlledTermClass);
    expect(rules.exclude).toHaveLength(1);
    expect((rules.exclude[0] as ValueConstraintCodedReference).id).toBe(WITHDRAWN_ID);
    expect(rules.includeInactive).toBe(false);
  });

  it('holds the same rules the builder states', () => {
    expect(readMinimalDefinition(DRAFT_MINIMAL_YAML).rules.equals(composed().rules)).toBe(true);
  });

  it('writes the drafted JSON rules exactly, with exclude after values', () => {
    const json = definitionJson(readMinimalDefinition(DRAFT_MINIMAL_YAML));
    expect(json['schema:schemaVersion']).toBe(DRAFT_FRAGMENT['schema:schemaVersion']);
    expect(vcOf(json)).toEqual(DRAFT_FRAGMENT._valueConstraints);
    expect(Object.keys(vcOf(json))).toEqual(['datatype', 'values', 'exclude']);
  });

  it('writes the drafted minimal YAML as the same mapping', () => {
    const minimal = yamlWriters.getValueConstraintWriter().getAsMinimalYamlString(readMinimalDefinition(DRAFT_MINIMAL_YAML));
    expect(YamlSourcePolicy.parse(minimal)).toEqual(YamlSourcePolicy.parse(DRAFT_MINIMAL_YAML));
    expect(minimal).toMatch(/^ {2}- type: intersection$/m);
    expect(minimal).toMatch(/^ {6}- type: reference$/m);
  });

  it('round-trips through JSON and full, compact and minimal YAML without loss', () => {
    const def = composed();
    const writer = yamlWriters.getValueConstraintWriter();
    expect(readJsonDefinition(definitionJson(def)).equals(def)).toBe(true);
    expect(readYamlDefinition(writer.getAsYamlString(def)).equals(def)).toBe(true);
    // Compact and minimal YAML omit the version and status, so only the rules survive them.
    expect(readMinimalDefinition(writer.getAsYamlString(def, true)).rules.equals(def.rules)).toBe(true);
    expect(readMinimalDefinition(writer.getAsMinimalYamlString(def)).rules.equals(def.rules)).toBe(true);
  });

  it('passes the schema validator as a standalone definition', () => {
    const result = SchemaArtifactValidator.validate(definitionJson(composed()));
    expect(result.findings).toEqual([]);
    expect(result.canSave).toBe(true);
  });

  it('keeps includeInactive beside composed rules', () => {
    const def = define({ id: COMPOSED_ID, version: '1.0.0', includeInactive: true, values: [ref(APPROVED_ID, '2.0.0')] });
    const json = definitionJson(def);
    expect(vcOf(json).includeInactive).toBe(true);
    expect(readJsonDefinition(json).rules.includeInactive).toBe(true);
    expect(readYamlDefinition(yamlWriters.getValueConstraintWriter().getAsYamlString(def)).equals(def)).toBe(true);
  });
});

describe('the system of a vocabulary', () => {
  /** The pointer of every `sourceSystem` in a document's rules. */
  function systemPointers(node: unknown, at: string): string[] {
    if (node === null || typeof node !== 'object') return [];
    return Object.entries(node).flatMap(([key, value]) =>
      key === 'sourceSystem' ? [`${at}/${key}`] : systemPointers(value, `${at}/${key}`),
    );
  }

  function withSystem(source: JsonNode, pointer: string, system: string): JsonNode {
    const changed = structuredClone(source);
    const entry = pointer
      .split('/')
      .slice(1, -1)
      .reduce((node, key) => node[key] as JsonNode, changed);
    entry.sourceSystem = system;
    return changed;
  }

  function expectRefusedAt(source: JsonNode, pointer: string): void {
    const result = SchemaArtifactValidator.validate(source);
    expect(result.findings.filter((finding) => finding.message === VocabularySystem.MESSAGE).map((finding) => finding.path)).toEqual([
      pointer,
    ]);
    expect(result.canSave).toBe(false);
  }

  it('is a token wherever a rule states one', () => {
    const excluded = `exclude:
  - type: term
    vocabulary:
      acronym: CL
      system: bioportal
    termIri: http://purl.obolibrary.org/obo/CL_0000084
    termLabel: T cell
`;
    const source = DRAFT_MINIMAL_YAML.replace('exclude:\n', excluded);
    const json = { ...definitionJson(readMinimalDefinition(source)), '@id': COMPOSED_ID };
    const pointers = systemPointers(vcOf(json), '/_valueConstraints');
    expect(pointers).toEqual([
      '/_valueConstraints/values/0/of/0/sourceSystem',
      '/_valueConstraints/values/1/sourceSystem',
      '/_valueConstraints/exclude/0/sourceSystem',
    ]);
    const parts = source.split('system: bioportal');
    pointers.forEach((pointer, i) => {
      const changed = withSystem(json, pointer, 'BioPortal');
      expectRefusedAt(changed, pointer);
      expect(() => readJsonDefinition(changed)).toThrow(VocabularySystem.MESSAGE.replace(/\.$/, ''));
      const yaml = parts
        .slice(1)
        .reduce((text, part, at) => text + (at === i ? 'system: BioPortal' : 'system: bioportal') + part, parts[0]);
      expect(() => readMinimalDefinition(yaml)).toThrow(VocabularySystem.MESSAGE.replace(/\.$/, ''));
    });
  });

  it('is a token in the snapshot a bound field holds', () => {
    const json = fieldJson(boundField());
    const pointers = systemPointers(vcOf(json), '/_valueConstraints');
    expect(pointers.some((pointer) => pointer.includes('/resolved/'))).toBe(true);
    for (const pointer of pointers) {
      const changed = withSystem(json, pointer, 'BioPortal');
      expectRefusedAt(changed, pointer);
      expect(() => readJsonField(changed)).toThrow(VocabularySystem.MESSAGE.replace(/\.$/, ''));
    }
  });
});

describe('the composition model', () => {
  it('pins a reference to an exact semantic version of a value constraint', () => {
    expect(() => ref(APPROVED_ID, 'latest')).toThrow(/never "latest"/);
    expect(() => ref(APPROVED_ID, '2.0')).toThrow();
    expect(() => ref(APPROVED_ID, '')).toThrow();
    expect(() => ref(TEMPLATE_ID, '1.0.0')).toThrow();
    expect(() => ref('value-constraints/relative', '1.0.0')).toThrow();
    const reference = ref(APPROVED_ID, '2.0.0');
    expect(reference.key()).toBe(`${APPROVED_ID}@2.0.0`);
    expect(reference.toReference().equals(approved().toReference())).toBe(true);
  });

  it('requires at least two atomic operands in an intersection', () => {
    expect(() => new ValueConstraintCodedIntersection([])).toThrow(/at least two operands/);
    expect(() => new ValueConstraintCodedIntersection([epithelialBranch()])).toThrow(/at least two operands/);
    const inner = new ValueConstraintCodedIntersection([epithelialBranch(), ref(APPROVED_ID, '2.0.0')]);
    expect(() => new ValueConstraintCodedIntersection([inner as never, epithelialBranch()])).toThrow(/cannot itself be an intersection/);
    expect(
      new ValueConstraintCodedIntersection([epithelialBranch(), cls('CL_0000540', 'neuron'), ref(APPROVED_ID, '2.0.0')]).of,
    ).toHaveLength(3);
  });

  it('distinguishes entries by reference identity, version, snapshot and operand order', () => {
    const snapshot = new ValueConstraintCodedSnapshot({ includeInactive: false, values: [cls('CL_0000082', 'epithelial cell of lung')] });
    expect(codedEntryEquals(ref(APPROVED_ID, '2.0.0'), ref(APPROVED_ID, '2.0.0'))).toBe(true);
    expect(codedEntryEquals(ref(APPROVED_ID, '2.0.0'), ref(APPROVED_ID, '2.0.1'))).toBe(false);
    expect(codedEntryEquals(ref(APPROVED_ID, '2.0.0'), ref(WITHDRAWN_ID, '2.0.0'))).toBe(false);
    expect(codedEntryEquals(ref(APPROVED_ID, '2.0.0'), ref(APPROVED_ID, '2.0.0').withResolved(snapshot))).toBe(false);
    const forward = new ValueConstraintCodedIntersection([epithelialBranch(), ref(APPROVED_ID, '2.0.0')]);
    const backward = new ValueConstraintCodedIntersection([ref(APPROVED_ID, '2.0.0'), epithelialBranch()]);
    expect(codedEntryEquals(forward, new ValueConstraintCodedIntersection([epithelialBranch(), ref(APPROVED_ID, '2.0.0')]))).toBe(true);
    expect(codedEntryEquals(forward, backward)).toBe(false);
    expect(codedEntryEquals(forward, ref(APPROVED_ID, '2.0.0'))).toBe(false);
  });

  it('requires a snapshot to state values', () => {
    expect(() => new ValueConstraintCodedSnapshot({ includeInactive: false, values: [] })).toThrow(/nonempty "values"/);
    expect(() => new ValueConstraintCodedSnapshot({ includeInactive: 'yes' as never, values: [epithelialBranch()] })).toThrow(/boolean/);
  });

  it('reports composition only for a reference, an intersection or an exclude list', () => {
    const flat = define({ id: COMPOSED_ID, version: '1.0.0', values: [cls('CL_0000540', 'neuron'), epithelialBranch()] });
    expect(flat.rules.isComposed).toBe(false);
    expect(define({ id: COMPOSED_ID, version: '1.0.0', values: [ref(APPROVED_ID, '2.0.0')] }).rules.isComposed).toBe(true);
    expect(
      define({ id: COMPOSED_ID, version: '1.0.0', values: [epithelialBranch()], exclude: [cls('CL_0000540', 'neuron')] }).rules.isComposed,
    ).toBe(true);
    expect(composed().rules.isComposed).toBe(true);
  });

  it('distinguishes rules by exclude and keeps it through a clone', () => {
    const base = { datatype: ValueConstraintDatatype.IRI, values: [epithelialBranch()] };
    const without = new ValueConstraintRules(base);
    const withExclude = new ValueConstraintRules({ ...base, exclude: [cls('CL_0000540', 'neuron')] });
    expect(without.exclude).toEqual([]);
    expect(without.equals(withExclude)).toBe(false);
    expect(withExclude.clone().equals(withExclude)).toBe(true);
    expect(Object.isFrozen(withExclude.exclude)).toBe(true);
  });

  it('refuses exclude on a definition that is not IRI', () => {
    for (const datatype of [ValueConstraintDatatype.STRING, ValueConstraintDatatype.INT]) {
      expect(() => new ValueConstraintRules({ datatype, exclude: [cls('CL_0000540', 'neuron')] })).toThrow(
        '"exclude" is permitted only on an IRI value constraint at _valueConstraints/exclude.',
      );
    }
  });

  it('refuses a resolved snapshot and per-ontology exclusions in a definition', () => {
    const snapshot = new ValueConstraintCodedSnapshot({ includeInactive: false, values: [epithelialBranch()] });
    expect(
      () => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values: [ref(APPROVED_ID, '2.0.0').withResolved(snapshot)] }),
    ).toThrow(/without "resolved"/);
    const withExclusions = new ControlledTermOntologyBuilder()
      .withAcronym('CL')
      .withName('Cell Ontology')
      .withUri(new Iri('https://data.bioontology.org/ontologies/CL'))
      .withNumTerms(10)
      .withExclusions([OBO + 'CL_0000540'])
      .build();
    expect(() => new ValueConstraintRules({ datatype: ValueConstraintDatatype.IRI, values: [withExclusions] })).toThrow(
      /removes terms with "?exclude"?, not with "?exclusions"? on an ontology entry/,
    );
  });

  it('builds references from a definition, a reference or an identifier and version', () => {
    const fromDefinition = CedarBuilders.valueConstraintBuilder()
      .withSchemaName('References')
      .withDatatype(ValueConstraintDatatype.IRI)
      .addReference(approved())
      .addReference(withdrawn().toReference())
      .addReference(RETIRED_ID, '1.0.0')
      .build();
    expect(fromDefinition.rules.values.map((entry) => (entry as ValueConstraintCodedReference).key())).toEqual([
      `${APPROVED_ID}@2.0.0`,
      `${WITHDRAWN_ID}@1.1.0`,
      `${RETIRED_ID}@1.0.0`,
    ]);
    expect(() => CedarBuilders.valueConstraintBuilder().addReference(RETIRED_ID)).toThrow(/exact scalar version/);
    expect(() => CedarBuilders.valueConstraintBuilder().addExcludeReference(RETIRED_ID, 'latest')).toThrow(/never "latest"/);
  });
});

describe('the standalone codec refuses malformed composition', () => {
  type Edit = (rules: JsonNode) => void;
  const intersectionOf = (rules: JsonNode): JsonNode[] => listOf(listOf(rules, 'values')[0], 'of');
  const excluded = (rules: JsonNode): JsonNode => listOf(rules, 'exclude')[0];

  const cases: [string, Edit, RegExp][] = [
    [
      'a nested intersection',
      (rules) => intersectionOf(rules).push({ type: 'intersection', of: structuredClone(intersectionOf(rules)) }),
      /cannot itself be an intersection at \/(_valueConstraints\/)?values\/0\/of\/2/,
    ],
    ['an intersection of one operand', (rules) => intersectionOf(rules).pop(), /at least two operands/],
    ['an intersection with no "of"', (rules) => delete listOf(rules, 'values')[0].of, /at least two operands/],
    ['an intersection with a key beside "of"', (rules) => (listOf(rules, 'values')[0].label = 'x'), /label/],
    ['a reference to a template', (rules) => (excluded(rules).id = TEMPLATE_ID), /value-constraint/i],
    ['a reference without an id', (rules) => delete excluded(rules).id, /"id"/],
    ['a reference pinned to latest', (rules) => (excluded(rules).version = 'latest'), /latest/],
    ['a reference without a version', (rules) => delete excluded(rules).version, /version/],
    ['a reference with a numeric version', (rules) => (excluded(rules).version = 2), /version/],
    ['a reference with an inexact version', (rules) => (excluded(rules).version = '1.1'), /version/i],
    [
      'a reference carrying a resolved snapshot',
      (rules) => (excluded(rules).resolved = { includeInactive: false, values: [structuredClone(listOf(rules, 'values')[1])] }),
      /resolved/,
    ],
    ['a reference with an unknown key', (rules) => (excluded(rules).label = 'withdrawn'), /label/],
    ['an unknown operator', (rules) => (listOf(rules, 'values')[0].type = 'union'), /Unsupported entry type "union"/],
    ['an unknown operand operator', (rules) => (intersectionOf(rules)[0].type = 'difference'), /Unsupported entry type "difference"/],
    ['an empty exclude', (rules) => (rules.exclude = []), /exclude/],
    ['an exclude that is not a list', (rules) => (rules.exclude = excluded(rules)), /exclude/],
    [
      'per-ontology exclusions',
      (rules) => listOf(rules, 'values').push(ontologyWithExclusions()),
      /removes terms with "?exclude"?, not with "?exclusions"? on an ontology entry/,
    ],
  ];

  function ontologyWithExclusions(): JsonNode {
    return {
      type: 'ontology',
      sourceAcronym: 'CL',
      sourceName: 'Cell Ontology',
      exclusions: [OBO + 'CL_0000540'],
    };
  }

  it.each(cases)('refuses %s in JSON', (_label, edit, message) => {
    const json = definitionJson(composed());
    edit(vcOf(json));
    expect(() => readJsonDefinition(json)).toThrow(message);
    expect(SchemaArtifactValidator.validate(json).canSave).toBe(false);
  });

  it.each(cases)('refuses %s in YAML', (_label, edit, message) => {
    const yaml = YamlSourcePolicy.parse(DRAFT_MINIMAL_YAML) as JsonNode;
    edit(yaml);
    expect(() => readMinimalDefinition(yaml)).toThrow(message);
  });

  // An identifier names every version of a constraint, so another version of it is still itself.
  it.each(['1.0.0', '1.1.0'])('refuses a YAML constraint that refers to itself at version %s', (version) => {
    const yaml = YamlSourcePolicy.parse(DRAFT_MINIMAL_YAML) as JsonNode;
    yaml.id = COMPOSED_ID;
    excluded(yaml).id = COMPOSED_ID;
    excluded(yaml).version = version;
    expect(() => readMinimalDefinition(yaml)).toThrow('A value constraint cannot refer to itself at /exclude/0/id.');
    excluded(yaml).id = WITHDRAWN_ID;
    intersectionOf(yaml)[1] = { type: 'reference', id: COMPOSED_ID, version };
    expect(() => readMinimalDefinition(yaml)).toThrow('A value constraint cannot refer to itself at /values/0/of/1/id.');
  });

  it.each(['1.0.0', '1.1.0'])('refuses a JSON constraint that refers to itself at version %s', (version) => {
    const json = definitionJson(composed());
    json['@id'] = COMPOSED_ID;
    Object.assign(excluded(vcOf(json)), { id: COMPOSED_ID, version });
    const refusal = 'A value constraint cannot refer to itself at /_valueConstraints/exclude/0/id.';
    expect(() => readJsonDefinition(json)).toThrow(refusal);
    expect(() => JsonValueConstraintReader.getFebruary2024().readFromObject(json)).toThrow(refusal);
    excluded(vcOf(json)).id = WITHDRAWN_ID;
    intersectionOf(vcOf(json))[1] = { type: 'reference', id: COMPOSED_ID, version };
    expect(() => readJsonDefinition(json)).toThrow('A value constraint cannot refer to itself at /_valueConstraints/values/0/of/1/id.');
    // The Java validator admits the document, and its reader is what refuses it.
    expect(SchemaArtifactValidator.validate(json).canSave).toBe(true);
    delete json['@id'];
    expect(readJsonDefinition(json).at_id.getValue()).toBeNull();
  });

  it('refuses a reference to the constraint itself when only the spelling of its host differs', () => {
    const respelled = COMPOSED_ID.replace(/^https:\/\/[^/]+/, (origin) => origin.toUpperCase());
    expect(respelled).not.toBe(COMPOSED_ID);
    const json = definitionJson(composed());
    json['@id'] = COMPOSED_ID;
    excluded(vcOf(json)).id = respelled;
    expect(() => readJsonDefinition(json)).toThrow(/cannot refer to itself/);
    const yaml = YamlSourcePolicy.parse(DRAFT_MINIMAL_YAML) as JsonNode;
    yaml.id = COMPOSED_ID;
    excluded(yaml).id = respelled;
    expect(() => readMinimalDefinition(yaml)).toThrow(/cannot refer to itself/);
  });

  it.each([
    ['union', '/_valueConstraints/values/0/type'],
    ['Intersection', '/_valueConstraints/values/0/type'],
  ])('reports the unknown operator %s as unsupportedOperator', (type, path) => {
    const json = definitionJson(composed());
    listOf(vcOf(json), 'values')[0].type = type;
    expect(SchemaArtifactValidator.validate(json).findings).toContainEqual(expect.objectContaining({ code: 'unsupportedOperator', path }));
  });

  it('reports a nested intersection as unsupportedOperator', () => {
    const json = definitionJson(composed());
    const of = intersectionOf(vcOf(json));
    of.push({ type: 'intersection', of: structuredClone(of) });
    expect(SchemaArtifactValidator.validate(json).findings).toContainEqual(
      expect.objectContaining({ code: 'unsupportedOperator', path: '/_valueConstraints/values/0/of/2/type' }),
    );
  });

  it('refuses exclude on a string definition in JSON and YAML', () => {
    const json = definitionJson(define({ id: LABEL_ID, version: '1.0.0', values: [], datatype: ValueConstraintDatatype.STRING }));
    vcOf(json).exclude = [{ type: 'reference', id: WITHDRAWN_ID, version: '1.1.0' }];
    expect(() => readJsonDefinition(json)).toThrow('"exclude" is permitted only on an IRI value constraint at /_valueConstraints/exclude.');
    expect(SchemaArtifactValidator.validate(json).canSave).toBe(false);
    const yaml = {
      type: 'value-constraint',
      name: 'Labels',
      datatype: 'xsd:string',
      exclude: [{ type: 'reference', id: WITHDRAWN_ID, version: '1.1.0' }],
    };
    expect(() => readMinimalDefinition(yaml)).toThrow(/"exclude" is permitted only on an IRI value constraint/);
  });
});

describe('a field bound to a composed definition', () => {
  it('projects values and exclude, resolving every reference recursively', () => {
    const rules = boundField().valueConstraints;
    expect(rules.isComposed).toBe(true);
    expect([rules.ontologies, rules.classes, rules.branches]).toEqual([[], [], []]);
    expect(rules.includeInactive).toBe(false);

    const intersection = rules.values[0] as ValueConstraintCodedIntersection;
    const approvedRef = intersection.of[1] as ValueConstraintCodedReference;
    expect(approvedRef.resolved).not.toBeNull();
    // Each snapshot keeps its own definition's includeInactive, not the binding definition's.
    expect(approvedRef.resolved!.includeInactive).toBe(true);
    expect(entriesEqual(approvedRef.resolved!.values, approved().rules.values)).toBe(true);
    expect(codedEntryEquals(rules.values[1], cls('CL_0000540', 'neuron'))).toBe(true);

    const withdrawnRef = rules.exclude[0] as ValueConstraintCodedReference;
    const nested = withdrawnRef.resolved!.values[1] as ValueConstraintCodedReference;
    expect(nested.key()).toBe(`${RETIRED_ID}@1.0.0`);
    expect(entriesEqual(nested.resolved!.values, retired().rules.values)).toBe(true);
    expect(nested.resolved!.exclude).toEqual([]);
  });

  it('carries the snapshot resolveCodedSnapshot computes for each reference', () => {
    const rules = boundField().valueConstraints;
    const snapshot = ValueConstraintResolver.resolveCodedSnapshot(withdrawn(), registry());
    expect(snapshot.equals((rules.exclude[0] as ValueConstraintCodedReference).resolved!)).toBe(true);
    const whole = ValueConstraintResolver.resolveCodedSnapshot(composed(), registry());
    expect(entriesEqual(whole.values, rules.values)).toBe(true);
    expect(entriesEqual(whole.exclude, rules.exclude)).toBe(true);
  });

  it('writes the projection in JSON-LD, which the validator accepts and verification confirms', () => {
    const json = fieldJson(boundField());
    const rules = vcOf(json);
    expect([rules.ontologies, rules.valueSets, rules.classes, rules.branches]).toEqual([[], [], [], []]);
    const of = listOf(listOf(rules, 'values')[0], 'of');
    expect(of[1]).toEqual({
      type: 'reference',
      id: APPROVED_ID,
      version: '2.0.0',
      resolved: { includeInactive: true, values: listOf(vcOf(definitionJson(approved())), 'values') },
    });
    const resolvedExclude = listOf(rules, 'exclude')[0].resolved as JsonNode;
    expect(Object.keys(resolvedExclude)).toEqual(['includeInactive', 'values']);
    expect(listOf(resolvedExclude, 'values')[1].resolved).toEqual({
      includeInactive: false,
      values: listOf(vcOf(definitionJson(retired())), 'values'),
    });
    const result = SchemaArtifactValidator.validate(json, 'field');
    expect(result.findings).toEqual([]);
    expect(result.canSave).toBe(true);
    const read = readJsonField(json);
    expect(fieldJson(read)).toEqual(json);
    expect(() =>
      ValueConstraintResolver.verifyFieldProjection(read, ValueConstraintResolver.registryFrom([composed(), ...dependencies()])),
    ).not.toThrow();
  });

  it('writes a resolved exclude only where the snapshot excludes something', () => {
    const inner = define({
      id: WITHDRAWN_ID,
      version: '1.1.0',
      values: [epithelialBranch(2)],
      exclude: [cls('CL_0000082', 'epithelial cell of lung')],
    });
    const outer = define({ id: COMPOSED_ID, version: '1.0.0', values: [ref(WITHDRAWN_ID, '1.1.0')] });
    const json = fieldJson(boundField(outer, ValueConstraintResolver.registryFrom([inner])));
    const resolved = listOf(vcOf(json), 'values')[0].resolved as JsonNode;
    expect(Object.keys(resolved)).toEqual(['includeInactive', 'values', 'exclude']);
    expect(Object.hasOwn(vcOf(json), 'exclude')).toBe(false);
    expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(true);
    expect(fieldJson(readJsonField(json))).toEqual(json);
  });

  it('writes only the binding in YAML, and resolves the projection back from the definitions', () => {
    const field = boundField();
    const yaml = yamlWriters.getFieldWriterForField(field).getAsYamlString(field);
    const parsed = YamlSourcePolicy.parse(yaml) as JsonNode;
    expect(parsed.constraint).toEqual({ id: COMPOSED_ID, version: '1.0.0' });
    for (const key of ['values', 'exclude', 'resolved']) expect(yaml).not.toMatch(new RegExp(`^\\s*${key}:`, 'm'));
    const resolved = ValueConstraintResolver.resolveField(
      readYamlField(yaml),
      ValueConstraintResolver.registryFrom([composed(), ...dependencies()]),
    );
    expect(resolved.valueConstraints.isComposed).toBe(true);
    expect(entriesEqual(resolved.valueConstraints.values, field.valueConstraints.values)).toBe(true);
    expect(entriesEqual(resolved.valueConstraints.exclude, field.valueConstraints.exclude)).toBe(true);
  });

  it('resolves a bound field inside a template', () => {
    const unresolved = fieldBuilder().withValueConstraintRef(composed().toReference()).build();
    const template = CedarBuilders.templateBuilder()
      .withAtId(TEMPLATE_ID)
      .withSchemaName('Cells')
      .addChild(unresolved, unresolved.createDeploymentBuilder('cellType').build())
      .build();
    const resolved = ValueConstraintResolver.resolveTemplate(
      template,
      ValueConstraintResolver.registryFrom([composed(), ...dependencies()]),
    );
    const child = resolved.getChild('cellType') as ControlledTermField;
    expect(entriesEqual(child.valueConstraints.values, boundField().valueConstraints.values)).toBe(true);
  });

  it('keeps projecting a flat definition onto the grouped arrays alone', () => {
    const field = boundField(flatDefinition(), null);
    expect(field.valueConstraints.isComposed).toBe(false);
    expect(field.valueConstraints.values).toEqual([]);
    const json = fieldJson(field);
    expect(Object.hasOwn(vcOf(json), 'values')).toBe(false);
    expect(Object.hasOwn(vcOf(json), 'exclude')).toBe(false);
    expect(listOf(vcOf(json), 'classes')).toHaveLength(1);
    expect(listOf(vcOf(json), 'branches')).toHaveLength(1);
  });

  it('rebinds to a composed revision through a registry of its dependencies', () => {
    const field = boundField(flatDefinition('0.9.0'), null);
    expectResolutionError(() => ValueConstraintResolver.rebindField(field, composed()), 'UNKNOWN_REFERENCE');
    const rebound = ValueConstraintResolver.rebindField(field, composed(), registry());
    expect(rebound.valueConstraintRef!.equals(composed().toReference())).toBe(true);
    expect(entriesEqual(rebound.valueConstraints.values, boundField().valueConstraints.values)).toBe(true);
    expect(() => ValueConstraintResolver.rebindField(rebound, composed(), registry())).not.toThrow();
  });

  describe('verification', () => {
    function verify(json: JsonNode, reg: ValueConstraintRegistry = ValueConstraintResolver.registryFrom([composed(), ...dependencies()])) {
      return thrown(() => ValueConstraintResolver.verifyFieldProjection(readJsonField(json), reg));
    }

    const valueAt = (rules: JsonNode, index: number): JsonNode => listOf(rules, 'values')[index];
    const excludedAt = (rules: JsonNode): JsonNode => listOf(rules, 'exclude')[0];
    const resolvedOf = (entry: JsonNode): JsonNode => entry.resolved as JsonNode;

    it.each<[string, (rules: JsonNode) => void, string]>([
      [
        'a changed term in a resolved snapshot',
        (rules) => (listOf(resolvedOf(listOf(valueAt(rules, 0), 'of')[1]), 'values')[0].termIri = OBO + 'CL_0000001'),
        '/_valueConstraints/values',
      ],
      [
        'a resolved snapshot that admits inactive terms',
        (rules) => (resolvedOf(excludedAt(rules)).includeInactive = true),
        '/_valueConstraints/exclude',
      ],
      ['a dropped nested reference', (rules) => listOf(resolvedOf(excludedAt(rules)), 'values').pop(), '/_valueConstraints/exclude'],
      ['a dropped exclude', (rules) => delete rules.exclude, '/_valueConstraints/exclude'],
      [
        'an added intersection operand',
        (rules) => listOf(valueAt(rules, 0), 'of').push(structuredClone(valueAt(rules, 1))),
        '/_valueConstraints/values',
      ],
      ['a dropped value', (rules) => listOf(rules, 'values').pop(), '/_valueConstraints/values'],
      ['an admitted inactive state', (rules) => (rules.includeInactive = true), '/_valueConstraints/includeInactive'],
    ])('detects %s', (_label, tamper, path) => {
      const json = fieldJson(boundField());
      tamper(vcOf(json));
      const error = verify(json);
      expect(error).toBeInstanceOf(ValueConstraintVerificationError);
      expect((error as ValueConstraintVerificationError).path).toBe(path);
      const rule = path.split('/').pop();
      const diagnostic =
        rule === 'includeInactive'
          ? 'Projected includeInactive (true) does not match definition (false)'
          : `Projected ${rule}, or a resolved reference snapshot`;
      expect((error as ValueConstraintVerificationError).message).toContain(diagnostic);
    });

    it('detects a dependency whose published rules differ from the snapshot', () => {
      const json = fieldJson(boundField());
      const changed = define({
        id: APPROVED_ID,
        version: '2.0.0',
        includeInactive: true,
        values: [cls('CL_0000082', 'epithelial cell of lung')],
      });
      const error = verify(json, ValueConstraintResolver.registryFrom([composed(), changed, withdrawn(), retired()]));
      expect(error).toBeInstanceOf(ValueConstraintVerificationError);
      expect((error as ValueConstraintVerificationError).path).toBe('/_valueConstraints/values');
    });

    it('refuses to verify without the dependencies', () => {
      expectResolutionError(
        () => ValueConstraintResolver.verifyFieldProjection(boundField(), ValueConstraintResolver.registryFrom([composed()])),
        'UNKNOWN_REFERENCE',
        '/_valueConstraints/values/0/of/1/id',
      );
    });
  });

  describe('the JSON-LD field reader', () => {
    it.each<[string, (json: JsonNode) => void, RegExp]>([
      ['values on an unbound field', (json) => delete json._valueConstraintRef, /permitted only on a field bound to a value constraint/],
      ['exclude without values', (json) => delete vcOf(json).values, /"exclude" requires its "values"/],
      [
        'a grouped rule beside values',
        (json) => listOf(vcOf(json), 'classes').push(listOf(vcOf(fieldJson(boundField(flatDefinition(), null))), 'classes')[0]),
        /in "values" alone/,
      ],
      [
        'a projected reference without its snapshot',
        (json) => delete listOf(vcOf(json), 'exclude')[0].resolved,
        /must carry its resolved snapshot/,
      ],
      ['a snapshot without values', (json) => delete (listOf(vcOf(json), 'exclude')[0].resolved as JsonNode).values, /values/],
      ['an unknown operator', (json) => (listOf(vcOf(json), 'values')[1].type = 'union'), /Unsupported entry type "union"/],
      [
        'a nested intersection',
        (json) => listOf(listOf(vcOf(json), 'values')[0], 'of').push({ type: 'intersection', of: [] }),
        /cannot itself be an intersection/,
      ],
    ])('refuses %s', (_label, edit, message) => {
      const json = fieldJson(boundField());
      edit(json);
      expect(() => readJsonField(json)).toThrow(message);
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(false);
    });

    it('reports values on an unbound field as unsupportedOperator', () => {
      const json = fieldJson(boundField());
      delete json._valueConstraintRef;
      expect(SchemaArtifactValidator.validate(json, 'field').findings).toContainEqual(
        expect.objectContaining({ code: 'unsupportedOperator', path: '/_valueConstraints/values' }),
      );
    });

    it('refuses values on a bound field that is not controlled-term', () => {
      const label = define({ id: LABEL_ID, version: '1.0.0', values: [], datatype: ValueConstraintDatatype.STRING });
      const text = CedarBuilders.textFieldBuilder()
        .withAtId(FIELD_ID)
        .withSchemaName('Label')
        .withSchemaDescription('A label.')
        .withDescription('Label field schema')
        .withBoundValueConstraint(label)
        .build();
      const json = structuredClone(jsonWriters.getFieldWriterForField(text).getAsJsonNode(text));
      vcOf(json).values = [{ type: 'reference', id: APPROVED_ID, version: '2.0.0' }];
      expect(() => jsonReaders.getTemplateFieldReader().readFromObject(json)).toThrow(/permitted only on a bound controlled-term field/);
      expect(SchemaArtifactValidator.validate(json, 'field').canSave).toBe(false);
    });
  });

  describe('the YAML field reader', () => {
    function inlineYaml(): string {
      const field = fieldBuilder().addBranch(epithelialBranch()).build();
      return yamlWriters.getFieldWriterForField(field).getAsYamlString(field);
    }

    it('refuses a field-wide exclude on an inline field', () => {
      const yaml = inlineYaml() + 'exclude:\n  - type: reference\n    id: ' + WITHDRAWN_ID + '\n    version: 1.1.0\n';
      expect(() => readYamlField(yaml)).toThrow(/A field-wide "exclude" is permitted only in a standalone value constraint/);
    });

    it.each(['reference', 'intersection'])('refuses an inline %s entry', (type) => {
      const yaml = inlineYaml().replace(/type: branch/, `type: ${type}`);
      expect(() => readYamlField(yaml)).toThrow(`Composition operator "${type}" is permitted only in a standalone value constraint`);
    });

    it('refuses values stated on a bound field', () => {
      const field = boundField();
      const yaml =
        yamlWriters.getFieldWriterForField(field).getAsYamlString(field) +
        'values:\n  - type: reference\n    id: ' +
        APPROVED_ID +
        '\n    version: 2.0.0\n';
      expect(() => readYamlField(yaml)).toThrow(/A bound field takes its rules from "constraint" and states no "values"/);
    });
  });
});

describe('resolving a composed definition', () => {
  const project = (def: ValueConstraint, reg?: ValueConstraintRegistry, options?: ValueConstraintResolutionOptions) =>
    ValueConstraintResolver.projectToField(fieldBuilder().build(), def, '', reg, options);

  it('refuses a reference to itself', () => {
    const self = define({ id: COMPOSED_ID, version: '1.0.0', values: [epithelialBranch()], exclude: [ref(COMPOSED_ID, '1.0.0')] });
    expectResolutionError(() => project(self), 'CYCLIC_REFERENCE', '/_valueConstraints/exclude/0/id');
    expectResolutionError(() => ValueConstraintResolver.resolveCodedSnapshot(self), 'CYCLIC_REFERENCE');
  });

  it('refuses a cycle through another definition', () => {
    const a = define({ id: COMPOSED_ID, version: '1.0.0', values: [ref(APPROVED_ID, '2.0.0')] });
    const b = define({ id: APPROVED_ID, version: '2.0.0', values: [epithelialBranch(), ref(COMPOSED_ID, '1.0.0')] });
    const error = thrown(() => project(a, ValueConstraintResolver.registryFrom([b])));
    expect((error as ValueConstraintResolutionError).reason).toBe('CYCLIC_REFERENCE');
    expect((error as ValueConstraintResolutionError).path).toBe('/_valueConstraints/values/0/resolved/values/1/id');
    expect(error.message).toContain(`${COMPOSED_ID}@1.0.0 -> ${APPROVED_ID}@2.0.0 -> ${COMPOSED_ID}@1.0.0`);
  });

  it('finds a cycle and counts a revision once, whichever way a reference spells the id', () => {
    const respell = (id: string) => id.replace('https://', 'HTTPS://');
    const a = define({ id: COMPOSED_ID, version: '1.0.0', values: [ref(APPROVED_ID, '2.0.0')] });
    const b = define({ id: APPROVED_ID, version: '2.0.0', values: [epithelialBranch(), ref(respell(COMPOSED_ID), '1.0.0')] });
    expectResolutionError(
      () => project(a, ValueConstraintResolver.registryFrom([b])),
      'CYCLIC_REFERENCE',
      '/_valueConstraints/values/0/resolved/values/1/id',
    );
    const twice = define({
      id: COMPOSED_ID,
      version: '1.0.0',
      values: [ref(RETIRED_ID, '1.0.0')],
      exclude: [ref(respell(RETIRED_ID), '1.0.0')],
    });
    expect(() => project(twice, registry(), { maxDependencies: 1 })).not.toThrow();
  });

  it('accepts the same revision reached by two paths', () => {
    const shared = define({ id: COMPOSED_ID, version: '1.0.0', values: [ref(RETIRED_ID, '1.0.0')], exclude: [ref(WITHDRAWN_ID, '1.1.0')] });
    const field = project(shared, registry());
    const direct = (field.valueConstraints.values[0] as ValueConstraintCodedReference).resolved!;
    const nested = (
      (field.valueConstraints.exclude[0] as ValueConstraintCodedReference).resolved!.values[1] as ValueConstraintCodedReference
    ).resolved!;
    expect(direct.equals(nested)).toBe(true);
  });

  it('refuses a reference to a draft', () => {
    const draft = define({ id: APPROVED_ID, version: '2.0.0', values: [epithelialBranch()], status: BiboStatus.DRAFT });
    expectResolutionError(
      () => project(composed(), ValueConstraintResolver.registryFrom([draft, withdrawn(), retired()])),
      'NOT_PUBLISHED',
      '/_valueConstraints/values/0/of/1/id',
    );
  });

  it('refuses to bind a field to a draft composed definition', () => {
    expect(() => boundField(composed(BiboStatus.DRAFT))).toThrow(
      'Only a published value constraint can be bound to a controlled-term field.',
    );
    const unresolved = fieldBuilder().withValueConstraintRef(composed().toReference()).build();
    expectResolutionError(
      () =>
        ValueConstraintResolver.resolveField(
          unresolved,
          ValueConstraintResolver.registryFrom([composed(BiboStatus.DRAFT), ...dependencies()]),
        ),
      'NOT_PUBLISHED',
      '/_valueConstraintRef/id',
    );
  });

  it('refuses a reference to a definition that is not IRI', () => {
    const label = define({ id: APPROVED_ID, version: '2.0.0', values: [], datatype: ValueConstraintDatatype.STRING });
    expectResolutionError(
      () => project(composed(), ValueConstraintResolver.registryFrom([label, withdrawn(), retired()])),
      'INCOMPATIBLE_DATATYPE',
      '/_valueConstraints/values/0/of/1',
    );
    expectResolutionError(() => ValueConstraintResolver.resolveCodedSnapshot(label), 'INCOMPATIBLE_DATATYPE');
  });

  it('refuses an unknown reference, with or without a registry', () => {
    expectResolutionError(() => boundField(composed(), null), 'UNKNOWN_REFERENCE', '/_valueConstraints/values/0/of/1/id');
    expectResolutionError(
      () => project(composed(), ValueConstraintResolver.registryFrom([approved(), withdrawn()])),
      'UNKNOWN_REFERENCE',
      '/_valueConstraints/exclude/0/resolved/values/1/id',
    );
  });

  it('refuses a registry that answers with another revision', () => {
    const base = registry();
    const misfiled: ValueConstraintRegistry = {
      get: (id, version) => (id === APPROVED_ID ? define({ id, version: '2.0.1', values: [epithelialBranch()] }) : base.get(id, version)),
    };
    expectResolutionError(() => project(composed(), misfiled), 'VERSION_MISMATCH', '/_valueConstraints/values/0/of/1/version');
  });

  it('limits the depth of references', () => {
    const chain = define({ id: COMPOSED_ID, version: '1.0.0', values: [ref(WITHDRAWN_ID, '1.1.0')] });
    expect(() => project(chain, registry(), { maxDepth: 2 })).not.toThrow();
    expectResolutionError(
      () => project(chain, registry(), { maxDepth: 1 }),
      'DEPTH_LIMIT_EXCEEDED',
      '/_valueConstraints/values/0/resolved/values/1',
    );
  });

  it('still enforces maxDepth when a cached reference is reused deeper in a diamond graph', () => {
    // Root references WITHDRAWN directly at depth 1 (which reaches APPROVED at depth 2 and caches WITHDRAWN),
    // and also references an intermediate definition that reaches WITHDRAWN at depth 2 (pushing APPROVED to depth 3).
    const bridgeId = 'https://repo.metadatacenter.org/value-constraints/00000000-0000-4000-8000-000000000099';
    const bridge = define({ id: bridgeId, version: '1.0.0', values: [ref(WITHDRAWN_ID, '1.1.0')] });
    const diamond = define({
      id: COMPOSED_ID,
      version: '1.0.0',
      values: [ref(WITHDRAWN_ID, '1.1.0'), ref(bridgeId, '1.0.0')],
    });
    const base = registry();
    const diamondRegistry: ValueConstraintRegistry = {
      get: (id, version) => (id === bridgeId && version === '1.0.0' ? bridge : base.get(id, version)),
    };
    expect(() => project(diamond, diamondRegistry, { maxDepth: 3 })).not.toThrow();
    expectResolutionError(
      () => project(diamond, diamondRegistry, { maxDepth: 2 }),
      'DEPTH_LIMIT_EXCEEDED',
      '/_valueConstraints/values/1/resolved/values/0',
    );
  });

  it('limits the number of dependencies', () => {
    expect(() => project(composed(), registry(), { maxDependencies: 3 })).not.toThrow();
    expectResolutionError(() => project(composed(), registry(), { maxDependencies: 2 }), 'DEPENDENCY_LIMIT_EXCEEDED');
  });
});
