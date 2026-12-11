import { mutable, finishModel, ModelDrafts } from '../ModelCopies';
import { BiboStatus } from '../types/wrapped-types/BiboStatus';
import { SchemaVersion } from '../types/wrapped-types/SchemaVersion';
import { PavVersion } from '../types/wrapped-types/PavVersion';
import { AbstractContainerArtifact } from '../AbstractContainerArtifact';
import { CedarArtifactType } from '../types/cedar-types/CedarArtifactType';
import { ChildDeploymentInfoElementBuilder } from '../deployment/ChildDeploymentInfoElementBuilder';

export class TemplateElement extends AbstractContainerArtifact {
  public readonly skos_altLabel: ReadonlyArray<string> | null = null;
  public readonly skos_prefLabel: string | null = null;
  /**
   * The instructions an element shows above and below its fields.
   * `templateElementUIFieldContent` declares both, and the metadata editor renders them when the
   * element is expanded, so an element that arrives with either keeps it through both
   * serializations.
   */
  public readonly header: string | null = null;
  public readonly footer: string | null = null;
  private constructor() {
    super();
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_ELEMENT;

    if (new.target === TemplateElement) return finishModel(this);
  }

  public static buildEmptyWithNullValues(): TemplateElement {
    return finishModel(ModelDrafts.create(() => new TemplateElement()));
  }

  // TODO: probably should be removed
  public static buildEmptyWithDefaultValues(): TemplateElement {
    const r = ModelDrafts.create(() => new TemplateElement());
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

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoElementBuilder {
    return new ChildDeploymentInfoElementBuilder(this, childName);
  }
}
