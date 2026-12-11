import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { ListFieldImpl } from '../list/ListFieldImpl';
import { ListField } from '../list/ListField';
import { MultipleChoiceListField } from './MultipleChoiceListField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { ChildDeploymentInfoAlwaysMultipleBuilder } from '../../../deployment/ChildDeploymentInfoAlwaysMultipleBuilder';

export class MultipleChoiceListFieldImpl extends ListFieldImpl implements ListField {
  private constructor() {
    super();
    mutable(this).multipleChoice = true;
    mutable(this).cedarFieldType = CedarFieldType.MULTIPLE_SELECT_LIST;

    if (new.target === MultipleChoiceListFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): MultipleChoiceListField {
    return finishModel(ModelDrafts.create(() => new MultipleChoiceListFieldImpl()));
  }

  override isMultiInstanceByDefinition(): boolean {
    return true;
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoAlwaysMultipleBuilder {
    return new ChildDeploymentInfoAlwaysMultipleBuilder(this, childName);
  }
}
