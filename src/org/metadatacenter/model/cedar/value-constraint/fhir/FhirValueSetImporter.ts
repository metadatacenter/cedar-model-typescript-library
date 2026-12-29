import { Iri } from '../../types/wrapped-types/Iri';
import { PavVersion } from '../../types/wrapped-types/PavVersion';
import { BiboStatus } from '../../types/wrapped-types/BiboStatus';
import { Language } from '../../types/wrapped-types/Language';
import { BioportalTermType } from '../../types/bioportal-types/BioportalTermType';
import { ControlledTermOntology } from '../../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { BranchOperator, BranchOperators } from '../../field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import { ControlledTermVersion } from '../../field/dynamic/controlled-term/value-constraint/ControlledTermVersion';
import { ValueConstraint } from '../ValueConstraint';
import { ValueConstraintBuilder } from '../ValueConstraintBuilder';
import { ValueConstraintDatatype } from '../ValueConstraintDatatype';
import { ValueConstraintReference } from '../ValueConstraintReference';
import {
  ValueConstraintAtomicCodedEntry,
  ValueConstraintCodedEntry,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
} from '../ValueConstraintComposition';
import {
  CEDAR_REFERENCE_EXTENSION_URL,
  CEDAR_SOURCE_PIN_EXTENSION_URL,
  FhirCodeSystemResolver,
  FhirExchangeDiagnostic,
  FhirExchangeFidelity,
  FhirExchangeReport,
  FhirToCedarAnswer,
  FhirToCedarQuery,
  FhirValueSetReferenceResolver,
  FhirVersion,
  NONE_FHIR_VALUE_SET_REFERENCE_RESOLVER,
  normalizeLoincVersion,
  PinPrecisionLoss,
} from './FhirExchangeTypes';

export interface FhirImportOptions {
  readonly fhirVersion: FhirVersion;
  readonly strictUnheldPins?: boolean;
  readonly normalizeSingleSystemIsNotA?: boolean;
  readonly verifyUnheldLive?: boolean;
}

export interface FhirImportResult {
  readonly artifact: ValueConstraint | null;
  readonly report: FhirExchangeReport;
}

const HEX64 = /^[0-9a-fA-F]{64}$/;
const SEMVER_REGEX = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

const MAPPED_TOP_KEYS = new Set([
  'resourceType',
  'id',
  'url',
  'version',
  'name',
  'title',
  'status',
  'description',
  'language',
  'compose',
  'expansion',
  'meta',
  'text',
  'implicitRules',
  'contained',
]);

interface PinExtension {
  readonly sourceSystem: string | null;
  readonly sourceAcronym: string | null;
  readonly versionId: string | null;
  readonly effectiveDate: string | null;
  readonly declaredVersion: string | null;
  readonly codeMapping: unknown;
}

interface ParsedConcept {
  readonly code: string;
  readonly display: string | null;
  readonly queryIndex: number;
  readonly pointer: string;
}

interface ParsedFilter {
  readonly op: string;
  readonly branchOperator: BranchOperator;
  readonly value: string;
  readonly queryIndex: number;
  readonly pointer: string;
}

interface ParsedGroup {
  readonly pointer: string;
  readonly isInclude: boolean;
  readonly rawSystem: string | null;
  readonly explicitVersion: string | null;
  readonly pin: PinExtension | null;
  readonly usedPinExtension: boolean;
  readonly systemQueryIndex: number;
  readonly concepts: ReadonlyArray<ParsedConcept>;
  readonly filters: ReadonlyArray<ParsedFilter>;
  readonly normalizedIsNotA: boolean;
  readonly isNotAValue: string | null;
  readonly isNotAQueryIndex: number;
  readonly valueSetRefs: ReadonlyArray<ValueConstraintReference>;
}

/**
 * Symmetric TypeScript importer converting FHIR R4/R5 ValueSet JSON documents into CEDAR model 1.7.0
 * `ValueConstraint` artifacts with explicit fidelity and pin-precision reporting.
 */
export class FhirValueSetImporter {
  private readonly codeSystemResolver: FhirCodeSystemResolver;
  private readonly referenceResolver: FhirValueSetReferenceResolver;

  public constructor(
    codeSystemResolver: FhirCodeSystemResolver,
    referenceResolver: FhirValueSetReferenceResolver = NONE_FHIR_VALUE_SET_REFERENCE_RESOLVER,
  ) {
    this.codeSystemResolver = codeSystemResolver;
    this.referenceResolver = referenceResolver;
  }

