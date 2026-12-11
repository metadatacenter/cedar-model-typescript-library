import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsLiteralField } from '../../ValueConstraintsLiteralField';
import { PhoneNumberField } from './PhoneNumberField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class PhoneNumberFieldImpl extends TemplateField implements PhoneNumberField {
  public readonly valueConstraints: ValueConstraintsLiteralField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.PHONE_NUMBER;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsLiteralField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === PhoneNumberFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): PhoneNumberField {
    return finishModel(ModelDrafts.create(() => new PhoneNumberFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
