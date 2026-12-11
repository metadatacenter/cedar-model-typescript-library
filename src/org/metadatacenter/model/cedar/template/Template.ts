import { mutable, finishModel, ModelDrafts } from '../ModelCopies';
import { BiboStatus } from '../types/wrapped-types/BiboStatus';
import { SchemaVersion } from '../types/wrapped-types/SchemaVersion';
import { PavVersion } from '../types/wrapped-types/PavVersion';
import { AbstractContainerArtifact } from '../AbstractContainerArtifact';
import { CedarArtifactType } from '../types/cedar-types/CedarArtifactType';
import { AbstractDynamicChildDeploymentInfoBuilder } from '../deployment/AbstractDynamicChildDeploymentInfoBuilder';

export class Template extends AbstractContainerArtifact {
  public readonly header: string | null = null;
  public readonly footer: string | null = null;

  private constructor() {
    super();
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE;

    if (new.target === Template) return finishModel(this);
  }

  public static buildEmptyWithNullValues(): Template {
    return finishModel(ModelDrafts.create(() => new Template()));
  }

  // TODO: probably should be removed
  public static buildEmptyWithDefaultValues(): Template {
    const r = ModelDrafts.create(() => new Template());
    mutable(r).schema_schemaVersion = SchemaVersion.CURRENT;
    mutable(r).bibo_status = BiboStatus.DRAFT;
    mutable(r).pav_version = PavVersion.DEFAULT;
    return finishModel(r);
  }

  override isMultiInstanceByDefinition(): boolean {
    return false;
  }

  override isSingleInstanceByDefinition(): boolean {
    return false;
  }

  createDeploymentBuilder(_childName: string): AbstractDynamicChildDeploymentInfoBuilder {
    throw new Error('Method not supported.');
  }
}
