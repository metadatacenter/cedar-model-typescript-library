import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { StandaloneIriPolicy } from '../../../policy/StandaloneIriPolicy';
import { finishModel } from '../ModelCopies';
import { Annotation, assertAnnotationKey } from './Annotation';

export class Annotations {
  constructor() {
    if (new.target === Annotations) return finishModel(this);
  }

  private annotations: Map<string, Annotation> = new Map<string, Annotation>();

  /** Each key is an absolute IRI, as `assertAnnotationKey` requires, whatever implements the annotation. */
  add(annotation: Annotation) {
    const name = annotation.getName();
    assertAnnotationKey(name, `/_annotations/${name}`);
    this.annotations.set(name, annotation);
  }

  /** Errors relative to the JSON _annotations member, shared by validators, readers and hosts. */
  static jsonErrors(value: unknown): Array<[string[], string]> {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return [[[], 'Annotations must be an object.']];
    const errors: Array<[string[], string]> = [];
    for (const [key, body] of Object.entries(value)) {
      if (!IdentifierPolicy.isValidAnnotationKey(key)) errors.push([[key], 'An annotation key must be an absolute IRI.']);
      if (
        body === null ||
        typeof body !== 'object' ||
        Array.isArray(body) ||
        Object.keys(body).length !== 1 ||
        !(Object.hasOwn(body, '@id') || Object.hasOwn(body, '@value'))
      ) {
        errors.push([[key], 'An annotation must contain exactly one of @id or @value.']);
      } else if (Object.hasOwn(body, '@id')) {
        if (!StandaloneIriPolicy.isStandalone(body['@id']))
          errors.push([[key, '@id'], `An annotation's @id ${StandaloneIriPolicy.requirement(body['@id'])}.`]);
      } else if (typeof body['@value'] !== 'string') {
        errors.push([[key, '@value'], "An annotation's @value must be a string."]);
      }
    }
    return errors;
  }

  getSize(): number {
    return this.annotations.size;
  }

  getAnnotationNames(): Array<string> {
    return Array.from(this.annotations.keys());
  }

  get(name: string): Annotation | null {
    if (this.annotations.has(name)) {
      return this.annotations.get(name)!;
    } else {
      return null;
    }
  }
}