  public async importJson(json: string, options: FhirImportOptions): Promise<FhirImportResult> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch (e) {
      return unsupportedResult(options.fhirVersion, [
        {
          severity: 'error',
          code: 'invalidJson',
          path: '',
          message: `Invalid FHIR ValueSet JSON: ${e instanceof Error ? e.message : String(e)}`,
        },
      ]);
    }
    return this.importObject(parsed, options);
  }

  public async importObject(raw: unknown, options: FhirImportOptions): Promise<FhirImportResult> {
    const strictUnheldPins = options.strictUnheldPins ?? true;
    const normalizeSingleSystemIsNotA = options.normalizeSingleSystemIsNotA ?? true;
    const verifyUnheldLive = options.verifyUnheldLive ?? false;
    const diagnostics: FhirExchangeDiagnostic[] = [];
    const losses: PinPrecisionLoss[] = [];
    const droppedMetadata: string[] = [];
    const codeMappingsById = new Map<string, Record<string, unknown>>();

    if (!isRecord(raw)) {
      diagnostics.push({
        severity: 'error',
        code: 'invalidResource',
        path: '',
        message: 'FHIR ValueSet must be a JSON object.',
      });
      return unsupportedResult(options.fhirVersion, diagnostics);
    }
    const resourceType = readText(raw, 'resourceType');
    if (resourceType !== 'ValueSet') {
      diagnostics.push({
        severity: 'error',
        code: 'invalidResourceType',
        path: '/resourceType',
        message: `Expected resourceType 'ValueSet', got '${String(resourceType)}'.`,
      });
      return unsupportedResult(options.fhirVersion, diagnostics);
    }

    for (const key of Object.keys(raw)) {
      if (!MAPPED_TOP_KEYS.has(key)) {
        const ptr = `/${key}`;
        droppedMetadata.push(ptr);
        diagnostics.push({
          severity: 'info',
          code: 'unmappedFhirMetadata',
          path: ptr,
          message: `FHIR metadata field '${key}' has no first-class CEDAR slot and is not carried in model 1.7.0.`,
        });
      }
    }

    const compose = raw.compose;
    if (!isRecord(compose)) {
      diagnostics.push({
        severity: 'error',
        code: 'emptyCompose',
        path: '/compose',
        message: 'FHIR ValueSet has no compose definition.',
      });
      return buildResult(null, options.fhirVersion, losses, codeMappingsById, droppedMetadata, diagnostics, false, false);
    }
    if (typeof compose.lockedDate === 'string' && compose.lockedDate.trim().length > 0) {
      diagnostics.push({
        severity: 'error',
        code: 'unsupportedLockedDate',
        path: '/compose/lockedDate',
        message: 'compose.lockedDate is unsupported; pin explicit CodeSystem versions instead.',
      });
    }
    if (compose.property != null) {
      droppedMetadata.push('/compose/property');
      diagnostics.push({
        severity: 'info',
        code: 'unmappedFhirMetadata',
        path: '/compose/property',
        message: 'R5 compose.property is not carried in CEDAR model 1.7.0.',
      });
    }

    const includeInactive = compose.inactive === true;
    if (includeInactive) {
      diagnostics.push({
        severity: 'info',
        code: 'inactiveSemanticsNote',
        path: '/compose/inactive',
        message: 'compose.inactive=true mapped to CEDAR includeInactive=true (obsolete/inactive concepts admitted).',
      });
    }

    const includesNode = compose.include;
    if (!Array.isArray(includesNode) || includesNode.length === 0) {
      diagnostics.push({
        severity: 'error',
        code: 'emptyCompose',
        path: '/compose/include',
        message: 'FHIR ValueSet compose.include must be a non-empty array.',
      });
      return buildResult(null, options.fhirVersion, losses, codeMappingsById, droppedMetadata, diagnostics, false, false);
    }
    const excludesNode = compose.exclude;
    if (excludesNode !== undefined && excludesNode !== null && !Array.isArray(excludesNode)) {
      diagnostics.push({
        severity: 'error',
        code: 'invalidCompose',
        path: '/compose/exclude',
        message: 'FHIR ValueSet compose.exclude must be an array when present.',
      });
    }

    const includeSystemCounts = new Map<string, number>();
    for (const g of includesNode) {
      if (isRecord(g)) {
        const s = readText(g, 'system');
        if (s) {
          const base = stripInlineVersion(s);
          includeSystemCounts.set(base, (includeSystemCounts.get(base) ?? 0) + 1);
        }
      }
    }

    const includeGroups: ParsedGroup[] = [];
    const excludeGroups: ParsedGroup[] = [];
    const queries: FhirToCedarQuery[] = [];

    await this.parseGroupList(
      includesNode,
      true,
      '/compose/include',
      includeSystemCounts,
      normalizeSingleSystemIsNotA,
      includeGroups,
      queries,
      diagnostics,
    );
    if (Array.isArray(excludesNode)) {
      await this.parseGroupList(
        excludesNode,
        false,
        '/compose/exclude',
        includeSystemCounts,
        normalizeSingleSystemIsNotA,
        excludeGroups,
        queries,
        diagnostics,
      );
    }

    if (hasError(diagnostics)) {
      return buildResult(null, options.fhirVersion, losses, codeMappingsById, droppedMetadata, diagnostics, false, false);
    }

    const resp =
      queries.length === 0
        ? { fhirToCedar: [] }
        : await this.codeSystemResolver.resolveBatch({
            fhirToCedar: queries,
            ...(verifyUnheldLive ? { verifyUnheldLive: true } : {}),
          });
    const answers = resp.fhirToCedar ?? [];
    if (answers.length !== queries.length) {
      diagnostics.push({
        severity: 'error',
        code: 'resolverProtocolError',
        path: '/compose',
        message: `Terminology resolver returned ${answers.length} answers for ${queries.length} queries.`,
      });
      return buildResult(null, options.fhirVersion, losses, codeMappingsById, droppedMetadata, diagnostics, false, false);
    }

    let values: ValueConstraintCodedEntry[] = [];
    let exclude: ValueConstraintCodedEntry[] = [];
    const flags = { needsCodeMapping: false, lossy: false };

    for (const g of includeGroups) {
      materializeGroup(g, answers, values, exclude, strictUnheldPins, verifyUnheldLive, losses, codeMappingsById, diagnostics, flags);
    }
    for (const g of excludeGroups) {
      materializeGroup(g, answers, exclude, exclude, strictUnheldPins, verifyUnheldLive, losses, codeMappingsById, diagnostics, flags);
    }
    values = deduplicateOperands(values, 'include', '/compose/include', diagnostics);
    exclude = deduplicateOperands(exclude, 'exclude', '/compose/exclude', diagnostics);

    if (hasError(diagnostics) || values.length === 0) {
      if (!hasError(diagnostics)) {
        diagnostics.push({
          severity: 'error',
          code: 'emptyCompose',
          path: '/compose/include',
          message: 'No coded value constraint operands could be produced from compose.include.',
        });
      }
      return buildResult(
        null,
        options.fhirVersion,
        losses,
        codeMappingsById,
        droppedMetadata,
        diagnostics,
        flags.needsCodeMapping,
        flags.lossy,
      );
    }

    const url = readText(raw, 'url');
    const title = readText(raw, 'title');
    const machineName = readText(raw, 'name');
    const id = readText(raw, 'id');
    const artifactName = firstNonBlank(title, machineName, id, url ? tailSegment(url) : null, 'FHIR ValueSet');
    const description = readText(raw, 'description') ?? '';
    const language = readText(raw, 'language');
    const rawVersion = readText(raw, 'version');
    const rawStatus = readText(raw, 'status');

    const builder = ValueConstraintBuilder.create()
      .withSchemaName(artifactName)
      .withSchemaDescription(description)
      .withDatatype(ValueConstraintDatatype.IRI)
      .withIncludeInactive(includeInactive)
      .withVersion(PavVersion.NULL)
      .withStatus(BiboStatus.NULL);

    for (const v of values) builder.addValue(v);
    for (const ex of exclude) builder.addExclude(ex);

    if (url) builder.withSchemaIdentifier(url);
    if (language) builder.withLanguage(Language.forValue(language));
    if (rawVersion) {
      if (isValidCedarVersion(rawVersion)) {
        builder.withVersion(PavVersion.forValue(rawVersion));
      } else {
        diagnostics.push({
          severity: 'warning',
          code: 'nonSemverFhirVersion',
          path: '/version',
          message: `FHIR ValueSet version '${rawVersion}' is not a CEDAR MAJOR.MINOR.PATCH version and was omitted from pav:version.`,
        });
      }
    }
    if (rawStatus) {
      const low = rawStatus.toLowerCase();
      if (low === 'active') {
        builder.withStatus(BiboStatus.PUBLISHED);
      } else if (low === 'draft') {
        builder.withStatus(BiboStatus.DRAFT);
      } else {
        builder.withStatus(BiboStatus.DRAFT);
        diagnostics.push({
          severity: 'warning',
          code: 'unmappedFhirStatus',
          path: '/status',
          message: `FHIR status '${rawStatus}' has no direct CEDAR equivalent and was mapped to draft.`,
        });
      }
    }

    const artifact = builder.build();
    return buildResult(
      artifact,
      options.fhirVersion,
      losses,
      codeMappingsById,
      droppedMetadata,
      diagnostics,
      flags.needsCodeMapping,
      flags.lossy,
    );
  }

  private async parseGroupList(
    groupsNode: ReadonlyArray<unknown>,
    isInclude: boolean,
    basePointer: string,
    includeSystemCounts: Map<string, number>,
    normalizeSingleSystemIsNotA: boolean,
    out: ParsedGroup[],
    queries: FhirToCedarQuery[],
    diagnostics: FhirExchangeDiagnostic[],
  ): Promise<void> {
    for (let i = 0; i < groupsNode.length; i++) {
      const groupPtr = `${basePointer}/${i}`;
      const group = groupsNode[i];
      if (!isRecord(group)) {
        diagnostics.push({ severity: 'error', code: 'invalidCompose', path: groupPtr, message: 'Compose group must be a JSON object.' });
        continue;
      }

      const rawSystem = readText(group, 'system');
      const explicitVersion = readText(group, 'version');
      const conceptsNode = group.concept;
      const filtersNode = group.filter;
      const valueSetsNode = group.valueSet;

      const hasSystem = rawSystem !== null;
      const hasConcepts = Array.isArray(conceptsNode) && conceptsNode.length > 0;
      const hasFilters = Array.isArray(filtersNode) && filtersNode.length > 0;
      const hasValueSets = Array.isArray(valueSetsNode) && valueSetsNode.length > 0;

      if (!hasSystem && !hasValueSets) {
        diagnostics.push({
          severity: 'error',
          code: 'invalidCompose',
          path: groupPtr,
          message: 'Compose group must specify system or valueSet.',
        });
        continue;
      }
      if (hasConcepts && (hasFilters || hasValueSets)) {
        diagnostics.push({
          severity: 'error',
          code: 'unsupportedConceptIntersection',
          path: groupPtr,
          message: 'Combining explicit concepts with filters or valueSet references inside one group is unsupported.',
        });
        continue;
      }

      let baseSystem: string | null = null;
      let effectiveExplicitVersion = explicitVersion;
      if (rawSystem !== null) {
        baseSystem = stripInlineVersion(rawSystem);
        const inlineVer = extractInlineVersion(rawSystem);
        if (inlineVer !== null) {
          if (effectiveExplicitVersion !== null && inlineVer !== effectiveExplicitVersion) {
            diagnostics.push({
              severity: 'error',
              code: 'conflictingVersion',
              path: `${groupPtr}/version`,
              message: 'Inline system|version conflicts with explicit group version.',
            });
            continue;
          }
          effectiveExplicitVersion = inlineVer;
        }
        if (!isAbsoluteUri(baseSystem)) {
          diagnostics.push({
            severity: 'error',
            code: 'invalidSystemUri',
            path: `${groupPtr}/system`,
            message: `CodeSystem URI '${rawSystem}' must be an absolute URI.`,
          });
          continue;
        }
      }

      const pin = readPinExtension(group);
      let usePin = false;
      let queryVersion = effectiveExplicitVersion;
      let queryMapping: unknown = undefined;
      if (pin !== null && baseSystem !== null) {
        if (
          effectiveExplicitVersion !== null &&
          pin.declaredVersion !== null &&
          !versionsCompatible(baseSystem, effectiveExplicitVersion, pin.declaredVersion)
        ) {
          diagnostics.push({
            severity: 'warning',
            code: 'pinExtensionVersionMismatch',
            path: `${groupPtr}/extension`,
            message: `cedar-source-pin declaredVersion '${pin.declaredVersion}' disagrees with compose version '${effectiveExplicitVersion}'; honoring compose version.`,
          });
        } else {
          usePin = true;
          if (pin.versionId !== null) queryVersion = pin.versionId;
          queryMapping = pin.codeMapping ?? undefined;
        }
      }

      const resolvedRefs: ValueConstraintReference[] = [];
      if (hasValueSets && Array.isArray(valueSetsNode)) {
        const extRef = readCedarReferenceExtension(group);
        for (let v = 0; v < valueSetsNode.length; v++) {
          const refPtr = `${groupPtr}/valueSet/${v}`;
          const rawRef = typeof valueSetsNode[v] === 'string' ? valueSetsNode[v].trim() : '';
          if (rawRef.length === 0) {
            diagnostics.push({
              severity: 'error',
              code: 'unresolvedValueSetReference',
              path: refPtr,
              message: 'Blank valueSet reference.',
            });
            continue;
          }
          const refUrl = stripInlineVersion(rawRef);
          const refVer = extractInlineVersion(rawRef);
          let found: ValueConstraintReference | null =
            valueSetsNode.length === 1 && extRef !== null ? extRef : await this.referenceResolver.resolveFhirValueSet(refUrl, refVer);
          if (found === null && extRef !== null) found = extRef;
          if (found !== null) {
            resolvedRefs.push(found);
          } else {
            diagnostics.push({
              severity: 'error',
              code: 'unresolvedValueSetReference',
              path: refPtr,
              message: `Referenced FHIR ValueSet '${rawRef}' is not mapped to a published CEDAR value constraint.`,
            });
          }
        }
      }

      let systemQueryIndex = -1;
      const parsedConcepts: ParsedConcept[] = [];
      const parsedFilters: ParsedFilter[] = [];
      let normalizedIsNotA = false;
      let isNotAValue: string | null = null;
      let isNotAQueryIndex = -1;

      if (baseSystem !== null) {
        if (hasConcepts && Array.isArray(conceptsNode)) {
          for (let c = 0; c < conceptsNode.length; c++) {
            const cPtr = `${groupPtr}/concept/${c}`;
            const cn = conceptsNode[c];
            const code = isRecord(cn) ? readText(cn, 'code') : null;
            if (!code) {
              diagnostics.push({
                severity: 'error',
                code: 'invalidCompose',
                path: cPtr,
                message: 'Concept entry is missing a non-blank code.',
              });
              continue;
            }
            const idx = queries.length;
            queries.push({ system: baseSystem, version: queryVersion, code, codeMapping: queryMapping });
            parsedConcepts.push({ code, display: isRecord(cn) ? readText(cn, 'display') : null, queryIndex: idx, pointer: cPtr });
          }
        } else if (hasFilters && Array.isArray(filtersNode)) {
          let handledConceptFilter = false;
          if (filtersNode.length === 1 && !hasValueSets && isRecord(filtersNode[0])) {
            const onlyFilter = filtersNode[0];
            const prop = readText(onlyFilter, 'property');
            const op = readText(onlyFilter, 'op');
            const val = readText(onlyFilter, 'value');
            if (prop === 'concept' && op === 'is-not-a' && val !== null) {
              const sameSystemCount = includeSystemCounts.get(baseSystem) ?? 0;
              if (isInclude && normalizeSingleSystemIsNotA && sameSystemCount === 1) {
                normalizedIsNotA = true;
                isNotAValue = val;
                systemQueryIndex = queries.length;
                queries.push({ system: baseSystem, version: queryVersion, code: null, codeMapping: queryMapping });
                isNotAQueryIndex = queries.length;
                queries.push({ system: baseSystem, version: queryVersion, code: val, codeMapping: queryMapping });
                diagnostics.push({
                  severity: 'info',
                  code: 'normalizedIsNotA',
                  path: `${groupPtr}/filter/0`,
                  message: `Normalized single-system 'concept is-not-a ${val}' into ontology include plus branch (is-a) exclusion.`,
                });
              } else {
                diagnostics.push({
                  severity: 'error',
                  code: 'unsupportedFilterOperator',
                  path: `${groupPtr}/filter/0/op`,
                  message: "Filter operator 'is-not-a' is only supported as a sole include filter on an unshared system.",
                });
              }
            } else if (prop === 'concept' && (op === '=' || op === 'in')) {
              handledConceptFilter = true;
              const filterCodes = parseConceptFilterCodes(op, val);
              if (filterCodes.length === 0) {
                diagnostics.push({
                  severity: 'error',
                  code: 'invalidCompose',
                  path: `${groupPtr}/filter/0/value`,
                  message: `Filter '${prop} ${op}' must specify at least one non-blank code.`,
                });
              } else {
                for (const code of filterCodes) {
                  const idx = queries.length;
                  queries.push({ system: baseSystem, version: queryVersion, code, codeMapping: queryMapping });
                  parsedConcepts.push({ code, display: null, queryIndex: idx, pointer: `${groupPtr}/filter/0` });
                }
                diagnostics.push({
                  severity: 'info',
                  code: 'normalizedConceptFilter',
                  path: `${groupPtr}/filter/0`,
                  message: `Normalized 'concept ${op}' filter into ${filterCodes.length} explicit class operand${filterCodes.length === 1 ? '' : 's'}.`,
                });
              }
            }
          }
          if (!normalizedIsNotA && !handledConceptFilter) {
            for (let f = 0; f < filtersNode.length; f++) {
              const fPtr = `${groupPtr}/filter/${f}`;
              const fn = filtersNode[f];
              const prop = isRecord(fn) ? readText(fn, 'property') : null;
              const op = isRecord(fn) ? readText(fn, 'op') : null;
              const val = isRecord(fn) ? readText(fn, 'value') : null;
              if (prop !== 'concept') {
                diagnostics.push({
                  severity: 'error',
                  code: 'unsupportedFilterProperty',
                  path: `${fPtr}/property`,
                  message: `Filter property '${String(prop)}' is unsupported; only hierarchy filters on 'concept' are supported.`,
                });
                continue;
              }
              if (!op) {
                diagnostics.push({
                  severity: 'error',
                  code: 'unsupportedFilterOperator',
                  path: `${fPtr}/op`,
                  message: 'Filter is missing an operator.',
                });
                continue;
              }
              if (op === '=' || op === 'in') {
                diagnostics.push({
                  severity: 'error',
                  code: 'unsupportedConceptIntersection',
                  path: `${fPtr}/op`,
                  message: `Filter 'concept ${op}' cannot be combined with other filters or valueSet references in one group.`,
                });
                continue;
              }
              const branchOp = fromFhirOperator(op);
              if (branchOp === null) {
                if (op !== 'is-not-a' || filtersNode.length > 1 || hasValueSets) {
                  diagnostics.push({
                    severity: 'error',
                    code: 'unsupportedFilterOperator',
                    path: `${fPtr}/op`,
                    message: `Filter operator '${op}' is unsupported.`,
                  });
                }
                continue;
              }
              if (!val) {
                diagnostics.push({
                  severity: 'error',
                  code: 'invalidCompose',
                  path: `${fPtr}/value`,
                  message: 'Hierarchy filter is missing a root code value.',
                });
                continue;
              }
              const idx = queries.length;
              queries.push({ system: baseSystem, version: queryVersion, code: val, codeMapping: queryMapping });
              parsedFilters.push({ op, branchOperator: branchOp, value: val, queryIndex: idx, pointer: fPtr });
            }
          }
        } else {
          systemQueryIndex = queries.length;
          queries.push({ system: baseSystem, version: queryVersion, code: null, codeMapping: queryMapping });
        }
      }

      out.push({
        pointer: groupPtr,
        isInclude,
        rawSystem: baseSystem,
        explicitVersion: effectiveExplicitVersion,
        pin,
        usedPinExtension: usePin,
        systemQueryIndex,
        concepts: parsedConcepts,
        filters: parsedFilters,
        normalizedIsNotA,
        isNotAValue,
        isNotAQueryIndex,
        valueSetRefs: resolvedRefs,
      });
    }
  }
}

