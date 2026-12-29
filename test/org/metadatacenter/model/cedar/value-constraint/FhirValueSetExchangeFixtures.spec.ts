import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { loadFhirExchange } from './fhir-exchange-fixtures';

const corpus = 'cedar-test-artifacts/contracts/fhir/exchange';
const source = resolve(__dirname, '../../../../../..', corpus);

describe('FHIR exchange fixture checks', () => {
  let workspace: string;
  let root: string;
  let local: string;
  let shared: string;

  beforeEach(() => {
    workspace = mkdtempSync(join(tmpdir(), 'fhir-exchange-'));
    root = join(workspace, 'cedar-model-typescript-library');
    local = join(root, corpus);
    shared = join(workspace, corpus);
    cpSync(source, local, { recursive: true });
  });

  afterEach(() => rmSync(workspace, { recursive: true, force: true }));

  test('a standalone checkout runs the reviewed cases without a sibling', () => {
    expect(loadFhirExchange(root).cases.length).toBeGreaterThanOrEqual(20);
  });

  test.each(['manifest.json', 'cases.json', 'resolver-fixtures.json'])('requires %s in both checkouts', name => {
    cpSync(source, shared, { recursive: true });
    unlinkSync(join(shared, name));
    expect(() => loadFhirExchange(root)).toThrow(name);
    rmSync(join(workspace, 'cedar-test-artifacts'), { recursive: true });
    unlinkSync(join(local, name));
    expect(() => loadFhirExchange(root)).toThrow(name);
  });

  test.each(['cases.json', 'resolver-fixtures.json'])('detects a byte change in %s without a sibling', name => {
    appendFileSync(join(local, name), '\n');
    expect(() => loadFhirExchange(root)).toThrow(`${name}: SHA-256`);
  });

  test('detects drift even when the vendored data and its hashes agree', () => {
    cpSync(source, shared, { recursive: true });
    const name = 'resolver-fixtures.json';
    const manifest = JSON.parse(readFileSync(join(local, 'manifest.json'), 'utf8'));
    appendFileSync(join(local, name), '\n');
    manifest.sha256[name] = createHash('sha256').update(readFileSync(join(local, name))).digest('hex');
    writeFileSync(join(local, 'manifest.json'), JSON.stringify(manifest));
    expect(() => loadFhirExchange(root)).toThrow(/manifest.json differs/);
  });

  test('identifies a different shared fixture when the manifests still agree', () => {
    cpSync(source, shared, { recursive: true });
    appendFileSync(join(shared, 'cases.json'), '\n');
    expect(() => loadFhirExchange(root)).toThrow(/cases.json differs/);
  });

  test('rejects an incomplete or duplicate manifest', () => {
    const file = join(local, 'manifest.json');
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify({ ...manifest, caseIds: manifest.caseIds.slice(0, 18) }));
    expect(() => loadFhirExchange(root)).toThrow('at least 20');
    manifest.caseIds.push(manifest.caseIds[0]);
    writeFileSync(file, JSON.stringify(manifest));
    expect(() => loadFhirExchange(root)).toThrow('duplicate case ID');
  });

  test('rejects a missing case, duplicate, blank or replacement even with the same number of rows', () => {
    const file = join(local, 'cases.json');
    const cases = JSON.parse(readFileSync(file, 'utf8'));
    const missing = cases[0].id;
    writeFileSync(file, JSON.stringify(cases.slice(1)));
    expect(() => loadFhirExchange(root)).toThrow(`missing IDs [${missing}]`);
    for (const [id, reason] of [[cases[1].id, 'duplicate case ID'], [' ', 'blank case ID'],
      ['impostor', `missing IDs [${missing}], unexpected IDs [impostor]`]]) {
      cases[0].id = id;
      writeFileSync(file, JSON.stringify(cases));
      expect(() => loadFhirExchange(root)).toThrow(reason);
    }
  });
});
