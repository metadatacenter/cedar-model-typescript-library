import { JsonNode } from '../../../model/cedar/types/basic-types/JsonNode';
import { JsonPath } from '../../../model/cedar/util/path/JsonPath';
import { JsonSchema } from '../../../model/cedar/constants/JsonSchema';
import { CedarModel } from '../../../model/cedar/constants/CedarModel';
import { CedarArtifactType } from '../../../model/cedar/types/cedar-types/CedarArtifactType';
import { CedarSchemaValues } from '../../../model/cedar/types/wrapped-types/ArtifactSchema';
import { SchemaVersion, SchemaVersionValues } from '../../../model/cedar/types/wrapped-types/SchemaVersion';
import { JavascriptTypeValues } from '../../../model/cedar/types/wrapped-types/JavascriptType';
import { JsonSourcePolicy } from '../../../policy/JsonSourcePolicy';
import { ExactDecimal } from '../../../policy/NumericPolicy';
import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { ReaderUtil } from '../ReaderUtil';

/** The four types a schema artifact can declare. */
const SCHEMA_ARTIFACT_TYPES: readonly CedarArtifactType[] = [
  CedarArtifactType.TEMPLATE,
  CedarArtifactType.TEMPLATE_ELEMENT,
  CedarArtifactType.TEMPLATE_FIELD,
  CedarArtifactType.STATIC_TEMPLATE_FIELD,
];

/** The types each kind of schema artifact can declare, and the word Java's refusal uses for it. */
const KINDS = {
  template: { types: [CedarArtifactType.TEMPLATE], word: 'template' },
  element: { types: [CedarArtifactType.TEMPLATE_ELEMENT], word: 'element' },
  field: { types: [CedarArtifactType.TEMPLATE_FIELD, CedarArtifactType.STATIC_TEMPLATE_FIELD], word: 'field' },
} as const;

/** The further names the meta-schemas let a `@context` bind, spelled as their `patternProperties` spell them. */
const CONTEXT_NAMES = {
  container: /^(?!(schema|xsd|pav|oslc|bibo|_annotations|@language|\$))[^.]+$/,
  field: /^(?!(schema|xsd|pav|oslc|skos|_annotations|@language|\$))[^.]+$/,
} as const;

/**
 * What a schema artifact declares about itself in JSON, held to the Java JSON reader's rules: the
 * JSON-LD type it claims, the JSON Schema it is written in, the JSON Schema type it is and the model
 * version it follows. This library's readers compared each with the expected value and recorded a
 * difference, or read nothing, and its writers then wrote the expected value back, so a document Java
 * refuses was read and written as one Java accepts. Java refuses the document, and so does each check
 * here. Most refusals use Java's words. The two for a missing or repeated `@type` say it more plainly.
 *
 * A compatibility reader still opens an artifact that leaves one of these declarations out, as it
 * always has. CEE opens a host's template with it, and relies on it to read a template that states
 * nothing but its properties. It refuses a declaration that is there and wrong, as a strict reader
 * does.
 */
export class JsonArtifactShape {
  private static shown(value: unknown): string {
    return JsonSourcePolicy.shown(value);
  }

  private static own(node: JsonNode, key: string): unknown {
    return ReaderUtil.states(node, key) ? node[key] : undefined;
  }

  /** What a stated value is, in a word a refusal can show without repeating the value. */
  private static kindOf(value: unknown): string {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'a list';
    if (typeof value === 'number' || ExactDecimal.isExact(value)) return 'a number';
    return `a ${typeof value}`;
  }

  private static isObject(value: unknown): boolean {
    return value !== null && typeof value === 'object' && !Array.isArray(value) && !ExactDecimal.isExact(value);
  }

  /**
   * Refuse a schema artifact whose structural members are stated as something other than what Java's
   * reader requires. A template's or an element's `@context`, `_ui` and `properties` must be objects. A
   * field's `@context` and `_ui` must be objects, and its `_valueConstraints` an object or null, which
   * states none. Java reads no other member of these as an object, so none is held to it here. A member
   * left out is judged where it is read.
   */
  static assertMemberShapes(node: JsonNode, path: JsonPath, kind: 'container' | 'field'): void {
    const members =
      kind === 'container'
        ? [JsonSchema.atContext, CedarModel.ui, JsonSchema.properties]
        : [JsonSchema.atContext, CedarModel.ui, CedarModel.valueConstraints];
    for (const key of members) {
      if (!ReaderUtil.states(node, key)) continue;
      const value: unknown = node[key];
      if (JsonArtifactShape.isObject(value) || (value === null && key === CedarModel.valueConstraints)) continue;
      throw new Error(`The ${key} at ${path.add(key).toPointer()} must be an object, not ${JsonArtifactShape.kindOf(value)}.`);
    }
  }

