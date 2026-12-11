import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsIriField } from '../../ValueConstraintsIriField';
import { LinkField } from './LinkField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class LinkFieldImpl extends TemplateField implements LinkField {
  public readonly valueConstraints: ValueConstraintsIriField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.LINK;
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsIriField());

    if (new.target === LinkFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): LinkField {
    return finishModel(ModelDrafts.create(() => new LinkFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
