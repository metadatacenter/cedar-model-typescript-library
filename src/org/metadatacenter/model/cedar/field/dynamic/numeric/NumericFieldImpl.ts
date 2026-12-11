import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsNumericField } from './ValueConstraintsNumericField';
import { NumericField } from './NumericField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class NumericFieldImpl extends TemplateField implements NumericField {
  public readonly valueConstraints: ValueConstraintsNumericField;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.NUMERIC;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsNumericField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === NumericFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): NumericField {
    return finishModel(ModelDrafts.create(() => new NumericFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
