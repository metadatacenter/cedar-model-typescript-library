import { ModelCopies } from '../ModelCopies';
import { TermProvenance, TermProvenancePolicy } from '../../../policy/TermProvenancePolicy';
import { InstanceDataControlledAtom } from './InstanceDataControlledAtom';
import { InstanceDataLinkAtom } from './InstanceDataLinkAtom';

/** The atoms that can carry vocabulary provenance: those holding an IRI. */
export type TermProvenanceCarrier = InstanceDataControlledAtom | InstanceDataLinkAtom;

/**
 * Read, set and clear the vocabulary provenance of an IRI-valued atom. Every change returns a changed,
 * immutable copy and leaves the given atom as it was, as `ModelCopies.withChanges` does.
 */
export class TermProvenances {
  private constructor() {}

  /** Whether `atom` is one that can carry provenance. */
  static isCarrier(atom: unknown): atom is TermProvenanceCarrier {
    return atom instanceof InstanceDataControlledAtom || atom instanceof InstanceDataLinkAtom;
  }

  /** The provenance `atom` carries, `TermProvenancePolicy.NONE` when it carries none or cannot carry any. */
  static of(atom: unknown): TermProvenance {
    if (!TermProvenances.isCarrier(atom)) return TermProvenancePolicy.NONE;
    if (atom.sourceSystem === null && atom.sourceIri === null && atom.version === null) return TermProvenancePolicy.NONE;
    return Object.freeze({ sourceSystem: atom.sourceSystem, sourceIri: atom.sourceIri, version: atom.version });
  }

  /**
   * A copy of `atom` carrying exactly `provenance`, which replaces whatever it carried. A part that is
   * null is cleared. Provenance no reader would read back is refused (`TermProvenancePolicy.assertValid`),
   * and so is an atom without an IRI, since provenance describes a term.
   */
  static withProvenance<T extends TermProvenanceCarrier>(atom: T, provenance: TermProvenance): T {
    if (TermProvenancePolicy.isEmpty(provenance)) return TermProvenances.cleared(atom);
    if (atom.id === null || atom.id === '') throw new Error('Vocabulary provenance is allowed only on a value that holds an IRI.');
    TermProvenancePolicy.assertValid(provenance);
    const version =
      provenance.version === null
        ? null
        : {
            id: provenance.version.id,
            ...(provenance.version.effectiveDate === undefined ? {} : { effectiveDate: provenance.version.effectiveDate }),
            ...(provenance.version.declaredVersion === undefined ? {} : { declaredVersion: provenance.version.declaredVersion }),
          };
    return TermProvenances.changed(atom, provenance.sourceSystem, provenance.sourceIri, version);
  }

  /** A copy of `atom` carrying no provenance, or `atom` itself when it carries none. */
  static cleared<T extends TermProvenanceCarrier>(atom: T): T {
    if (atom.sourceSystem === null && atom.sourceIri === null && atom.version === null) return atom;
    return TermProvenances.changed(atom, null, null, null);
  }

  private static changed<T extends TermProvenanceCarrier>(
    atom: T,
    sourceSystem: string | null,
    sourceIri: string | null,
    version: TermProvenance['version'],
  ): T {
    // Both carriers declare the three properties, so the changes type-check against either.
    return ModelCopies.withChanges<TermProvenanceCarrier>(atom, { sourceSystem, sourceIri, version }) as T;
  }
}
