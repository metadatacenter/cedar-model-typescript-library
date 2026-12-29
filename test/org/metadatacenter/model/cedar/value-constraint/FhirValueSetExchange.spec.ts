import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  BiboStatus,
  BioportalTermType,
  CedarReaders,
  CedarWriters,
  ControlledTermVersion,
  FetchFhirCodeSystemResolver,
  FhirValueSetExporter,
  FhirValueSetImporter,
  FhirVersions,
  FixtureFhirCodeSystemResolver,
  Iri,
  parseFhirVersionToken,
  PavVersion,
  ValueConstraint,
  ValueConstraintBuilder,
  ValueConstraintCodedIntersection,
  ValueConstraintCodedReference,
  ValueConstraintDatatype,
} from '../../../../../../src';
import { ControlledTermOntology } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/ontology/ControlledTermOntology';
import { ControlledTermClass } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/class/ControlledTermClass';
import { ControlledTermBranch } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/ControlledTermBranch';
import type { BranchOperator } from '../../../../../../src/org/metadatacenter/model/cedar/field/dynamic/controlled-term/value-constraint/branch/BranchOperator';
import type { FixtureResolverDocument } from '../../../../../../src';

// Use the same checked-in contract on a developer machine and in an isolated CI checkout.
const exchangeDir = path.resolve(__dirname, '../../../../../../cedar-test-artifacts/contracts/fhir/exchange');

function buildCedarFromFixture(n: Record<string, unknown>): ValueConstraint {
  const b = ValueConstraintBuilder.create()
    .withSchemaName(String(n.name))
    .withSchemaDescription(typeof n.description === 'string' ? n.description : '')
    .withVersion(PavVersion.NULL)
    .withStatus(BiboStatus.NULL);

  if (typeof n.identifier === 'string') b.withSchemaIdentifier(n.identifier);
  if (typeof n.version === 'string') b.withVersion(PavVersion.forValue(n.version));
  if (typeof n.status === 'string') {
    b.withStatus(n.status === 'published' ? BiboStatus.PUBLISHED : BiboStatus.DRAFT);
  }
  if (n.datatype === 'xsd:string') {
    b.withDatatype(ValueConstraintDatatype.STRING);
    if (typeof n.minLength === 'number') b.withMinLength(n.minLength);
    if (typeof n.maxLength === 'number') b.withMaxLength(n.maxLength);
    return b.build();
  }
  b.withDatatype(ValueConstraintDatatype.IRI);
  for (const raw of (n.values as Array<Record<string, unknown>>) ?? []) {
    let ver: ControlledTermVersion | null = null;
    if (raw.version && typeof raw.version === 'object') {
      const vn = raw.version as Record<string, unknown>;
      ver = new ControlledTermVersion(
        String(vn.id),
        typeof vn.effectiveDate === 'string' ? vn.effectiveDate : null,
        typeof vn.declaredVersion === 'string' ? vn.declaredVersion : null,
      );
    }
    const iri = typeof raw.iri === 'string' ? new Iri(raw.iri) : null;
    const ss = typeof raw.sourceSystem === 'string' ? raw.sourceSystem : null;
    if (raw.type === 'class') {
      b.addClass(
        new ControlledTermClass(
          String(raw.label),
          String(raw.source),
          BioportalTermType.ONTOLOGY_CLASS,
          String(raw.prefLabel),
          new Iri(String(raw.uri)),
          iri,
          ss,
          ver,
        ),
      );
    } else if (raw.type === 'branch') {
      b.addBranch(
        new ControlledTermBranch(
          String(raw.source),
          String(raw.acronym),
          String(raw.name),
          typeof raw.maxDepth === 'number' ? raw.maxDepth : 0,
          new Iri(String(raw.uri)),
          iri,
          ss,
          ver,
          null,
          typeof raw.operator === 'string' ? (raw.operator as BranchOperator) : null,
        ),
      );
    }
  }
  return b.build();
}

function firstVersionId(artifact: ValueConstraint): string {
  const first = artifact.rules.values[0];
  if (first instanceof ControlledTermClass || first instanceof ControlledTermOntology || first instanceof ControlledTermBranch) {
    return first.version!.id;
  }
  throw new Error('Expected versioned operand');
}

