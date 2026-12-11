import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { StaticImageField } from './StaticImageField';
import { ChildDeploymentInfoStaticBuilder } from '../../../deployment/ChildDeploymentInfoStaticBuilder';

export class StaticImageFieldImpl extends TemplateField implements StaticImageField {
  public readonly content: string | null = null;
  public readonly width: number | null = null;
  public readonly height: number | null = null;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.STATIC_IMAGE;
    mutable(this).cedarArtifactType = CedarArtifactType.STATIC_TEMPLATE_FIELD;

    if (new.target === StaticImageFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): StaticImageField {
    return finishModel(ModelDrafts.create(() => new StaticImageFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoStaticBuilder {
    return new ChildDeploymentInfoStaticBuilder(this, childName);
  }
}
