import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsIriField } from '../../ValueConstraintsIriField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';
import { ExtDoiField } from './ExtDoiField';

export class ExtDoiFieldImpl extends TemplateField implements ExtDoiField {
  public readonly valueConstraints: ValueConstraintsIriField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.EXT_DOI;
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsIriField());

    if (new.target === ExtDoiFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): ExtDoiField {
    return finishModel(ModelDrafts.create(() => new ExtDoiFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
