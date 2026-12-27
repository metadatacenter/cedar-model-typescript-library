import {
  AbstractDynamicChildDeploymentInfoBuilder,
  AbstractFieldChildDeploymentInfoBuilder,
  AnnotationAtId,
  AnnotationAtValue,
  Annotations,
  BiboStatus,
  BioportalTermType,
  CedarArtifactId,
  CedarBuilders,
  ChildDeploymentInfoAlwaysMultipleBuilder,
  ChildDeploymentInfoBuilder,
  ChildDeploymentInfoElementBuilder,
  ChildDeploymentInfoStaticBuilder,
  ControlledTermActionBuilder,
  ControlledTermBranchBuilder,
  ControlledTermClassBuilder,
  ControlledTermDefaultValueBuilder,
  ControlledTermOntologyBuilder,
  ControlledTermValueSetBuilder,
  ControlledTermVersion,
  Iri,
  Language,
  ModelDrafts,
  NumberType,
  NumericPolicy,
  ReservedNames,
  SchemaExtensions,
  Template,
  TemplateElement,
  TemplateField,
  TemporalGranularity,
  TemporalType,
  TimeFormat,
} from '../../src';
import type { AbstractArtifactBuilder } from '../../src/org/metadatacenter/model/cedar/AbstractArtifacBuilder';
import type { AbstractSchemaArtifact } from '../../src/org/metadatacenter/model/cedar/AbstractSchemaArtifact';
import type { ConstraintLinks } from '../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/ConstraintLinks';
import { BRANCH_OPERATORS } from '../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import type { TemplateFieldBuilder } from '../../src/org/metadatacenter/model/cedar/field/TemplateFieldBuilder';
import type { JsonNode } from '../../src/org/metadatacenter/model/cedar/types/basic-types/JsonNode';
import type { Command } from './seeded-history';

/**
 * Builds templates of every field type, with the settings the validator accepts, from a command history.
 *
 * One command opens an element, adds a field, or gives the artifact added last one more setting. A
 * setting is a command of its own, so deleting commands from a failing history removes the settings
 * that have nothing to do with the failure. The history is then as small as the artifact it builds.
 *
 * Each setting states where the JSON document must hold it. The test compares the document with those
 * statements, so a setting the writers and the readers both drop is still found.
 */

const PLAIN = ['a', 'b', 'Study Name', 'Disease', 'sample_id'];

/** Text that a YAML scalar, a JSON pointer or a line-based writer could mistake for something else. */
// prettier-ignore
const TROUBLESOME = [
  'true', 'no', 'Off', 'null', '~', '1', '-1', '1.0', '1e3', '0x1F', '0o14', '1_000', '007', '12:30:45', '2024-01-31',
  '2024-01-31T10:00:00Z', '.nan', '-.inf', '=', '<<', '---', '...', 'a: b', 'a:', 'a #b', '#a', '- a', '-', '? a',
  '[a]', '{a: b}', '{}', '[]', '&a', '*a', '!a', '%a', '`a`', "'a'", '"a"', 'a\\b', '|', '>', 'a, b', ' a', 'a ',
  'a\nb', 'a\n', '\na', 'a\n\n b', 'a\tb', '\ta', 'a\r\nb', 'a/b', '/a', 'a~1b', 'a~0b', 'a.b', '$ref', '\u00e9',
  'e\u0301', '\u00a0a', 'a\u0085b', 'a\u2028b', '\ufeffa', '\u65e5\u672c\u8a9e', '\ud83d\ude00', 'a\u0001b',
  'a\u007fb', 'type', 'name', 'children', 'value', 'id', 'properties', 'items', 'required',
];
// prettier-ignore
const CHARACTERS = [
  'a', '1', ' ', ':', '#', '-', '"', "'", '\\', '\n', '\t', '{', '[', ',', '&', '*', '!', '|', '>', '%', '@', '`', '/',
  '~', '\u00e9', '\u2028', '\ud83d\ude00',
];
const IRIS = [
  'https://example.org/a',
  'https://example.org/b#c',
  'http://purl.obolibrary.org/obo/DOID_4',
  'urn:uuid:7f9c24e8-3b12-4fef-91e0-56a2d5a1b8c7',
  'https://example.org/a?b=c&d=e',
  'https://example.org/a%20b',
  'https://example.org/\u00e9',
  'https://example.org/a:b/c,d;e=f',
  'mailto:a@example.org',
];
const DATES = ['2024-01-31T10:20:30Z', '2024-01-31T10:20:30-08:00', '2024-02-29T23:59:59.123456789+14:00', '0001-01-01T00:00:00Z'];
const DURATIONS = ['P0D', 'P1D', 'P2D', 'P10D', 'P400D'];
const INTEGERS = ['0', '1', '-1', '10', '127', '-128'];
const LONGS = ['0', '1', '2147483648', '9007199254740993', '-9223372036854775808'];
const FRACTIONS = ['0', '1', '0.5', '-0.25', '1.10', '0.10000000000000001', '1E+3', '1.5E-7', '123456789.125'];
const FRACTIONAL = [NumberType.DECIMAL, NumberType.DOUBLE, NumberType.FLOAT];

/** The values of one command's setting, drawn from the command's own number. */
export class Decisions {
  constructor(private state: number) {}

