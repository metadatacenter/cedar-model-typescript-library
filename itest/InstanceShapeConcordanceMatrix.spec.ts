import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { JsonNode, ValidationPolicy } from '../src';
import { editorCanSave, editorInstance, editorReport, Operation, patched } from './EditorSave';

// Whether the server would store an instance, for instance shapes the shared corpus holds no example
// of: an `@context` that is not an object, an `@id` or a `schema:isBasedOn` of the wrong type, a field
// value of the wrong shape. Each case is one stored instance of one template, changed by JSON Patch
// operations, with the verdict cedar-model-validation-library gave it, recorded by the Java library's
// InstanceShapeConcordanceMatrixTest. The server applies that verdict to a write and the embeddable
// editor's Save follows this library's, so the two must agree on every case.
const directory = join(__dirname, 'resources/concordance');
const bytes = readFileSync(join(directory, 'java-instance-shape-matrix.json'));
const matrix = JSON.parse(bytes.toString()) as {
  template: JsonNode;
  instance: JsonNode;
  cases: { id: string; patch: Operation[]; javaValid: boolean; javaErrors: string[]; javaLocations: string[] }[];
};
const lock = JSON.parse(readFileSync(join(directory, 'java-instance-shape-matrix-lock.json'), 'utf8'));

it('pins Java fixture provenance', () => {
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(lock.sha256);
  expect(lock.javaCommit).toMatch(/^[a-f0-9]{40}$/);
  expect(matrix.cases).toHaveLength(lock.caseCount);
  expect(new Set(matrix.cases.map((c) => c.id)).size).toBe(matrix.cases.length);
});

// Each instance is a stored document, with the identity and provenance the server writes, so it is
// judged as a verbatim write would store it.
test.each(matrix.cases)('$id: Save follows the Java verdict', ({ patch, javaValid }) => {
  expect(editorCanSave(patched(matrix.instance, patch), matrix.template, { verbatim: true })).toBe(javaValid);
});

// Where both refuse an instance, they must refuse it for the same thing: some blocking finding of this
// library's must lie at, above or below a place Java's validator reports. An instance the editor cannot
// open is refused by its reader, not here.
const overlaps = (path: string, location: string): boolean =>
  path === location || (path !== '' && location !== '' && (path.startsWith(location + '/') || location.startsWith(path + '/')));
test.each(matrix.cases.filter((c) => !c.javaValid))('$id: refuses where Java refuses', ({ patch, javaLocations }) => {
  const document = patched(matrix.instance, patch);
  const report = editorReport(document, matrix.template, { verbatim: true });
  if (report === null) return expect(editorInstance(document)).toBeNull();
  const blocking = report.findings.filter((finding) => ValidationPolicy.blocksSave(finding, 'instance')).map((finding) => finding.path);
  expect(blocking.filter((path) => javaLocations.some((location) => overlaps(path, location)))).not.toEqual([]);
});
