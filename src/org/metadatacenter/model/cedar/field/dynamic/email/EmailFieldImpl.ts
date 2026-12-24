import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsLengthField } from '../../ValueConstraintsLengthField';
import { EmailField } from './EmailField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class EmailFieldImpl extends TemplateField implements EmailField {
  public readonly valueConstraints: ValueConstraintsLengthField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.EMAIL;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsLengthField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === EmailFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): EmailField {
    return finishModel(ModelDrafts.create(() => new EmailFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
