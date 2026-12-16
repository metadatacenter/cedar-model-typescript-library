import { immutableValue } from '../ModelCopies';
import { CedarValueConstraintId } from '../types/cedar-types/CedarValueConstraintId';
import { PavVersion } from '../types/wrapped-types/PavVersion';
import { JsonNode } from '../types/basic-types/JsonNode';
import { CedarModel } from '../constants/CedarModel';

/**
 * An exact, immutable binding from a template field to a published revision of a standalone
 * value constraint: `{ id, version }`.
 *
 * `id` must be a valid value-constraint identity (`/value-constraints/<id>`) and `version` must
 * be a valid scalar CEDAR SemVer string (never `"latest"`, a map, or absent).
 */
export class ValueConstraintReference {
  public readonly id: CedarValueConstraintId;
  public readonly version: PavVersion;

  private constructor(id: CedarValueConstraintId, version: PavVersion) {
    this.id = id;
    this.version = version;
    immutableValue(this);
  }

  public static of(
    id: CedarValueConstraintId | string,
    version: PavVersion | string,
    location: string = 'constraint',
  ): ValueConstraintReference {
    const typedId = id instanceof CedarValueConstraintId ? id : CedarValueConstraintId.requireValue(id, `${location}/id`);
    if (typedId.isNull()) {
      throw new Error(`Value constraint reference requires a non-null id at "${location}/id".`);
    }
    let typedVersion: PavVersion;
    if (version instanceof PavVersion) {
      typedVersion = version;
    } else if (typeof version === 'string') {
      if (version === '') {
        throw new Error(`Value constraint reference requires a non-empty scalar version at "${location}/version".`);
      }
      try {
        typedVersion = PavVersion.forValue(version);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`Invalid value constraint reference version at "${location}/version": ${message}`, { cause: error });
      }
    } else {
      throw new Error(`Value constraint reference version at "${location}/version" must be a scalar version string.`);
    }
    if (typedVersion === PavVersion.NULL || typedVersion.getValue() === null) {
      throw new Error(`Value constraint reference requires a version at "${location}/version".`);
    }
    return new ValueConstraintReference(typedId, typedVersion);
  }

  /** Parse and strictly validate a `{ id, version }` JSON or YAML node. */
  public static fromNode(node: unknown, location: string = 'constraint'): ValueConstraintReference {
    if (node === null || typeof node !== 'object' || Array.isArray(node)) {
      throw new Error(`Value constraint reference at "${location}" must be an object with "id" and "version".`);
    }
    const record = node as Record<string, unknown>;
    const allowedKeys = new Set(['id', 'version']);
    for (const key of Object.keys(record)) {
      if (!allowedKeys.has(key)) {
        throw new Error(`Unexpected key "${key}" in value constraint reference at "${location}/${key}".`);
      }
    }
    if (!Object.hasOwn(record, 'id') || record.id === null || record.id === undefined) {
      throw new Error(`Missing "id" in value constraint reference at "${location}/id".`);
    }
    if (!Object.hasOwn(record, 'version') || record.version === null || record.version === undefined) {
      throw new Error(`Missing "version" in value constraint reference at "${location}/version".`);
    }
    if (typeof record.id !== 'string') {
      throw new Error(`Value constraint reference "id" must be a string at "${location}/id".`);
    }
    if (typeof record.version !== 'string') {
      throw new Error(`Value constraint reference "version" must be a scalar version string at "${location}/version".`);
    }
    return ValueConstraintReference.of(record.id, record.version, location);
  }

  /** Canonical deduplication key for an exact `(id, version)` pair. */
  public key(): string {
    return `${this.id.getValue()}@${this.version.getValue()}`;
  }

  public toJsonNode(): JsonNode {
    return {
      id: this.id.getValue(),
      version: this.version.getValue(),
    };
  }

  public equals(other: unknown): boolean {
    return other instanceof ValueConstraintReference && this.id.equals(other.id) && this.version.getValue() === other.version.getValue();
  }

  public static readonly JSON_KEY = CedarModel.valueConstraintRef;
}
