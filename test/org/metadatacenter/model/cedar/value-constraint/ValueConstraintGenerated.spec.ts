import {
  AbstractDynamicChildDeploymentInfoBuilder,
  BiboStatus,
  BioportalTermType,
  BooleanField,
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
  DurationField,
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
  ValueConstraintCodedReference,
  ValueConstraintCodedSnapshot,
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
// Boolean and Duration run in seeded groups of their own, so the four-family groups keep the inputs each seed gave them.
const SCALAR_FAMILIES = ['boolean', 'duration'] as const;
type AnyFamily = Family | (typeof SCALAR_FAMILIES)[number];
const ALL_FAMILIES: readonly AnyFamily[] = [...FAMILIES, ...SCALAR_FAMILIES];
const FIELD_DATATYPES: Record<AnyFamily, readonly Datatype[]> = {
  text: [Datatype.STRING],
  numeric: [Datatype.DECIMAL, Datatype.INT, Datatype.DOUBLE],
  iri: [Datatype.IRI],
  temporal: [Datatype.DATE, Datatype.TIME, Datatype.DATETIME],
  boolean: [Datatype.BOOLEAN],
  duration: [Datatype.DURATION],
};
// Durations in ascending order. Each pool compares within itself. A month count and a day count do not compare.
const CLOCK_DURATIONS = ['-P1D', '-PT30M', 'PT0S', 'PT0.250S', 'PT01.500S', 'PT45S', 'PT90M', 'PT2H', 'P1DT12H', 'P7D', 'P400D'];
const CALENDAR_DURATIONS = ['P1M', 'P6M', 'P1Y', 'P18M', 'P10Y'];
const DURATION_UNITS = ['year', 'month', 'day', 'hour', 'minute', 'second', 'decimalSecond'];
const DURATION_KEYS = ['minValue', 'maxValue', 'coarsestGranularity', 'finestGranularity'] as const;
type DurationKey = (typeof DURATION_KEYS)[number];
type DurationSpec = Record<DurationKey, string | null>;
const NO_DURATION: DurationSpec = { minValue: null, maxValue: null, coarsestGranularity: null, finestGranularity: null };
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
  /** The four rules of a Duration definition. All null for every other datatype. */
  duration: DurationSpec;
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
    const termType =
      !pinned && options.pinned === undefined && common.sourceSystem === null && common.iri === null && rng.bool(0.5)
        ? BioportalTermType.VALUE
        : BioportalTermType.ONTOLOGY_CLASS;
    const label = rng.bool() ? `${name} [display:${rng.int(1, 99)}]` : name;
    entry = { ...common, kind: 'class', source: acronym, uri, termType, prefLabel: name, label };
  } else {
    const uri = `https://example.org/branches/${rng.hex(6)}#B_${rng.int(1, 999)}`;
    entry = { ...common, kind: 'branch', source: rng.pick(HARD_STRINGS), acronym, name, uri, maxDepth: rng.pick([0, 1, 2, 3, 7]) };
  }
  // Equality probes generate the explicit YAML identity. List answers carry no system.
  if (entry.kind !== 'class' || entry.termType !== BioportalTermType.VALUE) entry.sourceSystem ??= 'bioportal';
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

/**
 * Duration rules, with the defaults they refuse and one they admit. `inRange` is null where a
 * granularity endpoint could refuse it.
 */
function durationCase(rng: Rng): { rules: DurationSpec; pool: readonly string[]; inRange: string | null; outOfRange: string[] } {
  const pool = rng.bool(0.75) ? CLOCK_DURATIONS : CALENDAR_DURATIONS;
  const lo = rng.int(0, pool.length - 1);
  const hi = rng.int(lo, pool.length - 1);
  const first = rng.int(0, DURATION_UNITS.length - 1);
  const last = rng.int(first, DURATION_UNITS.length - 1);
  const rules: DurationSpec = {
    minValue: rng.bool(0.7) ? pool[lo] : null,
    maxValue: rng.bool(0.7) ? pool[hi] : null,
    coarsestGranularity: rng.bool(0.4) ? DURATION_UNITS[first] : null,
    finestGranularity: rng.bool(0.4) ? DURATION_UNITS[last] : null,
  };
  const unrestricted = rules.coarsestGranularity === null && rules.finestGranularity === null;
  const below = rules.minValue === null ? [] : pool.slice(0, lo);
  const above = rules.maxValue === null ? [] : pool.slice(hi + 1);
  return { rules, pool, inRange: unrestricted ? pool[rng.int(lo, hi)] : null, outOfRange: [...below, ...above] };
}
const sameDuration = (left: DurationSpec, right: DurationSpec): boolean => DURATION_KEYS.every((key) => left[key] === right[key]);
/** The rules a Duration definition states, as its JSON and a bound field's projection carry them. */
const statedDuration = (rules: DurationSpec): Record<string, string> =>
  Object.fromEntries(DURATION_KEYS.flatMap((key) => (rules[key] === null ? [] : [[key, rules[key]]])));
/** A value for a rule the definition leaves unstated, chosen so that the tampered rules stay coherent. */
function durationDrift(key: DurationKey, rules: DurationSpec): string {
  if (key === 'minValue') return rules.maxValue ?? 'PT0S';
  if (key === 'maxValue') return rules.minValue ?? 'PT0S';
  return key === 'coarsestGranularity' ? 'year' : 'decimalSecond';
}

