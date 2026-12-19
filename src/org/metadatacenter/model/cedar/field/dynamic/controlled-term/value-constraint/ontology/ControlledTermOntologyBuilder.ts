import { ModelCopies, ModelDrafts } from '../../../../../ModelCopies';
import { Iri } from '../../../../../types/wrapped-types/Iri';
import { ControlledTermOntology } from './ControlledTermOntology';
import { ValueConstraintRequirements } from '../ValueConstraintRequirements';
import { ControlledTermVersion } from '../ControlledTermVersion';
import { ConstraintLinks } from '../ConstraintLinks';

export class ControlledTermOntologyBuilder {
  private acronym: string = '';
  private name: string = '';
  private numTerms: number | null = null;
  private uri: Iri | null = null;
  private iri: Iri | null = null;
  private sourceSystem: string | null = null;
  private version: ControlledTermVersion | null = null;
  private links: ConstraintLinks | null = null;
  private exclusions: Array<string> = [];

  public withAcronym(acronym: string): ControlledTermOntologyBuilder {
    this.acronym = acronym;
    return this;
  }

  public withName(name: string): ControlledTermOntologyBuilder {
    this.name = name;
    return this;
  }

  public withNumTerms(numTerms: number | null): ControlledTermOntologyBuilder {
    this.numTerms = numTerms;
    return this;
  }

  /**
   * The ontology's service address, which a constraint built now leaves out. A stored constraint may
   * state one, and keeps it. Null, or an empty IRI, states none.
   */
  public withUri(uri: Iri | null): ControlledTermOntologyBuilder {
    this.uri = uri === null || uri.isEmpty() ? null : uri;
    return this;
  }

  /** The source ontology's canonical identity, which holds whichever system serves it. */
  public withIri(iri: Iri | null): ControlledTermOntologyBuilder {
    this.iri = iri;
    return this;
  }

  /** The system serving the vocabulary; null means BioPortal. */
  public withSourceSystem(sourceSystem: string | null): ControlledTermOntologyBuilder {
    this.sourceSystem = sourceSystem;
    return this;
  }

  /** The snapshot this entry is pinned to; null resolves against the latest. */
  public withVersion(version: ControlledTermVersion | null): ControlledTermOntologyBuilder {
    this.version = version === null ? null : ModelCopies.snapshot(version);
    return this;
  }

  public withLinks(links: ConstraintLinks | null): ControlledTermOntologyBuilder {
    this.links = links === null ? null : ModelCopies.snapshot(links);
    return this;
  }

  public withExclusions(exclusions: readonly string[] | null): ControlledTermOntologyBuilder {
    this.exclusions = exclusions === null ? [] : [...exclusions];
    return this;
  }

  public addExclusion(exclusion: string): ControlledTermOntologyBuilder {
    this.exclusions.push(exclusion);
    return this;
  }

  public build(): ControlledTermOntology {
    ValueConstraintRequirements.requireText(this.acronym, 'an acronym', 'An ontology constraint');
    ValueConstraintRequirements.requireText(this.name, 'a name', 'An ontology constraint');
    return ModelCopies.snapshot(
      ModelDrafts.create(
        () =>
          new ControlledTermOntology(
            this.acronym,
            this.name,
            this.numTerms,
            this.uri,
            this.iri,
            this.sourceSystem,
            this.version,
            this.links,
            this.exclusions,
          ),
      ),
    );
  }
}
