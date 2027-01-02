import { readYamlBinding } from './YamlVocabulary';
import { VocabularySystem } from '../../../policy/VocabularySystem';
import { CedarModel } from '../constants/CedarModel';
import { ModelDrafts } from '../ModelCopies';
import { JsonNode } from '../types/basic-types/JsonNode';
import { JsonPath } from '../util/path/JsonPath';
import { YamlKeys } from '../constants/YamlKeys';
import { YamlValues } from '../constants/YamlValues';
import { ReaderUtil } from '../../../io/reader/ReaderUtil';
import { optionalText, requiredText, yamlInteger } from '../../../io/reader/yaml/YamlFieldValues';
import { positioned } from '../../../io/reader/yaml/YamlRefusals';
import { refuseEmptyYamlUri } from '../../../io/reader/yaml/YamlEmptyUri';
import { BioportalTermType } from '../types/bioportal-types/BioportalTermType';
import { Iri } from '../types/wrapped-types/Iri';
import { JavaStrings } from '../util/JavaStrings';
import { ControlledTermVersion } from '../field/dynamic/controlled-term/value-constraint/ControlledTermVersion';
import { ConstraintLinks, readConstraintLinks } from '../field/dynamic/controlled-term/value-constraint/ConstraintLinks';
import { ControlledTermOntologyBuilder } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntologyBuilder';
import { ControlledTermClassBuilder } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClassBuilder';
import { ControlledTermBranchBuilder } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranchBuilder';
import { BranchOperator, readBranchOperator } from '../field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import { CodedEntries } from '../validation/CodedEntries';
import { YamlKeyTracking } from '../../../io/reader/yaml/YamlKeyTracking';
import { SchemaYamlWriters } from '../../../io/writer/yaml/SchemaYamlWriters';
import {
  CodedEntryContext,
  ValueConstraintAtomicCodedEntry,
  ValueConstraintCodedEntry,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
  ValueConstraintCodedSnapshot,
} from './ValueConstraintComposition';

/**
 * Refuse an entry of a YAML list that repeats an earlier one, whatever defaults either states. The list at `path` is
 * inspected without counting its keys as read.
 */
export function refuseRepeatedEntries(entries: readonly unknown[], path: JsonPath): void {
  const [repeat] = YamlKeyTracking.untracked(() => CodedEntries.repeats(entries));
  if (repeat !== undefined) throw new Error(`This entry repeats an earlier one at ${path.add(repeat).toPointer()}.`);
}

const FLAT_CODED_TYPES: ReadonlySet<string> = new Set([YamlValues.Controlled.ontology, YamlValues.Controlled.branch]);

const SUPPORTED_CODED_TYPES: ReadonlySet<string> = new Set([
  ...FLAT_CODED_TYPES,
  YamlValues.Controlled.reference,
  YamlValues.Controlled.intersection,
]);

const REFERENCE_KEYS: ReadonlySet<string> = new Set([YamlKeys.type, YamlKeys.id, YamlKeys.version]);
const INTERSECTION_KEYS: ReadonlySet<string> = new Set([YamlKeys.type, YamlKeys.of]);
const SNAPSHOT_KEYS: ReadonlySet<string> = new Set([YamlKeys.Controlled.includeInactive, YamlKeys.values, YamlKeys.exclude]);

const SHARED_ENTRY_KEYS: ReadonlyArray<string> = [
  YamlKeys.type,
  YamlKeys.Controlled.sourceSystem,
  YamlKeys.Controlled.sourceIri,
  CedarModel.ValueConstraints.version,
  YamlKeys.Controlled.links,
];

