import {
  BiboStatus,
  BioportalTermType,
  CedarArtifactType,
  CedarBuilders,
  CedarJsonReaders,
  CedarReaders,
  CedarValueConstraintId,
  CedarWriters,
  ConstraintLinks,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermField,
  ControlledTermOntologyBuilder,
  ControlledTermVersion,
  ExactDecimal,
  Iri,
  JsonNode,
  NumberType,
  NumericField,
  NumericPolicy,
  NumericValue,
  RoundTrip,
  SchemaVersion,
  TemplateField,
  TemplateValueValidator,
  TemporalField,
  TemporalGranularity,
  TextField,
  TimeFormat,
  ValueConstraint,
  ValueConstraintCodedEntry,
  ValueConstraintDatatype as Datatype,
  ValueConstraintReference,
  ValueConstraintRegistry,
  ValueConstraintResolutionError,
  ValueConstraintResolver as Resolver,
  ValueConstraintVerificationError,
} from '../../../../../../src/index';
import { YamlSourcePolicy } from '../../../../../../src/org/metadatacenter/io/reader/yaml/YamlSourcePolicy';
import { ControlledTermAbstractValueConstraint } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/ControlledTermAbstractValueConstraint';

// Seeded generation. Every failure reports its seed; CEDAR_VC_FUZZ_SEED replays a different base seed.
const SEED_ENV = process.env.CEDAR_VC_FUZZ_SEED?.trim();
const BASE_SEED = SEED_ENV && Number.isInteger(Number(SEED_ENV)) ? Number(SEED_ENV) >>> 0 : 0x5eed2026;

function createRng(seed: number) {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
  const int = (min: number, max: number): number => min + (next() % (max - min + 1));
  const hex = (length: number): string => Array.from({ length }, () => (next() & 0xf).toString(16)).join('');
  const uuid = (): string => `${hex(8)}-${hex(4)}-4${hex(3)}-${(8 + (next() & 3)).toString(16)}${hex(3)}-${hex(12)}`;
  const pick = <T>(items: readonly T[]): T => items[int(0, items.length - 1)];
  const shuffle = <T>(items: readonly T[]): T[] => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(0, i);
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const semVer = (): string => {
    const [major, minor, patch] = [int(0, 25), int(0, 40), int(0, 99)];
    return `${major}.${minor}.${major + minor + patch === 0 ? 1 : patch}`; // 0.0.0 is not a valid version.
  };
  return {
    int,
    hex,
    pick,
    shuffle,
    semVer,
    bool: (probability = 0.5): boolean => next() / 0x100000000 < probability,
    vcId: (): string => `https://repo.metadatacenter.org/value-constraints/${uuid()}`,
    fieldId: (): string => `https://repo.metadatacenter.org/template-fields/${uuid()}`,
  };
}
type Rng = ReturnType<typeof createRng>;

