import { immutableValue } from '../../ModelCopies';

export const CompareFileSourceValues = {
  TS_LIB: 'TypeScriptLib',
  JAVA_LIB: 'JavaLib',
  REF: 'reference',
} as const;

export type CompareFileSourceValue = (typeof CompareFileSourceValues)[keyof typeof CompareFileSourceValues] | null;

export class CompareFileSource {
  private readonly value: CompareFileSourceValue | null;

  private constructor(value: CompareFileSourceValue) {
    this.value = value;
    immutableValue(this);
  }

  public getValue(): CompareFileSourceValue {
    return this.value;
  }

  public static readonly TS_LIB = new CompareFileSource(CompareFileSourceValues.TS_LIB);
  public static readonly JAVA_LIB = new CompareFileSource(CompareFileSourceValues.JAVA_LIB);
  public static readonly REF = new CompareFileSource(CompareFileSourceValues.REF);
}
Object.freeze(CompareFileSource);
