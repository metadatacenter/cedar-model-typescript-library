import { finishModel } from '../../../../../ModelCopies';
import { Iri } from '../../../../../types/wrapped-types/Iri';
import { ControlledTermAbstractValueConstraint } from '../ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../ControlledTermVersion';
import { ConstraintLinks } from '../ConstraintLinks';

export class ControlledTermValueSet extends ControlledTermAbstractValueConstraint {
  static className = 'ControlledTermValueSet';
  public readonly className: string = 'ControlledTermValueSet';
  private readonly _vsCollection: string;
  private readonly _name: string;
  private readonly _uri: Iri;
  private readonly _numTerms: number | null = 0;
  private readonly _exclusions: ReadonlyArray<string>;

  constructor(
    vsCollection: string,
    name: string,
    numTerms: number | null,
    uri: Iri,
    iri: Iri | null = null,
    sourceSystem: string | null = null,
    version: ControlledTermVersion | null = null,
    links: ConstraintLinks | null = null,
    exclusions: ReadonlyArray<string> = [],
  ) {
    super(iri, sourceSystem, version, links);
    this._vsCollection = vsCollection;
    this._name = name;
    this._uri = uri;
    this._numTerms = numTerms;
    this._exclusions = [...exclusions];

    if (new.target === ControlledTermValueSet) return finishModel(this);
  }

  get vsCollection(): string {
    return this._vsCollection;
  }

  get name(): string {
    return this._name;
  }

  get uri(): Iri {
    return this._uri;
  }

  get numTerms(): number | null {
    return this._numTerms;
  }

  get exclusions(): ReadonlyArray<string> {
    return this._exclusions;
  }
}