  below(bound: number): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return (this.state >>> 8) % bound;
  }
  chance(oneIn: number): boolean {
    return this.below(oneIn) === 0;
  }
  pick<T>(alternatives: readonly T[]): T {
    return alternatives[this.below(alternatives.length)];
  }
  optional<T>(oneIn: number, value: () => T): T | null {
    return this.chance(oneIn) ? value() : null;
  }
  /** Text with at least one visible character. */
  text(): string {
    switch (this.below(4)) {
      case 0:
        return this.pick(PLAIN);
      case 1:
      case 2:
        return this.pick(TROUBLESOME);
      default: {
        let composed = '';
        do composed += this.pick(CHARACTERS);
        while (composed.length < 12 && !this.chance(6));
        return composed.trim() === '' ? composed + 'a' : composed;
      }
    }
  }
  iri(): string {
    return this.pick(IRIS);
  }
  several<T>(value: () => T): T[] {
    const values = new Set<T>();
    do values.add(value());
    while (this.chance(2));
    return [...values];
  }
}

/** A number the document may hold as any spelling of the same value. */
export class SameNumber {
  constructor(readonly value: string) {}
}

/** Where a setting must appear: in the artifact's own schema, around it in its slot, or in its parent. */
export type Place = 'own' | 'slot' | 'parent';
export interface Expectation {
  place: Place;
  path: string[];
  value: unknown;
}
type Setting = (decisions: Decisions) => void;

/** What the document must hold. A setting given twice keeps its last value, and undefined means absent. */
class Expectations {
  private readonly held = new Map<string, Expectation>();

  set(place: Place, path: string[], value: unknown): void {
    this.held.set(JSON.stringify([place, path]), { place, path, value });
  }
  own(...pathAndValue: [...string[], unknown]): void {
    this.set('own', pathAndValue.slice(0, -1) as string[], pathAndValue[pathAndValue.length - 1]);
  }
  all(): Expectation[] {
    return [...this.held.values()];
  }
}

type Changes = { -readonly [K in 'language' | 'pav_previousVersion' | 'annotations']?: AbstractSchemaArtifact[K] };

function annotations(decisions: Decisions, expected: Expectations): Annotations {
  const held: JsonNode = {};
  const result = ModelDrafts.create(() => new Annotations());
  // An annotation's name is the property it states, an absolute IRI.
  for (const name of decisions.several(() => decisions.iri())) {
    if (decisions.chance(2)) {
      const value = decisions.text();
      result.add(new AnnotationAtValue(name, value));
      held[name] = { '@value': value };
    } else {
      const id = decisions.iri();
      result.add(new AnnotationAtId(name, id));
      held[name] = { '@id': id };
    }
  }
  expected.own('_annotations', held);
  // The writer nests the annotations it writes into the artifact.
  expected.own('@context', '_annotations', '@nest');
  return result;
}

function extensionValue(decisions: Decisions, depth = 0): NonNullable<JsonNode[string]> {
  switch (decisions.below(depth < 2 ? 5 : 3)) {
    case 1:
      return decisions.chance(2);
    case 2:
      return decisions.below(1000);
    case 3:
      return [extensionValue(decisions, depth + 1)];
    case 4:
      return { [decisions.chance(8) ? '' : decisions.text()]: extensionValue(decisions, depth + 1) };
    default:
      return decisions.text();
  }
}

/** The settings of every template, element and field. */
function commonSettings(builder: AbstractArtifactBuilder, changes: Changes, expected: Expectations): Setting[] {
  return [
    (d) => {
      const text = d.text();
      builder.withSchemaDescription(text);
      expected.own('schema:description', text);
    },
    (d) => {
      const text = d.text();
      builder.withSchemaIdentifier(text);
      expected.own('schema:identifier', text);
    },
    (d) => {
      const version = `${d.below(3)}.${d.below(12)}.${1 + d.below(3)}`;
      builder.withVersion(version);
      expected.own('pav:version', version);
    },
    () => {
      builder.withStatus(BiboStatus.PUBLISHED);
      expected.own('bibo:status', 'bibo:published');
    },
    (d) => {
      const iri = d.iri();
      builder.withDerivedFrom(CedarArtifactId.forValue(iri));
      expected.own('pav:derivedFrom', iri);
    },
    (d) => {
      const iri = d.iri();
      changes.pav_previousVersion = CedarArtifactId.forValue(iri);
      expected.own('pav:previousVersion', iri);
    },
    (d) => {
      const [created, modified] = [d.pick(DATES), d.pick(DATES)];
      const [author, editor] = [d.iri(), d.iri()];
      builder.withCreatedOn(created).withLastUpdatedOn(modified).withCreatedBy(author).withModifiedBy(editor);
      expected.own('pav:createdOn', created);
      expected.own('pav:lastUpdatedOn', modified);
      expected.own('pav:createdBy', author);
      expected.own('oslc:modifiedBy', editor);
    },
    (d) => {
      const language = d.pick(['en', 'de', 'no', 'zh-Hans', 'pt-BR']);
      changes.language = Language.forValue(language);
      expected.own('@context', '@language', language);
    },
    (d) => {
      changes.annotations = annotations(d, expected);
    },
    (d) => {
      const properties: JsonNode = {};
      for (const name of d.several(() => d.pick(['note', 'rank', 'a.b']))) properties[`ex:${name}`] = extensionValue(d);
      builder.withExtensions(new SchemaExtensions({ ex: 'https://example.org/ns#' }, properties));
      expected.own('@context', 'ex', 'https://example.org/ns#');
      for (const name of ['note', 'rank', 'a.b']) expected.own(`ex:${name}`, properties[`ex:${name}`]);
    },
  ];
}

