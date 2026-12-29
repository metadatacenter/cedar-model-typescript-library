import { BiboStatus } from '../../types/wrapped-types/BiboStatus';
import { ControlledTermOntology } from '../../field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../../field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../../field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import { BranchOperator, BranchOperators } from '../../field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import { ControlledTermVersion } from '../../field/dynamic/controlled-term/value-constraint/ControlledTermVersion';
import { ValueConstraint } from '../ValueConstraint';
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
  CedarToFhirAnswer,
  CedarToFhirQuery,
  FhirCodeSystemResolver,
  FhirExchangeDiagnostic,
  FhirExchangeFidelity,
  FhirExchangeReport,
  FhirToCedarAnswer,
  FhirToCedarQuery,
  FhirValueSetReferenceResolver,
  FhirVersion,
  fhirVersionSupportsDescendantLeaf,
  NONE_FHIR_VALUE_SET_REFERENCE_RESOLVER,
  normalizeLoincVersion,
  PinPrecisionLoss,
} from './FhirExchangeTypes';

export interface FhirExportOptions {
  readonly fhirVersion: FhirVersion;
  readonly includePinExtensions?: boolean;
  readonly embedCodeMapping?: boolean;
}

export interface FhirExportResult {
  readonly valueSet: Record<string, unknown> | null;
  readonly report: FhirExchangeReport;
}

interface PlannedAtom {
  readonly pointer: string;
  readonly operand: ValueConstraintAtomicCodedEntry;
  readonly queryIndex: number;
  readonly versionSpec: ControlledTermVersion | null;
  readonly sourceSystem: string | null;
  readonly sourceAcronym: string | null;
  readonly sourceIri: string | null;
}

interface PlannedItem {
  readonly pointer: string;
  readonly intersection: boolean;
  readonly atoms: ReadonlyArray<PlannedAtom>;
}

/**
 * Symmetric TypeScript exporter converting coded CEDAR model 1.7.0 `ValueConstraint` artifacts
 * to FHIR R4/R5 ValueSet JSON objects with explicit fidelity and pin-precision reporting.
 */
export class FhirValueSetExporter {
  private readonly codeSystemResolver: FhirCodeSystemResolver;
  private readonly referenceResolver: FhirValueSetReferenceResolver;

  public constructor(
    codeSystemResolver: FhirCodeSystemResolver,
    referenceResolver: FhirValueSetReferenceResolver = NONE_FHIR_VALUE_SET_REFERENCE_RESOLVER,
  ) {
    this.codeSystemResolver = codeSystemResolver;
    this.referenceResolver = referenceResolver;
  }

