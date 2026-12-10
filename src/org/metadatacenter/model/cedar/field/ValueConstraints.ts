import { finishModel } from '../ModelCopies';
export class ValueConstraints {
  public constructor() {
    if (new.target === ValueConstraints) return finishModel(this);
  }
}
