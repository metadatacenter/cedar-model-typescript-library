import { mutable, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsListField } from './ValueConstraintsListField';
import { ListField } from './ListField';

export abstract class ListFieldImpl extends TemplateField implements ListField {
  // Redeclare valueConstraints with a more specific type
  public readonly valueConstraints: ValueConstraintsListField;
  public readonly multipleChoice: boolean;

  protected constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.NULL;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsListField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;
    this.multipleChoice = false;
  }
}