  public async export(artifact: ValueConstraint, options: FhirExportOptions): Promise<FhirExportResult> {
    const includePinExtensions = options.includePinExtensions ?? true;
    const embedCodeMapping = options.embedCodeMapping ?? true;
    const diagnostics: FhirExchangeDiagnostic[] = [];
    const losses: PinPrecisionLoss[] = [];
    const codeMappingsById = new Map<string, Record<string, unknown>>();

    if (!artifact.rules.datatype.isIri()) {
      diagnostics.push({
        severity: 'error',
        code: 'nonCodedValueConstraint',
        path: '/_valueConstraints/datatype',
        message: `FHIR ValueSet export applies only to coded (iri) value constraints, not '${artifact.rules.datatype.getValue()}'.`,
      });
      return {
        valueSet: null,
        report: {
          fhirVersion: options.fhirVersion,
          fidelity: 'unsupported',
          pinPrecisionLosses: [],
          codeMappings: [],
          droppedMetadata: [],
          diagnostics,
        },
      };
    }

    const c2fQueries: CedarToFhirQuery[] = [];
    const includeItems = planOperandList(artifact.rules.values, '/values', options.fhirVersion, c2fQueries, diagnostics);
    const excludeItems = planOperandList(artifact.rules.exclude, '/exclude', options.fhirVersion, c2fQueries, diagnostics);

    if (hasError(diagnostics)) {
      return {
        valueSet: null,
        report: {
          fhirVersion: options.fhirVersion,
          fidelity: 'unsupported',
          pinPrecisionLosses: losses,
          codeMappings: [],
          droppedMetadata: [],
          diagnostics,
        },
      };
    }

    const c2fResp = c2fQueries.length === 0 ? { cedarToFhir: [] } : await this.codeSystemResolver.resolveBatch({ cedarToFhir: c2fQueries });
    const c2fAnswers = c2fResp.cedarToFhir ?? [];
    if (c2fAnswers.length !== c2fQueries.length) {
      diagnostics.push({
        severity: 'error',
        code: 'resolverProtocolError',
        path: '/_valueConstraints',
        message: `Terminology resolver returned ${c2fAnswers.length} answers for ${c2fQueries.length} queries.`,
      });
      return {
        valueSet: null,
        report: {
          fhirVersion: options.fhirVersion,
          fidelity: 'unsupported',
          pinPrecisionLosses: losses,
          codeMappings: [],
          droppedMetadata: [],
          diagnostics,
        },
      };
    }

    const probeQueries = new Map<string, FhirToCedarQuery>();
    collectAmbiguityProbes(includeItems, c2fAnswers, probeQueries);
    collectAmbiguityProbes(excludeItems, c2fAnswers, probeQueries);

    const probeAnswers = new Map<string, FhirToCedarAnswer>();
    if (probeQueries.size > 0) {
      const keys = [...probeQueries.keys()];
      const probeResp = await this.codeSystemResolver.resolveBatch({ fhirToCedar: [...probeQueries.values()] });
      const list = probeResp.fhirToCedar ?? [];
      for (let i = 0; i < Math.min(keys.length, list.length); i++) {
        probeAnswers.set(keys[i]!, list[i]!);
      }
    }

    const flags = { needsCodeMapping: false, lossy: false };
    const vs: Record<string, unknown> = { resourceType: 'ValueSet' };

    const url = selectUrl(artifact);
    if (url) vs.url = url;
    const ver = artifact.pav_version.getValue();
    if (ver) vs.version = ver;
    const title = artifact.schema_name ?? 'FHIR ValueSet';
    const machineName = sanitizeMachineName(title);
    if (machineName) vs.name = machineName;
    vs.title = title;
    vs.status = artifact.bibo_status === BiboStatus.PUBLISHED ? 'active' : 'draft';
    if (artifact.schema_description && artifact.schema_description.trim().length > 0) {
      vs.description = artifact.schema_description;
    }
    const lang = artifact.language.getValue();
    if (lang) vs.language = lang;

    const compose: Record<string, unknown> = {};
    if (artifact.rules.includeInactive) {
      compose.inactive = true;
    }
    const includeArr: Record<string, unknown>[] = [];
    await this.materializeGroups(
      includeItems,
      c2fAnswers,
      probeAnswers,
      includePinExtensions,
      embedCodeMapping,
      includeArr,
      losses,
      codeMappingsById,
      diagnostics,
      flags,
    );
    compose.include = includeArr;

    if (excludeItems.length > 0) {
      const excludeArr: Record<string, unknown>[] = [];
      await this.materializeGroups(
        excludeItems,
        c2fAnswers,
        probeAnswers,
        includePinExtensions,
        embedCodeMapping,
        excludeArr,
        losses,
        codeMappingsById,
        diagnostics,
        flags,
      );
      compose.exclude = excludeArr;
    }
    vs.compose = compose;

    if (hasError(diagnostics) || includeArr.length === 0) {
      return {
        valueSet: null,
        report: {
          fhirVersion: options.fhirVersion,
          fidelity: 'unsupported',
          pinPrecisionLosses: losses,
          codeMappings: [...codeMappingsById.values()],
          droppedMetadata: [],
          diagnostics,
        },
      };
    }

    const fidelity: FhirExchangeFidelity = flags.lossy ? 'lossy' : flags.needsCodeMapping ? 'exact-with-code-mapping' : 'exact';
    return {
      valueSet: vs,
      report: {
        fhirVersion: options.fhirVersion,
        fidelity,
        pinPrecisionLosses: losses,
        codeMappings: [...codeMappingsById.values()],
        droppedMetadata: [],
        diagnostics,
      },
    };
  }

