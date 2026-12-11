import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsCheckboxField } from './ValueConstraintsCheckboxField';
import { CheckboxField } from './CheckboxField';
import { ChildDeploymentInfoAlwaysMultipleBuilder } from '../../../deployment/ChildDeploymentInfoAlwaysMultipleBuilder';

export class CheckboxFieldImpl extends TemplateField implements CheckboxField {
  public readonly valueConstraints: ValueConstraintsCheckboxField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.CHECKBOX;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsCheckboxField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === CheckboxFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): CheckboxField {
    return finishModel(ModelDrafts.create(() => new CheckboxFieldImpl()));
  }

  override isMultiInstanceByDefinition(): boolean {
    return true;
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoAlwaysMultipleBuilder {
    return new ChildDeploymentInfoAlwaysMultipleBuilder(this, childName);
  }
}
