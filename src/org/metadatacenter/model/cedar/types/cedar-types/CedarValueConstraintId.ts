import { immutableValue } from '../../ModelCopies';
import { IdentifierPolicy } from '../../../../policy/IdentifierPolicy';
import { CedarArtifactId } from './CedarArtifactId';

/**
 * Matches a CEDAR value-constraint revision identity: an absolute IRI whose path addresses the
 * `value-constraints` collection with a non-empty revision segment.
 */
function hasConstraintPath(value: string): boolean {
  // Compare the scheme case-insensitively and keep the collection path case-sensitive.
  const match = /^https?:\/\/[^/?#]+(\/[^?#]*)$/i.exec(value);
  return match !== null && /\/value-constraints\/[^/]+$/.test(match[1]);
}

/**
 * Typed identity for a standalone CEDAR value constraint artifact (`value-constraints/<uuid>`).
 * Distinct from field, element, template, and instance identifiers.
 */
export class CedarValueConstraintId {
  private readonly value: string | null;

  private constructor(value: string | null) {
    this.value = value;
    immutableValue(this);
  }

  public getValue(): string | null {
    return this.value;
  }

  public isNull(): boolean {
    return this.value === null;
  }

  public toArtifactId(): CedarArtifactId {
    return CedarArtifactId.forValue(this.value);
  }

  public equals(other: unknown): boolean {
    return other instanceof CedarValueConstraintId && this.value === other.value;
  }

  public toString(): string {
    return this.value ?? '';
  }

  public static NULL = new CedarValueConstraintId(null);

  public static isValidValueConstraintId(value: unknown): value is string {
    if (typeof value !== 'string' || value === '') {
      return false;
    }
    if (!IdentifierPolicy.isValid(value)) {
      return false;
    }
    return hasConstraintPath(value);
  }

  public static forValue(value: string | null, location: string = 'id'): CedarValueConstraintId {
    if (value === null || value === '') {
      return CedarValueConstraintId.NULL;
    }
    if (typeof value !== 'string') {
      throw new TypeError(`CedarValueConstraintId at "${location}" must be a string or null.`);
    }
    IdentifierPolicy.assertIdentifier(value, location);
    if (!hasConstraintPath(value)) {
      throw new Error(`Invalid value constraint identifier "${value}" at "${location}": expected a /value-constraints/<id> identity.`);
    }
    return new CedarValueConstraintId(value);
  }

  public static requireValue(value: unknown, location: string = 'id'): CedarValueConstraintId {
    if (typeof value !== 'string' || value === '') {
      throw new Error(`Missing or invalid value constraint identifier at "${location}".`);
    }
    return CedarValueConstraintId.forValue(value, location);
  }
}
