import { ModelCopies, mutable, ModelDrafts } from '../../../ModelCopies';
import { ControlledTermField } from './ControlledTermField';
import { ValueConstraintsControlledTermField } from './ValueConstraintsControlledTermField';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { ControlledTermOntology } from './value-constraint/ontology/ControlledTermOntology';
import { ControlledTermValueSet } from './value-constraint/value-set/ControlledTermValueSet';
import { ControlledTermClass } from './value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from './value-constraint/branch/ControlledTermBranch';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';
import { TemplateFieldBuilder } from '../../TemplateFieldBuilder';
import { ControlledTermFieldBuilder } from './ControlledTermFieldBuilder';
import { ControlledTermFieldImpl } from './ControlledTermFieldImpl';

export class ControlledTermFieldBuilderImpl extends TemplateFieldBuilder implements ControlledTermFieldBuilder {
  private valueConstraints: ValueConstraintsControlledTermField = ModelDrafts.create(() => new ValueConstraintsControlledTermField());

  private constructor() {
    super();
  }

  public static create(): ControlledTermFieldBuilder {
    return new ControlledTermFieldBuilderImpl();
  }

  public withDefaultValue(defaultValue: ControlledTermDefaultValue): ControlledTermFieldBuilder {
    mutable(this.valueConstraints).defaultValue = defaultValue;
    return this;
  }

  public addOntology(ontology: ControlledTermOntology): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.ontologies).push(ontology);
    return this;
  }

  public addValueSet(valueSet: ControlledTermValueSet): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.valueSets).push(valueSet);
    return this;
  }

  public addClass(cls: ControlledTermClass): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.classes).push(cls);
    return this;
  }

  public addBranch(branch: ControlledTermBranch): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.branches).push(branch);
    return this;
  }

  public addAction(action: ControlledTermAction): ControlledTermFieldBuilder {
    mutable(this.valueConstraints.actions).push(action);
    return this;
  }

  public build(): ControlledTermField {
    const controlledTermField = ControlledTermFieldImpl.buildEmpty();
    super.buildInternal(controlledTermField);
    controlledTermField.valueConstraints = this.valueConstraints;
    return ModelCopies.snapshot(controlledTermField);
  }
}