function materializeGroup(
  g: ParsedGroup,
  answers: ReadonlyArray<FhirToCedarAnswer>,
  targetList: ValueConstraintCodedEntry[],
  excludeList: ValueConstraintCodedEntry[],
  strictUnheldPins: boolean,
  verifyUnheldLive: boolean,
  losses: PinPrecisionLoss[],
  codeMappingsById: Map<string, Record<string, unknown>>,
  diagnostics: FhirExchangeDiagnostic[],
  flags: { needsCodeMapping: boolean; lossy: boolean },
): void {
  const pinned = g.explicitVersion !== null || g.usedPinExtension;
  if (g.normalizedIsNotA) {
    const sysAns = answers[g.systemQueryIndex]!;
    const termAns = answers[g.isNotAQueryIndex]!;
    if (!checkAnswer(sysAns, g.pointer, pinned, strictUnheldPins, verifyUnheldLive, losses, codeMappingsById, diagnostics, flags)) return;
    if (
      !checkAnswer(
        termAns,
        `${g.pointer}/filter/0`,
        pinned,
        strictUnheldPins,
        verifyUnheldLive,
        losses,
        codeMappingsById,
        diagnostics,
        flags,
      )
    )
      return;
    targetList.push(toOntology(sysAns, g));
    excludeList.push(toBranch(termAns, g, BranchOperators.IS_A, g.isNotAValue));
    return;
  }

  if (g.concepts.length > 0) {
    for (const c of g.concepts) {
      const ans = answers[c.queryIndex]!;
      if (!checkAnswer(ans, c.pointer, pinned, strictUnheldPins, verifyUnheldLive, losses, codeMappingsById, diagnostics, flags)) continue;
      targetList.push(toClass(ans, g, c));
    }
    return;
  }

  const atoms: ValueConstraintAtomicCodedEntry[] = [];
  if (g.systemQueryIndex >= 0) {
    const ans = answers[g.systemQueryIndex]!;
    if (checkAnswer(ans, g.pointer, pinned, strictUnheldPins, verifyUnheldLive, losses, codeMappingsById, diagnostics, flags)) {
      atoms.push(toOntology(ans, g));
    }
  }
  for (const f of g.filters) {
    const ans = answers[f.queryIndex]!;
    if (checkAnswer(ans, f.pointer, pinned, strictUnheldPins, verifyUnheldLive, losses, codeMappingsById, diagnostics, flags)) {
      atoms.push(toBranch(ans, g, f.branchOperator, f.value));
    }
  }
  for (const ref of g.valueSetRefs) {
    atoms.push(ValueConstraintCodedReference.of(ref));
  }

  if (atoms.length === 1) {
    targetList.push(atoms[0]!);
  } else if (atoms.length >= 2) {
    targetList.push(new ValueConstraintCodedIntersection(atoms));
  }
}

