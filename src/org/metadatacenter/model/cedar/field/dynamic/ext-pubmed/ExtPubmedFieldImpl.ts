import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsIriField } from '../../ValueConstraintsIriField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';
import { ExtPubmedField } from './ExtPubmedField';

export class ExtPubmedFieldImpl extends TemplateField implements ExtPubmedField {
  public readonly valueConstraints: ValueConstraintsIriField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.EXT_PUBMED;
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsIriField());

    if (new.target === ExtPubmedFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): ExtPubmedField {
    return finishModel(ModelDrafts.create(() => new ExtPubmedFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