function defSpec(rng: Rng, family: AnyFamily, overrides: Partial<DefSpec> = {}): DefSpec {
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
    duration: NO_DURATION,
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
  } else if (family === 'boolean') {
    // A Boolean definition states its datatype alone.
    rules = { datatype: Datatype.BOOLEAN };
  } else if (family === 'duration') {
    rules = { datatype: Datatype.DURATION, duration: durationCase(rng).rules };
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
  if (spec.datatype.isDuration()) {
    const { minValue, maxValue, coarsestGranularity, finestGranularity } = spec.duration;
    builder.withMinValue(minValue).withMaxValue(maxValue);
    builder.withCoarsestGranularity(coarsestGranularity).withFinestGranularity(finestGranularity);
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
/**
 * A field of the kind `spec.datatype` selects, bound to the pair `spec` names and not yet resolved.
 * `scalarDefault` is the field-local default of a Boolean or Duration field.
 */
function unresolvedField(
  rng: Rng,
  spec: Pick<DefSpec, 'id' | 'version' | 'datatype'>,
  scalarDefault: boolean | string | null = null,
): TemplateField {
  const { datatype } = spec;
  let builder: RefFieldBuilder;
  if (datatype.isBoolean()) {
    builder = CedarBuilders.booleanFieldBuilder().withDefaultValue(typeof scalarDefault === 'boolean' ? scalarDefault : null);
  } else if (datatype.isDuration()) {
    builder = CedarBuilders.durationFieldBuilder().withDefaultValue(typeof scalarDefault === 'string' ? scalarDefault : null);
  } else if (datatype.isTemporal()) {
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
  // ControlledTermOntology -> ontology, and so on.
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
  expect(rules.datatype.isDuration() ? rules.durationRules() : NO_DURATION).toEqual(expected.duration);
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
function expectVerification(fn: () => unknown, path: string): void {
  let caught: unknown = null;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ValueConstraintVerificationError);
  expect((caught as ValueConstraintVerificationError).path).toBe(path);
}
/** A reference operand of a projection, with its resolved snapshot, in the expected-spec shape. */
function referenceView(entry: ValueConstraintCodedEntry): Record<string, unknown> {
  if (!(entry instanceof ValueConstraintCodedReference) || entry.resolved === null) throw new Error('Expected a resolved reference.');
  const { includeInactive, values, exclude } = entry.resolved;
  return { id: entry.id, version: entry.version, includeInactive, values: values.map(entryView), exclude: exclude.map(entryView) };
}
/** A registry that records each pair it is asked for, in order. */
function recording(inner: ValueConstraintRegistry): { registry: ValueConstraintRegistry; lookups: Array<[string, string]> } {
  const lookups: Array<[string, string]> = [];
  const get = (id: string, version: string): ValueConstraint | undefined => {
    lookups.push([id, version]);
    return inner.get(id, version);
  };
  return { registry: { get }, lookups };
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
          .addChild(
            field,
            (field.createDeploymentBuilder('boundChild') as AbstractDynamicChildDeploymentInfoBuilder)
              .withIri('https://example.org/properties/boundChild')
              .build(),
          )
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
        // The id is absent, held under another version, unpublished, or published for another family.
        const draftDef = buildDef({ ...spec, status: BiboStatus.DRAFT });
        const crossDef = buildDef(defSpec(rng, rng.pick(FAMILIES.filter((f) => f !== family)), { id: spec.id, version: spec.version }));
        const refusals = [
          [[wrongIdDef], 'UNKNOWN_REFERENCE'],
          [[wrongIdDef, wrongVersionDef], 'VERSION_MISMATCH'],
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
        // Revision v2, which has an id of its own, substitutes release B for A and pins the formerly unpinned entry.
        const v2 = other(rng.semVer, (version) => version === specV1.version);
        const specV2 = {
          ...specV1,
          id: other(rng.vcId, (id) => id === specV1.id),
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
        for (const [node, values, read] of formats)
          expectRules(
            read(edited(node, (n) => ((n.values ? (values(n)[1].vocabulary as JsonNode) : values(n)[1]).version = 'latest'))),
            specV1,
          );
        // An explicit revision upgrade from v1 to v2 resolves and verifies at both revisions.
        const fieldV1 = unresolvedField(rng, specV1);
        const resolvedV1 = Resolver.resolveField(fieldV1, registry);
        Resolver.verifyFieldProjection(resolvedV1, registry);
        Resolver.verifyFieldProjection(Resolver.resolveField(unresolvedField(rng, specV2), registry), registry);
        // A registry that silently returns v2 when v1 was requested is refused.
        expectResolution(() => Resolver.resolveField(fieldV1, only(specV1.id, specV1.version, defV2)), 'ID_MISMATCH');
        const republished = buildDef({ ...specV2, id: specV1.id });
        expectResolution(() => Resolver.resolveField(fieldV1, only(specV1.id, specV1.version, republished)), 'VERSION_MISMATCH');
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
    it('round-trips standalone ValueConstraints across JSON, full YAML, compact YAML, and minimal YAML for text, numeric, temporal and IRI rules', () => {
      runSeeded('standalone-roundtrip-all-families', 36, (rng, index) => {
        standaloneRoundTrip(rng, FAMILIES[index % FAMILIES.length]);
      });
    });

    it('round-trips bound fields and nested templates across YAML -> resolve -> JSON -> YAML -> re-resolve preserving exact expected reference and rules', () => {
      runSeeded('bound-field-and-template-roundtrip', 28, (rng, index) => {
        boundRoundTrip(rng, FAMILIES[index % FAMILIES.length]);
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

  // Shared round trips for all six families. Keep the original four-family seed sequences stable.
  function standaloneRoundTrip(rng: Rng, family: AnyFamily): { spec: DefSpec; def: ValueConstraint } {
    const status = rng.bool(0.8) ? BiboStatus.PUBLISHED : BiboStatus.DRAFT;
    const spec = defSpec(rng, family, { status });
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
    return { spec, def };
  }

  function boundRoundTrip(rng: Rng, family: AnyFamily): void {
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
    } else if (family === 'boolean') {
      expect((resolved as BooleanField).valueConstraints.booleanType).toBe(spec.datatype.getValue());
      expect(vcOf(json1).booleanType).toBe('xsd:boolean');
    } else if (family === 'duration') {
      const vc = (resolved as DurationField).valueConstraints;
      expect(DURATION_KEYS.map((key) => vc[key])).toEqual(DURATION_KEYS.map((key) => spec.duration[key]));
      expect(vcOf(json1)).toMatchObject({ durationType: 'xsd:duration', ...statedDuration(spec.duration) });
      expect(ownKeys(vcOf(json1), [...DURATION_KEYS])).toEqual(Object.keys(statedDuration(spec.duration)));
    } else {
      const vc = (resolved as ControlledTermField).valueConstraints;
      expect(vc.actions).toHaveLength(0);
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
    expect(ownKeys(parsedYaml, [...inlineKeys, 'coarsestGranularity', 'finestGranularity'])).toEqual([]);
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
      .addChild(
        unresolved,
        (unresolved.createDeploymentBuilder('boundField') as AbstractDynamicChildDeploymentInfoBuilder)
          .withIri('https://example.org/properties/boundField')
          .build(),
      )
      .addChild(sibling, sibling.createDeploymentBuilder('unboundField').withIri('https://example.org/properties/unboundField').build())
      .build();
    const template = CedarBuilders.templateBuilder()
      .withSchemaName('Seeded outer template')
      .withSchemaDescription('Round-trip container')
      .addChild(element, element.createDeploymentBuilder('group').withIri('https://example.org/properties/group').build())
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
  }

  describe('Boolean and Duration definitions and bindings (valid & invalid)', () => {
    const compactFieldReader = CedarReaders.yaml().getStrictForCompact().getTemplateFieldReader();
    /** The `_valueConstraints` a field bound to `spec` writes, with the field's own default. */
    const projectedRules = (spec: DefSpec, localDefault: boolean | string | null): JsonNode => ({
      ...(spec.datatype.isBoolean() ? { booleanType: 'xsd:boolean' } : { durationType: 'xsd:duration', ...statedDuration(spec.duration) }),
      requiredValue: false,
      ...(localDefault === null ? {} : { defaultValue: localDefault }),
    });

    it('round-trips standalone Boolean and Duration definitions across JSON, full YAML, compact YAML, and minimal YAML', () => {
      runSeeded('standalone-roundtrip-boolean-duration', 24, (rng, index) => {
        const family = SCALAR_FAMILIES[index % SCALAR_FAMILIES.length];
        const { spec, def } = standaloneRoundTrip(rng, family);
        // The definition states its datatype and, for a Duration, exactly the rules the expected data states.
        const json = vcJsonWriter.getAsJsonNode(def);
        const yaml = vcYamlWriter.getYamlAsJsonNode(def);
        const stated = statedDuration(spec.duration);
        expect(vcOf(json)).toEqual({ datatype: `xsd:${family}`, ...stated });
        expect([yaml.datatype, ownKeys(yaml, [...DURATION_KEYS])]).toEqual([`xsd:${family}`, Object.keys(stated)]);
        expect(DURATION_KEYS.map((key) => yaml[key] ?? null)).toEqual(
          DURATION_KEYS.map((key) => (spec.duration[key] === 'decimalSecond' ? 'fractional-second' : spec.duration[key])),
        );
        // The expanded XSD IRI names the same datatype in JSON. YAML states the name alone.
        const expanded = `http://www.w3.org/2001/XMLSchema#${family}`;
        expectRules(vcJsonReader.readFromObject(edited(json, (n) => (vcOf(n).datatype = expanded))).valueConstraint, spec);
        expect(() => vcYamlReader.readFromObject(edited(yaml, (n) => (n.datatype = expanded)))).toThrow(/Invalid datatype/);
        for (const spelling of [`XSD:${family.toUpperCase()}`, family, `xsd:${family[0].toUpperCase()}${family.slice(1)}`]) {
          const misspelled = edited(json, (n) => (vcOf(n).datatype = spelling));
          expect(() => vcJsonReader.readFromObject(misspelled)).toThrow(/Unsupported value constraint datatype/);
        }
      });
    });

    it('round-trips bound Boolean and Duration fields and nested templates across YAML -> resolve -> JSON -> YAML -> re-resolve', () => {
      runSeeded('bound-roundtrip-boolean-duration', 24, (rng, index) => {
        boundRoundTrip(rng, SCALAR_FAMILIES[index % SCALAR_FAMILIES.length]);
      });
    });

    it('keeps a field-local default through resolution, YAML and rebinding, and refuses stale pins, tampered rules and excluded defaults', () => {
      runSeeded('boolean-duration-bindings', 28, (rng, index) => {
        const family = SCALAR_FAMILIES[index % SCALAR_FAMILIES.length];
        const durations = durationCase(rng);
        const spec = defSpec(rng, family, family === 'duration' ? { duration: durations.rules } : {});
        const def = buildDef(spec);
        const registry = Resolver.registryFrom([def]);
        const pair = { id: spec.id, version: spec.version };
        const localDefault = family === 'boolean' ? rng.pick([true, false, null]) : durations.inRange;
        const unresolved = unresolvedField(rng, spec, localDefault);
        // The projection carries the pinned rules and the field's own default, false included.
        const resolved = Resolver.resolveField(unresolved, registry);
        Resolver.verifyFieldProjection(resolved, registry);
        const json = fieldJson(resolved);
        const expectedRules = projectedRules(spec, localDefault);
        expect([json['schema:schemaVersion'], json._valueConstraintRef, json._valueConstraints]).toEqual(['1.7.0', pair, expectedRules]);
        Resolver.verifyFieldProjection(readField(json), registry);
        // Every YAML form states the pair and the default, never a rule, and resolves to the same projection.
        const writer = yamlWriters.getFieldWriterForField(resolved);
        for (const text of [
          writer.getAsYamlString(resolved),
          writer.getAsYamlString(resolved, true),
          writer.getAsMinimalYamlString(resolved),
        ]) {
          const parsed = YamlSourcePolicy.parse(text);
          expect([parsed.constraint, parsed.default ?? null]).toEqual([pair, localDefault]);
          expect(ownKeys(parsed, ['datatype', ...DURATION_KEYS])).toEqual([]);
          const pending = compactFieldReader.readFromString(text).field;
          expect(pending.isUnresolvedValueConstraint()).toBe(true);
          expectVerification(() => Resolver.verifyFieldProjection(pending, registry), '/_valueConstraints');
          expect(fieldJson(Resolver.resolveField(pending, registry))._valueConstraints).toEqual(expectedRules);
        }
        // Two fields share the revision in one template and keep different defaults.
        const secondDefault = family === 'boolean' ? localDefault !== true : null;
        const second = unresolvedField(rng, spec, secondDefault);
        const template = CedarBuilders.templateBuilder()
          .withSchemaName('Seeded shared revision')
          .withSchemaDescription('Two fields bound to one revision')
          .addChild(
            unresolved,
            (unresolved.createDeploymentBuilder('first') as AbstractDynamicChildDeploymentInfoBuilder)
              .withIri('https://example.org/properties/first')
              .build(),
          )
          .addChild(
            second,
            (second.createDeploymentBuilder('second') as AbstractDynamicChildDeploymentInfoBuilder)
              .withIri('https://example.org/properties/second')
              .build(),
          )
          .build();
        const resolvedTemplate = Resolver.resolveTemplate(template, registry);
        Resolver.verifyArtifactProjections(resolvedTemplate, registry);
        expect(Resolver.collectReferences(resolvedTemplate).map((collected) => collected.key())).toEqual([`${spec.id}@${spec.version}`]);
        const properties = obj(jsonWriters.getTemplateWriter().getAsJsonNode(resolvedTemplate).properties);
        expect([vcOf(obj(properties.first)), vcOf(obj(properties.second))]).toEqual([expectedRules, projectedRules(spec, secondDefault)]);
        // The exact pair is absent or unpublished.
        const draft = Resolver.registryFrom([buildDef({ ...spec, status: BiboStatus.DRAFT })]);
        expectResolution(
          () => Resolver.resolveField(unresolved, Resolver.registryFrom([])),
          'UNKNOWN_REFERENCE',
          '/_valueConstraintRef/id',
        );
        expectResolution(
          () => Resolver.verifyFieldProjection(resolved, Resolver.registryFrom([])),
          'UNKNOWN_REFERENCE',
          '/_valueConstraintRef/id',
        );
        expectResolution(() => Resolver.resolveField(unresolved, draft), 'NOT_PUBLISHED', '/_valueConstraintRef/id');
        expectResolution(() => Resolver.resolveTemplate(template, draft), 'NOT_PUBLISHED', '/properties/first/_valueConstraintRef/id');
        // A successor revision, under an id of its own. An explicit rebind moves the pin and takes its rules.
        const successorRules = (): DurationSpec =>
          other(
            () => durationCase(rng).rules,
            (rules) => sameDuration(rules, spec.duration),
          );
        const next: DefSpec = {
          ...spec,
          id: other(rng.vcId, (id) => id === spec.id),
          version: other(rng.semVer, (version) => version === spec.version),
          duration: family === 'duration' ? successorRules() : NO_DURATION,
        };
        const nextDef = buildDef(next);
        const both = Resolver.registryFrom([def, nextDef]);
        const plain = Resolver.resolveField(unresolvedField(rng, spec), registry);
        const rebound = Resolver.rebindField(plain, nextDef);
        expect([rebound.valueConstraintRef?.key(), plain.valueConstraintRef?.key()]).toEqual([
          `${next.id}@${next.version}`,
          `${spec.id}@${spec.version}`,
        ]);
        expect([vcOf(fieldJson(rebound)), vcOf(fieldJson(plain))]).toEqual([projectedRules(next, null), projectedRules(spec, null)]);
        Resolver.verifyFieldProjection(rebound, both);
        // Rebinding to the revision a field already carries verifies the stored projection against that definition alone.
        expect(Resolver.rebindField(rebound, nextDef)).toBe(rebound);
        // A registry that answers the first pair with the first id at the successor's version is refused, on
        // resolution and on verification.
        const substituted = only(spec.id, spec.version, buildDef({ ...next, id: spec.id }));
        expectResolution(() => Resolver.resolveField(unresolved, substituted), 'VERSION_MISMATCH', '/_valueConstraintRef/version');
        expectResolution(() => Resolver.verifyFieldProjection(resolved, substituted), 'VERSION_MISMATCH', '/_valueConstraintRef/version');
        // A stored pin moved to the successor without a new projection keeps the first revision's rules.
        const moved = readField(edited(fieldJson(plain), (n) => (n._valueConstraintRef = { id: next.id, version: next.version })));
        if (family === 'boolean') {
          // Both Boolean revisions project the datatype alone, so the moved pin still verifies.
          Resolver.verifyFieldProjection(moved, both);
          const kept = Resolver.rebindField(resolved, nextDef) as BooleanField;
          expect([kept.valueConstraints.defaultValue, kept.valueConstraintRef?.key()]).toEqual([
            localDefault,
            `${next.id}@${next.version}`,
          ]);
          return;
        }
        const firstDifference = DURATION_KEYS.find((key) => spec.duration[key] !== next.duration[key]);
        expectVerification(() => Resolver.verifyFieldProjection(moved, both), `/_valueConstraints/${firstDifference}`);
        // Each Duration rule of a stored projection is verified: a stated rule removed, or an unstated one added.
        const stored = fieldJson(plain);
        for (const key of DURATION_KEYS) {
          const tampered = edited(stored, (n) => {
            if (spec.duration[key] === null) vcOf(n)[key] = durationDrift(key, spec.duration);
            else delete vcOf(n)[key];
          });
          expectVerification(() => Resolver.verifyFieldProjection(readField(tampered), registry), `/_valueConstraints/${key}`);
        }
        // A default outside the pinned bounds is refused where the field sits.
        for (const refused of durations.outOfRange) {
          const field = unresolvedField(rng, spec, refused);
          expectResolution(() => Resolver.resolveField(field, registry), 'INVALID_DEFAULT', '/_valueConstraints/defaultValue');
          const holder = CedarBuilders.templateBuilder()
            .withSchemaName('Seeded default holder')
            .withSchemaDescription('Holds one bound Duration field')
            .addChild(
              field,
              (field.createDeploymentBuilder('elapsed') as AbstractDynamicChildDeploymentInfoBuilder)
                .withIri('https://example.org/properties/elapsed')
                .build(),
            )
            .build();
          const nestedPath = '/properties/elapsed/_valueConstraints/defaultValue';
          expectResolution(() => Resolver.resolveTemplate(holder, registry), 'INVALID_DEFAULT', nestedPath);
        }
        if (localDefault === null) return;
        // A rebind rechecks the retained default against the new revision: kept where it fits, refused where it does not.
        const loose = buildDef({ ...next, duration: NO_DURATION });
        expect((Resolver.rebindField(resolved, loose) as DurationField).valueConstraints.defaultValue).toBe(localDefault);
        const elsewhere = other(
          () => rng.pick(durations.pool),
          (value) => value === localDefault,
        );
        const tight = buildDef({ ...next, duration: { ...NO_DURATION, minValue: elsewhere, maxValue: elsewhere } });
        expectResolution(() => Resolver.rebindField(resolved, tight), 'INVALID_DEFAULT', '/_valueConstraints/defaultValue');
        expect((resolved as DurationField).valueConstraints.defaultValue).toBe(localDefault);
      });
    });

    it('refuses every wrong-kind binding with INCOMPATIBLE_DATATYPE at the reference, for all six field kinds', () => {
      runSeeded('wrong-kind-bindings', 24, (rng, index) => {
        const fieldFamily = ALL_FAMILIES[index % ALL_FAMILIES.length];
        // A stored projection of the right kind, for the registry that later answers its pair with another kind.
        const own = defSpec(rng, fieldFamily);
        const ownRegistry = Resolver.registryFrom([buildDef(own)]);
        const resolved = Resolver.resolveField(unresolvedField(rng, own), ownRegistry);
        Resolver.verifyFieldProjection(resolved, ownRegistry);
        for (const defFamily of ALL_FAMILIES.filter((family) => family !== fieldFamily)) {
          const spec = defSpec(rng, defFamily);
          const def = buildDef(spec);
          const registry = Resolver.registryFrom([def]);
          const field = unresolvedField(rng, { id: spec.id, version: spec.version, datatype: rng.pick(FIELD_DATATYPES[fieldFamily]) });
          const template = CedarBuilders.templateBuilder()
            .withSchemaName('Seeded wrong-kind template')
            .withSchemaDescription('Holds a field bound to a definition of another kind')
            .addChild(
              field,
              (field.createDeploymentBuilder('wrongKind') as AbstractDynamicChildDeploymentInfoBuilder)
                .withIri('https://example.org/properties/wrongKind')
                .build(),
            )
            .build();
          const reason = 'INCOMPATIBLE_DATATYPE';
          expectResolution(() => Resolver.resolveField(field, registry), reason, '/_valueConstraintRef');
          expectResolution(() => Resolver.resolveTemplate(template, registry), reason, '/properties/wrongKind/_valueConstraintRef');
          expectResolution(
            () => Resolver.projectToField(field, def, '/properties/answer'),
            reason,
            '/properties/answer/_valueConstraintRef',
          );
          expectResolution(() => Resolver.rebindField(field, def), reason, '/_valueConstraintRef');
          // The same pair answered with another kind, and an explicit rebind to another kind.
          const swapped = buildDef({ ...spec, id: own.id, version: own.version });
          expectResolution(
            () => Resolver.verifyFieldProjection(resolved, Resolver.registryFrom([swapped])),
            reason,
            '/_valueConstraintRef',
          );
          expectResolution(() => Resolver.rebindField(resolved, swapped), reason, '/_valueConstraintRef');
          expectResolution(() => Resolver.rebindField(resolved, def), reason, '/_valueConstraintRef');
          // The Boolean and Duration builders refuse the same definitions before any resolution.
          const refusal = `Cannot bind a ${spec.datatype.getValue()} value constraint to a`;
          if (fieldFamily === 'boolean') expect(() => CedarBuilders.booleanFieldBuilder().withBoundValueConstraint(def)).toThrow(refusal);
          if (fieldFamily === 'duration') expect(() => CedarBuilders.durationFieldBuilder().withBoundValueConstraint(def)).toThrow(refusal);
          if (defFamily === 'iri') continue;
          // Only an IRI definition has coded rules, so no other kind can be a coded operand.
          expectResolution(() => Resolver.resolveCodedSnapshot(def), reason, '');
          const [composedId, composedVersion] = [rng.vcId(), rng.semVer()];
          const composed = composedBuilder(rng, composedId, composedVersion)
            .addValue(buildEntry(entrySpec(rng, 'class')))
            .addReference(spec.id, spec.version)
            .build();
          const coded = unresolvedField(rng, { id: composedId, version: composedVersion, datatype: Datatype.IRI });
          expectResolution(() => Resolver.projectToField(coded, composed, '', registry), reason, '/_valueConstraints/values/1');
          expectResolution(
            () => Resolver.resolveField(coded, Resolver.registryFrom([composed, def])),
            reason,
            '/_valueConstraints/values/1',
          );
        }
      });
    });

    it('rejects rule keys a Boolean definition cannot state, and malformed, reversed or incomparable Duration rules', () => {
      runSeeded('invalid-boolean-duration-rules', 20, (rng) => {
        const booleanDef = buildDef(defSpec(rng, 'boolean'));
        const durationDef = buildDef(defSpec(rng, 'duration', { duration: NO_DURATION }));
        const [booleanJson, durationJson] = [vcJsonWriter.getAsJsonNode(booleanDef), vcJsonWriter.getAsJsonNode(durationDef)];
        const [booleanYaml, durationYaml] = [vcYamlWriter.getYamlAsJsonNode(booleanDef), vcYamlWriter.getYamlAsJsonNode(durationDef)];
        const refuses = (node: JsonNode, rules: JsonNode, message: RegExp): void =>
          expect(() => vcJsonReader.readFromObject(edited(node, (n) => Object.assign(vcOf(n), rules)))).toThrow(message);
        const refusesYaml = (node: JsonNode, rules: JsonNode, message: RegExp): void =>
          expect(() => vcYamlReader.readFromObject(edited(node, (n) => Object.assign(n, rules)))).toThrow(message);
        const unexpected = (key: string): RegExp => new RegExp(`Unexpected key "${key}"`);
        // A Boolean definition states its datatype alone.
        const foreignToBoolean: JsonNode = { minLength: 1, regex: '^t', minValue: 0, unit: '%', decimalPlaces: 0, granularity: 'day' };
        Object.assign(foreignToBoolean, { finestGranularity: 'minute', includeInactive: false, values: [] });
        for (const [key, value] of Object.entries(foreignToBoolean)) refuses(booleanJson, { [key]: value }, unexpected(key));
        refuses(booleanJson, { exclude: [] }, /"exclude" is permitted only on an IRI/);
        // A Duration definition states bounds and granularity endpoints, and no rule of another family.
        const foreignToDuration: JsonNode = {
          minLength: 1,
          regex: '^t',
          unit: '%',
          decimalPlaces: 0,
          granularity: 'day',
          timezoneEnabled: false,
        };
        for (const [key, value] of Object.entries(foreignToDuration)) refuses(durationJson, { [key]: value }, unexpected(key));
        // Bounds: reversed, incomparable, malformed, not a string, or null.
        const lo = rng.int(0, CLOCK_DURATIONS.length - 2);
        const reversed = { minValue: CLOCK_DURATIONS[rng.int(lo + 1, CLOCK_DURATIONS.length - 1)], maxValue: CLOCK_DURATIONS[lo] };
        refuses(durationJson, reversed, /minimum exceeds maximum/i);
        refusesYaml(durationYaml, reversed, /minimum exceeds maximum/i);
        const [calendar, days] = rng.pick([
          ['P1M', 'P30D'],
          ['P1M', 'P29D'],
          ['P1Y', 'P365D'],
        ]);
        refuses(durationJson, { minValue: calendar, maxValue: days }, /incomparable/);
        refusesYaml(durationYaml, { minValue: days, maxValue: calendar }, /incomparable/);
        const bound = rng.pick(['minValue', 'maxValue']);
        for (const literal of ['P', 'PT', 'P1DT', 'PT1.5H', 'P6W', '+P1D', 'P-1D', 'PT1S\n', '']) {
          refuses(durationJson, { [bound]: literal }, /Invalid xsd:duration literal/);
          refusesYaml(durationYaml, { [bound]: literal }, /Invalid xsd:duration literal/);
        }
        for (const value of [5, true, ['PT0S'], { value: 'PT0S' }]) {
          refuses(durationJson, { [bound]: value }, new RegExp(`Invalid ${bound}`));
          refusesYaml(durationYaml, { [bound]: value }, new RegExp(`^Expected a string, not a .* at /${bound}\\.$`));
        }
        refuses(durationJson, { [bound]: null }, /must not be null/);
        // Granularity endpoints: reversed, unknown, or not a string.
        const first = rng.int(1, DURATION_UNITS.length - 1);
        const backwards = { coarsestGranularity: DURATION_UNITS[first], finestGranularity: DURATION_UNITS[rng.int(0, first - 1)] };
        refuses(durationJson, backwards, /reversed duration granularity/);
        refusesYaml(
          durationYaml,
          { ...backwards, coarsestGranularity: first === 6 ? 'fractional-second' : backwards.coarsestGranularity },
          /reversed duration granularity/,
        );
        refuses(durationJson, { finestGranularity: rng.pick(['week', 'Minute', 'millisecond']) }, /Unsupported or reversed/);
        refuses(durationJson, { coarsestGranularity: rng.int(0, 6) }, /Invalid coarsestGranularity/);
        // YAML refuses the same foreign keys on both definitions.
        refusesYaml(booleanYaml, { minValue: 'PT0S' }, /minValue/);
        refusesYaml(booleanYaml, { regex: '^t' }, /regex/);
        refusesYaml(durationYaml, { regex: '^t' }, /regex/);
        refusesYaml(durationYaml, { granularity: 'day' }, /granularity/);
      });
    });
  });

  describe('Revisions in layered and composed resolution (valid & invalid)', () => {
    it('resolves a composed revision that references an earlier revision through the explicit definition and the fallback registry', () => {
      runSeeded('same-id-layered-composition', 28, (rng) => {
        const id = rng.vcId();
        const earlierId = other(rng.vcId, (candidate) => candidate === id);
        const otherId = other(rng.vcId, (candidate) => candidate === id || candidate === earlierId);
        const v1 = rng.semVer();
        const v2 = other(rng.semVer, (version) => version === v1);
        const v3 = other(rng.semVer, (version) => version === v1 || version === v2);
        // Two flat revisions the composed revision references: an earlier one, and one at the composed
        // revision's own version. Each revision has an id of its own.
        const earlier = defSpec(rng, 'iri', { id: earlierId, version: v1 });
        const sibling = defSpec(rng, 'iri', { id: otherId, version: v2 });
        const [earlierDef, siblingDef] = [buildDef(earlier), buildDef(sibling)];
        const ownEntry = entrySpec(rng, 'class');
        const includeInactive = rng.bool();
        const composed = composedBuilder(rng, id, v2)
          .withIncludeInactive(includeInactive)
          .addReference(earlierId, v1)
          .addValue(buildEntry(ownEntry))
          .addExcludeReference(otherId, v2)
          .build();
        const dependencies = Resolver.registryFrom([earlierDef, siblingDef]);
        const full = Resolver.registryFrom([composed, earlierDef, siblingDef]);
        // A version the registry does not hold is answered with the revision of that id, for resolution to refuse.
        expect(
          [full.size, full.get(earlierId, v1), full.get(id, v2), full.get(id, v3)].map((held) =>
            typeof held === 'number' ? held : held?.pav_version.getValue(),
          ),
        ).toEqual([3, v1, v2, v2]);
        const field = unresolvedField(rng, { id, version: v2, datatype: Datatype.IRI });
        const earlierSnapshot = { id: earlierId, version: v1, includeInactive: false, values: earlier.codedEntries, exclude: [] };
        const siblingSnapshot = { id: otherId, version: v2, includeInactive: false, values: sibling.codedEntries, exclude: [] };
        const expectProjection = (projected: TemplateField): void => {
          const vc = (projected as ControlledTermField).valueConstraints;
          expect([projected.valueConstraintRef?.key(), vc.isComposed, vc.includeInactive]).toEqual([`${id}@${v2}`, true, includeInactive]);
          expect(vc.values).toHaveLength(2);
          expect([referenceView(vc.values[0]), entryView(vc.values[1])]).toEqual([earlierSnapshot, ownEntry]);
          expect(vc.exclude.map(referenceView)).toEqual([siblingSnapshot]);
          expect([vc.ontologies, vc.classes, vc.branches, vc.actions]).toEqual([[], [], [], []]);
        };
        // The explicit definition answers for its own pair. The fallback answers for the earlier revision
        // and for the other id at the same version, once each, and is asked for nothing else.
        const fallback = recording(dependencies);
        const projected = Resolver.projectToField(field, composed, '', fallback.registry);
        expectProjection(projected);
        expect(fallback.lookups).toEqual([
          [earlierId, v1],
          [otherId, v2],
        ]);
        expectProjection(Resolver.resolveField(field, full));
        const snapshot = Resolver.resolveCodedSnapshot(composed, dependencies);
        const projectedRules = (projected as ControlledTermField).valueConstraints;
        const expectedSnapshot = new ValueConstraintCodedSnapshot({
          includeInactive,
          values: projectedRules.values,
          exclude: projectedRules.exclude,
        });
        expect([snapshot.includeInactive, snapshot.equals(expectedSnapshot)]).toEqual([includeInactive, true]);
        // With no fallback, or one that lacks a dependency, the missing pair is unknown at the operand that names it.
        expectResolution(() => Resolver.projectToField(field, composed), 'UNKNOWN_REFERENCE', '/_valueConstraints/values/0/id');
        expectResolution(() => Resolver.resolveCodedSnapshot(composed), 'UNKNOWN_REFERENCE', '/values/0/id');
        expectResolution(() => Resolver.rebindField(field, composed), 'UNKNOWN_REFERENCE', '/_valueConstraints/values/0/id');
        const withoutSibling = Resolver.registryFrom([earlierDef]);
        expectResolution(
          () => Resolver.projectToField(field, composed, '', withoutSibling),
          'UNKNOWN_REFERENCE',
          '/_valueConstraints/exclude/0/id',
        );
        const atAnotherVersion = Resolver.registryFrom([composed, buildDef({ ...earlier, version: v3 }), siblingDef]);
        expectResolution(() => Resolver.resolveField(field, atAnotherVersion), 'VERSION_MISMATCH', '/_valueConstraints/values/0/version');
        expectResolution(
          () => Resolver.verifyFieldProjection(projected, atAnotherVersion),
          'VERSION_MISMATCH',
          '/_valueConstraints/values/0/version',
        );
        // A registry that matches on the version alone answers the other id with the composed revision, and is refused.
        const versionOnly: ValueConstraintRegistry = {
          get: (requestedId, requestedVersion) => (requestedVersion === v2 ? composed : dependencies.get(requestedId, requestedVersion)),
        };
        expectResolution(() => Resolver.resolveField(field, versionOnly), 'ID_MISMATCH', '/_valueConstraints/exclude/0/id');
        // An earlier revision that references the composed one back is a cycle.
        const loop = composedBuilder(rng, earlierId, v1).addReference(id, v2).build();
        const looped = Resolver.registryFrom([loop, siblingDef]);
        const cyclePath = '/_valueConstraints/values/0/resolved/values/0/id';
        expectResolution(() => Resolver.projectToField(field, composed, '', looped), 'CYCLIC_REFERENCE', cyclePath);
        // A fallback holding another definition under the composed pair is not consulted for it: the
        // explicit definition verifies the stored projection, and the fallback alone does not.
        const stale = defSpec(rng, 'iri', { id, version: v2 });
        const shadowing = Resolver.registryFrom([buildDef(stale), earlierDef, siblingDef]);
        const shadowed = recording(shadowing);
        expect(Resolver.rebindField(projected, composed, shadowed.registry)).toBe(projected);
        expect(shadowed.lookups).toEqual([
          [earlierId, v1],
          [otherId, v2],
        ]);
        const firstStaleKind = KINDS.find((kind) => ofKind(stale.codedEntries, kind).length > 0);
        expectVerification(
          () => Resolver.verifyFieldProjection(projected, shadowing),
          `/_valueConstraints/${ARRAY_KEY[firstStaleKind ?? 'ontology']}`,
        );
        // One template binds both revisions. Each keeps its own pin and its own projection.
        const flatField = unresolvedField(rng, { id: earlierId, version: v1, datatype: Datatype.IRI });
        const template = CedarBuilders.templateBuilder()
          .withSchemaName('Seeded two-revision template')
          .withSchemaDescription('Binds two revisions')
          .addChild(
            field,
            (field.createDeploymentBuilder('composedRevision') as AbstractDynamicChildDeploymentInfoBuilder)
              .withIri('https://example.org/properties/composedRevision')
              .build(),
          )
          .addChild(
            flatField,
            (flatField.createDeploymentBuilder('earlierRevision') as AbstractDynamicChildDeploymentInfoBuilder)
              .withIri('https://example.org/properties/earlierRevision')
              .build(),
          )
          .build();
        const resolvedTemplate = Resolver.resolveTemplate(template, full);
        Resolver.verifyArtifactProjections(resolvedTemplate, full);
        expect(Resolver.collectReferences(resolvedTemplate).map((collected) => collected.key())).toEqual([
          `${id}@${v2}`,
          `${earlierId}@${v1}`,
        ]);
        const templateJson = jsonWriters.getTemplateWriter().getAsJsonNode(resolvedTemplate);
        const properties = obj(templateJson.properties);
        const [composedJson, earlierJson] = [obj(properties.composedRevision), obj(properties.earlierRevision)];
        expect([composedJson._valueConstraintRef, earlierJson._valueConstraintRef]).toEqual([
          { id, version: v2 },
          { id: earlierId, version: v1 },
        ]);
        const earlierValues = vcOf(vcJsonWriter.getAsJsonNode(earlierDef)).values;
        expect(objs(vcOf(composedJson).values)[0]).toEqual({
          type: 'reference',
          id: earlierId,
          version: v1,
          resolved: { includeInactive: false, values: earlierValues },
        });
        expect(ownKeys(vcOf(earlierJson), ['values', 'exclude'])).toEqual([]);
        expect(KINDS.map((kind) => objs(vcOf(earlierJson)[ARRAY_KEY[kind]]).length)).toEqual(
          KINDS.map((kind) => ofKind(earlier.codedEntries, kind).length),
        );
        const reread = jsonReaders.getTemplateReader().readFromObject(templateJson).template;
        Resolver.verifyArtifactProjections(reread, full);
        expectProjection(reread.getChild('composedRevision') as TemplateField);
        // Stored projections that drift from the pinned revisions fail verification at the rule that drifted.
        const bound = fieldJson(projected);
        const drifts: Array<[(n: JsonNode) => void, string]> = [
          [(n) => (objs(vcOf(n).values)[0].version = v3), 'values'],
          [(n) => (obj(objs(vcOf(n).values)[0].resolved).includeInactive = true), 'values'],
          [(n) => (vcOf(n).values = [...objs(vcOf(n).values)].reverse()), 'values'],
          [(n) => (objs(vcOf(n).exclude)[0].id = id), 'exclude'],
          [(n) => delete vcOf(n).exclude, 'exclude'],
          [(n) => (vcOf(n).includeInactive = !includeInactive), 'includeInactive'],
        ];
        for (const [drift, key] of drifts) {
          expectVerification(() => Resolver.verifyFieldProjection(readField(edited(bound, drift)), full), `/_valueConstraints/${key}`);
        }
        // The earlier revision republished with other rules under the same pair no longer matches the stored snapshot.
        const republished = other(
          () => defSpec(rng, 'iri', { id: earlierId, version: v1 }),
          (candidate) => JSON.stringify(candidate.codedEntries) === JSON.stringify(earlier.codedEntries),
        );
        const changed = Resolver.registryFrom([composed, buildDef(republished), siblingDef]);
        expectVerification(() => Resolver.verifyFieldProjection(projected, changed), '/_valueConstraints/values');
      });
    });
  });
});

/** A published IRI definition under construction, for composed rules the flat expected data does not state. */
function composedBuilder(rng: Rng, id: string, version: string) {
  return CedarBuilders.valueConstraintBuilder()
    .withAtId(id)
    .withVersion(version)
    .withStatus(BiboStatus.PUBLISHED)
    .withSchemaName(rng.pick(HARD_STRINGS))
    .withSchemaDescription(rng.pick(HARD_STRINGS))
    .withDatatype(Datatype.IRI);
}