describe('FHIR R4/R5 ValueSet Exchange (TypeScript)', () => {
  test('all 18 shared contract cases match specification and model 1.7.0', async () => {
    expect(fs.existsSync(exchangeDir)).toBe(true);

    const fixtureDoc = JSON.parse(fs.readFileSync(path.join(exchangeDir, 'resolver-fixtures.json'), 'utf8')) as FixtureResolverDocument;
    const resolver = new FixtureFhirCodeSystemResolver(fixtureDoc);
    const importer = new FhirValueSetImporter(resolver, resolver);
    const exporter = new FhirValueSetExporter(resolver, resolver);

    const cases = JSON.parse(fs.readFileSync(path.join(exchangeDir, 'cases.json'), 'utf8')) as Array<Record<string, unknown>>;
    expect(cases.length).toBeGreaterThanOrEqual(18);

    const jsonWriter = CedarWriters.json().getStrict().getValueConstraintWriter();
    const jsonReader = CedarReaders.json().getStrict().getValueConstraintReader();
    const yamlWriter = CedarWriters.yaml().getStrict().getValueConstraintWriter();
    const yamlReader = CedarReaders.yaml().getStrict().getValueConstraintReader();

    for (const c of cases) {
      const id = String(c.id);
      const kind = String(c.kind);
      const exp = c.expect as Record<string, unknown>;

      if (kind === 'roundtrip' || kind === 'import-and-export') {
        const fv = parseFhirVersionToken(String(c.fhirVersion))!;
        const imp = await importer.importObject(c.fhir, { fhirVersion: fv });
        expect(imp.artifact).not.toBeNull();
        expect(imp.report.fidelity).toBe(exp.importFidelity);
        const artifact = imp.artifact!;

        const renderedJson = jsonWriter.getAsJsonString(artifact);
        const rereadJson = jsonReader.readFromString(renderedJson).valueConstraint;
        expect(rereadJson.rules.equals(artifact.rules)).toBe(true);
        const renderedYaml = yamlWriter.getAsYamlString(artifact, false);
        const rereadYaml = yamlReader.readFromString(renderedYaml).valueConstraint;
        expect(rereadYaml.rules.equals(artifact.rules)).toBe(true);

        if (typeof exp.identifier === 'string') expect(artifact.schema_identifier).toBe(exp.identifier);
        if (typeof exp.cedarVersion === 'string') expect(artifact.pav_version.getValue()).toBe(exp.cedarVersion);
        if (exp.cedarVersionOmitted === true) expect(artifact.pav_version.getValue()).toBeNull();
        if (typeof exp.status === 'string') {
          expect(artifact.bibo_status).toBe(exp.status === 'published' ? BiboStatus.PUBLISHED : BiboStatus.DRAFT);
        }
        if (typeof exp.valuesCount === 'number') expect(artifact.rules.values.length).toBe(exp.valuesCount);
        if (typeof exp.excludeCount === 'number') expect(artifact.rules.exclude.length).toBe(exp.excludeCount);
        if (typeof exp.includeInactive === 'boolean') expect(artifact.rules.includeInactive).toBe(exp.includeInactive);

        if (Array.isArray(exp.droppedMetadataContains)) {
          for (const m of exp.droppedMetadataContains as string[]) {
            expect(imp.report.droppedMetadata).toContain(m);
          }
        }
        if (Array.isArray(exp.diagnosticCodesContains)) {
          const codes = imp.report.diagnostics.map((d) => d.code);
          for (const dc of exp.diagnosticCodesContains as string[]) {
            expect(codes).toContain(dc);
          }
        }
        if (Array.isArray(exp.expectedAcronyms)) {
          const actual = artifact.rules.values.map((op) => {
            if (op instanceof ControlledTermClass) return op.source;
            if (op instanceof ControlledTermBranch || op instanceof ControlledTermOntology) return op.acronym;
            return '';
          });
          expect(actual).toEqual(exp.expectedAcronyms);
        }
        if (Array.isArray(exp.expectedBranchOperators)) {
          const actual = artifact.rules.values.map((op) => (op as ControlledTermBranch).effectiveOperator);
          expect(actual).toEqual(exp.expectedBranchOperators);
        }
        if (exp.hasIntersection === true) {
          expect(artifact.rules.values.some((v) => v instanceof ValueConstraintCodedIntersection)).toBe(true);
        }
        if (exp.hasReference === true) {
          const hasRef = [...artifact.rules.values, ...artifact.rules.exclude].some((v) =>
            v instanceof ValueConstraintCodedReference
              ? true
              : v instanceof ValueConstraintCodedIntersection && v.of.some((a) => a instanceof ValueConstraintCodedReference),
          );
          expect(hasRef).toBe(true);
        }

        const expExt = await exporter.export(artifact, { fhirVersion: fv, includePinExtensions: true, embedCodeMapping: true });
        expect(expExt.valueSet).not.toBeNull();
        if (typeof exp.exportWithExtensionsFidelity === 'string') {
          expect(expExt.report.fidelity).toBe(exp.exportWithExtensionsFidelity);
        }
        if (Array.isArray(exp.expectedFhirFilterOps)) {
          const compose = (expExt.valueSet!.compose as Record<string, unknown>).include as Array<Record<string, unknown>>;
          const ops = compose.flatMap((inc) => ((inc.filter as Array<Record<string, unknown>>) ?? []).map((f) => f.op));
          expect(ops).toEqual(exp.expectedFhirFilterOps);
        }
        if (typeof exp.exportPlainFidelity === 'string') {
          const expPlain = await exporter.export(artifact, { fhirVersion: fv, includePinExtensions: false, embedCodeMapping: false });
          expect(expPlain.report.fidelity).toBe(exp.exportPlainFidelity);
          if (exp.plainRoundTripExactVersionIds === true) {
            const reimp = await importer.importObject(expPlain.valueSet, { fhirVersion: fv });
            expect(reimp.artifact!.rules.equals(artifact.rules)).toBe(true);
          }
        }
        if (typeof exp.exportR4Fidelity === 'string') {
          const expR4 = await exporter.export(artifact, { fhirVersion: FhirVersions.R4 });
          expect(expR4.report.fidelity).toBe(exp.exportR4Fidelity);
          expect(expR4.report.diagnostics.some((d) => d.code === exp.exportR4ErrorCode)).toBe(true);
        }
      } else if (kind === 'cedar-roundtrip' || kind === 'cedar-export') {
        const fv = parseFhirVersionToken(String(c.fhirVersion))!;
        const artifact = buildCedarFromFixture(c.cedar as Record<string, unknown>);
        const expExt = await exporter.export(artifact, { fhirVersion: fv, includePinExtensions: true, embedCodeMapping: true });
        expect(expExt.report.fidelity).toBe(exp.exportWithExtensionsFidelity);

        if (Array.isArray(exp.errorCodesContains)) {
          const codes = expExt.report.diagnostics.map((d) => d.code);
          for (const ec of exp.errorCodesContains as string[]) expect(codes).toContain(ec);
          continue;
        }
        if (Array.isArray(exp.diagnosticCodesContains)) {
          const codes = expExt.report.diagnostics.map((d) => d.code);
          for (const dc of exp.diagnosticCodesContains as string[]) expect(codes).toContain(dc);
        }
        expect(expExt.valueSet).not.toBeNull();
        const inc0 = ((expExt.valueSet!.compose as Record<string, unknown>).include as Array<Record<string, unknown>>)[0]!;
        if (typeof exp.exportedFhirVersionString === 'string') expect(inc0.version).toBe(exp.exportedFhirVersionString);
        if (exp.exportedFhirVersionOmitted === true) expect(inc0.version).toBeUndefined();
        if (Array.isArray(exp.pinPrecisionLossReasons)) {
          const reasons = expExt.report.pinPrecisionLosses.map((l) => l.reason);
          for (const r of exp.pinPrecisionLossReasons as string[]) expect(reasons).toContain(r);
        }
        if (typeof exp.roundTripWithExtensionsExactVersionId === 'string') {
          const reimpExt = await importer.importObject(expExt.valueSet, { fhirVersion: fv });
          expect(reimpExt.artifact).not.toBeNull();
          expect(firstVersionId(reimpExt.artifact!)).toBe(exp.roundTripWithExtensionsExactVersionId);
        }
        if (typeof exp.exportPlainFidelity === 'string') {
          const expPlain = await exporter.export(artifact, { fhirVersion: fv, includePinExtensions: false, embedCodeMapping: false });
          expect(expPlain.report.fidelity).toBe(exp.exportPlainFidelity);
          if (Array.isArray(exp.plainPinPrecisionLossReasons)) {
            const reasons = expPlain.report.pinPrecisionLosses.map((l) => l.reason);
            for (const r of exp.plainPinPrecisionLossReasons as string[]) expect(reasons).toContain(r);
          }
          if (typeof exp.roundTripPlainDriftsToVersionId === 'string') {
            const reimpPlain = await importer.importObject(expPlain.valueSet, { fhirVersion: fv });
            expect(reimpPlain.artifact).not.toBeNull();
            expect(firstVersionId(reimpPlain.artifact!)).toBe(exp.roundTripPlainDriftsToVersionId);
          }
        }
      } else if (kind === 'identical-content-pair') {
        const impR4 = await importer.importObject(c.fhirR4, { fhirVersion: FhirVersions.R4 });
        const impR5 = await importer.importObject(c.fhirR5, { fhirVersion: FhirVersions.R5 });
        expect(firstVersionId(impR4.artifact!)).toBe(exp.sharedVersionId);
        expect(firstVersionId(impR5.artifact!)).toBe(exp.sharedVersionId);
        const expR4 = await exporter.export(impR4.artifact!, { fhirVersion: FhirVersions.R4 });
        const expR5 = await exporter.export(impR5.artifact!, { fhirVersion: FhirVersions.R5 });
        const incR4 = ((expR4.valueSet!.compose as Record<string, unknown>).include as Array<Record<string, unknown>>)[0]!;
        const incR5 = ((expR5.valueSet!.compose as Record<string, unknown>).include as Array<Record<string, unknown>>)[0]!;
        expect(incR4.version).toBe(exp.r4ExportedIncludeVersion);
        expect(incR5.version).toBe(exp.r5ExportedIncludeVersion);
      } else if (kind === 'import-refusal') {
        const fv = parseFhirVersionToken(String(c.fhirVersion))!;
        const imp = await importer.importObject(c.fhir, { fhirVersion: fv });
        expect(imp.artifact).toBeNull();
        expect(imp.report.fidelity).toBe(exp.importFidelity);
        const codes = imp.report.diagnostics.map((d) => d.code);
        for (const ec of exp.errorCodesContains as string[]) expect(codes).toContain(ec);
      } else {
        throw new Error(`Unknown kind ${kind} for ${id}`);
      }
    }
  });

  test('FetchFhirCodeSystemResolver and malformed input edge cases', async () => {
    const fixtureDoc = JSON.parse(fs.readFileSync(path.join(exchangeDir, 'resolver-fixtures.json'), 'utf8')) as FixtureResolverDocument;
    const fixture = new FixtureFhirCodeSystemResolver(fixtureDoc);

    let batchCalls = 0;
    const fetchResolver = new FetchFhirCodeSystemResolver('https://terminology.example.org', async (_url, init) => {
      batchCalls += 1;
      const req = JSON.parse(init?.body ?? '{}');
      if ((req.fhirToCedar?.length ?? 0) > 200 || (req.cedarToFhir?.length ?? 0) > 200) {
        return { ok: false, status: 400, text: async () => 'too many items' };
      }
      return { ok: true, status: 200, text: async () => JSON.stringify(fixture.resolveBatch(req)) };
    });
    const res = await fetchResolver.resolveBatch({
      fhirToCedar: [{ system: 'http://human-phenotype-ontology.org', version: '2025-05-06', code: 'HP:0001250' }],
    });
    expect(res.fhirToCedar?.[0]?.status).toBe('resolved');

    const large = Array.from({ length: 250 }, () => ({
      system: 'http://human-phenotype-ontology.org',
      version: '2025-05-06',
      code: 'HP:0001250',
    }));
    batchCalls = 0;
    const chunked = await fetchResolver.resolveBatch({ fhirToCedar: large });
    expect(batchCalls).toBe(2);
    expect(chunked.fhirToCedar?.length).toBe(250);
    expect(chunked.fhirToCedar?.[249]?.status).toBe('resolved');

    const failResolver = new FetchFhirCodeSystemResolver('https://terminology.example.org', async () => ({
      ok: false,
      status: 503,
      text: async () => 'unavailable',
    }));
    await expect(failResolver.resolveBatch({ fhirToCedar: [] })).rejects.toThrow(/HTTP 503/);

    const importer = new FhirValueSetImporter(fixture, fixture);
    expect((await importer.importJson('{bad json', { fhirVersion: FhirVersions.R4 })).report.fidelity).toBe('unsupported');
    expect((await importer.importJson('{"resourceType":"CodeSystem"}', { fhirVersion: FhirVersions.R4 })).report.fidelity).toBe(
      'unsupported',
    );
    expect(parseFhirVersionToken('fhir-r4')).toBe('4.0.1');
    expect(parseFhirVersionToken('fhir-r5')).toBe('5.0.0');
    expect(parseFhirVersionToken('invalid')).toBeNull();

    // Opt-in verifyUnheldLive accepts live-verified unpinned SNOMED CT (lossy) and rejects missing codes
    const liveImporter = new FhirValueSetImporter({
      resolveBatch: (req) => ({
        registryVersion: 'test',
        fhirToCedar: (req.fhirToCedar ?? []).map((q) =>
          req.verifyUnheldLive && q.system === 'http://snomed.info/sct' && !q.version && q.code === '73211009'
            ? {
                status: 'resolvedUnheld',
                canonicalSystem: 'http://snomed.info/sct',
                code: '73211009',
                sourceSystem: 'bioportal',
                sourceAcronym: 'SNOMEDCT',
                sourceIri: 'http://purl.bioontology.org/ontology/SNOMEDCT',
                sourceHeld: false,
                termIri: 'http://purl.bioontology.org/ontology/SNOMEDCT/73211009',
                termLabel: 'Diabetes mellitus',
                termVerified: true,
                matchedBy: 'liveBioPortal',
                reason: 'verifiedLiveBioPortal',
                detail: 'Verified live against BioPortal (SNOMEDCT).',
              }
            : {
                status: 'unmapped',
                canonicalSystem: q.system,
                code: q.code ?? null,
                sourceSystem: 'bioportal',
                sourceAcronym: 'SNOMEDCT',
                sourceHeld: false,
                termVerified: false,
                reason: 'codeNotFoundInLiveSource',
                detail: 'Not found live.',
              },
        ),
      }),
    });
    const liveOk = await liveImporter.importObject(
      {
        resourceType: 'ValueSet',
        url: 'https://example.org/vs/sct-live',
        title: 'Live SCT',
        status: 'active',
        compose: { include: [{ system: 'http://snomed.info/sct', concept: [{ code: '73211009' }] }] },
      },
      { fhirVersion: FhirVersions.R4, verifyUnheldLive: true },
    );
    expect(liveOk.artifact).not.toBeNull();
    expect(liveOk.report.fidelity).toBe('lossy');
    expect(liveOk.report.diagnostics.some((d) => d.code === 'verifiedLiveBioPortal')).toBe(true);
    expect((liveOk.artifact!.rules.values[0] as ControlledTermClass).label).toBe('Diabetes mellitus');

    const liveBad = await liveImporter.importObject(
      {
        resourceType: 'ValueSet',
        url: 'https://example.org/vs/sct-bad',
        title: 'Bad SCT',
        status: 'active',
        compose: { include: [{ system: 'http://snomed.info/sct', concept: [{ code: '9999999999' }] }] },
      },
      { fhirVersion: FhirVersions.R4, verifyUnheldLive: true },
    );
    expect(liveBad.artifact).toBeNull();
    expect(liveBad.report.diagnostics.some((d) => d.code === 'codeNotFoundInLiveSource')).toBe(true);
  });
});