interface FieldType {
  builder: TemplateFieldBuilder & { build(): TemplateField };
  settings: Setting[];
}

/** A default value and the lengths around it, or a pattern. The three are set together because they must agree. */
function textSettings(
  builder: {
    withDefaultValue(value: string | null): unknown;
    withMinLength(length: number | null): unknown;
    withMaxLength(length: number | null): unknown;
  },
  expected: Expectations,
  value: (decisions: Decisions) => string,
): Setting {
  return (d) => {
    const text = d.optional(2, () => value(d));
    const length = text === null ? 3 : [...text].length;
    const least = d.optional(2, () => Math.max(0, length - d.below(3)));
    const greatest = d.optional(2, () => length + d.below(3));
    builder.withDefaultValue(text);
    builder.withMinLength(least);
    builder.withMaxLength(greatest);
    expected.own('_valueConstraints', 'defaultValue', text ?? undefined);
    expected.own('_valueConstraints', 'minLength', least ?? undefined);
    expected.own('_valueConstraints', 'maxLength', greatest ?? undefined);
  };
}

function optionSettings(
  add: (label: string, selected?: boolean) => unknown,
  several: boolean,
  setDefault: ((label: string) => unknown) | null,
  expected: Expectations,
): Setting[] {
  const literals: { label: string; selectedByDefault?: boolean }[] = [];
  const option = (label: string, selected?: boolean): void => {
    if (literals.some((literal) => literal.label === label)) return;
    if (selected === undefined) add(label);
    else add(label, selected);
    literals.push(selected === undefined ? { label } : { label, selectedByDefault: selected });
    // Where one option at most is selected, the builder leaves the others unstated once one is.
    const held =
      several || !anySelected() ? literals : literals.map((literal) => (literal.selectedByDefault ? literal : { label: literal.label }));
    expected.own('_valueConstraints', 'literals', [...held]);
  };
  const anySelected = () => literals.some((literal) => literal.selectedByDefault);
  let stated = false;
  option('Alpha');
  return [
    (d) => option(d.text()),
    (d) => option(d.text(), false),
    (d) => option(d.text(), !stated && (several || !anySelected())),
    (d) => {
      if (!setDefault || anySelected()) return;
      const label = d.pick(literals).label;
      stated = true;
      setDefault(label);
      expected.own('_valueConstraints', 'defaultValue', label);
    },
  ];
}

function numericField(expected: Expectations): FieldType {
  const builder = CedarBuilders.numericFieldBuilder().withNumberType(NumberType.DECIMAL);
  return {
    builder,
    settings: [
      (d) => {
        const type = d.pick(NumberType.values());
        const fractional = FRACTIONAL.includes(type);
        const pool = fractional ? FRACTIONS : type === NumberType.LONG ? LONGS : INTEGERS;
        // Of three numbers in order, the outer two bound the field and the middle one is its default.
        const ordered = [d.pick(pool), d.pick(pool), d.pick(pool)].sort((left, right) => NumericPolicy.compare(left, right));
        const [least, value, greatest] = ordered.map((number) => d.optional(2, () => number));
        const digits = [least, value, greatest].map((number) => (number === null ? 0 : NumericPolicy.fractionalDigits(number)));
        const places = d.optional(2, () => (fractional ? Math.max(...digits) + d.below(3) : 0));
        builder.withNumberType(type).withMinValue(least).withDefaultValue(value).withMaxValue(greatest).withDecimalPlaces(places);
        const number = (text: string | null) => (text === null ? undefined : new SameNumber(text));
        expected.own('_valueConstraints', 'numberType', type.getValue());
        expected.own('_valueConstraints', 'minValue', number(least));
        expected.own('_valueConstraints', 'defaultValue', number(value));
        expected.own('_valueConstraints', 'maxValue', number(greatest));
        expected.own('_valueConstraints', 'decimalPlace', places ?? undefined);
      },
      (d) => {
        const unit = d.text();
        builder.withUnitOfMeasure(unit);
        expected.own('_valueConstraints', 'unitOfMeasure', unit);
      },
    ],
  };
}

/** Each granularity a temporal type allows, with a default written to that granularity. */
function temporalExamples(type: TemporalType): [TemporalGranularity, string][] {
  if (type === TemporalType.DATE)
    return [
      [TemporalGranularity.DAY, '2024-02-29'],
      [TemporalGranularity.MONTH, '2024-02'],
      [TemporalGranularity.YEAR, '2024'],
    ];
  const date = type === TemporalType.DATETIME ? '2024-02-29T' : '';
  const times: [TemporalGranularity, string][] = [
    [TemporalGranularity.HOUR, date + '09'],
    [TemporalGranularity.MINUTE, date + '09:30'],
    [TemporalGranularity.SECOND, date + '09:30:15'],
    [TemporalGranularity.DECIMAL_SECOND, date + '09:30:15.250'],
  ];
  return type === TemporalType.DATETIME ? [[TemporalGranularity.DAY, '2024-02-29'], ...times] : times;
}