function runSeeded(label: string, iterations: number, fn: (rng: Rng, index: number) => void): void {
  let salt = 2166136261;
  for (let i = 0; i < label.length; i++) salt = Math.imul(salt ^ label.charCodeAt(i), 16777619);
  for (let index = 0; index < iterations; index++) {
    const seed = (BASE_SEED ^ salt ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
    try {
      fn(createRng(seed), index);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(
        `[${label} | CEDAR_VC_FUZZ_SEED=${BASE_SEED} | case seed=${seed} (0x${seed.toString(16)}) | case=${index}/${iterations}] ${detail}`,
        { cause: error },
      );
    }
  }
}

function other<T>(generate: () => T, avoid: (value: T) => boolean): T {
  let value = generate();
  for (let attempt = 0; attempt < 100; attempt++) {
    if (!avoid(value)) return value;
    value = generate();
  }
  throw new Error('Unable to generate a distinct input');
}

// Value pools that a YAML or JSON layer could silently coerce.
const HARD_STRINGS = ['true', 'false', 'null', 'yes', 'no', 'on', 'off', '~', '01234', '+007', '1.0', '1e5', '0x10', '2026-07-01'].concat([
  'label: [alpha] #1 (μm)',
  'Spécimen "A/B" ~ 01',
]);
const HARD_ACRONYMS = ['007', 'TRUE', 'NULL', 'NO', '1.0', '2026', 'SYN-1', 'CL', 'OBI'];
const HARD_UNITS = ['%', '0.1', '1e-3', 'true', 'null', 'mg/dL: [net]', 'μm', '0042'];
const HARD_DATES = ['2026-07-01', '2025-12-31', '2024-02-29', '2026-01-09', '2027-11-15'];
const HARD_DECLARED_VERSIONS = ['2026-07-01', '1.0', '01.02', 'true', 'false', '0042', 'v2.0-rc:1'];
const HARD_REGEXES = ['^SP-[0-9]{2,6}$', '^(true|false|null)-[0-9]+$', '^[A-Z]{2}:[0-9]{4}$', '^0+[1-9][0-9]*$'];
const SOURCE_SYSTEMS = ['bioportal', 'ols', 'terminology-custom'];
const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Independent expected data, generated without the library and only then built into model objects.
const FAMILIES = ['text', 'numeric', 'iri', 'temporal'] as const;
type Family = (typeof FAMILIES)[number];
const KINDS = ['ontology', 'class', 'branch'] as const;
type Kind = (typeof KINDS)[number];
const ARRAY_KEY: Record<Kind, string> = { ontology: 'ontologies', class: 'classes', branch: 'branches' };
const KIND_FIELDS: Record<Kind, string[]> = {
  ontology: ['acronym', 'name', 'numTerms', 'exclusions'],
  class: ['source', 'prefLabel', 'label'],
  branch: ['source', 'acronym', 'name', 'maxDepth'],
};

type PinSpec = { id: string; effectiveDate: string | null; declaredVersion: string | null };
type EntrySpec = {
  // Only an ontology may state no URI: its service address is retired.
  uri: string | null;
  iri: string | null;
  sourceSystem: string | null;
  version: PinSpec | null;
  links: ConstraintLinks | null;
} & (
  | { kind: 'ontology'; acronym: string; name: string; numTerms: number | null; exclusions: string[] }
  | { kind: 'class'; source: string; termType: BioportalTermType; prefLabel: string; label: string }
  | { kind: 'branch'; source: string; acronym: string; name: string; maxDepth: number }
);
type EntryOf<K extends Kind> = Extract<EntrySpec, { kind: K }>;
interface DefSpec {
  id: string;
  version: string;
  status: BiboStatus;
  name: string;
  description: string;
  language: string | null;
  datatype: Datatype;
  minLength: number | null;
  maxLength: number | null;
  regex: string | null;
  minValue: NumericValue | null;
  maxValue: NumericValue | null;
  decimalPlaces: number | null;
  unit: string | null;
  codedEntries: EntrySpec[];
  /** The field-wide exclude list of an IRI definition. */
  excludedEntries: EntrySpec[];
}
type Rules = Partial<DefSpec> & { datatype: Datatype };

function pinSpec(rng: Rng): PinSpec {
  // Half the pins are all-digit hashes, which a YAML layer could coerce to a number.
  const id = rng.bool() ? `000${Array.from({ length: 61 }, () => rng.int(0, 9)).join('')}` : rng.hex(64);
  const effectiveDate = rng.bool(0.8) ? rng.pick(HARD_DATES) : null;
  return { id, effectiveDate, declaredVersion: rng.bool(0.8) ? rng.pick(HARD_DECLARED_VERSIONS) : null };
}
/** Deliberately unsorted exclusions, with fragments and colons, to check that order is preserved. */
function exclusionSpec(rng: Rng, namespace: string, minCount: number): string[] {
  return Array.from(
    { length: rng.int(minCount, 3) },
    (_, i) =>
      `https://example.org/${namespace}` +
      (i % 2 === 0 ? `#Term_${rng.int(50, 99)}_${rng.hex(4)}` : `/item/${rng.int(1, 49)}:${rng.hex(4)}`),
  );
}

type EntryOptions = { pinned?: boolean; acronym?: string; sourceSystem?: string | null };
function entrySpec<K extends Kind>(rng: Rng, kind: K, options: EntryOptions = {}): EntryOf<K> {
  const pinned = options.pinned ?? rng.bool(0.65);
  const slug = rng.hex(8);
  const landingPage = `https://example.org/catalog/${slug}`;
  const common = {
    iri: rng.bool(0.7) ? `https://example.org/ontology/${rng.hex(6)}` : null,
    sourceSystem: options.sourceSystem !== undefined ? options.sourceSystem : rng.bool(0.75) ? rng.pick(SOURCE_SYSTEMS) : null,
    version: pinned ? pinSpec(rng) : null,
    links: rng.bool() ? null : rng.bool(0.6) ? { landingPage, icon: `https://example.org/icons/${slug}.svg` } : { landingPage },
  };
  const acronym = options.acronym ?? rng.pick(HARD_ACRONYMS);
  const name = rng.pick(HARD_STRINGS);
  let entry: EntrySpec;
  if (kind === 'ontology') {
    // A newly built ontology states no service address. A stored one may state a BioPortal address or
    // one outside BioPortal, and a standalone definition keeps either through every form.
    const address = rng.int(0, 2);
    const uri =
      address === 0
        ? null
        : address === 1
          ? `https://data.bioontology.org/ontologies/${acronym}`
          : `https://example.org/ontologies/${acronym}/${rng.hex(4)}`;
    const numTerms = rng.bool(0.7) ? rng.int(0, 50000) : null;
    // Per-ontology exclusions are retired on standalone definitions. The field-wide exclude replaces them.
    entry = { ...common, kind: 'ontology', acronym, name, uri, numTerms, exclusions: [] };
  } else if (kind === 'class') {
    const uri = `https://example.org/terms/${rng.hex(6)}#C_${rng.int(100, 999)}`;
    const termType = rng.bool(0.7) ? BioportalTermType.ONTOLOGY_CLASS : BioportalTermType.VALUE;
    const label = rng.bool() ? `${name} [display:${rng.int(1, 99)}]` : name;
    entry = { ...common, kind: 'class', source: acronym, uri, termType, prefLabel: name, label };
  } else {
    const uri = `https://example.org/branches/${rng.hex(6)}#B_${rng.int(1, 999)}`;
    entry = { ...common, kind: 'branch', source: rng.pick(HARD_STRINGS), acronym, name, uri, maxDepth: rng.pick([0, 1, 2, 3, 7]) };
  }
  return entry as unknown as EntryOf<K>;
}

function numericRules(rng: Rng): Rules {
  const unit = rng.bool(0.7) ? rng.pick(HARD_UNITS) : null;
  const range = (datatype: Datatype, lo: number | string, hi: number | string, decimalPlaces: number | null): Rules => ({
    datatype,
    minValue: NumericPolicy.value(lo),
    maxValue: NumericPolicy.value(hi),
    decimalPlaces,
    unit,
  });
  const integral = (datatype: Datatype, min: number, max: number, places: number | null): Rules => {
    const lo = rng.int(min, 0);
    return range(datatype, lo, rng.int(lo, max), places);
  };
  const choice = rng.int(0, 6);
  if (choice === 0) return range(Datatype.DECIMAL, '-12345678901234567890.75', '12345678901234567890.125', 3);
  if (choice === 1) return range(Datatype.LONG, '-9007199254740995', '9007199254740993', rng.bool() ? 0 : null);
  if (choice === 2) return integral(Datatype.BYTE, -128, 127, null);
  if (choice === 3) return integral(Datatype.SHORT, -32768, 32767, rng.bool() ? 0 : null);
  if (choice === 4) return integral(Datatype.INT, -100000, 100000, null);
  const places = rng.int(0, 4);
  const lo = rng.int(-5000, 5000);
  return range(choice === 5 ? Datatype.DOUBLE : Datatype.DECIMAL, lo / 10 ** places, (lo + rng.int(0, 10000)) / 10 ** places, places);
}

function defSpec(rng: Rng, family: Family, overrides: Partial<DefSpec> = {}): DefSpec {
  const base = {
    id: rng.vcId(),
    version: rng.semVer(),
    status: BiboStatus.PUBLISHED,
    name: rng.pick(HARD_STRINGS),
    description: rng.bool(0.8) ? rng.pick(HARD_STRINGS) : '',
    language: rng.bool(0.6) ? rng.pick(LANGUAGES) : null,
    minLength: null,
    maxLength: null,
    regex: null,
    minValue: null,
    maxValue: null,
    decimalPlaces: null,
    unit: null,
    codedEntries: [],
    excludedEntries: [],
  };
  let rules: Rules;
  if (family === 'text') {
    const minLength = rng.bool(0.75) ? rng.int(0, 20) : null;
    const maxLength = rng.bool(0.75) ? (minLength ?? 1) + rng.int(0, 40) : null;
    rules = { datatype: Datatype.STRING, minLength, maxLength, regex: rng.bool(0.6) ? rng.pick(HARD_REGEXES) : null };
  } else if (family === 'numeric') {
    rules = numericRules(rng);
  } else if (family === 'temporal') {
    rules = { datatype: rng.pick([Datatype.DATE, Datatype.TIME, Datatype.DATETIME]) };
  } else {
    rules = { datatype: Datatype.IRI, codedEntries: Array.from({ length: rng.int(1, 5) }, () => entrySpec(rng, rng.pick(KINDS))) };
  }
  return { ...base, ...rules, ...overrides };
}

/** The setters every coded-entry builder shares. Each mutates its builder, so the calls need no chain. */
interface EntryBuilder {
  withUri(uri: Iri | null): unknown;
  withIri(iri: Iri | null): unknown;
  withSourceSystem(sourceSystem: string | null): unknown;
  withVersion(version: ControlledTermVersion | null): unknown;
  withLinks(links: ConstraintLinks | null): unknown;
  build(): ValueConstraintCodedEntry;
}
function buildEntry(spec: EntrySpec): ValueConstraintCodedEntry {
  const builder: EntryBuilder =
    spec.kind === 'ontology'
      ? new ControlledTermOntologyBuilder()
          .withAcronym(spec.acronym)
          .withName(spec.name)
          .withNumTerms(spec.numTerms)
          .withExclusions(spec.exclusions)
      : spec.kind === 'class'
        ? new ControlledTermClassBuilder()
            .withSource(spec.source)
            .withType(spec.termType)
            .withPrefLabel(spec.prefLabel)
            .withLabel(spec.label)
        : new ControlledTermBranchBuilder()
            .withSource(spec.source)
            .withAcronym(spec.acronym)
            .withName(spec.name)
            .withMaxDepth(spec.maxDepth);
  const pin = spec.version;
  builder.withUri(spec.uri === null ? null : new Iri(spec.uri));
  builder.withIri(spec.iri === null ? null : new Iri(spec.iri));
  builder.withSourceSystem(spec.sourceSystem);
  builder.withVersion(pin && new ControlledTermVersion(pin.id, pin.effectiveDate, pin.declaredVersion));
  builder.withLinks(spec.links);
  return builder.build();
}

function buildDef(spec: DefSpec): ValueConstraint {
  const builder = CedarBuilders.valueConstraintBuilder()
    .withAtId(spec.id)
    .withVersion(spec.version)
    .withStatus(spec.status)
    .withSchemaName(spec.name)
    .withSchemaDescription(spec.description)
    .withLanguage(spec.language)
    .withDatatype(spec.datatype);
  if (spec.datatype.isText()) builder.withMinLength(spec.minLength).withMaxLength(spec.maxLength).withRegex(spec.regex);
  if (spec.datatype.isNumeric()) {
    builder.withMinValue(spec.minValue).withMaxValue(spec.maxValue).withDecimalPlaces(spec.decimalPlaces).withUnit(spec.unit);
  }
  spec.codedEntries.forEach((entry) => builder.addValue(buildEntry(entry)));
  spec.excludedEntries.forEach((entry) => builder.addExclude(buildEntry(entry)));
  return builder.build();
}

/** The setters every bindable field builder shares. Each mutates its builder, so the calls need no chain. */
interface RefFieldBuilder {
  withAtId(id: string): unknown;
  withSchemaName(name: string): unknown;
  withSchemaDescription(description: string): unknown;
  withValueConstraintRef(ref: ValueConstraintReference): unknown;
  build(): TemplateField;
}
function unresolvedField(rng: Rng, spec: Pick<DefSpec, 'id' | 'version' | 'datatype'>): TemplateField {
  const { datatype } = spec;
  let builder: RefFieldBuilder;
  if (datatype.isTemporal()) {
    // Granularity, time format and time zone belong to the field, not to the definition.
    const { YEAR, MONTH, DAY, HOUR, MINUTE, SECOND } = TemporalGranularity;
    const date = datatype.equals(Datatype.DATE);
    const granularity = rng.pick(date ? [YEAR, MONTH, DAY] : [HOUR, MINUTE, SECOND]);
    const temporal = CedarBuilders.temporalFieldBuilder().withTemporalGranularity(granularity);
    if (!date) temporal.withInputTimeFormat(rng.pick([TimeFormat.H24, TimeFormat.H12])).withTimezoneEnabled(rng.bool());
    builder = temporal;
  } else {
    builder = datatype.isText()
      ? CedarBuilders.textFieldBuilder()
      : datatype.isNumeric()
        ? CedarBuilders.numericFieldBuilder()
        : CedarBuilders.controlledTermFieldBuilder();
  }
  builder.withAtId(rng.fieldId());
  builder.withSchemaName(rng.pick(HARD_STRINGS));
  builder.withSchemaDescription(rng.pick(HARD_STRINGS));
  builder.withValueConstraintRef(ValueConstraintReference.of(spec.id, spec.version));
  return builder.build();
}

// Assertions against the expected data.
function expectNumber(actual: NumericValue | null, expected: NumericValue | null): void {
  expect(actual === null).toBe(expected === null);
  if (actual === null || expected === null) return;
  expect(NumericPolicy.compare(actual, expected)).toBe(0);
  if (ExactDecimal.isExact(expected)) expect(ExactDecimal.isExact(actual)).toBe(true);
}
/** A coded entry in the expected-spec shape, read from the model's own properties. */
function entryView(coded: ValueConstraintCodedEntry): Record<string, unknown> {
  // The generated definitions are flat, so every entry carries the shared source keys.
  const entry = coded as ControlledTermAbstractValueConstraint;
  const raw = entry as unknown as Record<string, unknown>;
  // ControlledTermOntology -> ontology, ControlledTermValueSet -> valueSet, and so on.
  const kind = KINDS.find((k) => entry.className.toLowerCase() === `controlledterm${k.toLowerCase()}`)!;
  const pin = entry.version;
  const view: Record<string, unknown> = {
    kind,
    uri: (raw.uri as Iri | null)?.getValue() ?? null,
    iri: entry.iri === null || entry.iri.isEmpty() ? null : entry.iri.getValue(),
    sourceSystem: entry.sourceSystem,
    links: entry.links,
    version: pin && { id: pin.id, effectiveDate: pin.effectiveDate, declaredVersion: pin.declaredVersion },
  };
  KIND_FIELDS[kind].forEach((key) => (view[key] = raw[key]));
  if (kind === 'class') view.termType = raw.type;
  return view;
}

function expectRules(actual: ValueConstraint, expected: DefSpec): void {
  const rules = actual.rules;
  expect(rules.datatype.equals(expected.datatype)).toBe(true);
  expect([rules.minLength, rules.maxLength, rules.regex]).toEqual([expected.minLength, expected.maxLength, expected.regex]);
  expectNumber(rules.minValue, expected.minValue);
  expectNumber(rules.maxValue, expected.maxValue);
  expect([rules.decimalPlaces, rules.unit]).toEqual([expected.decimalPlaces, expected.unit]);
  // Exact count, order, kind, fields, release pin and links of every coded and excluded entry.
  expect(rules.values.map(entryView)).toEqual(expected.codedEntries);
  expect(rules.exclude.map(entryView)).toEqual(expected.excludedEntries);
}
function expectDefinition(actual: ValueConstraint, expected: DefSpec): void {
  const { id, version, status, name, description, language } = expected;
  expect([actual.at_id.getValue(), actual.pav_version.getValue(), actual.bibo_status]).toEqual([id, version, status]);
  expect([actual.schema_name, actual.schema_description, actual.language.getValue()]).toEqual([name, description, language]);
  expectRules(actual, expected);
}
function expectResolution(fn: () => unknown, reason: string, path?: string): void {
  let caught: unknown = null;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ValueConstraintResolutionError);
  const actual = caught as ValueConstraintResolutionError;
  expect([actual.reason, path === undefined ? undefined : actual.path]).toEqual([reason, path]);
}

