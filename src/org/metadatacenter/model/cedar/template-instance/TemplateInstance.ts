import { mutable, finishModel, ModelDrafts } from '../ModelCopies';
import { CedarArtifactType } from '../types/cedar-types/CedarArtifactType';
import { AbstractInstanceArtifact } from '../AbstractInstanceArtifact';
import { InstanceDataContainer } from './InstanceDataContainer';

export class TemplateInstance extends AbstractInstanceArtifact {
  readonly dataContainer: InstanceDataContainer;

  private constructor() {
    super();
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_INSTANCE;
    this.dataContainer = ModelDrafts.create(() => new InstanceDataContainer());

    if (new.target === TemplateInstance) return finishModel(this);
  }

  public static buildEmptyWithNullValues(): TemplateInstance {
    return finishModel(ModelDrafts.create(() => new TemplateInstance()));
  }
}
