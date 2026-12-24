import { TemplateField } from '../../TemplateField';
import { ValueConstraintsLengthField } from '../../ValueConstraintsLengthField';
import { ChildDeploymentInfoBuilder } from '../../../deployment/ChildDeploymentInfoBuilder';

export interface PhoneNumberField extends TemplateField {
  get valueConstraints(): ValueConstraintsLengthField;

  createDeploymentBuilder(childName: string): ChildDeploymentInfoBuilder;
}
