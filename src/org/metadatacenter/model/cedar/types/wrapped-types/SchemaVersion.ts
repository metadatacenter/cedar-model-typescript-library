import { SemVer } from './SemVer';

export const SchemaVersionValues = {
  CURRENT: '1.6.0',
  EXTENDED: '1.7.0',
} as const;

export class SchemaVersion extends SemVer {
  public static CURRENT = new SchemaVersion(SchemaVersionValues.CURRENT);
  public static EXTENDED = new SchemaVersion(SchemaVersionValues.EXTENDED);
  public static NULL = new SchemaVersion(null);

  public static values(): SchemaVersion[] {
    return [SchemaVersion.CURRENT, SchemaVersion.EXTENDED];
  }

  public static isSupported(value: string | null): boolean {
    return value === SchemaVersionValues.CURRENT || value === SchemaVersionValues.EXTENDED;
  }

  public static forValue(value: string | null): SchemaVersion {
    for (const version of SchemaVersion.values()) {
      if (version.getValue() === value) {
        return version;
      }
    }
    return new SchemaVersion(value);
  }
}
