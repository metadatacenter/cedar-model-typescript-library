import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SchemaArtifactValidator } from '../src/schema';

const bytes = readFileSync(join(__dirname, 'resources/concordance/repeated-entries.json'));
type Artifact = { _valueConstraints: Record<string, unknown> };
const corpus = JSON.parse(bytes.toString()) as {
  artifacts: Record<string, Artifact>;
  cases: { id: string; artifact: string; rules: Record<string, unknown>; repeats: string[]; valid: boolean }[];
};

test('pins repeated entries to the normative Java cases', () => {
  const lock = JSON.parse(readFileSync(join(__dirname, 'resources/concordance/repeated-entries-lock.json'), 'utf8'));
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(lock.sha256);
  expect(corpus.cases).toHaveLength(lock.caseCount);
  expect(lock.javaCommit).toMatch(/^[a-f0-9]{40}$/);
});

test.each(corpus.cases)('$id', ({ artifact, rules, repeats, valid }) => {
  const source = structuredClone(corpus.artifacts[artifact]);
  Object.assign(source._valueConstraints, rules);
  const report = SchemaArtifactValidator.validate(source);
  const found = report.findings
    .filter((finding) => finding.message === 'This entry repeats an earlier one.')
    .map((finding) => finding.path);
  expect(found.sort()).toEqual(repeats.map((path) => '/_valueConstraints/' + path));
  expect(report.canSave).toBe(valid);
});
