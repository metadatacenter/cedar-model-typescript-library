import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { ValueConstraintsControlledTermField } from './ValueConstraintsControlledTermField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ControlledTermField } from './ControlledTermField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class ControlledTermFieldImpl extends TemplateField implements ControlledTermField {
  public readonly valueConstraints: ValueConstraintsControlledTermField;

  public readonly valueRecommendationEnabled: boolean = false;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.CONTROLLED_TERM;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsControlledTermField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === ControlledTermFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): ControlledTermField {
    return finishModel(ModelDrafts.create(() => new ControlledTermFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }

  override supportsValueRecommendation(): boolean {
    return true;
  }
}