  private async materializeGroups(
    items: ReadonlyArray<PlannedItem>,
    answers: ReadonlyArray<CedarToFhirAnswer>,
    probeAnswers: Map<string, FhirToCedarAnswer>,
    includePinExtensions: boolean,
    embedCodeMapping: boolean,
    targetArray: Record<string, unknown>[],
    losses: PinPrecisionLoss[],
    codeMappingsById: Map<string, Record<string, unknown>>,
    diagnostics: FhirExchangeDiagnostic[],
    flags: { needsCodeMapping: boolean; lossy: boolean },
  ): Promise<void> {
    let i = 0;
    while (i < items.length) {
      const item = items[i]!;
      if (!item.intersection && item.atoms.length === 1 && item.atoms[0]!.operand instanceof ControlledTermClass) {
        const first = item.atoms[0]!;
        const firstAns = answers[first.queryIndex]!;
        if (!checkExportAnswer(firstAns, first.pointer, true, diagnostics)) {
          i++;
          continue;
        }
        const groupSystem = firstAns.canonicalSystem!;
        const groupVer = first.versionSpec ? selectExportedFhirVersion(groupSystem, firstAns.version ?? null, first.versionSpec) : null;
        const groupKey = classGroupKey(groupSystem, groupVer, first.versionSpec);

        const group: Record<string, unknown> = { system: groupSystem };
        if (groupVer !== null) group.version = groupVer;
        const concepts: Record<string, unknown>[] = [];
        let groupNeedsCm = false;
        let groupCm: Record<string, unknown> | null = null;

        let j = i;
        while (j < items.length) {
          const cand = items[j]!;
          if (cand.intersection || cand.atoms.length !== 1 || !(cand.atoms[0]!.operand instanceof ControlledTermClass)) {
            break;
          }
          const pa = cand.atoms[0]!;
          const cls = pa.operand as ControlledTermClass;
          const ans = answers[pa.queryIndex]!;
          if (ans.status !== 'resolved' || !ans.canonicalSystem || !ans.code) break;
          const ver = pa.versionSpec ? selectExportedFhirVersion(ans.canonicalSystem, ans.version ?? null, pa.versionSpec) : null;
          if (groupKey !== classGroupKey(ans.canonicalSystem, ver, pa.versionSpec)) break;
          const cn: Record<string, unknown> = { code: ans.code };
          const display = cls.label.trim().length > 0 ? cls.label : (ans.display ?? null);
          if (display && display.trim().length > 0) cn.display = display;
          concepts.push(cn);
          if (ans.codeFromNotation === false) {
            groupNeedsCm = true;
            if (ans.codeMapping) {
              groupCm = ans.codeMapping;
              recordCodeMapping(codeMappingsById, ans.codeMapping);
            }
          }
          j++;
        }
        group.concept = concepts;
        evaluatePinPrecision(
          first,
          firstAns,
          groupSystem,
          groupVer,
          groupNeedsCm,
          groupCm,
          probeAnswers,
          includePinExtensions,
          embedCodeMapping,
          group,
          losses,
          codeMappingsById,
          flags,
        );
        targetArray.push(group);
        i = j;
        continue;
      }

      const group: Record<string, unknown> = {};
      let systemAtom: PlannedAtom | null = null;
      let systemAns: CedarToFhirAnswer | null = null;
      let groupSystem: string | null = null;
      let groupVer: string | null = null;
      let groupNeedsCm = false;
      let groupCm: Record<string, unknown> | null = null;
      let filters: Record<string, unknown>[] | null = null;
      let valueSets: string[] | null = null;
      let singleRef: ValueConstraintReference | null = null;
      let groupFailed = false;

      for (const pa of item.atoms) {
        const op = pa.operand;
        if (op instanceof ValueConstraintCodedReference) {
          if (!valueSets) valueSets = [];
          const refObj = ValueConstraintReference.of(op.id, op.version);
          const canonical = (await this.referenceResolver.resolveCedarReference(refObj)) ?? op.id;
          valueSets.push(canonical);
          if (singleRef === null) singleRef = refObj;
        } else {
          const ans = answers[pa.queryIndex]!;
          const needsCode = op instanceof ControlledTermBranch;
          if (!checkExportAnswer(ans, pa.pointer, needsCode, diagnostics)) {
            groupFailed = true;
            break;
          }
          if (systemAtom === null) {
            systemAtom = pa;
            systemAns = ans;
            groupSystem = ans.canonicalSystem!;
            groupVer = pa.versionSpec ? selectExportedFhirVersion(groupSystem, ans.version ?? null, pa.versionSpec) : null;
          }
          if (ans.codeFromNotation === false) {
            groupNeedsCm = true;
            if (ans.codeMapping) {
              groupCm = ans.codeMapping;
              recordCodeMapping(codeMappingsById, ans.codeMapping);
            }
          }
          if (op instanceof ControlledTermBranch) {
            if (op.maxDepth > 0) {
              flags.lossy = true;
              diagnostics.push({
                severity: 'warning',
                code: 'droppedMaxDepth',
                path: `${pa.pointer}/maxDepth`,
                message: `Branch maxDepth=${op.maxDepth} has no portable FHIR filter equivalent and was omitted.`,
              });
            }
            if (!filters) filters = [];
            filters.push({
              property: 'concept',
              op: toFhirOperator(op.effectiveOperator),
              value: ans.code!,
            });
          }
        }
      }

      if (!groupFailed) {
        if (groupSystem !== null) {
          group.system = groupSystem;
          if (groupVer !== null) group.version = groupVer;
        }
        if (filters !== null) group.filter = filters;
        if (valueSets !== null) group.valueSet = valueSets;
        if (systemAtom !== null && systemAns !== null && groupSystem !== null) {
          evaluatePinPrecision(
            systemAtom,
            systemAns,
            groupSystem,
            groupVer,
            groupNeedsCm,
            groupCm,
            probeAnswers,
            includePinExtensions,
            embedCodeMapping,
            group,
            losses,
            codeMappingsById,
            flags,
          );
        }
        if (includePinExtensions && singleRef !== null && valueSets !== null && valueSets.length === 1) {
          addCedarReferenceExtension(group, singleRef);
        }
        targetArray.push(group);
      }
      i++;
    }
  }
}

