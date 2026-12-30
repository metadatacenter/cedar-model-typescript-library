import { IdentifierPolicy } from './IdentifierPolicy';
import { TextPolicy } from './TextPolicy';

/**
 * The vocabulary release a filled term came from, as the version triple a value constraint pins.
 *
 * `id` identifies the snapshot and is never empty or blank. `effectiveDate` and `declaredVersion`
 * are labels for people and are absent when the source did not state them.
 */
export interface TermVersion {
  readonly id: string;
  readonly effectiveDate?: string;
  readonly declaredVersion?: string;
}

/**
 * Where a filled term came from: the system that served it, the IRI of its vocabulary and the
 * vocabulary release. Each part is null when it is unknown. An unversioned authority, such as ORCID,
 * states a system and an IRI and no version.
 */
export interface TermProvenance {
  readonly sourceSystem: string | null;
  readonly sourceIri: string | null;
  readonly version: TermVersion | null;
}

/** A problem with one provenance key of a value, relative to the value. */
export interface TermProvenanceProblem {
  readonly path: readonly string[];
  readonly message: string;
}

const TEMPLATE_FIELD = 'https://schema.metadatacenter.org/core/TemplateField';

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * The `sourceSystem`, `sourceIri` and `version` keys an IRI-valued field value may carry beside its
 * `@id`, `rdfs:label` and `skos:notation`, as the Java `TermProvenancePolicy` of
 * cedar-model-validation-library and the Java artifact library read, write and judge them.
 *
 * The keys are JSON-only: no `@context` maps them. They describe a term, so they belong only on a
 * value that holds an `@id`, and none of them may be null. JSON and YAML use the same key names.
 *
 * An IRI-valued field is one whose `properties` declares `@id` and not `@value`: a controlled-term
 * field, a link field or an external authority field. A template rendered since provenance was
 * introduced declares the three keys there. A template published before then does not, and an
 * instance is judged against it as if each IRI-valued field declared the keys it lacks, with exactly
 * the shapes a newly rendered field declares (`declared`). Every other undeclared key is still
 * refused, and a literal field still refuses all three.
 */
export class TermProvenancePolicy {
  private constructor() {}

  static readonly SOURCE_SYSTEM = 'sourceSystem';
  static readonly SOURCE_IRI = 'sourceIri';
  static readonly VERSION = 'version';
  static readonly VERSION_ID = 'id';
  static readonly VERSION_EFFECTIVE_DATE = 'effectiveDate';
  static readonly VERSION_DECLARED_VERSION = 'declaredVersion';

  /** The three keys, in the order a writer writes them, after every other key of a value. */
  static readonly KEYS: readonly string[] = Object.freeze([
    TermProvenancePolicy.SOURCE_SYSTEM,
    TermProvenancePolicy.SOURCE_IRI,
    TermProvenancePolicy.VERSION,
  ]);

  /** The keys of a version, in the order a writer writes them. */
  static readonly VERSION_KEYS: readonly string[] = Object.freeze([
    TermProvenancePolicy.VERSION_ID,
    TermProvenancePolicy.VERSION_EFFECTIVE_DATE,
    TermProvenancePolicy.VERSION_DECLARED_VERSION,
  ]);

  /** No provenance. */
  static readonly NONE: TermProvenance = Object.freeze({ sourceSystem: null, sourceIri: null, version: null });

  /** Whether `key` is one of the three provenance keys. */
  static isKey(key: string): boolean {
    return TermProvenancePolicy.KEYS.includes(key);
  }

  /** Whether `provenance` states nothing. */
  static isEmpty(provenance: TermProvenance): boolean {
    return provenance.sourceSystem === null && provenance.sourceIri === null && provenance.version === null;
  }

