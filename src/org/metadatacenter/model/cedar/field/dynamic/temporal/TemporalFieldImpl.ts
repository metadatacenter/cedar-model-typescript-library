import { ModelCopies, mutable, finishModel, ModelDrafts } from '../../../ModelCopies';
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

  private legacyZone: boolean | null = null;
  get timezoneEnabled() {
    return this.valueConstraints.temporalGranularity === TemporalGranularity.NULL ? this.legacyZone : this.valueConstraints.timezoneEnabled;
  }
  set timezoneEnabled(value: boolean | null) {
    if (this.valueConstraints.temporalGranularity === TemporalGranularity.NULL) this.legacyZone = value;
    else mutable(this).valueConstraints = ModelCopies.withChanges(this.valueConstraints, { timezoneEnabled: value });
  }
  public readonly inputTimeFormat: TimeFormat = TimeFormat.NULL;
  private legacyPrecision = TemporalGranularity.NULL;
  get temporalGranularity() {
    return this.valueConstraints.temporalGranularity === TemporalGranularity.NULL
      ? this.legacyPrecision
      : this.valueConstraints.temporalGranularity;
  }
  set temporalGranularity(value: TemporalGranularity) {
    if (this.valueConstraints.temporalGranularity === TemporalGranularity.NULL) this.legacyPrecision = value;
    else mutable(this).valueConstraints = ModelCopies.withChanges(this.valueConstraints, { temporalGranularity: value });
  }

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
