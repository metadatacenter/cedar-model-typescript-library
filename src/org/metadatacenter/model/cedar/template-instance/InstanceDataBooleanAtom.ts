import { BooleanPolicy } from '../../../policy/BooleanPolicy';
import { finishModel } from '../ModelCopies';

/**
 * One Boolean answer, `{"@type": "xsd:boolean", "@value": true | false | null}`.
 *
 * The value is the native Boolean the document states. Null is a completed blank: the question was
 * left unanswered, which asserts no Boolean fact and is distinct from an explicit false. A literal whose
 * value is text, such as `"false"`, is never one of these; the readers keep it as an
 * `InstanceDataTypedAtom` holding the string so that validation can refuse it.
 *
 * The type is the one the document states. It is usually `xsd:boolean`, and an expanded XSD IRI is
 * held in its compact form. A document that pairs a native Boolean with another type keeps that type,
 * and validation reports the mismatch.
 */
export class InstanceDataBooleanAtom {
  /** A JSON-LD language tag the document stated. A Boolean answer has none, so validation refuses one. */
  public readonly language: string | null = null;
  public readonly preferredLabel: string | null = null;
  public readonly notation: string | null = null;
  /** The types a stored value stated, in order, when it stated more than one. Empty otherwise. */
  public readonly typeList: readonly string[] = [];
  private readonly _value: boolean | null;
  private readonly _type: string;

  constructor(
    value: boolean | null,
    type: string = BooleanPolicy.DATATYPE,
    public readonly label: string | null = null,
  ) {
    if (value !== null && typeof value !== 'boolean') {
      throw new Error('InstanceDataBooleanAtom holds true, false or null.');
    }
    if (typeof type !== 'string' || type === '') {
      throw new Error('InstanceDataBooleanAtom requires a type.');
    }
    // Only an xsd:boolean literal can be a Boolean blank. A null under another type is that type's empty value.
    if (value === null && !BooleanPolicy.isDatatype(type)) {
      throw new Error('A Boolean blank declares xsd:boolean.');
    }
    this._value = value;
    this._type = BooleanPolicy.compact(type);

    if (new.target === InstanceDataBooleanAtom) return finishModel(this);
  }

  /** An answer, or a completed blank for null. */
  static of(value: boolean | null): InstanceDataBooleanAtom {
    return new InstanceDataBooleanAtom(value);
  }

  /**
   * The value a newly created occurrence starts with: the field's default where it states one, and a
   * blank otherwise. Call this only when a user adds an occurrence. A saved record, a cleared answer and
   * an instance completed against its template never take the default.
   */
  static newOccurrence(field: { readonly valueConstraints: { readonly defaultValue: boolean | null } }): InstanceDataBooleanAtom {
    return new InstanceDataBooleanAtom(field.valueConstraints.defaultValue);
  }

  get value(): boolean | null {
    return this._value;
  }

  get type(): string {
    return this._type;
  }

  /** True for an answer of true or false, false for a blank. */
  isAnswered(): boolean {
    return this._value !== null;
  }
}
