import { finishModel } from '../ModelCopies';
/**
 * A value node the reader could not make a value out of.
 *
 * Literal, IRI and label-only fields have dedicated atom types. This fallback
 * retains other unrecognized content for callers to inspect.
 *
 * `discarded` is what the node held. The reader used to return a bare empty atom
 * and the content was simply gone: a host application handing CEDAR a
 * half-written controlled term got an empty field back with no way to find out
 * why, and nothing in the parsing result mentioned it. Keeping the node costs
 * one reference and lets a consumer say what happened, or put it back.
 */
export class InstanceDataEmptyAtom {
  /**
   * The JSON-LD language tag an unfilled value stated. The Java artifact library keeps it and writes it
   * back in the JSON form, so the writer does too. The YAML form leaves out a value holding only a language.
   */
  public readonly language: string | null = null;
  /** The SKOS preferred label an unfilled value stated, which both forms write back, as Java's do. */
  public readonly preferredLabel: string | null = null;
  private readonly _discarded: object | null;

  constructor(discarded: object | null = null) {
    this._discarded = discarded;

    if (new.target === InstanceDataEmptyAtom) return finishModel(this);
  }

  /** What the node held, when it held something that was not a value. */
  get discarded(): object | null {
    return this._discarded;
  }

  /**
   * The classes the node stated under `@type`, in the order it stated them.
   *
   * An unfilled IRI-valued field may still state classes, as one string or as a list. JSON-LD and the
   * validator allow either, and the Java artifact library keeps them, so the writer puts them back.
   * A `@type` that is neither a string nor a list of strings states no class.
   */
  get statedTypes(): readonly string[] {
    if (this._discarded === null || !Object.hasOwn(this._discarded, '@type')) return [];
    const stated: unknown = Object.getOwnPropertyDescriptor(this._discarded, '@type')?.value;
    if (typeof stated === 'string') return [stated];
    if (Array.isArray(stated) && stated.every((entry): entry is string => typeof entry === 'string')) return [...stated];
    return [];
  }

  /** True when something was thrown away to produce this atom. */
  hasDiscardedContent(): boolean {
    return this._discarded !== null && Object.keys(this._discarded).length > 0;
  }
}
