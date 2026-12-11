import { finishModel } from '../ModelCopies';
export class InstanceDataEmptyNode {
  constructor() {
    if (new.target === InstanceDataEmptyNode) return finishModel(this);
  }
}
