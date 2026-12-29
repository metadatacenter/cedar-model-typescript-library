import { ValueConstraintReference } from '../ValueConstraintReference';

export type FhirVersion = '4.0.1' | '5.0.0';

export const FhirVersions = Object.freeze({
  R4: '4.0.1' as FhirVersion,
  R5: '5.0.0' as FhirVersion,
});

export function parseFhirVersionToken(raw: string | null | undefined): FhirVersion | null {
  if (raw == null) return null;
  const norm = raw.trim().toLowerCase();
  if (norm === 'fhir-r4' || norm === 'r4' || norm === '4.0.1' || norm === '4.0' || norm === '4') {
    return FhirVersions.R4;
  }
  if (norm === 'fhir-r5' || norm === 'r5' || norm === '5.0.0' || norm === '5.0' || norm === '5') {
    return FhirVersions.R5;
  }
  return null;
}

export function fhirVersionSupportsDescendantLeaf(version: FhirVersion): boolean {
  return version === FhirVersions.R5;
}

export type FhirExchangeFidelity = 'exact' | 'exact-with-code-mapping' | 'lossy' | 'unsupported';

export type FhirDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface FhirExchangeDiagnostic {
  readonly severity: FhirDiagnosticSeverity;
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

export type PinPrecisionLossReason =
  | 'missingPublisherVersion'
  | 'ambiguousPublisherVersion'
  | 'identicalContentMultipleVersions'
  | 'derivedCodeMapping'
  | 'unheldVersionPin'
  | 'pinDroppedWithoutExtension';

export interface PinPrecisionLoss {
  readonly path: string;
  readonly sourceSystem?: string | null;
  readonly sourceAcronym?: string | null;
  readonly canonicalSystem?: string | null;
  readonly versionId?: string | null;
  readonly declaredVersion?: string | null;
  readonly reason: PinPrecisionLossReason;
  readonly detail: string;
}

export interface FhirExchangeReport {
  readonly fhirVersion: FhirVersion;
  readonly fidelity: FhirExchangeFidelity;
  readonly pinPrecisionLosses: ReadonlyArray<PinPrecisionLoss>;
  readonly codeMappings: ReadonlyArray<Record<string, unknown>>;
  readonly droppedMetadata: ReadonlyArray<string>;
  readonly diagnostics: ReadonlyArray<FhirExchangeDiagnostic>;
}

export const CEDAR_SOURCE_PIN_EXTENSION_URL = 'https://schema.metadatacenter.org/fhir/StructureDefinition/cedar-source-pin';

export const CEDAR_REFERENCE_EXTENSION_URL = 'https://schema.metadatacenter.org/fhir/StructureDefinition/cedar-reference';

export interface FhirVersionTriple {
  readonly id: string;
  readonly effectiveDate?: string | null;
  readonly declaredVersion?: string | null;
}

export interface FhirToCedarQuery {
  readonly system: string;
  readonly version?: string | null;
  readonly code?: string | null;
  readonly codeMapping?: unknown;
}

export interface FhirToCedarAnswer {
  readonly status: string;
  readonly canonicalSystem?: string | null;
  readonly requestedVersion?: string | null;
  readonly code?: string | null;
  readonly sourceSystem?: string | null;
  readonly sourceAcronym?: string | null;
  readonly sourceIri?: string | null;
  readonly tier?: string | null;
  readonly sourceHeld?: boolean;
  readonly version?: FhirVersionTriple | null;
  readonly versionAmbiguous?: boolean | null;
  readonly versionMatchKind?: string | null;
  readonly heldVersions?: ReadonlyArray<FhirVersionTriple> | null;
  readonly termIri?: string | null;
  readonly termLabel?: string | null;
  readonly notation?: string | null;
  readonly termVerified?: boolean | null;
  readonly reason?: string | null;
  readonly detail?: string | null;
  readonly candidates?: ReadonlyArray<string> | null;
  readonly matchedBy?: string | null;
  readonly codeMapping?: Record<string, unknown> | null;
}

export interface CedarToFhirQuery {
  readonly sourceSystem?: string | null;
  readonly sourceAcronym?: string | null;
  readonly sourceIri?: string | null;
  readonly versionId?: string | null;
  readonly termIri?: string | null;
  readonly codeMapping?: unknown;
}

export interface CedarToFhirAnswer {
  readonly status: string;
  readonly sourceSystem?: string | null;
  readonly sourceAcronym?: string | null;
  readonly sourceIri?: string | null;
  readonly canonicalSystem?: string | null;
  readonly version?: string | null;
  readonly code?: string | null;
  readonly display?: string | null;
  readonly tier?: string | null;
  readonly codeFromNotation?: boolean | null;
  readonly reason?: string | null;
  readonly detail?: string | null;
  readonly codeMapping?: Record<string, unknown> | null;
}

export interface FhirResolveBatchRequest {
  readonly fhirToCedar?: ReadonlyArray<FhirToCedarQuery>;
  readonly cedarToFhir?: ReadonlyArray<CedarToFhirQuery>;
  readonly verifyUnheldLive?: boolean;
}

export interface FhirResolveBatchResponse {
  readonly registryVersion?: string | null;
  readonly fhirToCedar?: ReadonlyArray<FhirToCedarAnswer>;
  readonly cedarToFhir?: ReadonlyArray<CedarToFhirAnswer>;
}

export interface FhirCodeSystemResolver {
  resolveBatch(request: FhirResolveBatchRequest): FhirResolveBatchResponse | Promise<FhirResolveBatchResponse>;
}

export interface FhirValueSetReferenceResolver {
  resolveFhirValueSet(
    canonicalUrl: string,
    version: string | null,
  ): ValueConstraintReference | null | Promise<ValueConstraintReference | null>;
  resolveCedarReference(reference: ValueConstraintReference): string | null | Promise<string | null>;
}

export const NONE_FHIR_VALUE_SET_REFERENCE_RESOLVER: FhirValueSetReferenceResolver = {
  resolveFhirValueSet: () => null,
  resolveCedarReference: () => null,
};

export type FetchLike = (
  input: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

/**
 * Browser- and Node-compatible resolver talking to a CEDAR terminology server's
 * `POST /code-systems/resolve` endpoint.
 */
export class FetchFhirCodeSystemResolver implements FhirCodeSystemResolver {
  public static readonly MAX_ITEMS_PER_DIRECTION = 200;

  private readonly endpoint: string;
  private readonly fetchImpl: FetchLike;

  public constructor(terminologyBaseUrl: string, fetchImpl?: FetchLike) {
    const base = terminologyBaseUrl.endsWith('/') ? terminologyBaseUrl : `${terminologyBaseUrl}/`;
    this.endpoint = `${base}code-systems/resolve`;
    const resolvedFetch = fetchImpl ?? (globalThis.fetch as unknown as FetchLike | undefined);
    if (!resolvedFetch) {
      throw new Error('No fetch implementation available for FetchFhirCodeSystemResolver.');
    }
    this.fetchImpl = resolvedFetch;
  }

  public async resolveBatch(request: FhirResolveBatchRequest): Promise<FhirResolveBatchResponse> {
    const fQueries = request.fhirToCedar;
    const cQueries = request.cedarToFhir;
    const fSize = fQueries?.length ?? 0;
    const cSize = cQueries?.length ?? 0;
    const limit = FetchFhirCodeSystemResolver.MAX_ITEMS_PER_DIRECTION;
    if (fSize <= limit && cSize <= limit) {
      return this.sendSingle(request);
    }

    let registryVersion: string | null | undefined;
    const mergedF: FhirToCedarAnswer[] | undefined = fQueries ? [] : undefined;
    const mergedC: CedarToFhirAnswer[] | undefined = cQueries ? [] : undefined;
    const maxLen = Math.max(fSize, cSize);
    for (let offset = 0; offset < maxLen; offset += limit) {
      const fSlice = fQueries && offset < fSize ? fQueries.slice(offset, offset + limit) : undefined;
      const cSlice = cQueries && offset < cSize ? cQueries.slice(offset, offset + limit) : undefined;
      const chunkReq: FhirResolveBatchRequest = {
        ...(fSlice ? { fhirToCedar: fSlice } : {}),
        ...(cSlice ? { cedarToFhir: cSlice } : {}),
        ...(request.verifyUnheldLive !== undefined ? { verifyUnheldLive: request.verifyUnheldLive } : {}),
      };
      const part = await this.sendSingle(chunkReq);
      if (registryVersion === undefined && part.registryVersion !== undefined) {
        registryVersion = part.registryVersion;
      }
      if (mergedF && fSlice && part.fhirToCedar) {
        mergedF.push(...part.fhirToCedar);
      }
      if (mergedC && cSlice && part.cedarToFhir) {
        mergedC.push(...part.cedarToFhir);
      }
    }
    return {
      ...(registryVersion !== undefined ? { registryVersion } : {}),
      ...(mergedF !== undefined ? { fhirToCedar: mergedF } : {}),
      ...(mergedC !== undefined ? { cedarToFhir: mergedC } : {}),
    };
  }

  private async sendSingle(request: FhirResolveBatchRequest): Promise<FhirResolveBatchResponse> {
    const response = await this.fetchImpl(this.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(request),
    });
    const text = await response.text();
    if (!response.ok) {
      const snippet = text.length > 300 ? `${text.slice(0, 300)}...` : text;
      throw new Error(`Terminology server /code-systems/resolve returned HTTP ${response.status}: ${snippet}`);
    }
    return JSON.parse(text) as FhirResolveBatchResponse;
  }
}

const LOINC_DOT = /^(\d+)\.(\d{2})$/;
const LOINC_COMPACT = /^(\d)(\d{2})$/;

export function normalizeLoincVersion(raw: string): string {
  const trimmed = raw.trim();
  const dot = LOINC_DOT.exec(trimmed);
  if (dot) return `${dot[1]}.${dot[2]}`;
  const compact = LOINC_COMPACT.exec(trimmed);
  if (compact) return `${compact[1]}.${compact[2]}`;
  return trimmed;
}