function temporalField(expected: Expectations): FieldType {
  const builder = CedarBuilders.temporalFieldBuilder().withTemporalType(TemporalType.DATE).withTemporalGranularity(TemporalGranularity.DAY);
  return {
    builder,
    settings: [
      (d) => {
        const type = d.pick(TemporalType.values());
        const [granularity, example] = d.pick(temporalExamples(type));
        const timed = TemporalGranularity.valuesWithTimes().includes(granularity);
        const format = timed ? d.optional(2, () => d.pick(TimeFormat.values())) : null;
        const zoned = timed && d.chance(2);
        const value = d.optional(2, () => example + (zoned ? d.pick(['', 'Z', '-08:00']) : ''));
        builder.withTemporalType(type).withTemporalGranularity(granularity).withDefaultValue(value);
        builder.withInputTimeFormat(format ?? TimeFormat.NULL).withTimezoneEnabled(zoned);
        expected.own('_valueConstraints', 'temporalType', type.getValue());
        expected.own('_valueConstraints', 'defaultValue', value ?? undefined);
        expected.own('_ui', 'temporalGranularity', granularity.getValue());
        expected.own('_ui', 'inputTimeFormat', format?.getValue() ?? undefined);
        expected.own('_ui', 'timezoneEnabled', timed ? zoned : undefined);
      },
    ],
  };
}

function durationField(expected: Expectations): FieldType {
  const builder = CedarBuilders.durationFieldBuilder();
  return {
    builder,
    settings: [
      (d) => {
        const ordered = [0, 0, 0].map(() => d.below(DURATIONS.length)).sort();
        const [least, value, greatest] = ordered.map((index) => d.optional(2, () => DURATIONS[index]));
        builder.withMinValue(least).withDefaultValue(value).withMaxValue(greatest);
        expected.own('_valueConstraints', 'minValue', least ?? undefined);
        expected.own('_valueConstraints', 'defaultValue', value ?? undefined);
        expected.own('_valueConstraints', 'maxValue', greatest ?? undefined);
      },
      (d) => {
        const coarsest = d.pick(['day', 'month', 'year']);
        const finest = d.pick(['day', 'hour', 'second', 'decimalSecond']);
        builder.withCoarsestGranularity(coarsest).withFinestGranularity(finest);
        expected.own('_valueConstraints', 'coarsestGranularity', coarsest);
        expected.own('_valueConstraints', 'finestGranularity', finest);
      },
    ],
  };
}

function controlledTermField(expected: Expectations): FieldType {
  const builder = CedarBuilders.controlledTermFieldBuilder();
  const held: Record<string, JsonNode[]> = { ontologies: [], classes: [], branches: [], valueSets: [], actions: [] };
  const hold = (kind: string, entry: JsonNode): void => {
    held[kind].push(entry);
    expected.own('_valueConstraints', kind, [...held[kind]]);
  };
  // The keys every kind of source can carry. Absent ones are left out of what the document must hold.
  const source = (d: Decisions) => {
    const version = d.optional(3, () => [d.text(), d.optional(2, () => d.text()), d.optional(2, () => d.text())] as const);
    const links: ConstraintLinks | null = d.optional(3, () => ({
      landingPage: 'https://example.org/page',
      ...(d.chance(2) ? { icon: 'https://example.org/icon.png' } : {}),
    }));
    const iri = d.optional(3, () => d.iri());
    const system = d.optional(3, () => d.text());
    return {
      iri: iri === null ? null : new Iri(iri),
      system,
      version: version && new ControlledTermVersion(...version),
      links,
      json: present({
        iri,
        sourceSystem: system,
        version: version && present({ id: version[0], effectiveDate: version[1], declaredVersion: version[2] }),
        links,
      }),
    };
  };
  const exclusions = (d: Decisions) => d.optional(3, () => d.several(() => d.iri()));
  const ontology: Setting = (d) => {
    const [acronym, name, shared, excluded] = [d.text(), d.text(), source(d), exclusions(d)];
    const [uri, numTerms] = [d.optional(2, () => d.iri()), d.optional(3, () => d.below(100))];
    builder.addOntology(
      new ControlledTermOntologyBuilder()
        .withAcronym(acronym)
        .withName(name)
        .withUri(uri === null ? null : new Iri(uri))
        .withNumTerms(numTerms)
        .withIri(shared.iri)
        .withSourceSystem(shared.system)
        .withVersion(shared.version)
        .withLinks(shared.links)
        .withExclusions(excluded)
        .build(),
    );
    hold('ontologies', { ...present({ acronym, name, uri, numTerms, exclusions: excluded }), ...shared.json });
  };
  // A controlled-term field with no source is a text field in the document.
  ontology(new Decisions(0));
  return {
    builder,
    settings: [
      ontology,
      (d) => {
        const [uri, name, shared, excluded] = [d.iri(), d.text(), source(d), exclusions(d)];
        const [vsCollection, numTerms] = [d.pick(['CADSR-VS', d.iri()]), d.optional(3, () => d.below(100))];
        builder.addValueSet(
          new ControlledTermValueSetBuilder()
            .withUri(new Iri(uri))
            .withName(name)
            .withVsCollection(vsCollection)
            .withNumTerms(numTerms)
            .withIri(shared.iri)
            .withSourceSystem(shared.system)
            .withVersion(shared.version)
            .withLinks(shared.links)
            .withExclusions(excluded)
            .build(),
        );
        hold('valueSets', { ...present({ uri, name, vsCollection, numTerms, exclusions: excluded }), ...shared.json });
      },
      (d) => {
        const [uri, label, prefLabel, acronym, shared] = [d.iri(), d.text(), d.text(), d.text(), source(d)];
        const type = d.pick(BioportalTermType.values());
        builder.addClass(
          new ControlledTermClassBuilder()
            .withUri(new Iri(uri))
            .withLabel(label)
            .withPrefLabel(prefLabel)
            .withSource(acronym)
            .withType(type)
            .withIri(shared.iri)
            .withSourceSystem(shared.system)
            .withVersion(shared.version)
            .withLinks(shared.links)
            .build(),
        );
        hold('classes', { uri, label, prefLabel, source: acronym, type: type.getJsonValue(), ...shared.json });
      },
      (d) => {
        const [uri, name, acronym, label, shared] = [d.iri(), d.text(), d.text(), d.text(), source(d)];
        const [maxDepth, operator] = [d.below(5), d.optional(2, () => d.pick(BRANCH_OPERATORS))];
        builder.addBranch(
          new ControlledTermBranchBuilder()
            .withUri(new Iri(uri))
            .withName(name)
            .withAcronym(acronym)
            .withSource(label)
            .withMaxDepth(maxDepth)
            .withOperator(operator)
            .withIri(shared.iri)
            .withSourceSystem(shared.system)
            .withVersion(shared.version)
            .withLinks(shared.links)
            .build(),
        );
        hold('branches', { uri, name, acronym, source: label, maxDepth, ...present({ operator }), ...shared.json });
      },
      (d) => {
        const [termUri, sourceUri, acronym] = [d.iri(), d.iri(), d.text()];
        const type = d.pick(BioportalTermType.values());
        const [action, to] = [d.pick(['move', 'delete']), d.optional(2, () => d.below(5))];
        builder.addAction(
          new ControlledTermActionBuilder()
            .withTermUri(new Iri(termUri))
            .withSourceUri(new Iri(sourceUri))
            .withSource(acronym)
            .withType(type)
            .withAction(action)
            .withTo(to)
            .build(),
        );
        hold('actions', { termUri, sourceUri, source: acronym, type: type.getJsonValue(), action, ...present({ to }) });
      },
      () => {
        builder.withIncludeInactive(true);
        expected.own('_valueConstraints', 'includeInactive', true);
      },
      (d) => {
        const [termUri, label] = [d.iri(), d.text()];
        builder.withDefaultValue(new ControlledTermDefaultValueBuilder().withTermUri(new Iri(termUri)).withRdfsLabel(label).build());
        expected.own('_valueConstraints', 'defaultValue', { termUri, 'rdfs:label': label });
      },
    ],
  };
}

