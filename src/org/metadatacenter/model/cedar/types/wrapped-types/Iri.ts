import { immutableValue } from '../../ModelCopies';
export class Iri {
  private readonly value: string;

  constructor(value: string) {
    this.value = value;

    immutableValue(this);
  }

  getValue() {
    return this.value;
  }

  static empty(): Iri {
    return new Iri('');
  }

  isEmpty() {
    return this.value === '';
  }
}
