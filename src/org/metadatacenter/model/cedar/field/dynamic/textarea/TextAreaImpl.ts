import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { TextArea } from './TextArea';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';
import { ValueConstraintsTextArea } from './ValueConstraintsTextArea';

export class TextAreaImpl extends TemplateField implements TextArea {
  public readonly valueConstraints: ValueConstraintsTextArea;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.TEXTAREA;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsTextArea());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === TextAreaImpl) return finishModel(this);
  }

  public static buildEmpty(): TextArea {
    return finishModel(ModelDrafts.create(() => new TextAreaImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