function planOperandList(
  operands: ReadonlyArray<ValueConstraintCodedEntry>,
  basePointer: string,
  fhirVersion: FhirVersion,
  queries: CedarToFhirQuery[],
  diagnostics: FhirExchangeDiagnostic[],
): PlannedItem[] {
  const planned: PlannedItem[] = [];
  for (let i = 0; i < operands.length; i++) {
    const ptr = `${basePointer}/${i}`;
    const op = operands[i]!;
    if (op instanceof ValueConstraintCodedIntersection) {
      const atoms: PlannedAtom[] = [];
      let systemKey: string | null = null;
      for (let j = 0; j < op.of.length; j++) {
        const atomPtr = `${ptr}/of/${j}`;
        const atom = op.of[j]!;
        if (atom instanceof ControlledTermClass) {
          diagnostics.push({
            severity: 'error',
            code: 'unsupportedCrossSystemIntersection',
            path: atomPtr,
            message: 'FHIR compose groups cannot intersect an explicit concept list with another operand.',
          });
          continue;
        }
        const pa = planAtom(atom, atomPtr, fhirVersion, queries, diagnostics);
        if (pa !== null) {
          if (!(atom instanceof ValueConstraintCodedReference)) {
            const k = `${pa.sourceSystem ?? 'bioportal'}\u0000${pa.sourceAcronym ?? ''}\u0000${pa.versionSpec?.id ?? ''}`;
            if (systemKey !== null && systemKey !== k) {
              diagnostics.push({
                severity: 'error',
                code: 'unsupportedCrossSystemIntersection',
                path: atomPtr,
                message: 'FHIR compose groups can reference at most one CodeSystem and version per intersection.',
              });
              continue;
            }
            systemKey = k;
          }
          atoms.push(pa);
        }
      }
      planned.push({ pointer: ptr, intersection: true, atoms });
    } else {
      const pa = planAtom(op, ptr, fhirVersion, queries, diagnostics);
      if (pa !== null) planned.push({ pointer: ptr, intersection: false, atoms: [pa] });
    }
  }
  return planned;
}