const ALLOWED_KEYS_BY_TYPE: Record<string, ReadonlySet<string>> = {
  [YamlValues.Controlled.ontology]: new Set([
    ...SHARED_ENTRY_KEYS,
    YamlKeys.Controlled.sourceAcronym,
    YamlKeys.Controlled.sourceName,
    CedarModel.ValueConstraints.sourceUri,
    YamlKeys.Controlled.termCount,
  ]),
  class: new Set([
    ...SHARED_ENTRY_KEYS,
    YamlKeys.Controlled.sourceAcronym,
    YamlKeys.Controlled.termIri,
    CedarModel.ValueConstraints.termType,
    YamlKeys.Controlled.termLabel,
    YamlKeys.Controlled.termDisplayLabel,
  ]),
  [YamlValues.Controlled.branch]: new Set([
    ...SHARED_ENTRY_KEYS,
    YamlKeys.Controlled.sourceAcronym,
    YamlKeys.Controlled.sourceName,
    YamlKeys.Controlled.termBaseIri,
    YamlKeys.Controlled.termBaseLabel,
    YamlKeys.Controlled.termMaxDepth,
    YamlKeys.Controlled.operator,
  ]),
};

interface SourceExplicitBuilder {
  withIri(iri: Iri | null): unknown;
  withSourceSystem(sourceSystem: string | null): unknown;
  withLinks(links: ConstraintLinks | null): unknown;
  withVersion(version: ControlledTermVersion | null): unknown;
}

