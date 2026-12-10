import { immutableValue } from '../../ModelCopies';
export class CedarUser {
  private readonly value: string | null;

  private constructor(version: string | null) {
    this.value = version;

    immutableValue(this);
  }

  public getValue(): string | null {
    return this.value;
  }

  public static NULL = new CedarUser(null);

  public static forValue(value: string | null): CedarUser {
    if (value === null) {
      return CedarUser.NULL;
    }
    if (typeof value !== 'string') {
      throw new TypeError('CedarUser value must be a string or null.');
    }
    return new CedarUser(value);
  }
}
