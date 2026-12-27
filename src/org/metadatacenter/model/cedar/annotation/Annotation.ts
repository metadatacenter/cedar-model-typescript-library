import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';

export interface Annotation {
  getName(): string;
}

/** Predicate IRIs must be unambiguous even when no prefix is declared. */
export function assertAnnotationKey(key: unknown, path: string): asserts key is string {
  if (typeof key !== 'string' || !IdentifierPolicy.isValidAnnotationKey(key)) {
    throw new Error(`An annotation key must be an absolute IRI at ${path}`);
  }
}
