import { immutableValue } from '../../ModelCopies';
const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const INT_MAX = 2147483647;

export abstract class SemVer {
  protected readonly value: string | null;

  protected constructor(value: string | null) {
    this.value = this.validateVersion(value);

    immutableValue(this);
  }

  public getValue(): string | null {
    return this.value;
  }

  /** Whether the text is a version the Java library reads: three numbers without leading zeros, each fitting an int, and not 0.0.0. */
  public static isValid(value: string): boolean {
    const parts = VERSION.exec(value);
    return parts !== null && parts.slice(1).every((part) => part.length <= 10 && Number(part) <= INT_MAX) && value !== '0.0.0';
  }

  /**
   * Three numbers without leading zeros, each of which fits a Java int, and not 0.0.0, as the Java
   * library reads a version. Anything else used to be replaced by the default, so "1.0" was read as
   * "0.0.1" and written back that way, where Java refuses it.
   */
  private validateVersion(value: string | null): string | null {
    if (value === null) {
      return value;
    }

    const parts = VERSION.exec(value);
    if (parts === null || parts.slice(1).some((part) => part.length > 10 || Number(part) > INT_MAX)) {
      throw new Error(`Invalid version "${value}": expected three numbers without leading zeros, separated by periods.`);
    }
    if (value === '0.0.0') {
      throw new Error('Invalid version "0.0.0": a version is not all zeros.');
    }
    return value;
  }
}
