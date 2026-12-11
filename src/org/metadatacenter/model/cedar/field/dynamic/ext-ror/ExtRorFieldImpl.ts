import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsIriField } from '../../ValueConstraintsIriField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';
import { ExtRorField } from './ExtRorField';

export class ExtRorFieldImpl extends TemplateField implements ExtRorField {
  public readonly valueConstraints: ValueConstraintsIriField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.EXT_ROR;
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsIriField());

    if (new.target === ExtRorFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): ExtRorField {
    return finishModel(ModelDrafts.create(() => new ExtRorFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
