import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraints } from '../../ValueConstraints';
import { AttributeValueField } from './AttributeValueField';
import { ChildDeploymentInfoAlwaysMultipleBuilder } from '../../../deployment/ChildDeploymentInfoAlwaysMultipleBuilder';

export class AttributeValueFieldImpl extends TemplateField implements AttributeValueField {
  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.ATTRIBUTE_VALUE;
    mutable(this).valueConstraints = ModelDrafts.create(() => new ValueConstraints());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === AttributeValueFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): AttributeValueField {
    return finishModel(ModelDrafts.create(() => new AttributeValueFieldImpl()));
  }

  override isMultiInstanceByDefinition(): boolean {
    return true;
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoAlwaysMultipleBuilder {
    return new ChildDeploymentInfoAlwaysMultipleBuilder(this, childName);
  }
}