function planAtom(
  atom: ValueConstraintAtomicCodedEntry,
  pointer: string,
  fhirVersion: FhirVersion,
  queries: CedarToFhirQuery[],
  diagnostics: FhirExchangeDiagnostic[],
): PlannedAtom | null {
  if (atom instanceof ControlledTermOntology) {
    const ss = atom.sourceSystem ?? 'bioportal';
    const iri = atom.iri?.getValue() ?? null;
    const idx = queries.length;
    queries.push({ sourceSystem: ss, sourceAcronym: atom.acronym, sourceIri: iri, versionId: atom.version?.id ?? null, termIri: null });
    return {
      pointer,
      operand: atom,
      queryIndex: idx,
      versionSpec: atom.version,
      sourceSystem: ss,
      sourceAcronym: atom.acronym,
      sourceIri: iri,
    };
  }
  if (atom instanceof ControlledTermClass) {
    const ss = atom.sourceSystem ?? 'bioportal';
    const iri = atom.iri?.getValue() ?? null;
    const idx = queries.length;
    queries.push({
      sourceSystem: ss,
      sourceAcronym: atom.source,
      sourceIri: iri,
      versionId: atom.version?.id ?? null,
      termIri: atom.uri.getValue(),
    });
    return {
      pointer,
      operand: atom,
      queryIndex: idx,
      versionSpec: atom.version,
      sourceSystem: ss,
      sourceAcronym: atom.source,
      sourceIri: iri,
    };
  }
  if (atom instanceof ControlledTermBranch) {
    if (atom.effectiveOperator === BranchOperators.DESCENDANT_LEAF && !fhirVersionSupportsDescendantLeaf(fhirVersion)) {
      diagnostics.push({
        severity: 'error',
        code: 'unsupportedOperatorInFhirR4',
        path: `${pointer}/operator`,
        message: "Branch operator 'descendant-leaf' has no FHIR R4 equivalent; export as FHIR R5 instead.",
      });
      return null;
    }
    const ss = atom.sourceSystem ?? 'bioportal';
    const iri = atom.iri?.getValue() ?? null;
    const idx = queries.length;
    queries.push({
      sourceSystem: ss,
      sourceAcronym: atom.acronym,
      sourceIri: iri,
      versionId: atom.version?.id ?? null,
      termIri: atom.uri.getValue(),
    });
    return {
      pointer,
      operand: atom,
      queryIndex: idx,
      versionSpec: atom.version,
      sourceSystem: ss,
      sourceAcronym: atom.acronym,
      sourceIri: iri,
    };
  }
  return { pointer, operand: atom, queryIndex: -1, versionSpec: null, sourceSystem: null, sourceAcronym: null, sourceIri: null };
}

function collectAmbiguityProbes(
  items: ReadonlyArray<PlannedItem>,
  answers: ReadonlyArray<CedarToFhirAnswer>,
  probeQueries: Map<string, FhirToCedarQuery>,
): void {
  for (const item of items) {
    for (const atom of item.atoms) {
      if (atom.queryIndex < 0 || !atom.versionSpec) continue;
      const ans = answers[atom.queryIndex]!;
      if (ans.status !== 'resolved' || !ans.canonicalSystem) continue;
      const exportedVer = selectExportedFhirVersion(ans.canonicalSystem, ans.version ?? null, atom.versionSpec);
      if (exportedVer !== null) {
        const key = probeKey(ans.canonicalSystem, exportedVer);
        if (!probeQueries.has(key)) {
          probeQueries.set(key, { system: ans.canonicalSystem, version: exportedVer, code: null });
        }
      }
    }
  }
}