function checkAnswer(
  ans: FhirToCedarAnswer,
  pointer: string,
  pinned: boolean,
  strictUnheldPins: boolean,
  verifyUnheldLive: boolean,
  losses: PinPrecisionLoss[],
  codeMappingsById: Map<string, Record<string, unknown>>,
  diagnostics: FhirExchangeDiagnostic[],
  flags: { needsCodeMapping: boolean; lossy: boolean },
): boolean {
  if (ans.status === 'resolved') {
    if (ans.versionAmbiguous === true) {
      flags.needsCodeMapping = true;
      losses.push({
        path: pointer,
        sourceSystem: ans.sourceSystem ?? null,
        sourceAcronym: ans.sourceAcronym ?? null,
        canonicalSystem: ans.canonicalSystem ?? null,
        versionId: ans.version?.id ?? null,
        declaredVersion: ans.requestedVersion ?? null,
        reason: 'ambiguousPublisherVersion',
        detail: `Publisher version '${String(ans.requestedVersion)}' matches multiple held snapshots; supply cedar-source-pin or codeMapping for an exact pin.`,
      });
    }
    if (ans.matchedBy && ans.matchedBy.startsWith('derived')) {
      flags.needsCodeMapping = true;
      losses.push({
        path: pointer,
        sourceSystem: ans.sourceSystem ?? null,
        sourceAcronym: ans.sourceAcronym ?? null,
        canonicalSystem: ans.canonicalSystem ?? null,
        versionId: ans.version?.id ?? null,
        declaredVersion: ans.version?.declaredVersion ?? null,
        reason: 'derivedCodeMapping',
        detail: `Code '${String(ans.code)}' was matched by derivation rather than captured notations; keep codeMapping for exact round-trip.`,
      });
    }
    if (ans.codeMapping) {
      recordCodeMapping(codeMappingsById, ans.codeMapping);
    }
    return true;
  }

  const reason = ans.reason ?? ans.status;
  const detail = ans.detail ?? `Resolution failed with status '${ans.status}'.`;
  const liveVerified =
    ans.status === 'resolvedUnheld' &&
    verifyUnheldLive &&
    !pinned &&
    ans.termVerified === true &&
    Boolean(ans.sourceSystem) &&
    Boolean(ans.sourceAcronym) &&
    (!ans.code || Boolean(ans.termIri));
  if (
    liveVerified ||
    ((ans.status === 'resolvedUnheld' || ans.status === 'unheld') &&
      !strictUnheldPins &&
      !pinned &&
      ans.sourceSystem &&
      ans.sourceAcronym &&
      (!ans.code || ans.termIri))
  ) {
    flags.lossy = true;
    diagnostics.push({ severity: 'warning', code: reason, path: pointer, message: detail });
    return true;
  }

  if (reason === 'versionNotHeld' || reason === 'editionNotHeld' || reason === 'sourceNotHeld') {
    losses.push({
      path: pointer,
      sourceSystem: ans.sourceSystem ?? null,
      sourceAcronym: ans.sourceAcronym ?? null,
      canonicalSystem: ans.canonicalSystem ?? null,
      versionId: null,
      declaredVersion: ans.requestedVersion ?? null,
      reason: 'unheldVersionPin',
      detail,
    });
  }
  diagnostics.push({ severity: 'error', code: reason, path: pointer, message: detail });
  return false;
}