function isPlainObject(value: unknown): value is JsonNode {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Shared codec for coded `values` and `exclude` entries in standalone `ValueConstraint` JSON and YAML
 * documents, and in the composed projection a bound controlled-term field carries. The format selects the source keys
 * and whether a term carries an explicit discriminator.
 *
 * An entry is an ontology, class or branch, a `reference` to the exact published revision of another
 * definition, or an `intersection` of at least two such atomic operands. The
 * top-level `exclude` list is the one way to remove terms, so an ontology entry takes no `exclusions`. In a `definition` a
 * reference states `{ id, version }` alone. In a `snapshot`, a bound field's projection, each
 * reference also carries `resolved`, the referenced revision's own rules.
 */
export class ValueConstraintCodedEntryCodec {
  public static readEntries(
    rawValues: unknown,
    path: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext = 'definition',
  ): ValueConstraintCodedEntry[] {
    if (!Array.isArray(rawValues) || rawValues.length === 0) {
      throw new Error(`An IRI value constraint requires a nonempty "values" list at ${path.toPointer() || '/values'}.`);
    }
    return this.readList(rawValues, path, format, context);
  }

  /**
   * Read a stated `exclude` list. It removes from everything `values` admits the terms each of its
   * entries admits. An empty list states nothing, and the writers omit it, so a stated one is nonempty.
   */
  public static readExclude(
    rawExclude: unknown,
    path: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext = 'definition',
  ): ValueConstraintCodedEntry[] {
    if (!Array.isArray(rawExclude) || rawExclude.length === 0) {
      throw new Error(`A stated "exclude" must be a nonempty list of coded entries at ${path.toPointer() || '/exclude'}.`);
    }
    return this.readList(rawExclude, path, format, context);
  }

  private static readList(
    raw: readonly unknown[],
    path: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext,
  ): ValueConstraintCodedEntry[] {
    const entries = raw.map((entry, index) => this.readEntry(entry, path.add(index), format, context));
    if (format === 'yaml') refuseRepeatedEntries(raw, path);
    return entries;
  }

  public static readEntry(
    entry: unknown,
    entryPath: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext = 'definition',
  ): ValueConstraintCodedEntry {
    return this.readAny(entry, entryPath, format, context, false);
  }

  private static readAny(
    entry: unknown,
    entryPath: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext,
    operand: boolean,
  ): ValueConstraintCodedEntry {
    if (!isPlainObject(entry)) {
      throw new Error(`Value constraint entry must be an object at ${entryPath.toPointer()}.`);
    }
    const rawType: unknown = Object.hasOwn(entry, YamlKeys.type) ? entry[YamlKeys.type] : undefined;
    const singleTerm = format === 'yaml' ? YamlValues.Controlled.term : 'class';
    if (typeof rawType !== 'string' || rawType === '') {
      throw new Error(
        `An entry states its type: ontology, ${singleTerm}, branch, reference or intersection at ${entryPath.add(YamlKeys.type).toPointer()}.`,
      );
    }
    if (rawType !== singleTerm && !SUPPORTED_CODED_TYPES.has(rawType)) {
      throw new Error(
        `Unsupported entry type "${rawType}" at ${entryPath.add(YamlKeys.type).toPointer()}. Expected one of ontology, ${singleTerm}, branch, reference or intersection.`,
      );
    }
    if (rawType === YamlValues.Controlled.intersection) {
      if (operand) {
        throw new Error(`An intersection operand cannot itself be an intersection at ${entryPath.add(YamlKeys.type).toPointer()}.`);
      }
      return this.readIntersection(entry, entryPath, format, context);
    }
    if (rawType === YamlValues.Controlled.reference) {
      return this.readReference(entry, entryPath, format, context);
    }
    return positioned(entryPath.toPointer(), () => this.readFlat(entry, rawType, entryPath, format));
  }

  private static readIntersection(
    entry: JsonNode,
    entryPath: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext,
  ): ValueConstraintCodedIntersection {
    this.assertKeys(entry, INTERSECTION_KEYS, YamlValues.Controlled.intersection, entryPath);
    const ofPath = entryPath.add(YamlKeys.of);
    const rawOf: unknown = Object.hasOwn(entry, YamlKeys.of) ? entry[YamlKeys.of] : undefined;
    if (!Array.isArray(rawOf) || rawOf.length < 2) {
      throw new Error(`An intersection requires an "of" list of at least two operands at ${ofPath.toPointer()}.`);
    }
    const of = rawOf.map(
      (operand, index) => this.readAny(operand, ofPath.add(index), format, context, true) as ValueConstraintAtomicCodedEntry,
    );
    refuseRepeatedEntries(rawOf, ofPath);
    return ModelDrafts.create(() => new ValueConstraintCodedIntersection(of, entryPath.toPointer()));
  }

  private static readReference(
    entry: JsonNode,
    entryPath: JsonPath,
    format: 'json' | 'yaml',
    context: CodedEntryContext,
  ): ValueConstraintCodedReference {
    if (context === 'definition' && Object.hasOwn(entry, YamlKeys.resolved)) {
      throw new Error(
        `A standalone value constraint names a reference by its id and version alone, without "resolved", at ${entryPath.add(YamlKeys.resolved).toPointer()}.`,
      );
    }
    this.assertKeys(
      entry,
      context === 'snapshot' ? new Set([...REFERENCE_KEYS, YamlKeys.resolved]) : REFERENCE_KEYS,
      YamlValues.Controlled.reference,
      entryPath,
    );
    const location = entryPath.toPointer();
    const id: unknown = Object.hasOwn(entry, YamlKeys.id) ? entry[YamlKeys.id] : undefined;
    if (typeof id !== 'string' || id === '') {
      throw new Error(`A reference requires a value-constraint "id" at ${entryPath.add(YamlKeys.id).toPointer()}.`);
    }
    const version: unknown = Object.hasOwn(entry, YamlKeys.version) ? entry[YamlKeys.version] : undefined;
    if (typeof version !== 'string' || version === '') {
      throw new Error(`A reference requires an exact scalar "version" at ${entryPath.add(YamlKeys.version).toPointer()}.`);
    }
    let resolved: ValueConstraintCodedSnapshot | null = null;
    if (context === 'snapshot') {
      if (!Object.hasOwn(entry, YamlKeys.resolved)) {
        throw new Error(`A projected reference must carry its resolved snapshot at ${entryPath.add(YamlKeys.resolved).toPointer()}.`);
      }
      resolved = this.readSnapshot(entry[YamlKeys.resolved], entryPath.add(YamlKeys.resolved), format);
    }
    return ModelDrafts.create(() => new ValueConstraintCodedReference(id, version, resolved, location));
  }

  /** Read the `{ includeInactive, values, exclude? }` rules of one referenced revision. */
  public static readSnapshot(raw: unknown, path: JsonPath, format: 'json' | 'yaml'): ValueConstraintCodedSnapshot {
    if (!isPlainObject(raw)) {
      throw new Error(`A resolved snapshot must be an object at ${path.toPointer()}.`);
    }
    this.assertKeys(raw, SNAPSHOT_KEYS, YamlKeys.resolved, path);
    const includeInactive: unknown = Object.hasOwn(raw, YamlKeys.Controlled.includeInactive)
      ? raw[YamlKeys.Controlled.includeInactive]
      : undefined;
    if (typeof includeInactive !== 'boolean') {
      throw new Error(
        `A resolved snapshot states includeInactive as a boolean at ${path.add(YamlKeys.Controlled.includeInactive).toPointer()}.`,
      );
    }
    const values = this.readEntries(
      Object.hasOwn(raw, YamlKeys.values) ? raw[YamlKeys.values] : undefined,
      path.add(YamlKeys.values),
      format,
      'snapshot',
    );
    const exclude = Object.hasOwn(raw, YamlKeys.exclude)
      ? this.readExclude(raw[YamlKeys.exclude], path.add(YamlKeys.exclude), format, 'snapshot')
      : [];
    return ModelDrafts.create(() => new ValueConstraintCodedSnapshot({ includeInactive, values, exclude }));
  }

  private static assertKeys(entry: JsonNode, allowed: ReadonlySet<string>, kind: string, entryPath: JsonPath): void {
    for (const key of Object.keys(entry)) {
      if (!allowed.has(key)) {
        throw new Error(`Unexpected key "${key}" in ${kind} entry at ${entryPath.add(key).toPointer()}.`);
      }
    }
  }

  private static readFlat(entry: JsonNode, rawType: string, entryPath: JsonPath, format: 'json' | 'yaml'): ValueConstraintCodedEntry {
    if (rawType === YamlValues.Controlled.ontology && Object.hasOwn(entry, 'exclusions')) {
      throw new Error(
        `A standalone value constraint removes terms with "${YamlKeys.exclude}", not with "exclusions" on an ontology entry, at ${entryPath.add('exclusions').toPointer()}.`,
      );
    }
    if (format === 'json') {
      const allowed = ALLOWED_KEYS_BY_TYPE[rawType];
      for (const key of Object.keys(entry)) {
        if (!allowed.has(key)) {
          throw new Error(`Unexpected key "${key}" in ${rawType} entry at ${entryPath.add(key).toPointer()}.`);
        }
      }
    }

    const binding = format === 'yaml' ? readYamlBinding(entry, entryPath, rawType === YamlValues.Controlled.term) : null;
    const vocabulary = binding?.vocabulary ?? entry;
    const source = binding?.source ?? ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceAcronym);
    const nameKey = binding ? YamlKeys.name : YamlKeys.Controlled.sourceName;
    if (rawType === YamlValues.Controlled.ontology) {
      const acronym = source;
      const name = ReaderUtil.getStringOrEmpty(vocabulary, nameKey);
      if (acronym === '') {
        throw new Error(
          `Ontology entry requires a non-empty sourceAcronym at ${entryPath.add(YamlKeys.Controlled.sourceAcronym).toPointer()}.`,
        );
      }
      const ontologyBuilder = new ControlledTermOntologyBuilder()
        .withAcronym(acronym)
        .withName(name)
        .withUri(this.readOntologyUri(vocabulary, entryPath, format))
        .withNumTerms(this.readInteger(entry, YamlKeys.Controlled.termCount, entryPath, format));
      this.readSourceAndVersion(entry, vocabulary, ontologyBuilder, entryPath, format);
      return ontologyBuilder.build();
    }

    if (rawType === 'class' || rawType === YamlValues.Controlled.term) {
      const prefLabel = requiredText(entry, YamlKeys.Controlled.termLabel, entryPath);
      const displayLabel = optionalText(entry, YamlKeys.Controlled.termDisplayLabel, entryPath);
      if (format === 'yaml') {
        refuseEmptyYamlUri(entry, YamlKeys.Controlled.termIri, YamlKeys.Controlled.termIri, true);
      }
      const classBuilder = new ControlledTermClassBuilder()
        .withUri(ReaderUtil.getStandaloneURI(entry, YamlKeys.Controlled.termIri))
        .withSource(source)
        .withLabel(displayLabel ?? prefLabel)
        .withPrefLabel(prefLabel)
        .withType(
          binding?.type ?? BioportalTermType.forYamlValue(ReaderUtil.getStringOrEmpty(entry, CedarModel.ValueConstraints.termType)),
        );
      this.readSourceAndVersion(entry, vocabulary, classBuilder, entryPath, format);
      return classBuilder.build();
    }

    if (format === 'yaml') {
      refuseEmptyYamlUri(entry, YamlKeys.Controlled.termBaseIri, YamlKeys.Controlled.termBaseIri, true);
    }
    const maxDepth = this.readInteger(entry, YamlKeys.Controlled.termMaxDepth, entryPath, format);
    if (maxDepth !== null && maxDepth < 0) {
      throw new Error(
        `Branch termMaxDepth must be a nonnegative integer at ${entryPath.add(YamlKeys.Controlled.termMaxDepth).toPointer()}.`,
      );
    }
    const branchBuilder = new ControlledTermBranchBuilder()
      .withUri(ReaderUtil.getStandaloneURI(entry, YamlKeys.Controlled.termBaseIri))
      .withSource(ReaderUtil.getStringOrEmpty(vocabulary, nameKey))
      .withName(requiredText(entry, YamlKeys.Controlled.termBaseLabel, entryPath))
      .withAcronym(source)
      .withMaxDepth(maxDepth ?? 0)
      .withOperator(this.readOperator(entry, entryPath));
    this.readSourceAndVersion(entry, vocabulary, branchBuilder, entryPath, format);
    return branchBuilder.build();
  }

  public static writeEntries(
    entries: ReadonlyArray<ValueConstraintCodedEntry>,
    yamlWriters: SchemaYamlWriters,
    format: 'json' | 'yaml' = 'yaml',
  ): JsonNode[] {
    return entries.map((entry) => this.writeEntry(entry, yamlWriters, format));
  }

  public static writeEntry(entry: ValueConstraintCodedEntry, yamlWriters: SchemaYamlWriters, format: 'json' | 'yaml' = 'yaml'): JsonNode {
    if (entry instanceof ValueConstraintCodedIntersection) {
      return {
        [YamlKeys.type]: YamlValues.Controlled.intersection,
        [YamlKeys.of]: this.writeEntries(entry.of, yamlWriters, format),
      };
    }
    if (entry instanceof ValueConstraintCodedReference) {
      const node: JsonNode = {
        [YamlKeys.type]: YamlValues.Controlled.reference,
        [YamlKeys.id]: entry.id,
        [YamlKeys.version]: entry.version,
      };
      if (entry.resolved !== null) {
        node[YamlKeys.resolved] = this.writeSnapshot(entry.resolved, yamlWriters, format);
      }
      return node;
    }
    return yamlWriters.getWriterForValueConstraint(entry).getAsJsonNode(entry, format);
  }

  /** Write one referenced revision's rules. Its `includeInactive` is always stated; an empty `exclude` is not. */
  public static writeSnapshot(
    snapshot: ValueConstraintCodedSnapshot,
    yamlWriters: SchemaYamlWriters,
    format: 'json' | 'yaml' = 'yaml',
  ): JsonNode {
    const node: JsonNode = {
      [YamlKeys.Controlled.includeInactive]: snapshot.includeInactive,
      [YamlKeys.values]: this.writeEntries(snapshot.values, yamlWriters, format),
    };
    if (snapshot.exclude.length > 0) {
      node[YamlKeys.exclude] = this.writeEntries(snapshot.exclude, yamlWriters, format);
    }
    return node;
  }

  /** The operator a branch entry states, or null where it states none. An absent key leaves the read vocabulary unchanged. */
  private static readOperator(entry: JsonNode, entryPath: JsonPath): BranchOperator | null {
    if (!YamlKeyTracking.hasExtension(entry, YamlKeys.Controlled.operator)) {
      return null;
    }
    return readBranchOperator(entry[YamlKeys.Controlled.operator], entryPath.add(YamlKeys.Controlled.operator).toPointer());
  }

  private static readInteger(entry: JsonNode, key: string, entryPath: JsonPath, format: 'json' | 'yaml'): number | null {
    if (format === 'json') {
      return ReaderUtil.getJsonJavaIntOrNull(entry, key, entryPath);
    }
    return yamlInteger(entry, key, entryPath);
  }

  /** The service address the entry states, or null where it states none. No address is derived from the acronym. */
  private static readOntologyUri(entry: JsonNode, entryPath: JsonPath, format: 'json' | 'yaml'): Iri | null {
    const key = format === 'yaml' ? YamlKeys.Controlled.serviceUri : CedarModel.ValueConstraints.sourceUri;
    const at = format === 'yaml' ? entryPath.add(YamlKeys.Controlled.vocabulary) : entryPath;
    if (optionalText(entry, key, at) === null) {
      return null;
    }
    return positioned(at.toPointer(), () => {
      if (format === 'yaml') {
        refuseEmptyYamlUri(entry, key);
      }
      return ReaderUtil.getStandaloneURI(entry, key);
    });
  }

  private static readSourceAndVersion(
    entry: JsonNode,
    vocabulary: JsonNode,
    builder: SourceExplicitBuilder,
    entryPath: JsonPath,
    format: 'json' | 'yaml',
  ): void {
    const at = format === 'yaml' ? entryPath.add(YamlKeys.Controlled.vocabulary) : entryPath;
    const iriKey = format === 'yaml' ? YamlKeys.iri : YamlKeys.Controlled.sourceIri;
    const sourceIri = positioned(at.toPointer(), () => {
      if (format === 'yaml') {
        refuseEmptyYamlUri(vocabulary, YamlKeys.iri);
      }
      const raw = ReaderUtil.getString(vocabulary, iriKey);
      if (raw === null || raw === '') return Iri.empty();
      return ReaderUtil.getStandaloneURI(vocabulary, iriKey);
    });
    if (!sourceIri.isEmpty()) {
      builder.withIri(sourceIri);
    }
    const systemKey = format === 'yaml' ? YamlKeys.Controlled.system : YamlKeys.Controlled.sourceSystem;
    const system = ReaderUtil.getString(vocabulary, systemKey);
    VocabularySystem.assertValid(system, at.add(systemKey).toPointer());
    builder.withSourceSystem(system);
    builder.withVersion(this.readVersion(vocabulary[YamlKeys.version], at.add(YamlKeys.version)));
    builder.withLinks(readConstraintLinks(entry.links));
  }

  private static readVersion(versionNode: unknown, versionPath: JsonPath): ControlledTermVersion | null {
    // A standalone terminology entry may explicitly follow the active release.
    if (versionNode === undefined || versionNode === 'latest') {
      return null;
    }
    if (!isPlainObject(versionNode)) {
      throw new Error(`A pinned source version must be an object at ${versionPath.toPointer()}.`);
    }
    const allowedVersionKeys = new Set([
      YamlKeys.Controlled.versionId,
      YamlKeys.Controlled.versionEffectiveDate,
      YamlKeys.Controlled.versionDeclaredVersion,
    ]);
    for (const key of Object.keys(versionNode)) {
      if (!allowedVersionKeys.has(key)) {
        throw new Error(`Unexpected key "${key}" in source version at ${versionPath.add(key).toPointer()}.`);
      }
    }
    const id = requiredText(versionNode, YamlKeys.Controlled.versionId, versionPath);
    if (JavaStrings.isBlank(id)) {
      throw new Error(`A pinned version's id must not be blank at ${versionPath.add(YamlKeys.Controlled.versionId).toPointer()}.`);
    }
    const effectiveDate = optionalText(versionNode, YamlKeys.Controlled.versionEffectiveDate, versionPath);
    const declaredVersion = optionalText(versionNode, YamlKeys.Controlled.versionDeclaredVersion, versionPath);
    return ModelDrafts.create(() => new ControlledTermVersion(id, effectiveDate, declaredVersion));
  }
}