function evaluatePinPrecision(
  atom: PlannedAtom,
  ans: CedarToFhirAnswer,
  canonicalSystem: string,
  exportedVer: string | null,
  derivedCodeMapping: boolean,
  cm: Record<string, unknown> | null,
  probeAnswers: Map<string, FhirToCedarAnswer>,
  includePinExtensions: boolean,
  embedCodeMapping: boolean,
  group: Record<string, unknown>,
  losses: PinPrecisionLoss[],
  codeMappingsById: Map<string, Record<string, unknown>>,
  flags: { needsCodeMapping: boolean; lossy: boolean },
): void {
  const pin = atom.versionSpec;
  let missingPublisherVer = false;
  let ambiguousPublisherVer = false;

  if (pin !== null) {
    if (exportedVer === null) {
      missingPublisherVer = true;
      flags.needsCodeMapping = true;
      losses.push({
        path: atom.pointer,
        sourceSystem: atom.sourceSystem,
        sourceAcronym: atom.sourceAcronym,
        canonicalSystem,
        versionId: pin.id,
        declaredVersion: pin.declaredVersion,
        reason: 'missingPublisherVersion',
        detail: `Pinned snapshot '${pin.id}' has no publisher version; plain FHIR omits compose.include.version.`,
      });
    } else {
      const probe = probeAnswers.get(probeKey(canonicalSystem, exportedVer));
      if (probe && (probe.versionAmbiguous === true || (probe.version && probe.version.id !== pin.id))) {
        ambiguousPublisherVer = true;
        flags.needsCodeMapping = true;
        losses.push({
          path: atom.pointer,
          sourceSystem: atom.sourceSystem,
          sourceAcronym: atom.sourceAcronym,
          canonicalSystem,
          versionId: pin.id,
          declaredVersion: exportedVer,
          reason: 'ambiguousPublisherVersion',
          detail: `Publisher version '${exportedVer}' matches multiple held snapshots; plain FHIR loses exact snapshot precision.`,
        });
      }
    }
  }

  if (derivedCodeMapping) {
    flags.needsCodeMapping = true;
    losses.push({
      path: atom.pointer,
      sourceSystem: atom.sourceSystem,
      sourceAcronym: atom.sourceAcronym,
      canonicalSystem,
      versionId: pin?.id ?? null,
      declaredVersion: exportedVer,
      reason: 'derivedCodeMapping',
      detail: 'Codes were derived rather than read from captured notations; accompany FHIR ValueSet with codeMapping for exact round-trip.',
    });
    if (cm) recordCodeMapping(codeMappingsById, cm);
  }

  let effectiveCm = cm;
  if (ans.codeMapping && (ambiguousPublisherVer || missingPublisherVer || derivedCodeMapping)) {
    effectiveCm = ans.codeMapping;
    recordCodeMapping(codeMappingsById, ans.codeMapping);
  }

  if (!includePinExtensions) {
    if (missingPublisherVer || ambiguousPublisherVer) {
      flags.lossy = true;
      losses.push({
        path: atom.pointer,
        sourceSystem: atom.sourceSystem,
        sourceAcronym: atom.sourceAcronym,
        canonicalSystem,
        versionId: pin?.id ?? null,
        declaredVersion: exportedVer,
        reason: 'pinDroppedWithoutExtension',
        detail: 'Strict plain FHIR export omitted cedar-source-pin; re-importing will lose the exact snapshot pin.',
      });
    }
    return;
  }

  if (pin !== null || derivedCodeMapping) {
    addCedarSourcePinExtension(
      group,
      atom,
      pin,
      (ambiguousPublisherVer || missingPublisherVer || derivedCodeMapping) && embedCodeMapping ? effectiveCm : null,
    );
  }
}

function addCedarSourcePinExtension(
  group: Record<string, unknown>,
  atom: PlannedAtom,
  pin: ControlledTermVersion | null,
  embeddedCodeMapping: Record<string, unknown> | null,
): void {
  const exts = (Array.isArray(group.extension) ? group.extension : (group.extension = [])) as Record<string, unknown>[];
  const subs: Record<string, unknown>[] = [];
  if (atom.sourceSystem) subs.push({ url: 'sourceSystem', valueCode: atom.sourceSystem });
  if (atom.sourceAcronym) subs.push({ url: 'sourceAcronym', valueCode: atom.sourceAcronym });
  if (atom.sourceIri) subs.push({ url: 'sourceIri', valueUri: atom.sourceIri });
  if (pin) {
    subs.push({ url: 'versionId', valueString: pin.id });
    if (pin.effectiveDate) subs.push({ url: 'effectiveDate', valueString: pin.effectiveDate });
    if (pin.declaredVersion) subs.push({ url: 'declaredVersion', valueString: pin.declaredVersion });
  }
  if (embeddedCodeMapping) {
    if (typeof embeddedCodeMapping.id === 'string') {
      subs.push({ url: 'codeMappingId', valueString: embeddedCodeMapping.id });
    }
    subs.push({ url: 'codeMapping', valueString: JSON.stringify(embeddedCodeMapping) });
  }
  exts.push({ url: CEDAR_SOURCE_PIN_EXTENSION_URL, extension: subs });
}