  /**
   * The entries of a schema artifact's `@context` its kind may state, whether or not this library writes
   * them. The meta-schemas let a container and a field bind any further name without a dot to an IRI,
   * except one that begins with a prefix they fix, and leave a static field's context open. Java reads
   * the same entries, refuses text that is no IRI in any of them, and writes none back.
   */
  static admittedContextEntries(context: JsonNode, kind: 'container' | 'field' | 'static', path: JsonPath): string[] {
    return [
      ...Object.keys(context).filter((key) => {
        if (key === CedarModel.annotations) return false;
        const value: unknown = context[key];
        if (typeof value === 'string' && !IdentifierPolicy.matchesUriFormat(value)) return false;
        return kind === 'static' || (typeof value === 'string' && CONTEXT_NAMES[kind].test(key));
      }),
      ...JsonArtifactShape.annotationNesting(context, path),
    ];
  }

  /**
   * `_annotations` where a `@context` maps it to `@nest`, which is how every writer nests an artifact's
   * annotations into the artifact, and which the meta-schemas declare. The term binds no prefix and maps
   * no child, and the writers state it again from the annotations the artifact holds. Any other value
   * conflicts with the reserved term, even in the legacy reader.
   */
  static annotationNesting(context: JsonNode | null, path: JsonPath): string[] {
    if (!context || !Object.hasOwn(context, CedarModel.annotations)) return [];
    if (context[CedarModel.annotations] !== '@nest')
      throw new Error(`_annotations must map to @nest at ${path.add(JsonSchema.atContext, CedarModel.annotations).toPointer()}`);
    return [CedarModel.annotations];
  }

  /**
   * The type a schema artifact declares, as Java reads `@type`: one IRI, given as a string or as a list
   * of exactly one, naming a template, an element, a field or a static field.
   */
  static declaredType(node: JsonNode, path: JsonPath): CedarArtifactType {
    const declared = JsonArtifactShape.own(node, JsonSchema.atType);
    const types = Array.isArray(declared) ? declared : declared === undefined || declared === null ? [] : [declared];
    if (types.length === 0) {
      throw new Error(`A schema artifact must declare a JSON-LD @type at ${path.toString()}`);
    }
    if (types.length !== 1) {
      throw new Error(`Expecting a single JSON-LD @type for a schema artifact, got ${types.length} at ${path.toString()}`);
    }
    const type = SCHEMA_ARTIFACT_TYPES.find((candidate) => candidate.getValue() === types[0]);
    if (type === undefined) {
      throw new Error(`Unexpected schema artifact JSON-LD @type ${JsonArtifactShape.shown(types[0])} at ${path.toString()}`);
    }
    return type;
  }

  /**
   * The type a schema artifact declares, read as `declaredType` reads it, or `CedarArtifactType.NULL`
   * when it declares none. Only a compatibility reader reads an artifact that declares none.
   */
  static declaredTypeOrNull(node: JsonNode, path: JsonPath): CedarArtifactType {
    return ReaderUtil.states(node, JsonSchema.atType) ? JsonArtifactShape.declaredType(node, path) : CedarArtifactType.NULL;
  }

  /** Whether `key` is left out of `node`, which only a compatibility reader takes. */
  static isTolerated(node: JsonNode, key: string, lenient: boolean): boolean {
    return lenient && !ReaderUtil.states(node, key);
  }

  /** Refuse an artifact read as a template, an element or a field that declares itself something else. */
  static assertDeclaredKind(node: JsonNode, path: JsonPath, kind: keyof typeof KINDS, lenient: boolean): void {
    if (JsonArtifactShape.isTolerated(node, JsonSchema.atType, lenient)) {
      return;
    }
    const type = JsonArtifactShape.declaredType(node, path);
    if (!(KINDS[kind].types as readonly CedarArtifactType[]).includes(type)) {
      throw new Error(`Unexpected ${KINDS[kind].word} schema artifact JSON-LD @type ${type.getValue()} at ${path.toString()}`);
    }
  }

