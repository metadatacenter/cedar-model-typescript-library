import { TemplateField } from '../../TemplateField';
import { ValueConstraintsBooleanField } from './ValueConstraintsBooleanField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export interface BooleanField extends TemplateField {
  get valueConstraints(): ValueConstraintsBooleanField;

  createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder;
}
