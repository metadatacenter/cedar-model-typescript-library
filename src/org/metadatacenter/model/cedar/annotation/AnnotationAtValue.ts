import { finishModel } from '../ModelCopies';
import { Annotation, assertAnnotationKey } from './Annotation';

export class AnnotationAtValue implements Annotation {
  private readonly name: string;
  private readonly value: string;

  constructor(name: string, value: string) {
    assertAnnotationKey(name, `/_annotations/${name}`);
    if (typeof value !== 'string') throw new Error("An annotation's @value must be a string.");
    this.name = name;
    this.value = value;

    if (new.target === AnnotationAtValue) return finishModel(this);
  }
  getName(): string {
    return this.name;
  }

  getAtValue(): string {
    return this.value;
  }
}
