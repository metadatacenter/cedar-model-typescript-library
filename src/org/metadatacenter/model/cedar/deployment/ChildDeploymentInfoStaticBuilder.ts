import { ModelCopies, ModelDrafts } from '../ModelCopies';
import { TemplateChild } from '../types/basic-types/TemplateChild';
import { AbstractChildDeploymentInfoBuilder } from './AbstractChildDeploymentInfoBuilder';
import { ChildDeploymentInfoStatic } from './ChildDeploymentInfoStatic';

export class ChildDeploymentInfoStaticBuilder extends AbstractChildDeploymentInfoBuilder {
  private hidden: boolean = false;

  constructor(child: TemplateChild, name: string) {
    super(child, name);
  }

  public withHidden(hidden: boolean): this {
    this.hidden = hidden;
    return this;
  }

  public build(): ChildDeploymentInfoStatic {
    const info: ChildDeploymentInfoStatic = ModelDrafts.create(() => new ChildDeploymentInfoStatic(this.name));
    super.setCommonData(info);
    info.hidden = this.hidden;
    return ModelCopies.snapshot(info);
  }
}