function toOntology(ans: FhirToCedarAnswer, g: ParsedGroup): ControlledTermOntology {
  const acronym = ans.sourceAcronym!;
  const sourceIri = ans.sourceIri ? new Iri(ans.sourceIri) : null;
  const version = buildVersion(ans, g);
  return new ControlledTermOntology(acronym, acronym, null, null, sourceIri, ans.sourceSystem ?? null, version);
}

function toClass(ans: FhirToCedarAnswer, g: ParsedGroup, c: ParsedConcept): ControlledTermClass {
  const acronym = ans.sourceAcronym!;
  const label = firstNonBlank(c.display, ans.termLabel ?? null, c.code);
  const prefLabel = firstNonBlank(ans.termLabel ?? null, c.display, c.code);
  const sourceIri = ans.sourceIri ? new Iri(ans.sourceIri) : null;
  const version = buildVersion(ans, g);
  return new ControlledTermClass(
    label,
    acronym,
    BioportalTermType.ONTOLOGY_CLASS,
    prefLabel,
    new Iri(ans.termIri!),
    sourceIri,
    ans.sourceSystem ?? null,
    version,
  );
}

function toBranch(ans: FhirToCedarAnswer, g: ParsedGroup, op: BranchOperator, code: string | null): ControlledTermBranch {
  const acronym = ans.sourceAcronym!;
  const name = firstNonBlank(ans.termLabel ?? null, code, acronym);
  const sourceIri = ans.sourceIri ? new Iri(ans.sourceIri) : null;
  const version = buildVersion(ans, g);
  return new ControlledTermBranch(acronym, acronym, name, 0, new Iri(ans.termIri!), sourceIri, ans.sourceSystem ?? null, version, null, op);
}