  /**
   * The declaration of `key` in a newly rendered IRI-valued field, a fresh object with its keys in the
   * order the Java renderer writes them.
   */
  static declaration(key: string): JsonObject {
    switch (key) {
      case TermProvenancePolicy.SOURCE_SYSTEM:
        return { type: 'string', minLength: 1 };
      case TermProvenancePolicy.SOURCE_IRI:
        return { type: 'string', format: 'uri', minLength: 1 };
      case TermProvenancePolicy.VERSION:
        return {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            effectiveDate: { type: 'string' },
            declaredVersion: { type: 'string' },
          },
          required: ['id'],
          additionalProperties: false,
        };
      default:
        throw new Error(`Not a provenance key: ${key}`);
    }
  }

  /** The three declarations a newly rendered IRI-valued field appends to its `properties`, in order. */
  static declarations(): JsonObject {
    return Object.fromEntries(TermProvenancePolicy.KEYS.map((key) => [key, TermProvenancePolicy.declaration(key)]));
  }

  /** Whether `fieldSchema` is a template field whose values are IRIs, and so may carry provenance. */
  static isIriValuedField(fieldSchema: unknown): boolean {
    if (!isObject(fieldSchema) || fieldSchema['@type'] !== TEMPLATE_FIELD) return false;
    const properties = fieldSchema.properties;
    return isObject(properties) && Object.hasOwn(properties, '@id') && !Object.hasOwn(properties, '@value');
  }

  /**
   * The schema an instance is judged against: `schema` itself when every IRI-valued field in it
   * declares all three keys, and otherwise a copy in which each declares those it lacked. The walk
   * follows `items` and `properties`, and stops at a field, as the Java policy's does.
   */
  static declared<T>(schema: T): T {
    if (!TermProvenancePolicy.needsDeclarations(schema)) return schema;
    const copy = structuredClone(schema);
    TermProvenancePolicy.addDeclarations(copy);
    return copy;
  }

  private static needsDeclarations(node: unknown): boolean {
    if (!isObject(node)) return false;
    if (TermProvenancePolicy.isIriValuedField(node)) {
      const properties = node.properties as JsonObject;
      return TermProvenancePolicy.KEYS.some((key) => !Object.hasOwn(properties, key));
    }
    if (node['@type'] === TEMPLATE_FIELD) return false;
    if (TermProvenancePolicy.needsDeclarations(node.items)) return true;
    const properties = node.properties;
    return isObject(properties) && Object.values(properties).some((child) => TermProvenancePolicy.needsDeclarations(child));
  }

  private static addDeclarations(node: unknown): void {
    if (!isObject(node)) return;
    if (TermProvenancePolicy.isIriValuedField(node)) {
      const properties = node.properties as JsonObject;
      for (const key of TermProvenancePolicy.KEYS)
        if (!Object.hasOwn(properties, key)) properties[key] = TermProvenancePolicy.declaration(key);
      return;
    }
    if (node['@type'] === TEMPLATE_FIELD) return;
    TermProvenancePolicy.addDeclarations(node.items);
    const properties = node.properties;
    if (isObject(properties)) Object.values(properties).forEach((child) => TermProvenancePolicy.addDeclarations(child));
  }

  /** Whether a stored value states any provenance key. */
  static statesProvenance(value: unknown): boolean {
    return isObject(value) && TermProvenancePolicy.KEYS.some((key) => Object.hasOwn(value, key));
  }

  /** The provenance keys a stored value states without holding a term, an `@id` that is a string. */
  static misplaced(value: JsonObject): TermProvenanceProblem[] {
    if (typeof value['@id'] === 'string') return [];
    return TermProvenancePolicy.KEYS.filter((key) => Object.hasOwn(value, key)).map((key) => ({
      path: [key],
      message: 'Vocabulary provenance is allowed only on a value that holds an @id.',
    }));
  }

  /**
   * What a stored value's provenance keys get wrong, judged against the shapes a newly rendered field
   * declares, plus the rules a schema cannot state: the keys belong only beside an `@id`, and a version
   * id is not blank. Only the keys in `keys` are judged, so a caller holding a schema that declares
   * fewer leaves the rest to its additional-properties rule. `requireTerm` false leaves out the rule
   * that the keys stand beside an `@id`, which the Java validator applies to IRI-valued fields alone.
   */
  static problems(value: JsonObject, keys: readonly string[] = TermProvenancePolicy.KEYS, requireTerm = true): TermProvenanceProblem[] {
    const found: TermProvenanceProblem[] = requireTerm
      ? TermProvenancePolicy.misplaced(value).filter(({ path }) => keys.includes(path[0]))
      : [];
    for (const key of TermProvenancePolicy.KEYS) {
      if (!Object.hasOwn(value, key) || !keys.includes(key)) continue;
      const stated = value[key];
      if (key === TermProvenancePolicy.VERSION) {
        found.push(...TermProvenancePolicy.versionProblems(stated));
      } else if (typeof stated !== 'string' || stated === '') {
        found.push({ path: [key], message: `${key} must be a nonempty string.` });
      } else if (key === TermProvenancePolicy.SOURCE_IRI && !IdentifierPolicy.matchesUriFormat(stated)) {
        found.push({ path: [key], message: 'sourceIri must be an IRI.' });
      }
    }
    return found;
  }

  private static versionProblems(version: unknown): TermProvenanceProblem[] {
    const at = TermProvenancePolicy.VERSION;
    if (!isObject(version)) return [{ path: [at], message: 'A version must be an object.' }];
    const found: TermProvenanceProblem[] = [];
    for (const key of Object.keys(version)) {
      if (!TermProvenancePolicy.VERSION_KEYS.includes(key)) found.push({ path: [at, key], message: 'A version does not have this key.' });
    }
    const id = version[TermProvenancePolicy.VERSION_ID];
    if (!Object.hasOwn(version, TermProvenancePolicy.VERSION_ID)) {
      found.push({ path: [at, TermProvenancePolicy.VERSION_ID], message: 'A version must have an id.' });
    } else if (typeof id !== 'string' || id === '') {
      found.push({ path: [at, TermProvenancePolicy.VERSION_ID], message: 'A version id must be a nonempty string.' });
    } else if (TextPolicy.isBlank(id)) {
      found.push({ path: [at, TermProvenancePolicy.VERSION_ID], message: 'A version id must not be blank.' });
    }
    for (const key of [TermProvenancePolicy.VERSION_EFFECTIVE_DATE, TermProvenancePolicy.VERSION_DECLARED_VERSION]) {
      if (Object.hasOwn(version, key) && typeof version[key] !== 'string')
        found.push({ path: [at, key], message: `${key} must be a string.` });
    }
    return found;
  }

  /**
   * The provenance a stored value states, as the readers read it, JSON and YAML alike. A value that
   * states none reads as `NONE`. A malformed key is refused, with its path below `path`: a key on a
   * value with no `@id` (`holdsTerm` false), a null, a non-string or an empty `sourceSystem` or
   * `sourceIri`, a `sourceIri` that is not an IRI by the rule `@id` follows, and a `version` that is
   * not an object with a nonempty, nonblank `id`, optional string `effectiveDate` and
   * `declaredVersion`, and no other key. Every key is asked for, whether or not the value holds it.
   */
  static read(value: JsonObject, path: string, holdsTerm: boolean, versionKey: string = TermProvenancePolicy.VERSION): TermProvenance {
    const stated = [TermProvenancePolicy.SOURCE_SYSTEM, TermProvenancePolicy.SOURCE_IRI, versionKey].filter((key) =>
      Object.hasOwn(value, key),
    );
    if (stated.length === 0) return TermProvenancePolicy.NONE;
    if (!holdsTerm) {
      throw new Error(`Vocabulary provenance is allowed only on a value that holds an @id, at ${path}/${stated[0]}.`);
    }
    const sourceSystem = TermProvenancePolicy.readText(value, TermProvenancePolicy.SOURCE_SYSTEM, path);
    const sourceIri = TermProvenancePolicy.readText(value, TermProvenancePolicy.SOURCE_IRI, path);
    if (sourceIri !== null) IdentifierPolicy.assertFieldIri(sourceIri, `${path}/${TermProvenancePolicy.SOURCE_IRI}`);
    const version = Object.hasOwn(value, versionKey) ? TermProvenancePolicy.readVersion(value[versionKey], `${path}/${versionKey}`) : null;
    return { sourceSystem, sourceIri, version };
  }

  private static readText(value: JsonObject, key: string, path: string): string | null {
    if (!Object.hasOwn(value, key)) return null;
    const stated = value[key];
    if (typeof stated !== 'string' || stated === '') {
      throw new Error(`Expected a nonempty string at ${path}/${key}.`);
    }
    return stated;
  }

  private static readVersion(version: unknown, path: string): TermVersion {
    if (!isObject(version)) throw new Error(`A version must be an object at ${path}.`);
    const id: unknown = Object.hasOwn(version, TermProvenancePolicy.VERSION_ID) ? version[TermProvenancePolicy.VERSION_ID] : undefined;
    const effectiveDate = Object.hasOwn(version, TermProvenancePolicy.VERSION_EFFECTIVE_DATE);
    const declaredVersion = Object.hasOwn(version, TermProvenancePolicy.VERSION_DECLARED_VERSION);
    for (const key of Object.keys(version)) {
      if (!TermProvenancePolicy.VERSION_KEYS.includes(key)) throw new Error(`Unexpected key "${key}" in a version at ${path}/${key}.`);
    }
    if (typeof id !== 'string' || id === '') {
      throw new Error(`A version needs a nonempty string at ${path}/${TermProvenancePolicy.VERSION_ID}.`);
    }
    if (TextPolicy.isBlank(id)) throw new Error(`A version id must not be blank, at ${path}/${TermProvenancePolicy.VERSION_ID}.`);
    const result: { id: string; effectiveDate?: string; declaredVersion?: string } = { id };
    for (const [key, stated] of [
      [TermProvenancePolicy.VERSION_EFFECTIVE_DATE, effectiveDate],
      [TermProvenancePolicy.VERSION_DECLARED_VERSION, declaredVersion],
    ] as const) {
      if (!stated) continue;
      const text: unknown = version[key];
      if (typeof text !== 'string') throw new Error(`Expected a string at ${path}/${key}.`);
      result[key] = text;
    }
    return result;
  }

  /**
   * Refuse a provenance a caller composes that no reader would read back: an empty `sourceSystem` or
   * `sourceIri`, a `sourceIri` that is not an IRI, and a version whose id is empty or blank or whose
   * labels are not strings.
   */
  static assertValid(provenance: TermProvenance): void {
    const node: JsonObject = { '@id': 'urn:x' };
    if (provenance.sourceSystem !== null) node.sourceSystem = provenance.sourceSystem;
    if (provenance.sourceIri !== null) node.sourceIri = provenance.sourceIri;
    if (provenance.version !== null) node.version = provenance.version;
    const [problem] = TermProvenancePolicy.problems(node);
    if (problem !== undefined) throw new Error(`Invalid vocabulary provenance at ${problem.path.join('/')}: ${problem.message}`);
  }

  /**
   * The keys a writer writes for `provenance`, in order, as a fragment to append after every other key of
   * a value. The same fragment serves JSON and YAML.
   */
  static write(provenance: TermProvenance, versionKey: string = TermProvenancePolicy.VERSION): JsonObject {
    const fragment: JsonObject = {};
    if (provenance.sourceSystem !== null) fragment[TermProvenancePolicy.SOURCE_SYSTEM] = provenance.sourceSystem;
    if (provenance.sourceIri !== null) fragment[TermProvenancePolicy.SOURCE_IRI] = provenance.sourceIri;
    const version = provenance.version;
    if (version !== null) {
      const written: JsonObject = { [TermProvenancePolicy.VERSION_ID]: version.id };
      if (version.effectiveDate !== undefined) written[TermProvenancePolicy.VERSION_EFFECTIVE_DATE] = version.effectiveDate;
      if (version.declaredVersion !== undefined) written[TermProvenancePolicy.VERSION_DECLARED_VERSION] = version.declaredVersion;
      fragment[versionKey] = written;
    }
    return fragment;
  }
}
