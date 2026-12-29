import { ValueConstraintReference } from '../ValueConstraintReference';
import {
  CedarToFhirAnswer,
  CedarToFhirQuery,
  FhirCodeSystemResolver,
  FhirResolveBatchRequest,
  FhirResolveBatchResponse,
  FhirToCedarAnswer,
  FhirToCedarQuery,
  FhirValueSetReferenceResolver,
  FhirVersionTriple,
  normalizeLoincVersion,
} from './FhirExchangeTypes';

interface FixtureCodeEntry {
  readonly iri: string;
  readonly label?: string;
}

interface FixtureSnapshot {
  readonly id: string;
  readonly effectiveDate?: string | null;
  readonly declaredVersions: ReadonlyArray<string>;
  readonly latest?: boolean;
  readonly notationsCaptured?: boolean;
  readonly caseSensitive?: boolean;
  readonly codeMappingId?: string | null;
  readonly codes: Readonly<Record<string, FixtureCodeEntry>>;
}

interface FixtureSystemSpec {
  readonly canonicalSystem: string;
  readonly aliases?: ReadonlyArray<string>;
  readonly sourceSystem: string;
  readonly sourceAcronym: string;
  readonly sourceIri: string;
  readonly name: string;
  readonly tier?: string;
  readonly versionStyle?: string;
  readonly iriPrefix?: string;
  readonly snapshots: ReadonlyArray<FixtureSnapshot>;
}

interface FixtureValueSetRefSpec {
  readonly canonicalUrl: string;
  readonly version?: string | null;
  readonly cedarId: string;
  readonly cedarVersion: string;
}

export interface FixtureResolverDocument {
  readonly registryVersion?: string;
  readonly codeSystems: ReadonlyArray<FixtureSystemSpec>;
  readonly valueSetReferences?: ReadonlyArray<FixtureValueSetRefSpec>;
}

const HEX64 = /^[0-9a-fA-F]{64}$/;
const SNOMED_URI = /^https?:\/\/snomed\.info\/sct\/(\d+)(?:\/version\/(\d{8}))?$/i;

/**
 * Deterministic offline resolver mirroring Java's `FixtureFhirCodeSystemResolver` and loading
 * `contracts/fhir/exchange/resolver-fixtures.json`.
 */
export class FixtureFhirCodeSystemResolver implements FhirCodeSystemResolver, FhirValueSetReferenceResolver {
  private readonly registryVersion: string;
  private readonly systems: ReadonlyArray<FixtureSystemSpec>;
  private readonly refs: ReadonlyArray<{
    readonly canonicalUrl: string;
    readonly version: string | null;
    readonly cedarRef: ValueConstraintReference;
  }>;

  public constructor(doc: FixtureResolverDocument) {
    this.registryVersion = doc.registryVersion ?? 'fixture';
    this.systems = doc.codeSystems ?? [];
    this.refs = (doc.valueSetReferences ?? []).map((r) => ({
      canonicalUrl: r.canonicalUrl,
      version: r.version ?? null,
      cedarRef: ValueConstraintReference.of(r.cedarId, r.cedarVersion),
    }));
  }

  public resolveBatch(request: FhirResolveBatchRequest): FhirResolveBatchResponse {
    return {
      registryVersion: this.registryVersion,
      fhirToCedar: (request.fhirToCedar ?? []).map((q) => this.resolveFhirToCedar(q)),
      cedarToFhir: (request.cedarToFhir ?? []).map((q) => this.resolveCedarToFhir(q)),
    };
  }

  public resolveFhirValueSet(canonicalUrl: string, version: string | null): ValueConstraintReference | null {
    for (const r of this.refs) {
      if (r.canonicalUrl === canonicalUrl && (version === null || version === r.version)) {
        return r.cedarRef;
      }
    }
    return null;
  }

  public resolveCedarReference(reference: ValueConstraintReference): string | null {
    for (const r of this.refs) {
      if (r.cedarRef.equals(reference)) {
        return r.version !== null ? `${r.canonicalUrl}|${r.version}` : r.canonicalUrl;
      }
    }
    return null;
  }