function buildVersion(ans: FhirToCedarAnswer, g: ParsedGroup): ControlledTermVersion | null {
  const shouldPin = g.explicitVersion !== null || (g.usedPinExtension && g.pin !== null && g.pin.versionId !== null);
  if (!shouldPin || !ans.version) return null;
  const triple = ans.version;
  const effDate = triple.effectiveDate ?? (g.usedPinExtension && g.pin ? g.pin.effectiveDate : null);
  let declared: string | null;
  if (g.usedPinExtension && g.pin && g.pin.declaredVersion !== null) {
    declared = g.pin.declaredVersion;
  } else if (g.explicitVersion !== null && !HEX64.test(g.explicitVersion) && ans.versionMatchKind === 'declaredVersion') {
    declared = g.explicitVersion;
  } else {
    declared = triple.declaredVersion ?? null;
  }
  return new ControlledTermVersion(triple.id, effDate, declared);
}

function buildResult(
  artifact: ValueConstraint | null,
  fhirVersion: FhirVersion,
  losses: PinPrecisionLoss[],
  codeMappingsById: Map<string, Record<string, unknown>>,
  droppedMetadata: string[],
  diagnostics: FhirExchangeDiagnostic[],
  needsCodeMapping: boolean,
  lossy: boolean,
): FhirImportResult {
  let fidelity: FhirExchangeFidelity;
  let outArtifact = artifact;
  if (outArtifact === null || hasError(diagnostics)) {
    fidelity = 'unsupported';
    outArtifact = null;
  } else if (lossy) {
    fidelity = 'lossy';
  } else if (needsCodeMapping) {
    fidelity = 'exact-with-code-mapping';
  } else {
    fidelity = 'exact';
  }
  return {
    artifact: outArtifact,
    report: {
      fhirVersion,
      fidelity,
      pinPrecisionLosses: losses,
      codeMappings: [...codeMappingsById.values()],
      droppedMetadata,
      diagnostics,
    },
  };
}

