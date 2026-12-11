import { finishModel } from '../../../../../ModelCopies';
import { Iri } from '../../../../../types/wrapped-types/Iri';
import { ControlledTermAbstractValueConstraint } from '../ControlledTermAbstractValueConstraint';
import { ControlledTermVersion } from '../ControlledTermVersion';
import { ConstraintLinks } from '../ConstraintLinks';
import { BioportalTermType } from '../../../../../types/bioportal-types/BioportalTermType';

export class ControlledTermClass extends ControlledTermAbstractValueConstraint {
  static className = 'ControlledTermClass';
  public readonly className: string = 'ControlledTermClass';
  private readonly _label: string;
  private readonly _source: string;
  private readonly _type: BioportalTermType;
  private readonly _prefLabel: string;
  private readonly _uri: Iri;

  constructor(
    label: string,
    source: string,
    type: BioportalTermType,
    prefLabel: string,
    uri: Iri,
    iri: Iri | null = null,
    sourceSystem: string | null = null,
    version: ControlledTermVersion | null = null,
    links: ConstraintLinks | null = null,
  ) {
    super(iri, sourceSystem, version, links);
    this._label = label;
    this._source = source;
    this._type = type;
    this._prefLabel = prefLabel;
    this._uri = uri;

    if (new.target === ControlledTermClass) return finishModel(this);
  }

  get label(): string {
    return this._label;
  }

  get source(): string {
    return this._source;
  }

  get type(): BioportalTermType {
    return this._type;
  }

  get prefLabel(): string {
    return this._prefLabel;
  }

  get uri(): Iri {
    return this._uri;
  }
}
