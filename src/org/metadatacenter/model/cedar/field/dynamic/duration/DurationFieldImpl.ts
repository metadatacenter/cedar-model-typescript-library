import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsDurationField } from './ValueConstraintsDurationField';
import { DurationField } from './DurationField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class DurationFieldImpl extends TemplateField implements DurationField {
  public readonly valueConstraints: ValueConstraintsDurationField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.DURATION;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsDurationField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === DurationFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): DurationField {
    return finishModel(ModelDrafts.create(() => new DurationFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
