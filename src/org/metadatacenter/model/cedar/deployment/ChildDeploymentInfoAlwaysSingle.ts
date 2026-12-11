import { finishModel, ModelDrafts } from '../ModelCopies';
import { AbstractFieldChildDeploymentInfo } from './AbstractFieldChildDeploymentInfo';

export class ChildDeploymentInfoAlwaysSingle extends AbstractFieldChildDeploymentInfo {
  public static empty(): ChildDeploymentInfoAlwaysSingle {
    return finishModel(ModelDrafts.create(() => new ChildDeploymentInfoAlwaysSingle('')));
  }

  constructor(name: string) {
    super(name);

    if (new.target === ChildDeploymentInfoAlwaysSingle) return finishModel(this);
  }

  isMultiInAnyWay(): boolean {
    return false;
  }
}
