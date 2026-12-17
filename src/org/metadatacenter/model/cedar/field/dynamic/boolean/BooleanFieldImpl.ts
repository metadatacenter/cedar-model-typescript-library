import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsBooleanField } from './ValueConstraintsBooleanField';
import { BooleanField } from './BooleanField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class BooleanFieldImpl extends TemplateField implements BooleanField {
  public readonly valueConstraints: ValueConstraintsBooleanField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.BOOLEAN;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsBooleanField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === BooleanFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): BooleanField {
    return finishModel(ModelDrafts.create(() => new BooleanFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
