import { immutableValue } from '../../ModelCopies';

export const CompareFileFormatValues = {
  YAML: 'yaml',
  JSON: 'json',
} as const;

export type CompareFileFormatValue = (typeof CompareFileFormatValues)[keyof typeof CompareFileFormatValues] | null;

export class CompareFileFormat {
  private readonly value: CompareFileFormatValue | null;

  private constructor(value: CompareFileFormatValue) {
    this.value = value;
    immutableValue(this);
  }

  public getValue(): CompareFileFormatValue {
    return this.value;
  }

  public static readonly YAML = new CompareFileFormat(CompareFileFormatValues.YAML);
  public static readonly JSON = new CompareFileFormat(CompareFileFormatValues.JSON);
}
Object.freeze(CompareFileFormat);
