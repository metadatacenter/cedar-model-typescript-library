import { TemplateField } from '../../TemplateField';
import { ValueConstraintsDurationField } from './ValueConstraintsDurationField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export interface DurationField extends TemplateField {
  get valueConstraints(): ValueConstraintsDurationField;

  createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder;
}