function present(entries: Record<string, unknown>): JsonNode {
  return Object.fromEntries(Object.entries(entries).filter(([, value]) => value !== null && value !== undefined)) as JsonNode;
}

/** A field whose value is an identifier of one kind. */
function identifierField(
  create: () => ReturnType<typeof CedarBuilders.linkFieldBuilder>,
  example: string | null,
): (expected: Expectations) => FieldType {
  return (expected) => {
    const builder = create();
    return {
      builder,
      settings: [
        (d) => {
          const iri = example ?? d.iri();
          builder.withDefaultValue(new Iri(iri));
          expected.own('_valueConstraints', 'defaultValue', iri);
        },
      ],
    };
  };
}

const markup = (d: Decisions) => (d.chance(2) ? '<p class="a">b &amp; c</p>\n<br/>' : d.text());

function sized(
  builder: { withWidth(width: number | null): unknown; withHeight(height: number | null): unknown },
  expected: Expectations,
): Setting {
  return (d) => {
    const [width, height] = [d.optional(2, () => 1 + d.below(800)), d.optional(2, () => 1 + d.below(800))];
    builder.withWidth(width);
    builder.withHeight(height);
    expected.own('_ui', '_size', width === null && height === null ? undefined : present({ width, height }));
  };
}

/** Every field type the library builds. `ArtifactGeneratorCoverage` in the spec holds the list to the library's own. */
export const FIELD_TYPES: Record<string, (expected: Expectations) => FieldType> = {
  textfield: (expected) => {
    const builder = CedarBuilders.textFieldBuilder();
    const lengths = textSettings(builder, expected, (d) => d.text());
    return {
      builder,
      settings: [
        (d) => {
          builder.withRegex(null);
          expected.own('_valueConstraints', 'regex', undefined);
          lengths(d);
        },
        (d) => {
          const regex = d.pick(['^[a-z]+$', '\\d{3}-\\d{4}', 'a|b', '[^"\']*']);
          builder.withRegex(regex).withDefaultValue(null).withMinLength(null).withMaxLength(null);
          for (const key of ['defaultValue', 'minLength', 'maxLength']) expected.own('_valueConstraints', key, undefined);
          expected.own('_valueConstraints', 'regex', regex);
        },
      ],
    };
  },
  textarea: (expected) => {
    const builder = CedarBuilders.textAreaBuilder();
    return { builder, settings: [textSettings(builder, expected, (d) => d.text())] };
  },
  email: (expected) => {
    const builder = CedarBuilders.emailFieldBuilder();
    return { builder, settings: [textSettings(builder, expected, (d) => d.pick(['a@example.org', 'a.b+c@sub.example.org']))] };
  },
  'phone-number': (expected) => {
    const builder = CedarBuilders.phoneNumberFieldBuilder();
    return { builder, settings: [textSettings(builder, expected, (d) => d.pick(['5550100', '+1 (650) 555-0100', '0123']))] };
  },
  numeric: numericField,
  temporal: temporalField,
  duration: durationField,
  boolean: (expected) => {
    const builder = CedarBuilders.booleanFieldBuilder();
    return {
      builder,
      settings: [
        (d) => {
          const value = d.chance(2);
          builder.withDefaultValue(value);
          expected.own('_valueConstraints', 'defaultValue', value);
        },
      ],
    };
  },
  'controlled-term': controlledTermField,
  link: identifierField(() => CedarBuilders.linkFieldBuilder(), null),
  'ext-ror': identifierField(() => CedarBuilders.extRorFieldBuilder(), 'https://ror.org/00f54p054'),
  'ext-orcid': identifierField(() => CedarBuilders.extOrcidFieldBuilder(), 'https://orcid.org/0000-0002-1825-0097'),
  'ext-pfas': identifierField(
    () => CedarBuilders.extPfasFieldBuilder(),
    'https://comptox.epa.gov/dashboard/chemical/details/DTXSID8031865',
  ),
  'ext-rrid': identifierField(() => CedarBuilders.extRridFieldBuilder(), 'https://identifiers.org/RRID:AB_90755'),
  'ext-pubmed': identifierField(() => CedarBuilders.extPubmedFieldBuilder(), 'https://pubmed.ncbi.nlm.nih.gov/12345678'),
  'ext-nih-grant-id': identifierField(() => CedarBuilders.extNihGrantIdFieldBuilder(), 'https://reporter.nih.gov/project-details/10000001'),
  'ext-doi': identifierField(() => CedarBuilders.extDoiFieldBuilder(), 'https://doi.org/10.82658/8vc1-abcd'),
  checkbox: (expected) => {
    const builder = CedarBuilders.checkboxFieldBuilder();
    const add = (label: string, selected?: boolean) =>
      selected === undefined ? builder.addCheckboxOption(label) : builder.addCheckboxOption(label, selected);
    return { builder, settings: optionSettings(add, true, (label) => builder.withDefaultValue(label), expected) };
  },
  radio: (expected) => {
    const builder = CedarBuilders.radioFieldBuilder();
    const add = (label: string, selected?: boolean) =>
      selected === undefined ? builder.addRadioOption(label) : builder.addRadioOption(label, selected);
    return { builder, settings: optionSettings(add, false, (label) => builder.withDefaultValue(label), expected) };
  },
  'single-choice-list': (expected) => {
    const builder = CedarBuilders.singleChoiceListFieldBuilder();
    expected.own('_valueConstraints', 'multipleChoice', false);
    const add = (label: string, selected?: boolean) =>
      selected === undefined ? builder.addListOption(label) : builder.addListOption(label, selected);
    return { builder, settings: optionSettings(add, false, (label) => builder.withDefaultValue(label), expected) };
  },
  'multiple-choice-list': (expected) => {
    const builder = CedarBuilders.multipleChoiceListFieldBuilder();
    expected.own('_valueConstraints', 'multipleChoice', true);
    const add = (label: string, selected?: boolean) =>
      selected === undefined ? builder.addListOption(label) : builder.addListOption(label, selected);
    return { builder, settings: optionSettings(add, true, (label) => builder.withDefaultValue(label), expected) };
  },
  'attribute-value': () => ({ builder: CedarBuilders.attributeValueFieldBuilder(), settings: [] }),
  richtext: (expected) => {
    const builder = CedarBuilders.richTextFieldBuilder();
    return {
      builder,
      settings: [
        (d) => {
          const content = markup(d);
          builder.withContent(content);
          expected.own('_ui', '_content', content);
        },
      ],
    };
  },
  'section-break': () => ({ builder: CedarBuilders.sectionBreakFieldBuilder(), settings: [] }),
  'page-break': () => ({ builder: CedarBuilders.pageBreakFieldBuilder(), settings: [] }),
  image: (expected) => {
    const builder = CedarBuilders.imageFieldBuilder();
    return {
      builder,
      settings: [
        () => {
          builder.withContent('https://example.org/a.png');
          expected.own('_ui', '_content', 'https://example.org/a.png');
        },
        sized(builder, expected),
      ],
    };
  },
  youtube: (expected) => {
    const builder = CedarBuilders.youtubeFieldBuilder();
    return {
      builder,
      settings: [
        () => {
          builder.withVideoId('dQw4w9WgXcQ');
          expected.own('_ui', '_content', 'dQw4w9WgXcQ');
        },
        sized(builder, expected),
      ],
    };
  },
};
const FIELD_TYPE_NAMES = Object.keys(FIELD_TYPES);

