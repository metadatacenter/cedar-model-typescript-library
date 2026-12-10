import { mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
import { TemplateField } from '../../TemplateField';
import { CedarFieldType } from '../../../types/cedar-types/CedarFieldType';
import { CedarArtifactType } from '../../../types/cedar-types/CedarArtifactType';
import { ValueConstraintsTemporalField } from './ValueConstraintsTemporalField';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { TemporalField } from './TemporalField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export class TemporalFieldImpl extends TemplateField implements TemporalField {
  public readonly valueConstraints: ValueConstraintsTemporalField;

  public readonly timezoneEnabled: boolean | null = null;
  public readonly inputTimeFormat: TimeFormat = TimeFormat.NULL;
  public readonly temporalGranularity: TemporalGranularity = TemporalGranularity.NULL;

  private constructor() {
    super();
    mutable(this).cedarFieldType = CedarFieldType.TEMPORAL;
    this.valueConstraints = ModelDrafts.create(() => new ValueConstraintsTemporalField());
    mutable(this).cedarArtifactType = CedarArtifactType.TEMPLATE_FIELD;

    if (new.target === TemporalFieldImpl) return finishModel(this);
  }

  public static buildEmpty(): TemporalField {
    return finishModel(ModelDrafts.create(() => new TemporalFieldImpl()));
  }

  override createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder {
    return new ChildDeploymentInfoBuilder(this, childName);
  }
}
