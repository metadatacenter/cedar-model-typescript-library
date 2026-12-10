import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsRadioField } from './ValueConstraintsRadioField';
import { RadioField } from './RadioField';
import { ChildDeploymentInfoAlwaysSingleBuilder } from '../../../deployment/ChildDeploymentInfoAlwaysSingleBuilder';

export class RadioFieldImpl extends TemplateField implements RadioField {
  public readonly valueConstraints: ValueConstraintsRadioField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.RADIO;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsRadioField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === RadioFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): RadioField {
    return finishModel(ModelDrafts.create(() => new RadioFieldImpl()));
  }

  override isSingleInstanceByDefinition(): boolean {
    return true;
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoAlwaysSingleBuilder {
    return new ChildDeploymentInfoAlwaysSingleBuilder(this, childName);
  }
}
