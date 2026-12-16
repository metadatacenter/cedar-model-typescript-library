import { finishModel } from '../../../../../ModelCopies';
import { Iri } from '../../../../../types/wrapped-types/Iri';
import { ControlledTermAbstractValueConstraint } from '../ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../ControlledTermVersion';
import { ConstraintLinks } from '../ConstraintLinks';

export class ControlledTermOntology extends ControlledTermAbstractValueConstraint {
  static className = 'ControlledTermOntology';
  public readonly className: string = 'ControlledTermOntology';
  private readonly _acronym: string;
  private readonly _name: string;
  private readonly _uri: Iri;
  private readonly _numTerms: number | null = 0;
  private readonly _exclusions: ReadonlyArray<string>;

  constructor(
    acronym: string,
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
    this._acronym = acronym;
    this._name = name;
    this._uri = uri;
    this._numTerms = numTerms;
    this._exclusions = [...exclusions];

    if (new.target === ControlledTermOntology) return finishModel(this);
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

  get numTerms(): number | null {
    return this._numTerms;
  }

  get exclusions(): ReadonlyArray<string> {
    return this._exclusions;
  }
}
