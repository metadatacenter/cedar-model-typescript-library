import { IdentifierPolicy } from '../../../policy/IdentifierPolicy';
import { finishModel } from '../ModelCopies';
import { Annotation, assertAnnotationKey } from './Annotation';

export class AnnotationAtId implements Annotation {
  private readonly name: string;
  private readonly id: string;

  constructor(name: string, id: string) {
    assertAnnotationKey(name, `/_annotations/${name}`);
    if (!IdentifierPolicy.isValid(id)) throw new Error("An annotation's @id must be an absolute IRI.");
    this.name = name;
    this.id = id;

    if (new.target === AnnotationAtId) return finishModel(this);
  }

  getName(): string {
    return this.name;
  }

  getAtId() {
    return this.id;
  }
}
