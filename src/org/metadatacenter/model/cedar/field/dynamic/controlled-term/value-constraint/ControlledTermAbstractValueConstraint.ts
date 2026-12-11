import { ValueConstraints } from '../../../ValueConstraints';
import { Iri } from '../../../../types/wrapped-types/Iri';
import { ControlledTermVersion } from './ControlledTermVersion';
import { ConstraintLinks, readConstraintLinks } from './ConstraintLinks';

interface ClassWithClassName {
  readonly className: string;
}

/**
 * What the four controlled-term constraints have in common: which vocabulary the terms come from,
 * which snapshot of it, and optional public links.
 *
 * All four are optional, and a constraint written before they existed carries none of them. `iri`
 * is the source ontology's canonical identity, the one that holds whichever system serves it — not
 * to be confused with an ontology constraint's `uri`, which is the address BioPortal answers at.
 * `sourceSystem` names that system, and its absence means BioPortal. `version` pins the snapshot,
 * and its absence means the latest one. `links` holds optional public URLs for the constraint.
 */
export abstract class ControlledTermAbstractValueConstraint extends ValueConstraints implements ClassWithClassName {
  readonly className: string = 'ControlledTermAbstractValueConstraint';
  private readonly _iri: Iri | null;
  private readonly _sourceSystem: string | null;
  private readonly _version: ControlledTermVersion | null;

  private readonly _links: ConstraintLinks | null;

  protected constructor(
    iri: Iri | null = null,
    sourceSystem: string | null = null,
    version: ControlledTermVersion | null = null,
    links: ConstraintLinks | null = null,
  ) {
    super();
    this._iri = iri;
    this._sourceSystem = sourceSystem;
    this._version = version;
    this._links = links === null ? null : readConstraintLinks(links);
  }

  get links(): ConstraintLinks | null {
    return this._links;
  }

  get iri(): Iri | null {
    return this._iri;
  }

  get sourceSystem(): string | null {
    return this._sourceSystem;
  }

  get version(): ControlledTermVersion | null {
    return this._version;
  }
}
