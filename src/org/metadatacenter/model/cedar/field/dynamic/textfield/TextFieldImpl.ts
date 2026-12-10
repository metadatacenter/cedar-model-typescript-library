import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { ValueConstraintsTextField } from './ValueConstraintsTextField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { TextField } from './TextField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class TextFieldImpl extends TemplateField implements TextField {
  public readonly valueConstraints: ValueConstraintsTextField;

  public readonly valueRecommendationEnabled: boolean = false;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.TEXT;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsTextField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === TextFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): TextField {
    return finishModel(ModelDrafts.create(() => new TextFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }

  override supportsValueRecommendation(): boolean {
    return true;
  }
}
