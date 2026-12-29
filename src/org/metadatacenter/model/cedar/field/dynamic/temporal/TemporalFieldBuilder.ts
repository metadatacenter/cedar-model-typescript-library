import { TemporalField } from './TemporalField';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { TimeFormat } from '../../../types/wrapped-types/TimeFormat';
import { TemporalGranularity } from '../../../types/wrapped-types/TemporalGranularity';
import { TemporalType } from '../../../types/wrapped-types/TemporalType';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';

export interface TemporalFieldBuilder extends TemplateFieldBuilder {
  withConstraintRules(enabled?: boolean): TemporalFieldBuilder;
  withTimezoneEnabled(timezoneEnabled: boolean | null): TemporalFieldBuilder;

  withInputTimeFormat(inputTimeFormat: TimeFormat): TemporalFieldBuilder;

  withTemporalGranularity(temporalGranularity: TemporalGranularity): TemporalFieldBuilder;

  withTemporalType(temporalType: TemporalType): TemporalFieldBuilder;

  withDefaultValue(defaultValue: string | null): TemporalFieldBuilder;

  withValueConstraintRef(ref: ValueConstraintReference | null): TemporalFieldBuilder;

  withBoundValueConstraint(definition: ValueConstraint): TemporalFieldBuilder;

  build(): TemporalField;
}
