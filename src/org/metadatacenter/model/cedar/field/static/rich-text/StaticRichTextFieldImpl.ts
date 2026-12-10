import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { StaticRichTextField } from './StaticRichTextField';
import { ChildDeploymentInfoStaticBuilder } from '../../../deployment/ChildDeploymentInfoStaticBuilder';

export class StaticRichTextFieldImpl extends TemplateField implements StaticRichTextField {
  public readonly content: string | null = null;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.STATIC_RICH_TEXT;
    mutable(this).cedarArtifactType = CedarArtifactType.STATIC_TEMPLATE_FIELD;

    if (new.target === StaticRichTextFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): StaticRichTextField {
    return finishModel(ModelDrafts.create(() => new StaticRichTextFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoStaticBuilder {
    return new ChildDeploymentInfoStaticBuilder(this, childName);
  }
}
