import { finishModel } from '../../../ModelCopies';
import { ValueConstraints } from '../../ValueConstraints';
import { ControlledTermDefaultValue } from './value-constraint/ControlledTermDefaultValue';
import { ControlledTermOntology } from './value-constraint/ontology/ControlledTermOntology';
import { ControlledTermValueSet } from './value-constraint/value-set/ControlledTermValueSet';
import { ControlledTermClass } from './value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from './value-constraint/branch/ControlledTermBranch';
import { ControlledTermAction } from './value-constraint/action/ControlledTermAction';
import type { ValueConstraintCodedEntry } from '../../../value-constraint/ValueConstraintComposition';

export class ValueConstraintsControlledTermField extends ValueConstraints {
  public readonly defaultValue: ControlledTermDefaultValue | null = null;
  public readonly ontologies: ReadonlyArray<ControlledTermOntology> = [];
  public readonly valueSets: ReadonlyArray<ControlledTermValueSet> = [];
  public readonly classes: ReadonlyArray<ControlledTermClass> = [];
  public readonly branches: ReadonlyArray<ControlledTermBranch> = [];
  public readonly actions: ReadonlyArray<ControlledTermAction> = [];
  /**
   * The composed rules of a bound field whose definition references another definition, intersects
   * operands or excludes terms. Each reference carries its resolved snapshot. Empty on every other
   * field, whose rules are the grouped arrays.
   */
  public readonly values: ReadonlyArray<ValueConstraintCodedEntry> = [];
  /** The entries a composed bound field removes from everything `values` admits. */
  public readonly exclude: ReadonlyArray<ValueConstraintCodedEntry> = [];
  /** Whether the field admits inactive (obsolete or retired) terms from its vocabularies. */
  public readonly includeInactive: boolean = false;

  /** Whether the field carries composed rules as `values` and `exclude` rather than grouped arrays. */
  public get isComposed(): boolean {
    return this.values.length > 0 || this.exclude.length > 0;
  }

  public constructor() {
    super();

    if (new.target === ValueConstraintsControlledTermField) return finishModel(this);
  }
}