function unsupportedResult(fhirVersion: FhirVersion, diagnostics: FhirExchangeDiagnostic[]): FhirImportResult {
  return {
    artifact: null,
    report: {
      fhirVersion,
      fidelity: 'unsupported',
      pinPrecisionLosses: [],
      codeMappings: [],
      droppedMetadata: [],
      diagnostics,
    },
  };
}

function parseConceptFilterCodes(op: string, value: string | null): string[] {
  if (!value || value.trim().length === 0) return [];
  if (op === '=') return [value.trim()];
  return value
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

function fromFhirOperator(fhirOp: string): BranchOperator | null {
  if (fhirOp === 'is-a') return BranchOperators.IS_A;
  if (fhirOp === 'descendent-of') return BranchOperators.DESCENDANT_OF;
  if (fhirOp === 'descendent-leaf') return BranchOperators.DESCENDANT_LEAF;
  return null;
}

function readPinExtension(group: Record<string, unknown>): PinExtension | null {
  const exts = group.extension;
  if (!Array.isArray(exts)) return null;
  for (const ext of exts) {
    if (isRecord(ext) && readText(ext, 'url') === CEDAR_SOURCE_PIN_EXTENSION_URL && Array.isArray(ext.extension)) {
      let sourceSystem: string | null = null;
      let sourceAcronym: string | null = null;
      let versionId: string | null = null;
      let effectiveDate: string | null = null;
      let declaredVersion: string | null = null;
      let codeMappingId: string | null = null;
      let codeMapping: unknown = null;
      for (const sub of ext.extension) {
        if (!isRecord(sub)) continue;
        const u = readText(sub, 'url');
        const val = firstSubValue(sub);
        if (u === 'sourceSystem') sourceSystem = val;
        else if (u === 'sourceAcronym') sourceAcronym = val;
        else if (u === 'versionId') versionId = val;
        else if (u === 'effectiveDate') effectiveDate = val;
        else if (u === 'declaredVersion') declaredVersion = val;
        else if (u === 'codeMappingId') codeMappingId = val;
        else if (u === 'codeMapping' && val !== null) {
          try {
            codeMapping = JSON.parse(val);
          } catch {
            codeMapping = null;
          }
        }
      }
      if (codeMapping === null && codeMappingId !== null) codeMapping = codeMappingId;
      return { sourceSystem, sourceAcronym, versionId, effectiveDate, declaredVersion, codeMapping };
    }
  }
  return null;
}

function readCedarReferenceExtension(group: Record<string, unknown>): ValueConstraintReference | null {
  const exts = group.extension;
  if (!Array.isArray(exts)) return null;
  for (const ext of exts) {
    if (isRecord(ext) && readText(ext, 'url') === CEDAR_REFERENCE_EXTENSION_URL && Array.isArray(ext.extension)) {
      let id: string | null = null;
      let version: string | null = null;
      for (const sub of ext.extension) {
        if (!isRecord(sub)) continue;
        const u = readText(sub, 'url');
        const val = firstSubValue(sub);
        if (u === 'id') id = val;
        else if (u === 'version') version = val;
      }
      if (id !== null && version !== null && isValidCedarVersion(version)) {
        try {
          return ValueConstraintReference.of(id, version);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function versionsCompatible(system: string | null, composeVersion: string, pinDeclared: string): boolean {
  if (composeVersion.toLowerCase() === pinDeclared.toLowerCase()) return true;
  if (system === 'http://loinc.org') {
    return normalizeLoincVersion(composeVersion).toLowerCase() === normalizeLoincVersion(pinDeclared).toLowerCase();
  }
  return false;
}

function firstSubValue(sub: Record<string, unknown>): string | null {
  for (const k of ['valueString', 'valueCode', 'valueUri', 'valueCanonical']) {
    const v = readText(sub, k);
    if (v !== null) return v;
  }
  return null;
}

function recordCodeMapping(map: Map<string, Record<string, unknown>>, cm: Record<string, unknown>): void {
  const id = typeof cm.id === 'string' ? cm.id : JSON.stringify(cm);
  if (!map.has(id)) map.set(id, { ...cm });
}

function deduplicateOperands(
  operands: ValueConstraintCodedEntry[],
  section: string,
  pointer: string,
  diagnostics: FhirExchangeDiagnostic[],
): ValueConstraintCodedEntry[] {
  if (operands.length <= 1) return operands;
  const seen = new Set<string>();
  const unique: ValueConstraintCodedEntry[] = [];
  let removed = 0;
  for (const op of operands) {
    const key = operandKey(op);
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(op);
    } else {
      removed += 1;
    }
  }
  if (removed > 0) {
    diagnostics.push({
      severity: 'info',
      code: 'duplicateOperandDeduplicated',
      path: pointer,
      message: `Removed ${removed} duplicate coded operand${removed === 1 ? '' : 's'} in compose.${section} to satisfy CEDAR uniqueItems.`,
    });
  }
  return unique;
}

function operandKey(operand: ValueConstraintCodedEntry): string {
  if (operand instanceof ControlledTermClass) {
    return `class|${operand.sourceSystem ?? ''}|${operand.source}|${operand.uri.getValue() ?? ''}|${operand.version?.id ?? ''}`;
  }
  if (operand instanceof ControlledTermBranch) {
    return `branch|${operand.sourceSystem ?? ''}|${operand.acronym}|${operand.uri.getValue() ?? ''}|${operand.maxDepth}|${operand.effectiveOperator}|${operand.version?.id ?? ''}`;
  }
  if (operand instanceof ControlledTermOntology) {
    return `ontology|${operand.sourceSystem ?? ''}|${operand.acronym}|${operand.iri?.getValue() ?? ''}|${operand.version?.id ?? ''}`;
  }
  if (operand instanceof ValueConstraintCodedReference) {
    return `reference|${operand.id}|${operand.version}`;
  }
  if (operand instanceof ValueConstraintCodedIntersection) {
    const parts = operand.of.map((a) => operandKey(a)).sort();
    return `intersection|[${parts.join(',')}]`;
  }
  return String(operand);
}

function hasError(diagnostics: ReadonlyArray<FhirExchangeDiagnostic>): boolean {
  return diagnostics.some((d) => d.severity === 'error');
}

function isValidCedarVersion(raw: string): boolean {
  if (!SEMVER_REGEX.test(raw) || raw === '0.0.0') return false;
  return raw.split('.').every((p) => p.length <= 10 && Number(p) <= 2147483647);
}

function isAbsoluteUri(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol.length > 1;
  } catch {
    return false;
  }
}

function stripInlineVersion(raw: string): string {
  const pipe = raw.indexOf('|');
  return (pipe >= 0 ? raw.slice(0, pipe) : raw).trim();
}

function extractInlineVersion(raw: string): string | null {
  const pipe = raw.indexOf('|');
  if (pipe < 0) return null;
  const tail = raw.slice(pipe + 1).trim();
  return tail.length === 0 ? null : tail;
}

function tailSegment(url: string): string | null {
  const cleaned = url.endsWith('/') ? url.slice(0, -1) : url;
  const slash = cleaned.lastIndexOf('/');
  const tail = slash >= 0 ? cleaned.slice(slash + 1) : cleaned;
  return tail.trim().length === 0 ? null : tail;
}

function readText(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  if (typeof v !== 'string') return null;
  const trimmed = v.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function firstNonBlank(...values: ReadonlyArray<string | null | undefined>): string {
  for (const v of values) {
    if (v && v.trim().length > 0) return v.trim();
  }
  return 'FHIR ValueSet';
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
