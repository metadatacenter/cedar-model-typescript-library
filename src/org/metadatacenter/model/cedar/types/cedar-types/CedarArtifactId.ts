import { immutableValue } from '../../ModelCopies';
export class CedarArtifactId {
  private readonly value: string | null;

  private constructor(value: string | null) {
    this.value = value;

    immutableValue(this);
  }

  public getValue(): string | null {
    return this.value;
  }

  public static NULL = new CedarArtifactId(null);

  static forValue(value: string | null): CedarArtifactId {
    if (value === null || value === '') {
      return CedarArtifactId.NULL;
    }
    if (typeof value !== 'string') {
      throw new TypeError('CedarArtifactId value must be a string or null.');
    }
    return new CedarArtifactId(value);
  }
}