  private resolveFhirToCedar(q: FhirToCedarQuery): FhirToCedarAnswer {
    let system = q.system;
    let requestedVersion = blankToNull(q.version);
    const pipe = system.indexOf('|');
    if (pipe >= 0) {
      const inlineVer = blankToNull(system.slice(pipe + 1));
      system = system.slice(0, pipe).trim();
      if (inlineVer !== null && requestedVersion !== null && inlineVer !== requestedVersion) {
        return {
          status: 'invalid',
          canonicalSystem: system,
          requestedVersion,
          code: q.code ?? null,
          reason: 'conflictingVersion',
          detail: 'Inline version conflicts with explicit version.',
        };
      }
      if (requestedVersion === null) requestedVersion = inlineVer;
    }

    const preferredRelease = extractMappingRelease(q.codeMapping);
    if (requestedVersion === null && preferredRelease !== null) {
      requestedVersion = preferredRelease;
    }

    const spec = this.findBySystemUri(system);
    if (!spec) {
      return {
        status: 'unmapped',
        canonicalSystem: system,
        requestedVersion,
        code: q.code ?? null,
        sourceHeld: false,
        reason: 'unknownCodeSystem',
        detail: `No authoritative mapping or catalog source found for ${system}.`,
      };
    }

    const held = spec.snapshots.map((s) => toTriple(s, null));
    if (spec.snapshots.length === 0) {
      const status = requestedVersion !== null ? 'unheld' : 'resolvedUnheld';
      return {
        status,
        canonicalSystem: spec.canonicalSystem,
        requestedVersion,
        code: q.code ?? null,
        sourceSystem: spec.sourceSystem,
        sourceAcronym: spec.sourceAcronym,
        sourceIri: spec.sourceIri,
        tier: spec.tier ?? 'curated',
        sourceHeld: false,
        heldVersions: held,
        termIri: q.code && requestedVersion === null ? `${spec.iriPrefix ?? ''}${q.code}` : null,
        termVerified: q.code ? false : null,
        reason: 'sourceNotHeld',
        detail: `No local snapshots are held for ${spec.canonicalSystem}.`,
      };
    }

    let chosen: FixtureSnapshot | null = null;
    let ambiguous = false;
    let matchKind = 'latest';
    let matchedDeclared: string | null = null;

    if (requestedVersion === null) {
      chosen = latestSnapshot(spec)!;
    } else if (HEX64.test(requestedVersion)) {
      chosen = spec.snapshots.find((s) => s.id.toLowerCase() === requestedVersion!.toLowerCase()) ?? null;
      matchKind = 'contentHash';
      if (!chosen) {
        return unheldAnswer(
          spec,
          requestedVersion,
          q.code ?? null,
          held,
          'versionNotHeld',
          `Release ${requestedVersion} of ${spec.canonicalSystem} is not held locally.`,
        );
      }
    } else {
      const matches = spec.snapshots.filter((s) => matchesDeclaredVersion(spec, s, requestedVersion!));
      if (matches.length === 0) {
        const reason = spec.versionStyle === 'snomed' && SNOMED_URI.test(requestedVersion) ? 'editionNotHeld' : 'versionNotHeld';
        return unheldAnswer(
          spec,
          requestedVersion,
          q.code ?? null,
          held,
          reason,
          `Requested version '${requestedVersion}' of ${spec.canonicalSystem} is not held locally.`,
        );
      }
      if (preferredRelease !== null) {
        const pref = matches.find((s) => s.id === preferredRelease);
        if (pref) {
          chosen = pref;
          ambiguous = false;
        }
      }
      if (!chosen) {
        chosen = matches[matches.length - 1]!;
        ambiguous = matches.length > 1;
      }
      matchKind =
        spec.versionStyle === 'loinc' && !chosen.declaredVersions.includes(requestedVersion) ? 'normalizedLoincVersion' : 'declaredVersion';
      if (chosen.declaredVersions.some((d) => d.toLowerCase() === requestedVersion!.toLowerCase())) {
        matchedDeclared = requestedVersion;
      }
    }

    if (preferredRelease !== null && preferredRelease !== chosen.id) {
      return {
        status: 'invalid',
        canonicalSystem: spec.canonicalSystem,
        requestedVersion,
        code: q.code ?? null,
        sourceSystem: spec.sourceSystem,
        sourceAcronym: spec.sourceAcronym,
        sourceIri: spec.sourceIri,
        tier: spec.tier ?? 'curated',
        sourceHeld: true,
        reason: 'invalidCodeMapping',
        detail: 'The code mapping belongs to a different release from the resolved version.',
      };
    }

    let termIri: string | null = null;
    let termLabel: string | null = null;
    let notation: string | null = null;
    let termVerified: boolean | null = null;
    let matchedBy: string | null = null;
    let status = 'resolved';
    let reason: string | null = null;
    let detail: string | null = null;
    const captured = chosen.notationsCaptured !== false;

    if (q.code && q.code.trim().length > 0) {
      const entry = chosen.codes[q.code];
      if (!entry) {
        status = 'unmapped';
        termVerified = false;
        reason = 'codeNotFoundInRelease';
        detail = `Code '${q.code}' was not found in release ${chosen.id}.`;
      } else {
        termIri = entry.iri;
        termLabel = entry.label ?? q.code;
        notation = captured ? q.code : null;
        termVerified = true;
        matchedBy = captured ? 'notation' : 'derived';
      }
    }

    return {
      status,
      canonicalSystem: spec.canonicalSystem,
      requestedVersion,
      code: q.code ?? null,
      sourceSystem: spec.sourceSystem,
      sourceAcronym: spec.sourceAcronym,
      sourceIri: spec.sourceIri,
      tier: spec.tier ?? 'curated',
      sourceHeld: true,
      version: toTriple(chosen, matchedDeclared),
      versionAmbiguous: ambiguous,
      versionMatchKind: matchKind,
      termIri,
      termLabel,
      notation,
      termVerified,
      reason,
      detail,
      matchedBy,
      codeMapping: buildCodeMapping(spec, chosen),
    };
  }

