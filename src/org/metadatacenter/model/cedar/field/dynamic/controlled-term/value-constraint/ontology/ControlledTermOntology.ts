import { finishModel } from '../../../../../ModelCopies';
import { Iri } from '../../../../../types/wrapped-types/Iri';
import { ControlledTermAbstractValueConstraint } from '../ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../ControlledTermVersion';
import { ConstraintLinks } from '../ConstraintLinks';

/**
 * An ontology a controlled-term field draws its terms from. The acronym, with the source system, is the
 * key a lookup resolves. The URI is the ontology's service address. It is optional: a constraint built
 * now carries none, and a stored constraint that states one keeps it. Nothing derives an address a
 * constraint does not state.
 */
export class ControlledTermOntology extends ControlledTermAbstractValueConstraint {
  static className = 'ControlledTermOntology';
  public readonly className: string = 'ControlledTermOntology';
  private readonly _acronym: string;
  private readonly _name: string;
  private readonly _uri: Iri | null;
  private readonly _numTerms: number | null = 0;
  private readonly _exclusions: ReadonlyArray<string>;

  constructor(
    acronym: string,
    name: string,
    numTerms: number | null,
    uri: Iri | null,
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

  /** The service address the constraint states, or null where it states none. */
  get uri(): Iri | null {
    return this._uri;
  }

  get numTerms(): number | null {
    return this._numTerms;
  }

  get exclusions(): ReadonlyArray<string> {
    return this._exclusions;
  }
}
