import { finishModel, ModelDrafts } from '../ModelCopies';
import type { TermVersion } from '../../../policy/TermProvenancePolicy';
/**
 * The readers' way past the checks below.
 *
 * Not in `index.ts`, which names its exports one at a time, so it is reachable
 * from inside the library and nowhere else.
 */
export const PARSED_NODE: unique symbol = Symbol('parsed node');

/**
 * Shared by the two IRI-bearing atoms.
 *
 * Empty string as well as null: `Iri.empty()` exists and is how an unset IRI is
 * carried elsewhere in the model, so a caller reaching for one here is making
 * the same mistake in a different spelling.
 */
export function assertIri(id: string | null, className: string): void {
  if (id === null || id === undefined || id === '') {
    throw new Error(`${className} requires an IRI. An IRI-valued field with nothing in it is an empty node, not a null IRI.`);
  }
}

/**
 * An IRI-valued link with an optional explicit datatype.
 *
 * The IRI is required, and the constructor now says so. `{"@id": null}` is not
 * an unfilled link — an unfilled IRI-valued field is `{}`, which is
 * `InstanceDataEmptyAtom` — and JSON-LD has no null branch for `@id` any more
 * than CEDAR's templates do, which declare it `{"type": "string", "format":
 * "uri"}`. `JsonTemplateInstanceReader.reportNullIri` has said so on the way in
 * for some time. The way out said nothing, so a consumer could build exactly the
 * node the reader would go on to complain about.
 */
export class InstanceDataLinkAtom {
  /** Optional JSON-LD language tag, preserved across JSON and YAML. */
  public readonly language: string | null = null;
  /** Optional SKOS preferred label, the vocabulary's own name for the value. */
  public readonly preferredLabel: string | null = null;
  /** Optional SKOS notation, including an explicitly empty string. */
  public readonly notation: string | null = null;
  /**
   * The types a stored value stated, in order, when it stated more than one. Empty otherwise, when `type`
   * holds the one there is, or none. JSON-LD and the validator allow a list, and the writers write it back.
   */
  public readonly typeList: readonly string[] = [];
  /** The system that served the term, such as `bioportal`, or null when unknown. See `TermProvenancePolicy`. */
  public readonly sourceSystem: string | null = null;
  /** The IRI of the vocabulary the term came from, or null when unknown. */
  public readonly sourceIri: string | null = null;
  /** The vocabulary release the term came from, or null when unknown or unversioned. */
  public readonly version: TermVersion | null = null;
  private readonly _id: string | null;
  private readonly _type: string | null;

  constructor(id: string, type?: string | null);
  constructor(id: string | null, parsed: typeof PARSED_NODE, type?: string | null);
  constructor(id: string | null, parsed?: typeof PARSED_NODE | string | null, type: string | null = null) {
    if (parsed !== PARSED_NODE) {
      assertIri(id, 'InstanceDataLinkAtom');
    }
    this._id = id;
    this._type = parsed === PARSED_NODE ? type : (parsed ?? null);
    if (new.target === InstanceDataLinkAtom) return finishModel(this);
  }

  /**
   * The atom a reader makes of a node whose `@id` is null.
   *
   * Only the readers use this. A document that arrives malformed is preserved as
   * it came and reported, because fidelity to what a host actually sent is worth
   * more than a tidy model: a consumer cannot say which field lost what if the
   * library quietly repaired it on the way through. Refusing at construction is
   * for code that is composing an instance, where there is still something to
   * fix.
   */
  static fromParsedNode(id: string | null, type: string | null = null): InstanceDataLinkAtom {
    return finishModel(ModelDrafts.create(() => new InstanceDataLinkAtom(id, PARSED_NODE, type)));
  }

  /** Explicit linked-value datatype; absent types are not synthesized. */
  get type(): string | null {
    return this._type;
  }

  get id(): string | null {
    return this._id;
  }
}