  /** The type of a template's or an element's child, which is never a template. */
  static childType(node: JsonNode, path: JsonPath): CedarArtifactType {
    const type = JsonArtifactShape.declaredType(node, path);
    if (type === CedarArtifactType.TEMPLATE) {
      throw new Error(`Invalid nesting of template schema artifact at ${path.toString()}`);
    }
    return type;
  }

  /**
   * Refuse a `$schema` other than the JSON Schema draft CEDAR artifacts are written in. An artifact read
   * on its own must state it. A child need not, since Java reads children written without one.
   */
  static assertJsonSchemaUri(node: JsonNode, path: JsonPath, required: boolean, lenient: boolean): void {
    if (!ReaderUtil.states(node, CedarModel.schema) && (!required || lenient)) {
      return;
    }
    const declared = JsonArtifactShape.own(node, CedarModel.schema);
    if (declared !== CedarSchemaValues.CURRENT) {
      const shown = declared === undefined ? 'none' : JsonArtifactShape.shown(declared);
      throw new Error(`Expecting ${CedarSchemaValues.CURRENT}, got ${shown} at ${path.toString()}`);
    }
  }

  /** Refuse a template or an element whose JSON Schema type is not `object`. */
  static assertObjectType(node: JsonNode, path: JsonPath, lenient: boolean): void {
    if (JsonArtifactShape.isTolerated(node, JsonSchema.type, lenient)) {
      return;
    }
    const declared = JsonArtifactShape.own(node, JsonSchema.type);
    if (declared !== JavascriptTypeValues.OBJECT) {
      const shown = declared === undefined ? 'none' : JsonArtifactShape.shown(declared);
      throw new Error(`Expecting artifact JSON Schema type ${JavascriptTypeValues.OBJECT}, got ${shown} at ${path.toString()}`);
    }
  }

  /** Refuse a child whose JSON Schema type is neither `object`, for one instance, nor `array`, for several. */
  static assertChildJsonSchemaType(node: JsonNode, path: JsonPath, lenient: boolean): void {
    if (JsonArtifactShape.isTolerated(node, JsonSchema.type, lenient)) {
      return;
    }
    const declared = JsonArtifactShape.own(node, JsonSchema.type);
    if (declared !== JavascriptTypeValues.OBJECT && declared !== JavascriptTypeValues.ARRAY) {
      const shown = declared === undefined ? 'none' : JsonArtifactShape.shown(declared);
      throw new Error(`Expecting array or object, got ${shown} at ${path.toString()}`);
    }
  }

  /**
   * Refuse an artifact that does not state a supported model version (1.6.0 or 1.7.0), at any depth.
   * Feature-specific checks separately require 1.7.0 when value-constraint features are used.
   */
  static assertModelVersion(node: JsonNode, path: JsonPath, lenient: boolean): void {
    if (JsonArtifactShape.isTolerated(node, JsonSchema.schemaVersion, lenient)) {
      return;
    }
    const declared = JsonArtifactShape.own(node, JsonSchema.schemaVersion);
    if (typeof declared === 'string') {
      SchemaVersion.forValue(declared);
    }
    if (typeof declared !== 'string' || !SchemaVersion.isSupported(declared)) {
      const shown = declared === undefined || declared === null ? 'none' : JsonArtifactShape.shown(declared);
      throw new Error(`Expecting model version ${SchemaVersionValues.CURRENT}, got ${shown} at ${path.toString()}`);
    }
  }

  /** Version is per node. An unaffected sibling never inherits the parent's newer version. */
  static assertBindingVersion(node: JsonNode, path: JsonPath, bound: boolean, lenient: boolean): void {
    if (JsonArtifactShape.isTolerated(node, JsonSchema.schemaVersion, lenient)) return;
    const declared = JsonArtifactShape.own(node, JsonSchema.schemaVersion);
    const expected = bound ? SchemaVersionValues.EXTENDED : SchemaVersionValues.CURRENT;
    if (declared !== expected)
      throw new Error(`Expecting model version ${expected}, got ${JsonArtifactShape.shown(declared)} at ${path.toString()}`);
  }
}