  private resolveCedarToFhir(q: CedarToFhirQuery): CedarToFhirAnswer {
    const spec = this.findByCedar(q.sourceSystem ?? null, q.sourceAcronym ?? null, q.sourceIri ?? null);
    if (!spec) {
      return {
        status: 'unmapped',
        sourceSystem: q.sourceSystem ?? null,
        sourceAcronym: q.sourceAcronym ?? null,
        sourceIri: q.sourceIri ?? null,
        reason: 'unknownSource',
        detail: 'Source not found in fixture registry.',
      };
    }
    let snap: FixtureSnapshot | null;
    if (q.versionId && q.versionId.trim().length > 0) {
      snap = spec.snapshots.find((s) => s.id === q.versionId) ?? null;
      if (!snap) {
        return {
          status: 'unheld',
          sourceSystem: spec.sourceSystem,
          sourceAcronym: spec.sourceAcronym,
          sourceIri: spec.sourceIri,
          canonicalSystem: spec.canonicalSystem,
          tier: spec.tier ?? 'curated',
          reason: 'versionNotHeld',
          detail: `Version ${q.versionId} not held.`,
        };
      }
    } else {
      snap = latestSnapshot(spec);
    }
    if (!snap) {
      return {
        status: 'unheld',
        sourceSystem: spec.sourceSystem,
        sourceAcronym: spec.sourceAcronym,
        sourceIri: spec.sourceIri,
        canonicalSystem: spec.canonicalSystem,
        tier: spec.tier ?? 'curated',
        reason: 'sourceNotHeld',
        detail: `No snapshots held for ${spec.sourceAcronym}.`,
      };
    }

    const primaryDecl = primaryDeclared(snap);
    const fhirVer = formatFhirVersion(spec.versionStyle ?? 'exact', primaryDecl);
    const captured = snap.notationsCaptured !== false;
    let code: string | null = null;
    let display: string | null = null;
    let codeFromNotation: boolean | null = captured;

    if (q.termIri && q.termIri.trim().length > 0) {
      for (const [k, entry] of Object.entries(snap.codes)) {
        if (entry.iri === q.termIri) {
          code = k;
          display = entry.label ?? k;
          codeFromNotation = captured;
          break;
        }
      }
      if (code === null) {
        return {
          status: 'unmapped',
          sourceSystem: spec.sourceSystem,
          sourceAcronym: spec.sourceAcronym,
          sourceIri: spec.sourceIri,
          canonicalSystem: spec.canonicalSystem,
          version: fhirVer,
          tier: spec.tier ?? 'curated',
          reason: 'termNotFoundInRelease',
          detail: `Term ${q.termIri} not found in release ${snap.id}.`,
        };
      }
    }

    return {
      status: 'resolved',
      sourceSystem: spec.sourceSystem,
      sourceAcronym: spec.sourceAcronym,
      sourceIri: spec.sourceIri,
      canonicalSystem: spec.canonicalSystem,
      version: fhirVer,
      code,
      display,
      tier: spec.tier ?? 'curated',
      codeFromNotation,
      codeMapping: buildCodeMapping(spec, snap),
    };
  }

