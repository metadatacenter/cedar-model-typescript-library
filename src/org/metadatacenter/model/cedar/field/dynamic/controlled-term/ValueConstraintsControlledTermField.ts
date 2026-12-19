import { finishModel } from '../../../ModelCopies';
import { ValueConstraints } from '../../ValueConstraints';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { ControlledTermOntology } from './value-constraint/ontology/ControlledTermOntology';
import { ControlledTermValueSet } from './value-constraint/value-set/ControlledTermValueSet';
import { ControlledTermClass } from './value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from './value-constraint/branch/ControlledTermBranch';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';

export class ValueConstraintsControlledTermField extends ValueConstraints {
  public readonly defaultValue: ControlledTermDefaultValue | null = null;
  public readonly ontologies: ReadonlyArray<ControlledTermOntology> = [];
  public readonly valueSets: ReadonlyArray<ControlledTermValueSet> = [];
  public readonly classes: ReadonlyArray<ControlledTermClass> = [];
  public readonly branches: ReadonlyArray<ControlledTermBranch> = [];
  public readonly actions: ReadonlyArray<ControlledTermAction> = [];
  /** Whether the field admits inactive (obsolete or retired) terms from its vocabularies. */
  public readonly includeInactive: boolean = false;

  public constructor() {
    super();

    if (new.target === ValueConstraintsControlledTermField) return finishModel(this);
  }
}
