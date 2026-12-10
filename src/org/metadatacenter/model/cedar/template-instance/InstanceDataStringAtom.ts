import { finishModel } from '../ModelCopies';
export class InstanceDataStringAtom {
  /** Optional JSON-LD language tag, preserved across JSON and YAML. */
  public readonly language: string | null = null;
  /** Optional SKOS preferred label, the vocabulary's own name for the value. */
  public readonly preferredLabel: string | null = null;
  /** Optional SKOS notation, including an explicitly empty string. */
  public readonly notation: string | null = null;
  private _value: string | null;

  constructor(
    value: string | null,
    public readonly label: string | null = null,
  ) {
    this._value = value;

    if (new.target === InstanceDataStringAtom) return finishModel(this);
  }

  get value(): string | null {
    return this._value;
  }
}
