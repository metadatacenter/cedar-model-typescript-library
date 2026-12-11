import { finishModel } from '../ModelCopies';
/** A field carrying notation without an IRI, literal value or label. */
export class InstanceDataNotationAtom {
  /** Optional JSON-LD language tag, preserved across JSON and YAML. */
  public readonly language: string | null = null;
  /** Optional SKOS preferred label, the vocabulary's own name for the value. */
  public readonly preferredLabel: string | null = null;
  /**
   * The types a stored value stated, in order, when it stated more than one. Empty otherwise, when `type`
   * holds the one there is, or none. JSON-LD and the validator allow a list, and the writers write it back.
   */
  public readonly typeList: readonly string[] = [];
  constructor(
    public readonly notation: string,
    public readonly type: string | null = null,
  ) {
    if (new.target === InstanceDataNotationAtom) return finishModel(this);
  }
}
