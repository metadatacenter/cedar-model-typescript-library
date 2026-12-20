import { ControlledTermField } from './ControlledTermField';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { ControlledTermOntology } from './value-constraint/ontology/ControlledTermOntology';
import { ControlledTermValueSet } from './value-constraint/value-set/ControlledTermValueSet';
import { ControlledTermClass } from './value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from './value-constraint/branch/ControlledTermBranch';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { ValueConstraintReference } from '../../../value-constraint/ValueConstraintReference';
import { ValueConstraint } from '../../../value-constraint/ValueConstraint';
import type { ValueConstraintRegistry } from '../../../value-constraint/ValueConstraintCodedProjection';

export interface ControlledTermFieldBuilder extends TemplateFieldBuilder {
  withDefaultValue(defaultValue: ControlledTermDefaultValue): ControlledTermFieldBuilder;

  addOntology(ontology: ControlledTermOntology): ControlledTermFieldBuilder;

  addValueSet(valueSet: ControlledTermValueSet): ControlledTermFieldBuilder;

  addClass(cls: ControlledTermClass): ControlledTermFieldBuilder;

  addBranch(branch: ControlledTermBranch): ControlledTermFieldBuilder;

  addAction(action: ControlledTermAction): ControlledTermFieldBuilder;

  withIncludeInactive(includeInactive: boolean): ControlledTermFieldBuilder;

  withValueConstraintRef(ref: ValueConstraintReference | null): ControlledTermFieldBuilder;

  /**
   * Bind the field to a published IRI definition and project its rules. A composed definition that
   * references other definitions needs `registry` to hold each exact revision it references.
   */
  withBoundValueConstraint(definition: ValueConstraint, registry?: ValueConstraintRegistry): ControlledTermFieldBuilder;

  build(): ControlledTermField;
}
