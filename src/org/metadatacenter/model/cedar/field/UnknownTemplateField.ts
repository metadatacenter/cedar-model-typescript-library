import { mutable, finishModel, ModelDrafts } from '../ModelCopies';
import { TemplateField } from './TemplateField';
import { CedarFieldType } from '../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../types/cedar-types/CedarArtifactType';
import { ChildDeploymentInfoBuilder } from '../deployment/ChildDeploymentInfoBuilder';

export class UnknownTemplateField extends TemplateField {
  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.NULL;
    mutable(this).cedarArtifactType = CedarArtifactType.NULL;

    if (new.target === UnknownTemplateField) return finishModel(this);
  }

  public static build(): UnknownTemplateField {
    return finishModel(ModelDrafts.create(() => new UnknownTemplateField()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
