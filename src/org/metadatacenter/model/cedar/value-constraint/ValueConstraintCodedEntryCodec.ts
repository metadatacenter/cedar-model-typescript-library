import { ModelDrafts } from '../ModelCopies';
import { JsonNode } from '../types/basic-types/JsonNode';
import { JsonPath } from '../util/path/JsonPath';
import { YamlKeys } from '../constants/YamlKeys';
import { YamlValues } from '../constants/YamlValues';
import { ReaderUtil } from '../../../io/reader/ReaderUtil';
import { yamlNumberSpelling } from '../../../io/reader/yaml/YamlSourcePolicy';
import { refuseEmptyYamlUri } from '../../../io/reader/yaml/YamlEmptyUri';
import { BioportalTermType } from '../types/bioportal-types/BioportalTermType';
import { Iri } from '../types/wrapped-types/Iri';
import { JavaStrings } from '../util/JavaStrings';
import { ControlledTermVersion } from '../field/dynamic/controlled-term/value-constraint/ControlledTermVersion';
import { ConstraintLinks, readConstraintLinks } from '../field/dynamic/controlled-term/value-constraint/ConstraintLinks';
import { ControlledTermOntology } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermOntologyBuilder } from '../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntologyBuilder';
import { ControlledTermClassBuilder } from '../field/dynamic/controlled-term/value-constraint/class/ControlledTermClassBuilder';
import { ControlledTermBranchBuilder } from '../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranchBuilder';
import { ControlledTermValueSetBuilder } from '../field/dynamic/controlled-term/value-constraint/value-set/ControlledTermValueSetBuilder';
import { CedarYamlWriters } from '../../../io/writer/yaml/CedarYamlWriters';
import { ValueConstraintCodedEntry } from './ValueConstraintRules';

const SUPPORTED_CODED_TYPES: ReadonlySet<string> = new Set([
  YamlValues.Controlled.ontology,
  YamlValues.Controlled.class,
  YamlValues.Controlled.branch,
  YamlValues.Controlled.valueSet,
]);

const UNSUPPORTED_COMPOSITION_TYPES: ReadonlySet<string> = new Set(['intersection', 'reference']);

const SHARED_ENTRY_KEYS: ReadonlyArray<string> = [
  YamlKeys.type,
  YamlKeys.Controlled.sourceSystem,
  YamlKeys.Controlled.sourceIri,
  YamlKeys.version,
  'links',
];

