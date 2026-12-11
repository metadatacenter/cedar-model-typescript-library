import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsIriField } from '../../ValueConstraintsIriField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';
import { ExtNihGrantIdField } from './ExtNihGrantIdField';

export class ExtNihGrantIdFieldImpl extends TemplateField implements ExtNihGrantIdField {
  public readonly valueConstraints: ValueConstraintsIriField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.EXT_NIH_GRANT_ID;
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsIriField());

    if (new.target === ExtNihGrantIdFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): ExtNihGrantIdField {
    return finishModel(ModelDrafts.create(() => new ExtNihGrantIdFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