  private findBySystemUri(uri: string): FixtureSystemSpec | null {
    for (const s of this.systems) {
      if (s.canonicalSystem === uri || (s.aliases ?? []).includes(uri)) return s;
    }
    return null;
  }

  private findByCedar(sourceSystem: string | null, sourceAcronym: string | null, sourceIri: string | null): FixtureSystemSpec | null {
    const sys = sourceSystem && sourceSystem.trim().length > 0 ? sourceSystem : 'bioportal';
    if (sourceAcronym && sourceAcronym.trim().length > 0) {
      for (const s of this.systems) {
        if (s.sourceSystem.toLowerCase() === sys.toLowerCase() && s.sourceAcronym.toLowerCase() === sourceAcronym.toLowerCase()) {
          return s;
        }
      }
    }
    if (sourceIri && sourceIri.trim().length > 0) {
      for (const s of this.systems) {
        if (s.sourceIri === sourceIri || s.canonicalSystem === sourceIri || (s.aliases ?? []).includes(sourceIri)) {
          return s;
        }
      }
    }
    return null;
  }
}

function latestSnapshot(spec: FixtureSystemSpec): FixtureSnapshot | null {
  for (const s of spec.snapshots) {
    if (s.latest) return s;
  }
  return spec.snapshots.length > 0 ? spec.snapshots[spec.snapshots.length - 1]! : null;
}

function primaryDeclared(snap: FixtureSnapshot): string | null {
  return snap.declaredVersions.length > 0 ? snap.declaredVersions[snap.declaredVersions.length - 1]! : null;
}

function toTriple(snap: FixtureSnapshot, matchedDeclared: string | null): FhirVersionTriple {
  return {
    id: snap.id,
    effectiveDate: snap.effectiveDate ?? null,
    declaredVersion: matchedDeclared ?? primaryDeclared(snap),
  };
}

function matchesDeclaredVersion(spec: FixtureSystemSpec, snap: FixtureSnapshot, requested: string): boolean {
  const reqLow = requested.toLowerCase();
  for (const d of snap.declaredVersions) {
    if (d.toLowerCase() === reqLow) return true;
    if (spec.versionStyle === 'loinc' && normalizeLoincVersion(d).toLowerCase() === normalizeLoincVersion(requested).toLowerCase()) {
      return true;
    }
  }
  return false;
}

function formatFhirVersion(versionStyle: string, declared: string | null): string | null {
  if (!declared || declared.trim().length === 0) return null;
  if (versionStyle === 'loinc') return normalizeLoincVersion(declared);
  return declared;
}

function buildCodeMapping(spec: FixtureSystemSpec, snap: FixtureSnapshot): Record<string, unknown> {
  return {
    format: 'CEDAR-code-mapping-v1',
    id: snap.codeMappingId ?? `cm-${spec.sourceAcronym.toLowerCase()}-${snap.id.slice(0, 12)}`,
    sourceSystem: spec.sourceSystem,
    sourceAcronym: spec.sourceAcronym,
    release: snap.id,
    notationsCaptured: snap.notationsCaptured !== false,
    caseSensitive: snap.caseSensitive !== false,
  };
}

function extractMappingRelease(mapping: unknown): string | null {
  if (mapping && typeof mapping === 'object' && 'release' in mapping) {
    const val = (mapping as Record<string, unknown>).release;
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
  }
  return null;
}

function unheldAnswer(
  spec: FixtureSystemSpec,
  requestedVersion: string,
  code: string | null,
  held: ReadonlyArray<FhirVersionTriple>,
  reason: string,
  detail: string,
): FhirToCedarAnswer {
  return {
    status: 'unheld',
    canonicalSystem: spec.canonicalSystem,
    requestedVersion,
    code,
    sourceSystem: spec.sourceSystem,
    sourceAcronym: spec.sourceAcronym,
    sourceIri: spec.sourceIri,
    tier: spec.tier ?? 'curated',
    sourceHeld: true,
    heldVersions: held,
    termVerified: code ? false : null,
    reason,
    detail,
  };
}

function blankToNull(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  return trimmed.length === 0 ? null : trimmed;
}