const ALLOWED_KEYS_BY_TYPE: Record<string, ReadonlySet<string>> = {
  [YamlValues.Controlled.ontology]: new Set([
    ...SHARED_ENTRY_KEYS,
    YamlKeys.Controlled.sourceAcronym,
    YamlKeys.Controlled.sourceName,
    YamlKeys.Controlled.sourceUri,
    YamlKeys.Controlled.termCount,
    YamlKeys.Controlled.exclusions,
  ]),
  [YamlValues.Controlled.class]: new Set([
    ...SHARED_ENTRY_KEYS,
    YamlKeys.Controlled.sourceAcronym,
    YamlKeys.Controlled.termIri,
    YamlKeys.Controlled.termType,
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
  ]),
  [YamlValues.Controlled.valueSet]: new Set([
    ...SHARED_ENTRY_KEYS,
    YamlKeys.Controlled.sourceAcronym,
    YamlKeys.Controlled.termBaseIri,
    YamlKeys.Controlled.termBaseLabel,
    YamlKeys.Controlled.termCount,
    YamlKeys.Controlled.exclusions,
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
 * Shared codec for coded `values` entries in standalone `ValueConstraint` JSON and YAML documents.
 * Both JSON and YAML standalone definitions serialize coded entries with the YAML rule keys.
 */
export class ValueConstraintCodedEntryCodec {
  public static readEntries(rawValues: unknown, path: JsonPath, format: 'json' | 'yaml'): ValueConstraintCodedEntry[] {
    if (!Array.isArray(rawValues) || rawValues.length === 0) {
      throw new Error(`An IRI value constraint requires a nonempty "values" list at ${path.toPointer() || '/values'}.`);
    }
    return rawValues.map((entry, index) => this.readEntry(entry, path.add(index), format));
  }

  public static readEntry(entry: unknown, entryPath: JsonPath, format: 'json' | 'yaml'): ValueConstraintCodedEntry {
    if (!isPlainObject(entry)) {
      throw new Error(`Value constraint entry must be an object at ${entryPath.toPointer()}.`);
    }
    const rawType: unknown = Object.hasOwn(entry, YamlKeys.type) ? entry[YamlKeys.type] : undefined;
    if (typeof rawType !== 'string' || rawType === '') {
      throw new Error(`Missing or invalid "type" at ${entryPath.add(YamlKeys.type).toPointer()}.`);
    }
    if (UNSUPPORTED_COMPOSITION_TYPES.has(rawType)) {
      throw new Error(`Composition operator "${rawType}" is not supported in this release at ${entryPath.add(YamlKeys.type).toPointer()}.`);
    }
    if (!SUPPORTED_CODED_TYPES.has(rawType)) {
      throw new Error(
        `Invalid value constraint type "${rawType}" at ${entryPath.add(YamlKeys.type).toPointer()}. Expected one of ontology, class, branch or valueSet.`,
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

    if (rawType === YamlValues.Controlled.ontology) {
      const acronym = ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceAcronym);
      const name = ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceName);
      if (acronym === '') {
        throw new Error(
          `Ontology entry requires a non-empty sourceAcronym at ${entryPath.add(YamlKeys.Controlled.sourceAcronym).toPointer()}.`,
        );
      }
      const ontologyBuilder = new ControlledTermOntologyBuilder()
        .withAcronym(acronym)
        .withName(name)
        .withUri(this.readOntologyUri(entry, format))
        .withNumTerms(this.readInteger(entry, YamlKeys.Controlled.termCount, entryPath, format))
        .withExclusions(this.readExclusions(entry, entryPath));
      this.readSourceAndVersion(entry, ontologyBuilder, entryPath, format);
      return ontologyBuilder.build();
    }

    if (rawType === YamlValues.Controlled.class) {
      const prefLabel = ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.termLabel);
      const displayLabel = ReaderUtil.getString(entry, YamlKeys.Controlled.termDisplayLabel);
      if (format === 'yaml') {
        refuseEmptyYamlUri(entry, YamlKeys.Controlled.termIri, YamlKeys.Controlled.termIri, true);
      }
      const classBuilder = new ControlledTermClassBuilder()
        .withUri(ReaderUtil.getIdentifierURI(entry, YamlKeys.Controlled.termIri))
        .withSource(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceAcronym))
        .withLabel(displayLabel ?? prefLabel)
        .withPrefLabel(prefLabel)
        .withType(BioportalTermType.forYamlValue(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.termType)));
      this.readSourceAndVersion(entry, classBuilder, entryPath, format);
      return classBuilder.build();
    }

    if (rawType === YamlValues.Controlled.branch) {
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
        .withUri(ReaderUtil.getIdentifierURI(entry, YamlKeys.Controlled.termBaseIri))
        .withSource(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceName))
        .withName(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.termBaseLabel))
        .withAcronym(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceAcronym))
        .withMaxDepth(maxDepth ?? 0);
      this.readSourceAndVersion(entry, branchBuilder, entryPath, format);
      return branchBuilder.build();
    }

    // valueSet
    if (format === 'yaml') {
      refuseEmptyYamlUri(entry, YamlKeys.Controlled.termBaseIri, YamlKeys.Controlled.termBaseIri, true);
    }
    const valueSetBuilder = new ControlledTermValueSetBuilder()
      .withUri(ReaderUtil.getIdentifierURI(entry, YamlKeys.Controlled.termBaseIri))
      .withNumTerms(this.readInteger(entry, YamlKeys.Controlled.termCount, entryPath, format))
      .withVsCollection(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceAcronym))
      .withName(ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.termBaseLabel))
      .withExclusions(this.readExclusions(entry, entryPath));
    this.readSourceAndVersion(entry, valueSetBuilder, entryPath, format);
    return valueSetBuilder.build();
  }

  public static writeEntries(
    entries: ReadonlyArray<ValueConstraintCodedEntry>,
    yamlWriters: CedarYamlWriters,
    format: 'json' | 'yaml' = 'yaml',
  ): JsonNode[] {
    return entries.map((entry) => {
      const node = yamlWriters.getWriterForValueConstraint(entry).getAsJsonNode(entry);
      // Standalone JSON requires the service URI. YAML may omit it only if the acronym recovers it exactly.
      if (entry instanceof ControlledTermOntology) {
        const uri = entry.uri.getValue();
        if (format === 'json' || uri !== YamlValues.Controlled.derivedOntologyAddressPrefix + entry.acronym) {
          node[YamlKeys.Controlled.sourceUri] = uri;
        }
      }
      return node;
    });
  }

  private static readInteger(entry: JsonNode, key: string, entryPath: JsonPath, format: 'json' | 'yaml'): number | null {
    if (format === 'json') {
      return ReaderUtil.getJsonJavaIntOrNull(entry, key, entryPath);
    }
    return ReaderUtil.getJavaIntOrNull(entry, key, entryPath, yamlNumberSpelling(entry, key));
  }

  private static readExclusions(entry: JsonNode, entryPath: JsonPath): string[] {
    if (!Object.hasOwn(entry, YamlKeys.Controlled.exclusions)) {
      return [];
    }
    const raw: unknown = entry[YamlKeys.Controlled.exclusions];
    if (raw === null || raw === undefined) {
      return [];
    }
    if (!Array.isArray(raw)) {
      throw new Error(`Expected a list of strings at ${entryPath.add(YamlKeys.Controlled.exclusions).toPointer()}.`);
    }
    return raw.map((item: unknown, index: number) => {
      if (typeof item !== 'string' || item === '') {
        throw new Error(`Expected a non-empty string at ${entryPath.add(YamlKeys.Controlled.exclusions, index).toPointer()}.`);
      }
      return item;
    });
  }

  private static readOntologyUri(entry: JsonNode, format: 'json' | 'yaml'): Iri {
    if (ReaderUtil.getString(entry, YamlKeys.Controlled.sourceUri) != null) {
      if (format === 'yaml') {
        refuseEmptyYamlUri(entry, YamlKeys.Controlled.sourceUri);
      }
      return ReaderUtil.getIdentifierURI(entry, YamlKeys.Controlled.sourceUri);
    }
    return new Iri(
      YamlValues.Controlled.derivedOntologyAddressPrefix + ReaderUtil.getStringOrEmpty(entry, YamlKeys.Controlled.sourceAcronym),
    );
  }

  private static readSourceAndVersion(entry: JsonNode, builder: SourceExplicitBuilder, entryPath: JsonPath, format: 'json' | 'yaml'): void {
    if (format === 'yaml') {
      refuseEmptyYamlUri(entry, YamlKeys.Controlled.sourceIri);
    }
    const sourceIri = ReaderUtil.getURI(entry, YamlKeys.Controlled.sourceIri);
    if (!sourceIri.isEmpty()) {
      builder.withIri(sourceIri);
    }
    builder.withSourceSystem(ReaderUtil.getString(entry, YamlKeys.Controlled.sourceSystem));
    const version = Object.hasOwn(entry, YamlKeys.version) ? entry[YamlKeys.version] : undefined;
    builder.withVersion(this.readVersion(version, entryPath.add(YamlKeys.version)));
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
    const id: unknown = Object.hasOwn(versionNode, YamlKeys.Controlled.versionId) ? versionNode[YamlKeys.Controlled.versionId] : undefined;
    if (typeof id !== 'string' || id === '') {
      throw new Error(`A pinned version needs a non-empty string at "${versionPath.add(YamlKeys.Controlled.versionId).toPointer()}".`);
    }
    if (JavaStrings.isBlank(id)) {
      throw new Error(`A pinned version's id at "${versionPath.add(YamlKeys.Controlled.versionId).toPointer()}" must not be blank.`);
    }
    const effectiveDate = ReaderUtil.getText(versionNode, YamlKeys.Controlled.versionEffectiveDate);
    const declaredVersion = ReaderUtil.getText(versionNode, YamlKeys.Controlled.versionDeclaredVersion);
    return ModelDrafts.create(() => new ControlledTermVersion(id, effectiveDate, declaredVersion));
  }
}
