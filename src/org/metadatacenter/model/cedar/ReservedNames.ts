import { YamlKeys } from './constants/YamlKeys';
import { ModelCopies } from './ModelCopies';

/**
 * The names a child of a template or element may not take.
 *
 * Every child's key, and every attribute name a form-filler invents for an attribute-value field,
 * becomes a property of an instance's JSON object beside the properties CEDAR writes there itself.
 * Such a name therefore may not be a JSON-LD keyword, a CEDAR instance property or an object
 * internal that a JavaScript object cannot hold as an ordinary key.
 *
 * An attribute's name has one more constraint. In YAML an attribute-value field sits under `children`
 * beside answers and element occurrences, and only its keys tell a reader which of the three a mapping
 * is. An attribute therefore may not take a key that an answer or an element occurrence can have there.
 *
 * The Java artifact library's `ReservedNames` answers the same questions with the same sets,
 * and the editors ask whichever library they are built on.
 */
export abstract class ReservedNames {
  private static readonly INSTANCE_PROPERTIES: ReadonlySet<string> = new Set([
    'schema:name',
    'schema:description',
    'schema:identifier',
    'schema:isBasedOn',
    'pav:createdOn',
    'pav:createdBy',
    'pav:lastUpdatedOn',
    'pav:derivedFrom',
    'oslc:modifiedBy',
    '_annotations',
    'rdfs:label',
    'skos:notation',
    'skos:prefLabel',
    'skos:altLabel',
  ]);

  private static readonly OBJECT_INTERNALS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

  /** The keys an answer or an element occurrence can have under `children` in an instance's YAML. */
  public static readonly CHILD_INSTANCE_YAML_KEYS: ReadonlySet<string> = ModelCopies.snapshot(
    new Set([
      YamlKeys.value,
      YamlKeys.id,
      YamlKeys.label,
      YamlKeys.notation,
      YamlKeys.language,
      YamlKeys.datatype,
      YamlKeys.instanceType,
      YamlKeys.Controlled.vocabulary,
      YamlKeys.type,
      YamlKeys.children,
      YamlKeys.annotations,
    ]),
  );

  /** Why an attribute may not take a name of {@link CHILD_INSTANCE_YAML_KEYS}, with every such name. */
  public static yamlKeyRequirement(name: string): string {
    return `"${name}" is a reserved name (${[...ReservedNames.CHILD_INSTANCE_YAML_KEYS].sort().join(', ')}) and cannot name an attribute`;
  }

  /** Refuse unsafe child/attribute names before inserting into any model dictionary. */
  public static requireChildName(name: string): void {
    if (ReservedNames.isReservedName(name)) throw new Error(`Child name "${name}" is reserved for CEDAR instance metadata.`);
  }

  private constructor() {}

  /** Whether neither a child nor an attribute may take this name. */
  public static isReservedName(name: string): boolean {
    return name.startsWith('@') || ReservedNames.INSTANCE_PROPERTIES.has(name) || ReservedNames.OBJECT_INTERNALS.has(name);
  }

  /**
   * Whether the name is an object internal, which a JavaScript object cannot hold as an ordinary key.
   * Unlike a JSON-LD keyword or a CEDAR instance property, no container declares an instance property
   * of this name, so a template or element whose `properties` states one is refused rather than read
   * past.
   */
  public static isObjectInternal(name: string): boolean {
    return ReservedNames.OBJECT_INTERNALS.has(name);
  }

  /** Whether an attribute of an attribute-value field may not take this name. */
  public static isReservedAttributeName(name: string): boolean {
    return ReservedNames.isReservedName(name) || ReservedNames.CHILD_INSTANCE_YAML_KEYS.has(name);
  }
}