type DeploymentBuilder = ReturnType<TemplateField['createDeploymentBuilder']>;
type Deploy = (deployment: DeploymentBuilder) => void;

interface GeneratedNode {
  key: string;
  type: string;
  expected: Expectations;
  settings: Setting[];
  /** What the parent says of the child, applied to its deployment when the parent is built. */
  deployment: Map<string, Deploy>;
  children: GeneratedNode[] | null;
  depth: number;
  build(): Template | TemplateElement | TemplateField;
}

/** One artifact of a generated template, with what its document must hold. */
export interface GeneratedArtifact {
  key: string;
  type: string;
  artifact: Template | TemplateElement | TemplateField;
  expected: Expectation[];
  children: GeneratedArtifact[] | null;
}

function labels(changes: { skos_prefLabel?: string; skos_altLabel?: string[] }, expected: Expectations): Setting[] {
  return [
    (d) => {
      changes.skos_prefLabel = d.text();
      expected.own('skos:prefLabel', changes.skos_prefLabel);
    },
    (d) => {
      changes.skos_altLabel = d.several(() => d.text());
      expected.own('skos:altLabel', changes.skos_altLabel);
    },
  ];
}

function headings(changes: { header?: string; footer?: string }, expected: Expectations): Setting[] {
  return [
    (d) => {
      changes.header = d.text();
      expected.own('_ui', 'header', changes.header);
    },
    (d) => {
      changes.footer = d.text();
      expected.own('_ui', 'footer', changes.footer);
    },
  ];
}