function addCedarReferenceExtension(group: Record<string, unknown>, ref: ValueConstraintReference): void {
  const exts = (Array.isArray(group.extension) ? group.extension : (group.extension = [])) as Record<string, unknown>[];
  exts.push({
    url: CEDAR_REFERENCE_EXTENSION_URL,
    extension: [
      { url: 'id', valueUri: ref.id.getValue()! },
      { url: 'version', valueString: ref.version.getValue()! },
    ],
  });
}

function checkExportAnswer(ans: CedarToFhirAnswer, pointer: string, requiresCode: boolean, diagnostics: FhirExchangeDiagnostic[]): boolean {
  if (ans.status !== 'resolved' || !ans.canonicalSystem) {
    diagnostics.push({
      severity: 'error',
      code: ans.reason ?? ans.status,
      path: pointer,
      message: ans.detail ?? `Could not map CEDAR source to FHIR: ${ans.status}`,
    });
    return false;
  }
  if (requiresCode && (!ans.code || ans.code.trim().length === 0)) {
    diagnostics.push({
      severity: 'error',
      code: 'termCodeUnmapped',
      path: pointer,
      message: `Could not derive a FHIR code for term in ${ans.canonicalSystem}.`,
    });
    return false;
  }
  return true;
}

function selectExportedFhirVersion(canonicalSystem: string, resolverFhirVersion: string | null, pin: ControlledTermVersion): string | null {
  const decl = pin.declaredVersion;
  if (decl && decl.trim().length > 0) {
    if (canonicalSystem === 'http://loinc.org') return normalizeLoincVersion(decl);
    if (
      resolverFhirVersion &&
      resolverFhirVersion.trim().length > 0 &&
      decl.includes(resolverFhirVersion) &&
      decl !== resolverFhirVersion
    ) {
      return resolverFhirVersion;
    }
    return decl;
  }
  return resolverFhirVersion && resolverFhirVersion.trim().length > 0 ? resolverFhirVersion : null;
}

function toFhirOperator(op: BranchOperator): string {
  if (op === BranchOperators.DESCENDANT_OF) return 'descendent-of';
  if (op === BranchOperators.DESCENDANT_LEAF) return 'descendent-leaf';
  return 'is-a';
}

function selectUrl(artifact: ValueConstraint): string | null {
  if (artifact.schema_identifier) {
    const id = artifact.schema_identifier.trim();
    try {
      const u = new URL(id);
      if (u.protocol.length > 1) return id;
    } catch {
      // Fall through to @id
    }
  }
  return artifact.at_id.getValue();
}

function sanitizeMachineName(title: string): string | null {
  let out = '';
  let capNext = true;
  for (let i = 0; i < title.length && out.length < 255; i++) {
    const c = title[i]!;
    if ((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c === '_') {
      if (out.length === 0 && !((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'))) out += 'V';
      out += capNext && c >= 'a' && c <= 'z' ? c.toUpperCase() : c;
      capNext = false;
    } else {
      capNext = true;
    }
  }
  return out.length === 0 ? null : out;
}

function classGroupKey(system: string, version: string | null, pin: ControlledTermVersion | null): string {
  return `${system}\u0000${version ?? ''}\u0000${pin?.id ?? ''}`;
}

function probeKey(system: string, version: string): string {
  return `${system}\u0000${version}`;
}

function recordCodeMapping(map: Map<string, Record<string, unknown>>, cm: Record<string, unknown>): void {
  const id = typeof cm.id === 'string' ? cm.id : JSON.stringify(cm);
  if (!map.has(id)) map.set(id, { ...cm });
}

function hasError(diagnostics: ReadonlyArray<FhirExchangeDiagnostic>): boolean {
  return diagnostics.some((d) => d.severity === 'error');
}
