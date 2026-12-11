import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { StaticYoutubeField } from './StaticYoutubeField';
import { ChildDeploymentInfoStaticBuilder } from '../../../deployment/ChildDeploymentInfoStaticBuilder';

export class StaticYoutubeFieldImpl extends TemplateField implements StaticYoutubeField {
  public readonly videoId: string | null = null;
  public readonly width: number | null = null;
  public readonly height: number | null = null;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.STATIC_YOUTUBE;
    mutable(this).cedarArtifactType = CedarArtifactType.STATIC_TEMPLATE_FIELD;

    if (new.target === StaticYoutubeFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): StaticYoutubeField {
    return finishModel(ModelDrafts.create(() => new StaticYoutubeFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoStaticBuilder {
    return new ChildDeploymentInfoStaticBuilder(this, childName);
  }
}