function multiplicity(node: GeneratedNode): Setting {
  return (d) => {
    const least = d.optional(2, () => d.below(3));
    const greatest = d.optional(2, () => (least ?? 0) + 1 + d.below(3));
    node.expected.set('slot', ['type'], 'array');
    node.expected.set('slot', ['maxItems'], greatest ?? undefined);
    node.expected.set('slot', ['minItems'], least ?? 0);
    node.deployment.set('multiplicity', (deployment) => {
      if (!(deployment instanceof ChildDeploymentInfoBuilder || deployment instanceof ChildDeploymentInfoElementBuilder))
        throw new Error(`A ${node.type} has no multiplicity.`);
      deployment.withMultiInstance(true).withMinItems(least).withMaxItems(greatest);
    });
  };
}

function propertyIri(node: GeneratedNode): Setting {
  return (d) => {
    const iri = d.iri();
    node.expected.set('parent', ['properties', '@context', 'properties', node.key, 'enum'], [iri]);
    node.deployment.set('iri', (deployment) => {
      if (!(deployment instanceof AbstractDynamicChildDeploymentInfoBuilder)) throw new Error(`A ${node.type} has no property.`);
      deployment.withIri(iri);
    });
  };
}

function shown(node: GeneratedNode): Setting[] {
  return (['label', 'description'] as const).map((what) => (d) => {
    const text = d.text();
    node.expected.set('parent', ['_ui', what === 'label' ? 'propertyLabels' : 'propertyDescriptions', node.key], text);
    node.deployment.set(what, (deployment) => (what === 'label' ? deployment.withLabel(text) : deployment.withDescription(text)));
  });
}

/** A flag the parent sets on a field a user fills in. */
function flag(node: GeneratedNode, path: string[], set: (deployment: AbstractFieldChildDeploymentInfoBuilder) => unknown): Setting {
  return () => {
    node.expected.set('own', path, true);
    node.deployment.set(path.join('/'), (deployment) => {
      if (!(deployment instanceof AbstractFieldChildDeploymentInfoBuilder)) throw new Error(`A ${node.type} takes no ${path.join('/')}.`);
      set(deployment);
    });
  };
}

function fieldPlacement(node: GeneratedNode, probe: DeploymentBuilder): Setting[] {
  if (probe instanceof ChildDeploymentInfoStaticBuilder)
    return [
      () => {
        node.expected.own('_ui', 'hidden', true);
        node.deployment.set('hidden', (deployment) => {
          if (deployment instanceof ChildDeploymentInfoStaticBuilder) deployment.withHidden(true);
        });
      },
    ];
  // The validator refuses a hidden attribute-value field and one on the line of the field before it.
  if (node.type === 'attribute-value') return [propertyIri(node)];
  const settings = [
    propertyIri(node),
    flag(node, ['_ui', 'hidden'], (deployment) => deployment.withHidden(true)),
    flag(node, ['_ui', 'continuePreviousLine'], (deployment) => deployment.withContinuePreviousLine(true)),
    flag(node, ['_valueConstraints', 'requiredValue'], (deployment) => deployment.withRequiredValue(true)),
    flag(node, ['_valueConstraints', 'recommendedValue'], (deployment) => deployment.withRecommendedValue(true)),
  ];
  if (node.type === 'textfield' || node.type === 'controlled-term')
    settings.push(flag(node, ['_ui', 'valueRecommendationEnabled'], (deployment) => deployment.withValueRecommendationEnabled(true)));
  if (probe instanceof ChildDeploymentInfoBuilder) settings.push(multiplicity(node));
  if (probe instanceof ChildDeploymentInfoAlwaysMultipleBuilder)
    settings.push((d) => {
      const [least, greatest] = [d.below(3), 3 + d.below(3)];
      node.expected.set('slot', ['minItems'], least);
      node.expected.set('slot', ['maxItems'], greatest);
      node.deployment.set('multiplicity', (deployment) => {
        if (deployment instanceof ChildDeploymentInfoAlwaysMultipleBuilder) deployment.withMinItems(least).withMaxItems(greatest);
      });
    });
  return settings;
}

function named(node: Pick<GeneratedNode, 'expected'>, name: string): void {
  node.expected.own('schema:name', name);
}

