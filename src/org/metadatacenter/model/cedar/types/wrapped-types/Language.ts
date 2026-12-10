import { immutableValue } from '../../ModelCopies';
export class Language {
  private readonly value: string | null;

  private constructor(value: string | null) {
    this.value = value;

    immutableValue(this);
  }

  public getValue(): string | null {
    return this.value;
  }

  public static NULL = new Language(null);

  static forValue(value: string | null): Language {
    if (value === null || value === '') {
      return Language.NULL;
    }
    if (typeof value !== 'string') {
      throw new TypeError('Language value must be a string or null.');
    }
    return new Language(value);
  }
}