// JSON helpers. `edited` returns a structured clone, so the readers also see structured-clone input.
function obj(value: unknown): JsonNode {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value as JsonNode;
}
function objs(value: unknown): JsonNode[] {
  if (!Array.isArray(value)) throw new Error('Expected a JSON array.');
  return value.map(obj);
}
function edited(node: JsonNode, edit: (copy: JsonNode) => void): JsonNode {
  const copy = structuredClone(node);
  edit(copy);
  return copy;
}
const vcOf = (node: JsonNode): JsonNode => obj(node._valueConstraints);
const ownKeys = (node: JsonNode, keys: string[]): string[] => keys.filter((key) => Object.hasOwn(node, key));
const ofKind = <K extends Kind>(entries: readonly EntrySpec[], kind: K): EntryOf<K>[] =>
  entries.filter((entry): entry is EntryOf<K> => entry.kind === kind);

describe('ValueConstraint seeded property and fuzz tests', () => {
  const [jsonWriters, yamlWriters] = [CedarWriters.json().getStrict(), CedarWriters.yaml().getStrict()];
  const [jsonReaders, yamlReaders] = [CedarReaders.json().getStrict(), CedarReaders.yaml().getStrict()];
  const [vcJsonWriter, vcYamlWriter] = [jsonWriters.getValueConstraintWriter(), yamlWriters.getValueConstraintWriter()];
  const [vcJsonReader, vcYamlReader] = [jsonReaders.getValueConstraintReader(), yamlReaders.getValueConstraintReader()];
  const vcCompactReader = CedarReaders.yaml().getStrictForCompact().getValueConstraintReader();
  const fieldJson = (field: TemplateField): JsonNode => jsonWriters.getFieldWriterForField(field).getAsJsonNode(field);
  const readField = (node: JsonNode): TemplateField => jsonReaders.getTemplateFieldReader().readFromObject(node).field;
  const expectTampered = (node: JsonNode, registry: ValueConstraintRegistry): void =>
    expect(() => Resolver.verifyFieldProjection(readField(node), registry)).toThrow(ValueConstraintVerificationError);
  const only = (id: string, version: string, definition: ValueConstraint): ValueConstraintRegistry => ({
    get: (requestedId: string, requestedVersion: string) => (requestedId === id && requestedVersion === version ? definition : undefined),
  });

  describe('Resolver reference mismatch rejection (valid & invalid)', () => {
    it('accepts exact published bindings and rejects ID_MISMATCH, VERSION_MISMATCH, UNKNOWN_REFERENCE, NOT_PUBLISHED, and INCOMPATIBLE_DATATYPE', () => {
      runSeeded('resolver-reference-mismatch', 32, (rng) => {
        const family = rng.pick(FAMILIES);
        const spec = defSpec(rng, family);
        const ref = ValueConstraintReference.of(spec.id, spec.version);
        const wrongIdDef = buildDef({ ...spec, id: other(rng.vcId, (id) => id === spec.id) });
        const wrongVersionDef = buildDef({ ...spec, version: other(rng.semVer, (version) => version === spec.version) });
        const field = unresolvedField(rng, spec);
        const template = CedarBuilders.templateBuilder()
          .withSchemaName('Seeded resolver template')
          .withSchemaDescription('Checks exact reference matching')
          .addChild(field, field.createDeploymentBuilder('boundChild').build())
          .build();
        const registry = Resolver.registryFrom([buildDef(spec)]);
        const resolved = Resolver.resolveField(field, registry);
        expect([resolved.valueConstraintRef?.equals(ref), resolved.isUnresolvedValueConstraint()]).toEqual([true, false]);
        expect(() => Resolver.verifyFieldProjection(resolved, registry)).not.toThrow();
        expect(() => Resolver.verifyArtifactProjections(Resolver.resolveTemplate(template, registry), registry)).not.toThrow();
        // A registry or caller that returns the wrong @id or pav:version for the requested pair is refused.
        for (const [wrong, reason, key] of [
          [wrongIdDef, 'ID_MISMATCH', 'id'],
          [wrongVersionDef, 'VERSION_MISMATCH', 'version'],
        ] as const) {
          const lying = only(spec.id, spec.version, wrong);
          expectResolution(() => Resolver.resolveField(field, lying), reason, `/_valueConstraintRef/${key}`);
          expectResolution(() => Resolver.resolveTemplate(template, lying), reason, `/properties/boundChild/_valueConstraintRef/${key}`);
          expectResolution(() => Resolver.projectToField(field, wrong), reason);
        }
        // The exact pair is absent, unpublished, or published for another family.
        const draftDef = buildDef({ ...spec, status: BiboStatus.DRAFT });
        const crossDef = buildDef(defSpec(rng, rng.pick(FAMILIES.filter((f) => f !== family)), { id: spec.id, version: spec.version }));
        const refusals = [
          [[wrongIdDef, wrongVersionDef], 'UNKNOWN_REFERENCE'],
          [[draftDef], 'NOT_PUBLISHED'],
          [[crossDef], 'INCOMPATIBLE_DATATYPE'],
        ] as const;
        for (const [defs, reason] of refusals) expectResolution(() => Resolver.resolveField(field, Resolver.registryFrom(defs)), reason);
      });
    });

    it('rejects malformed or coerced reference shapes across seeded invalid inputs', () => {
      runSeeded('invalid-reference-shapes', 25, (rng) => {
        const id = rng.vcId();
        const version = rng.semVer();
        const badNodes: unknown[] = [null, 'not-an-object', [id, version], { id }, { version }, { id, version, extra: 'unexpected' }];
        for (const badVersion of ['latest', '0.0.0', '01.2.3', '1.0', 1.2, true, { id: version }])
          badNodes.push({ id, version: badVersion });
        for (const badId of [rng.fieldId(), `${id}?version=${version}`, `${id}#frag`]) badNodes.push({ id: badId, version });
        for (const node of badNodes) expect(() => ValueConstraintReference.fromNode(node)).toThrow();
        const candidates = [id, `${id}?rev=1`, rng.fieldId()];
        expect(candidates.map((candidate) => CedarValueConstraintId.isValidValueConstraintId(candidate))).toEqual([true, false, false]);
      });
    });
  });

  describe('Exclusion and coded operand semantics (valid & invalid)', () => {
    it('preserves a field-wide exclude, same-acronym multi-system operands, and finite depths across JSON, YAML, and composed bound projections', () => {
      runSeeded('exclusion-and-operand-semantics', 28, (rng) => {
        const acronym = rng.pick(HARD_ACRONYMS);
        const entries: EntrySpec[] = rng.shuffle([
          entrySpec(rng, 'ontology', { acronym, sourceSystem: 'bioportal' }),
          entrySpec(rng, 'class', { acronym, sourceSystem: 'ols' }),
          entrySpec(rng, 'class', { acronym, sourceSystem: 'bioportal' }),
          entrySpec(rng, 'branch', { acronym }),
        ]);
        const excludedEntries: EntrySpec[] = rng.shuffle([entrySpec(rng, 'class', { acronym }), entrySpec(rng, 'branch')]);
        const spec = defSpec(rng, 'iri', { codedEntries: entries, excludedEntries });
        const def = buildDef(spec);
        expect(def.rules.isComposed).toBe(true);
        // Standalone JSON text, then YAML text, against the expected data. No ontology states exclusions.
        const definitionJson = vcJsonWriter.getAsJsonNode(def);
        expect(objs(vcOf(definitionJson).values).filter((entry) => Object.hasOwn(entry, 'exclusions'))).toEqual([]);
        expect(objs(vcOf(definitionJson).exclude)).toHaveLength(excludedEntries.length);
        const fromJson = vcJsonReader.readFromString(vcJsonWriter.getAsJsonString(def)).valueConstraint;
        expectRules(fromJson, spec);
        expectRules(vcYamlReader.readFromString(vcYamlWriter.getAsYamlString(fromJson)).valueConstraint, spec);
        // A bound ControlledTermField carries the composed projection: values and exclude exactly as the
        // definition states them, empty grouped arrays, and no actions.
        const registry = Resolver.registryFrom([def]);
        const resolved = Resolver.resolveField(unresolvedField(rng, spec), registry) as ControlledTermField;
        Resolver.verifyFieldProjection(resolved, registry);
        const bound = fieldJson(resolved);
        expect(ownKeys(vcOf(bound), ['actions'])).toEqual([]);
        expect(vcOf(bound).values).toEqual(vcOf(definitionJson).values);
        expect(vcOf(bound).exclude).toEqual(vcOf(definitionJson).exclude);
        for (const kind of KINDS) expect(vcOf(bound)[ARRAY_KEY[kind]]).toEqual([]);
        const reread = readField(bound) as ControlledTermField;
        Resolver.verifyFieldProjection(reread, registry);
        expect(fieldJson(reread)).toEqual(bound);
        // Tampering with an excluded entry, the order of the values, or a branch depth fails verification.
        const branchAt = entries.findIndex((entry) => entry.kind === 'branch');
        expectTampered(
          edited(bound, (n) => (vcOf(n).exclude = objs(vcOf(n).exclude).slice(1))),
          registry,
        );
        expectTampered(
          edited(bound, (n) => (vcOf(n).values = [...objs(vcOf(n).values)].reverse())),
          registry,
        );
        expectTampered(
          edited(bound, (n) => (objs(vcOf(n).values)[branchAt].termMaxDepth = Number(objs(vcOf(n).values)[branchAt].termMaxDepth) + 1)),
          registry,
        );
      });
    });

    it('rejects per-ontology exclusions, a malformed field-wide exclude, unsupported operators, and invalid branch depth', () => {
      runSeeded('invalid-exclusion-and-operands', 20, (rng) => {
        const codedEntries: EntrySpec[] = [entrySpec(rng, 'ontology'), entrySpec(rng, 'class'), entrySpec(rng, 'branch')];
        const def = buildDef(defSpec(rng, 'iri', { codedEntries }));
        const json = vcJsonWriter.getAsJsonNode(def);
        const yaml = vcYamlWriter.getYamlAsJsonNode(def);
        const jsonValues = (node: JsonNode): JsonNode[] => objs(vcOf(node).values);
        const readJson = (node: JsonNode) => vcJsonReader.readFromObject(node);
        const excluded = ['https://example.org/excluded#1'];
        // A field-wide exclude of bare IRIs, or an empty one, is refused in JSON and in YAML. Its entries are coded entries.
        for (const exclude of [excluded, []]) {
          expect(() => readJson(edited(json, (n) => (vcOf(n).exclude = exclude)))).toThrow(/exclude/i);
          expect(() => vcYamlReader.readFromObject(edited(yaml, (n) => (n.exclude = exclude)))).toThrow(/exclude/i);
        }
        // Exclusions on any entry, a well-formed ontology list included, are refused in JSON, structured-clone YAML objects and YAML text.
        const wellFormed = exclusionSpec(rng, `ont/${rng.hex(4)}`, 1);
        expect(() => readJson(edited(json, (n) => (jsonValues(n)[0].exclusions = wellFormed)))).toThrow(/exclusions/i);
        expect(() => vcYamlReader.readFromObject(edited(yaml, (n) => (objs(n.values)[0].exclusions = wellFormed)))).toThrow(/exclusions/i);
        for (const index of [1, 2]) {
          expect(() => readJson(edited(json, (n) => (jsonValues(n)[index].exclusions = excluded)))).toThrow(/exclusions/i);
          const badYaml = edited(yaml, (n) => (objs(n.values)[index].exclusions = excluded));
          expect(() => vcYamlReader.readFromObject(badYaml)).toThrow(/exclusions/i);
          expect(() => vcYamlReader.readFromString(JSON.stringify(badYaml))).toThrow(/exclusions/i);
        }
        // Malformed exclusions on an ontology: not a list, an empty string, or not a string.
        const target = 0;
        for (const payload of ['https://example.org/not-a-list', [''], [123], [true], { a: 'b' }]) {
          expect(() => readJson(edited(json, (n) => (jsonValues(n)[target].exclusions = payload)))).toThrow();
        }
        // Unsupported operators (including valueSet), an empty values list, and a negative or non-integer branch depth.
        for (const operator of ['intersection', 'reference', 'union', 'valueSet', 'future-op']) {
          expect(() => readJson(edited(json, (n) => (vcOf(n).values = [{ type: operator }])))).toThrow();
        }
        expect(() => readJson(edited(json, (n) => (vcOf(n).values = [])))).toThrow(/nonempty/i);
        for (const depth of [-1, -rng.int(2, 50), 1.5, '2']) {
          expect(() => readJson(edited(json, (n) => (jsonValues(n)[2].termMaxDepth = depth)))).toThrow();
        }
      });
    });
  });

  describe('Controlled term release substitution (valid & invalid)', () => {
    it('supports pinned vs latest releases, substitutes releases across revisions, and rejects silent pin tampering or revision substitution', () => {
      runSeeded('controlled-term-release-substitution', 28, (rng) => {
        const pinned = entrySpec(rng, rng.pick(KINDS), { pinned: true });
        const unpinned = entrySpec(rng, rng.pick(KINDS), { pinned: false });
        const pinA = pinned.version!;
        const releaseB = other(
          () => pinSpec(rng),
          (pin) => pin.id === pinA.id,
        );
        const specV1 = defSpec(rng, 'iri', { language: null, codedEntries: [pinned, unpinned] });
        // Revision v2 substitutes release B for A and pins the formerly unpinned entry.
        const v2 = other(rng.semVer, (version) => version === specV1.version);
        const specV2 = {
          ...specV1,
          version: v2,
          codedEntries: [
            { ...pinned, version: releaseB },
            { ...unpinned, version: pinSpec(rng) },
          ],
        };
        const [defV1, defV2] = [buildDef(specV1), buildDef(specV2)];
        const registry = Resolver.registryFrom([defV1, defV2]);
        // `version: latest` reads as unpinned in JSON and YAML objects; pinned dates, digit hashes and "1.0" stay exact strings.
        const formats: Array<[JsonNode, (node: JsonNode) => JsonNode[], (node: JsonNode) => ValueConstraint]> = [
          [vcJsonWriter.getAsJsonNode(defV1), (n) => objs(vcOf(n).values), (n) => vcJsonReader.readFromObject(n).valueConstraint],
          [vcYamlWriter.getYamlAsJsonNode(defV1), (n) => objs(n.values), (n) => vcYamlReader.readFromObject(n).valueConstraint],
        ];
        for (const [node, values, read] of formats) expectRules(read(edited(node, (n) => (values(n)[1].version = 'latest'))), specV1);
        // An explicit revision upgrade from v1 to v2 resolves and verifies at both revisions.
        const fieldV1 = unresolvedField(rng, specV1);
        const resolvedV1 = Resolver.resolveField(fieldV1, registry);
        Resolver.verifyFieldProjection(resolvedV1, registry);
        Resolver.verifyFieldProjection(Resolver.resolveField(unresolvedField(rng, specV2), registry), registry);
        // A registry that silently returns v2 when v1 was requested is refused.
        expectResolution(() => Resolver.resolveField(fieldV1, only(specV1.id, specV1.version, defV2)), 'VERSION_MISMATCH');
        // A projection whose pin is swapped, dropped, or injected onto the unpinned entry fails verification.
        // `obj` refuses a missing item, so a projection that lost the entry fails here too.
        const projected = fieldJson(resolvedV1);
        const item = (n: JsonNode, kind: Kind, match: (candidate: JsonNode) => boolean): JsonNode =>
          obj(objs(vcOf(n)[ARRAY_KEY[kind]]).find(match));
        const pinnedItem = (n: JsonNode): JsonNode => item(n, pinned.kind, (i) => obj(i.version ?? {}).id === pinA.id);
        expectTampered(
          edited(projected, (n) => (obj(pinnedItem(n).version).id = releaseB.id)),
          registry,
        );
        expectTampered(
          edited(projected, (n) => delete pinnedItem(n).version),
          registry,
        );
        const injectPin = (n: JsonNode) => (item(n, unpinned.kind, (i) => !Object.hasOwn(i, 'version')).version = { id: releaseB.id });
        expectTampered(edited(projected, injectPin), registry);
      });
    });

    it('rejects invalid controlled term version pins (blank/empty/non-string id, non-object version, unexpected keys)', () => {
      runSeeded('invalid-controlled-term-version-pins', 20, (rng) => {
        const json = vcJsonWriter.getAsJsonNode(buildDef(defSpec(rng, 'iri')));
        for (const blank of ['', '   ', '\t\n']) expect(() => new ControlledTermVersion(blank)).toThrow();
        const extraKey = { id: pinSpec(rng).id, extraKey: 'forbidden' };
        for (const version of [null, 12345, true, 'pinned', '1.0.0', {}, { id: '' }, { id: '   \t' }, { id: 12345 }, extraKey]) {
          expect(() => vcJsonReader.readFromObject(edited(json, (n) => (objs(vcOf(n).values)[0].version = version)))).toThrow();
        }
      });
    });
  });

  describe('JSON and YAML round trip preserving independent expected reference and rules', () => {
    it('round-trips standalone ValueConstraints across JSON, full YAML, compact YAML, and minimal YAML for all 4 families', () => {
      runSeeded('standalone-roundtrip-all-families', 36, (rng, index) => {
        const status = rng.bool(0.8) ? BiboStatus.PUBLISHED : BiboStatus.DRAFT;
        const spec = defSpec(rng, FAMILIES[index % FAMILIES.length], { status });
        const def = buildDef(spec);
        expect([def.cedarArtifactType, def.schema_schemaVersion, TemplateValueValidator.validate(def).canSave]).toEqual([
          CedarArtifactType.VALUE_CONSTRAINT,
          SchemaVersion.EXTENDED,
          true,
        ]);
        // JSON text: detect, read, compare with the writer, and check against the expected data.
        const jsonString = vcJsonWriter.getAsJsonString(def);
        expect(CedarJsonReaders.detectArtifactType(jsonString)).toBe(CedarArtifactType.VALUE_CONSTRAINT);
        const jsonResult = vcJsonReader.readFromString(jsonString);
        expect(jsonResult.parsingResult.getBlueprintComparisonErrorCount()).toBe(0);
        expect(RoundTrip.compare(jsonResult, vcJsonWriter).getBlueprintComparisonErrorCount()).toBe(0);
        expectDefinition(jsonResult.valueConstraint, spec);
        // Full YAML text.
        const fromFullYaml = vcYamlReader.readFromString(vcYamlWriter.getAsYamlString(jsonResult.valueConstraint, false)).valueConstraint;
        expectDefinition(fromFullYaml, spec);
        expect(fromFullYaml.equals(def)).toBe(true);
        // Compact YAML keeps the root id and rules, omits lifecycle keys, and needs the compact reader.
        const compactYaml = vcYamlWriter.getAsYamlString(fromFullYaml, true);
        const parsedCompact = YamlSourcePolicy.parse(compactYaml);
        expect(parsedCompact.id).toBe(spec.id);
        expect(ownKeys(parsedCompact, ['modelVersion', 'version', 'status'])).toEqual([]);
        expect(() => vcYamlReader.readFromString(compactYaml)).toThrow(/modelVersion/);
        const fromCompact = vcCompactReader.readFromString(compactYaml).valueConstraint;
        expect(fromCompact.at_id.getValue()).toBe(spec.id);
        expectRules(fromCompact, spec);
        // Minimal YAML also omits the root id, and keeps the name and rules.
        const minimalYaml = vcYamlWriter.getAsMinimalYamlString(fromFullYaml);
        expect(ownKeys(YamlSourcePolicy.parse(minimalYaml), ['id', 'modelVersion'])).toEqual([]);
        const fromMinimal = vcCompactReader.readFromString(minimalYaml).valueConstraint;
        expect(fromMinimal.schema_name).toBe(spec.name);
        expectRules(fromMinimal, spec);
      });
    });

    it('round-trips bound fields and nested templates across YAML -> resolve -> JSON -> YAML -> re-resolve preserving exact expected reference and rules', () => {
      runSeeded('bound-field-and-template-roundtrip', 28, (rng, index) => {
        const family = FAMILIES[index % FAMILIES.length];
        const spec = defSpec(rng, family);
        const registry = Resolver.registryFrom([buildDef(spec)]);
        const ref = ValueConstraintReference.of(spec.id, spec.version);
        const pair = { id: spec.id, version: spec.version };
        const unresolved = unresolvedField(rng, spec);
        // An unresolved bound field refuses JSON serialization; the resolved field projects at 1.7.0.
        expect(unresolved.isUnresolvedValueConstraint()).toBe(true);
        expect(() => fieldJson(unresolved)).toThrow(/unresolved/i);
        const resolved = Resolver.resolveField(unresolved, registry);
        const json1 = fieldJson(resolved);
        expect([json1['schema:schemaVersion'], json1._valueConstraintRef]).toEqual(['1.7.0', pair]);
        // The projected field rules match the expected data for each family.
        if (family === 'text') {
          const vc = (resolved as TextField).valueConstraints;
          expect([vc.minLength, vc.maxLength, vc.regex]).toEqual([spec.minLength, spec.maxLength, spec.regex]);
        } else if (family === 'numeric') {
          const vc = (resolved as NumericField).valueConstraints;
          const numberType = spec.datatype.toNumberType() ?? NumberType.DECIMAL;
          expect([vc.numberType, vc.decimalPlaces, vc.unitOfMeasure]).toEqual([numberType, spec.decimalPlaces, spec.unit]);
          expectNumber(vc.minValue, spec.minValue);
          expectNumber(vc.maxValue, spec.maxValue);
        } else if (family === 'temporal') {
          expect((resolved as TemporalField).valueConstraints.temporalType).toBe(spec.datatype.toTemporalType());
          expect(vcOf(json1).temporalType).toBe(spec.datatype.getValue());
        } else {
          const vc = (resolved as ControlledTermField).valueConstraints;
          expect(vc.actions).toHaveLength(0);
          expect(vc.valueSets).toHaveLength(0);
          const counts = [vc.ontologies, vc.classes, vc.branches].map((list) => list.length);
          expect(counts).toEqual(KINDS.map((kind) => ofKind(spec.codedEntries, kind).length));
        }
        // JSON text, then YAML that carries only the constraint pair and no inline rule keys.
        const jsonText = jsonWriters.getFieldWriterForField(resolved).getAsJsonString(resolved);
        const fromJson = jsonReaders.getTemplateFieldReader().readFromString(jsonText).field;
        expect(fromJson.valueConstraintRef?.equals(ref)).toBe(true);
        Resolver.verifyFieldProjection(fromJson, registry);
        const yamlWriter = yamlWriters.getFieldWriterForField(fromJson);
        const fieldYaml = yamlWriter.getAsYamlString(fromJson);
        const parsedYaml = YamlSourcePolicy.parse(fieldYaml);
        expect([parsedYaml.modelVersion, parsedYaml.constraint]).toEqual(['1.7.0', pair]);
        const inlineKeys = ['minLength', 'maxLength', 'regex', 'minValue', 'maxValue', 'decimalPlaces', 'unit', 'values', 'datatype'];
        expect(ownKeys(parsedYaml, inlineKeys)).toEqual([]);
        // Compact YAML keeps the nested constraint version even though it omits the outer version keys.
        const parsedCompact = YamlSourcePolicy.parse(yamlWriter.getAsYamlString(fromJson, true));
        expect([parsedCompact.constraint, Object.hasOwn(parsedCompact, 'modelVersion')]).toEqual([pair, false]);
        // YAML text reads unresolved; re-resolving reproduces the original projection.
        const fromYaml = yamlReaders.getTemplateFieldReader().readFromString(fieldYaml).field;
        expect(fromYaml.isUnresolvedValueConstraint()).toBe(true);
        const json2 = fieldJson(Resolver.resolveField(fromYaml, registry));
        expect([json2._valueConstraintRef, json2._valueConstraints]).toEqual([pair, json1._valueConstraints]);
        // A nested template keeps the bound child at 1.7.0 and an unbound sibling at 1.6.0 through JSON and YAML.
        const sibling = CedarBuilders.textFieldBuilder()
          .withAtId(rng.fieldId())
          .withSchemaName('Unbound sibling')
          .withSchemaDescription('Stays at 1.6.0')
          .build();
        const element = CedarBuilders.templateElementBuilder()
          .withSchemaName('Seeded nested element')
          .withSchemaDescription('Holds bound and unbound fields')
          .addChild(unresolved, unresolved.createDeploymentBuilder('boundField').build())
          .addChild(sibling, sibling.createDeploymentBuilder('unboundField').build())
          .build();
        const template = CedarBuilders.templateBuilder()
          .withSchemaName('Seeded outer template')
          .withSchemaDescription('Round-trip container')
          .addChild(element, element.createDeploymentBuilder('group').build())
          .build();
        const templateJson = jsonWriters.getTemplateWriter().getAsJsonNode(Resolver.resolveTemplate(template, registry));
        expect(templateJson['schema:schemaVersion']).toBe('1.7.0');
        const groupProperties = obj(obj(obj(templateJson.properties).group).properties);
        const [boundJson, unboundJson] = [obj(groupProperties.boundField), obj(groupProperties.unboundField)];
        expect([boundJson._valueConstraintRef, unboundJson['schema:schemaVersion']]).toEqual([pair, '1.6.0']);
        expect(Object.hasOwn(unboundJson, '_valueConstraintRef')).toBe(false);
        const templateFromJson = jsonReaders.getTemplateReader().readFromObject(templateJson).template;
        Resolver.verifyArtifactProjections(templateFromJson, registry);
        const templateYaml = yamlWriters.getTemplateWriter().getAsYamlString(templateFromJson);
        const reResolved = Resolver.resolveTemplate(yamlReaders.getTemplateReader().readFromString(templateYaml).template, registry);
        Resolver.verifyArtifactProjections(reResolved, registry);
        expect(Resolver.collectReferences(reResolved).map((collected) => collected.equals(ref))).toEqual([true]);
      });
    });

    it('rejects cross-family rule keys, invalid numeric precision/bounds, and inverted text lengths on standalone definitions', () => {
      runSeeded('invalid-standalone-rules', 20, (rng) => {
        const jsonOf = (family: Family): JsonNode => vcJsonWriter.getAsJsonNode(buildDef(defSpec(rng, family)));
        const [text, numeric, temporal] = [jsonOf('text'), jsonOf('numeric'), jsonOf('temporal')];
        const refuses = (node: JsonNode, rules: JsonNode, message: RegExp): void =>
          expect(() => vcJsonReader.readFromObject(edited(node, (n) => Object.assign(vcOf(n), rules)))).toThrow(message);
        const lo = rng.int(10, 50);
        refuses(text, { minLength: lo, maxLength: lo - 1 }, /Minimum length/i);
        refuses(text, { unit: '%' }, /unit/);
        refuses(numeric, { datatype: 'xsd:decimal', minValue: 50, maxValue: 49 }, /Minimum value/i);
        refuses(numeric, { datatype: 'xsd:int', minValue: 0, maxValue: 100, decimalPlaces: rng.int(1, 5) }, /decimal/i);
        refuses(temporal, { minLength: 1 }, /minLength/);
      });
    });
  });
});
