import { finishModel } from '../../../../../ModelCopies';
import { Iri } from '../../../../../types/wrapped-types/Iri';
import { ControlledTermAbstractValueConstraint } from '../ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../ControlledTermVersion';
import { ConstraintLinks } from '../ConstraintLinks';
import { BranchOperator, DEFAULT_BRANCH_OPERATOR } from './BranchOperator';

export class ControlledTermBranch extends ControlledTermAbstractValueConstraint {
  static className = 'ControlledTermBranch';
  public readonly className: string = 'ControlledTermBranch';
  private readonly _source: string;
  private readonly _acronym: string;
  private readonly _name: string;
  private readonly _uri: Iri;
  private readonly _maxDepth: number = 0;
  /** The operator the branch states, or null where it states none and selects as `is-a` does. */
  public readonly operator: BranchOperator | null;

  constructor(
    source: string,
    acronym: string,
    name: string,
    maxDepth: number,
    uri: Iri,
    iri: Iri | null = null,
    sourceSystem: string | null = null,
    version: ControlledTermVersion | null = null,
    links: ConstraintLinks | null = null,
    operator: BranchOperator | null = null,
  ) {
    super(iri, sourceSystem, version, links);
    this._source = source;
    this._acronym = acronym;
    this._uri = uri;
    this._name = name;
    this._maxDepth = maxDepth;
    this.operator = operator;

    if (new.target === ControlledTermBranch) return finishModel(this);
  }

  get source(): string {
    return this._source;
  }

  get acronym(): string {
    return this._acronym;
  }

  get name(): string {
    return this._name;
  }

  get uri(): Iri {
    return this._uri;
  }

  get maxDepth(): number {
    return this._maxDepth;
  }

  /** The operator the branch selects with: the one it states, or `is-a` where it states none. */
  public get effectiveOperator(): BranchOperator {
    return this.operator ?? DEFAULT_BRANCH_OPERATOR;
  }
}
