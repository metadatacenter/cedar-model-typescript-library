import { finishModel, ModelDrafts } from '../ModelCopies';
import type { TermVersion } from '../../../policy/TermProvenancePolicy';
import { assertIri, PARSED_NODE } from './InstanceDataLinkAtom';

/**
 * A controlled term: the IRI that identifies it and the label it is shown by.
 *
 * Both are required. An IRI with no label is a link, which is
 * `InstanceDataLinkAtom`; a label with no IRI is a label with nothing to label,
 * and there is no term in it at all — the reader makes an
 * `InstanceDataEmptyAtom` of that and carries what was dropped.
 *
 * The constructor's parameters were named `(value, type)` and assigned to `_id`
 * and `_label`, which is `InstanceDataTypedAtom`'s signature: this class was
 * copied from that one and the names were never changed. Anyone reading the
 * signature to learn what a controlled atom holds was told the wrong thing.
 */
export class InstanceDataControlledAtom {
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
  private readonly _label: string | null;

  constructor(id: string, label: string, type?: string | null);
  constructor(id: string | null, label: string | null, parsed: typeof PARSED_NODE, type?: string | null);
  constructor(id: string | null, label: string | null, parsed?: typeof PARSED_NODE | string | null, type: string | null = null) {
    if (parsed !== PARSED_NODE) {
      assertIri(id, 'InstanceDataControlledAtom');
      if (label === null || label === undefined || label === '') {
        throw new Error('InstanceDataControlledAtom requires a label. An IRI on its own is a link, not a controlled term.');
      }
    }
    this._id = id;
    this._type = parsed === PARSED_NODE ? type : (parsed ?? null);
    this._label = label;
    if (new.target === InstanceDataControlledAtom) return finishModel(this);
  }

  /**
   * The atom a reader makes of a node carrying a label and a null `@id`.
   *
   * Only the readers use this — see `InstanceDataLinkAtom.fromParsedNode` for
   * why a malformed document is preserved rather than repaired.
   */
  static fromParsedNode(id: string | null, label: string | null, type: string | null = null): InstanceDataControlledAtom {
    return finishModel(ModelDrafts.create(() => new InstanceDataControlledAtom(id, label, PARSED_NODE, type)));
  }

  /** Explicit linked-value datatype; absent types are not synthesized. */
  get type(): string | null {
    return this._type;
  }

  get id(): string | null {
    return this._id;
  }

  get label(): string | null {
    return this._label;
  }
}