function fieldNode(key: string, name: string, type: string, index: number, depth: number): GeneratedNode {
  const expected = new Expectations();
  const { builder, settings } = FIELD_TYPES[type](expected);
  const changes: Changes = {};
  builder
    .withAtId(`https://example.org/field/${index}`)
    .withSchemaName(name)
    .withDescription(`${name} field schema generated by the CEDAR Artifact Library`);
  const node: GeneratedNode = {
    key,
    type,
    expected,
    settings,
    deployment: new Map(),
    children: null,
    depth,
    build: () => builder.build().withChanges(changes),
  };
  named(node, name);
  const probe = builder.build().createDeploymentBuilder(key);
  settings.push(
    ...fieldPlacement(node, probe),
    ...shown(node),
    ...commonSettings(builder, changes, expected),
    (d) => {
      const label = d.text();
      builder.withPreferredLabel(label);
      expected.own('skos:prefLabel', label);
    },
    (d) => {
      const alternatives = d.several(() => d.text());
      builder.withAlternateLabels(alternatives);
      expected.own('skos:altLabel', alternatives);
    },
  );
  return node;
}

function containerNode(key: string, name: string, root: boolean, index: number, depth: number): GeneratedNode {
  const expected = new Expectations();
  const builder = () => (root ? CedarBuilders.templateBuilder() : CedarBuilders.templateElementBuilder());
  const draft = builder();
  const changes: Changes & { header?: string; footer?: string; skos_prefLabel?: string; skos_altLabel?: string[] } = {};
  let instanceTypes: string[] = [];
  draft
    .withAtId(`https://example.org/${root ? 'template' : 'element'}/${index}`)
    .withSchemaName(name)
    .withDescription(`${name} ${root ? 'template' : 'element'} schema generated by the CEDAR Artifact Library`);
  const node: GeneratedNode = {
    key,
    type: root ? 'template' : 'element',
    expected,
    settings: [],
    deployment: new Map(),
    children: [],
    depth,
    build: () => draft.build().withChanges({ ...changes, instanceTypeSpecifications: instanceTypes }) as Template | TemplateElement,
  };
  named(node, name);
  node.settings.push(
    ...commonSettings(draft, changes, expected),
    ...headings(changes, expected),
    (d) => {
      instanceTypes = d.several(() => d.iri());
      expected.own('properties', '@type', 'oneOf', '0', 'enum', instanceTypes);
    },
    ...(root ? [] : [...labels(changes, expected), ...shown(node), propertyIri(node), multiplicity(node)]),
  );
  return node;
}

/** Child names are any text the validator takes: no dot, no leading `$` or `@`, none reserved and none repeated. */
function childKey(taken: Set<string>, wanted: string, attributeValue: boolean, parentIsRoot: boolean): string {
  let key = wanted.replace(/\./g, '_');
  const reserved = attributeValue
    ? ReservedNames.isReservedAttributeValueFieldName(key, parentIsRoot ? 'template' : 'element')
    : ReservedNames.isReservedName(key);
  if (reserved || /^[$@]/.test(key)) key = `a${key}`;
  while (taken.has(key)) key += 'a';
  taken.add(key);
  return key;
}

function finish(node: GeneratedNode): GeneratedArtifact {
  const children = node.children?.map((child) => ({ node: child, built: finish(child) })) ?? null;
  let artifact = node.build();
  for (const { node: child, built } of children ?? []) {
    if (artifact instanceof TemplateField || built.artifact instanceof Template) throw new Error('A field has no children.');
    const deployment = built.artifact.createDeploymentBuilder(child.key).withLabel(child.key).withDescription('');
    child.deployment.forEach((deploy) => deploy(deployment));
    artifact = artifact.withChild(built.artifact, deployment.build());
  }
  if (node.children?.length)
    node.expected.own(
      '_ui',
      'order',
      node.children.map((child) => child.key),
    );
  return {
    key: node.key,
    type: node.type,
    artifact,
    expected: node.expected.all(),
    children: children?.map(({ built }) => built) ?? null,
  };
}

/** Commands with an `op` below this many add an artifact, and the rest set something on the one added last. */
export const COMMAND_KINDS = 12;

export function generateTemplate(history: readonly Command[]): GeneratedArtifact {
  const root = containerNode('root', 'Generated', true, 0, 0);
  const containers = [root];
  const taken = new Map<GeneratedNode, Set<string>>([[root, new Set()]]);
  let latest = root;
  history.forEach((command, index) => {
    if (command.op > 3) {
      latest.settings[command.b % latest.settings.length](new Decisions(command.c));
      return;
    }
    const parent = containers[command.a % containers.length];
    const decisions = new Decisions(command.c);
    const element = command.op === 0 && parent.depth < 3;
    const type = FIELD_TYPE_NAMES[command.b % FIELD_TYPE_NAMES.length];
    const key = childKey(taken.get(parent)!, decisions.text(), !element && type === 'attribute-value', parent === root);
    const name = decisions.text();
    latest = element
      ? containerNode(key, name, false, index + 1, parent.depth + 1)
      : fieldNode(key, name, type, index + 1, parent.depth + 1);
    parent.children!.push(latest);
    if (element) {
      containers.push(latest);
      taken.set(latest, new Set());
    }
  });
  return finish(root);
}
