import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { SchemaArtifactValidator } from '../src/schema';

type Node = { [key: string]: Node };
type Case = {
  id: string;
  artifact: string;
  at: string;
  inputType: string;
  multipleChoice?: boolean;
  literals: unknown[];
  defaultValue?: string;
  paths: string[];
  valid: boolean;
};
const bytes = readFileSync(join(__dirname, 'resources/concordance/choice-options.json'));
const corpus = JSON.parse(bytes.toString()) as { artifacts: Record<string, Node>; cases: Case[] };
const messages = [
  'Option labels must be unique.',
  'A single-choice field can select only one option.',
  'The default of a single-choice field must be its selected option.',
];

test('pins choice options to the normative Java cases', () => {
  const lock = JSON.parse(readFileSync(join(__dirname, 'resources/concordance/choice-options-lock.json'), 'utf8'));
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(lock.sha256);
  expect(corpus.cases).toHaveLength(lock.caseCount);
  expect(lock.javaCommit).toMatch(/^[a-f0-9]{40}$/);
});

test.each(corpus.cases)('$id', ({ artifact, at, inputType, multipleChoice, literals, defaultValue, paths, valid }) => {
  const source = structuredClone(corpus.artifacts[artifact]);
  const field = at
    .split('/')
    .slice(1)
    .reduce((node, key) => node[key], source);
  Object.assign(field._ui, { inputType });
  delete field._valueConstraints.multipleChoice;
  delete field._valueConstraints.defaultValue;
  Object.assign(
    field._valueConstraints,
    { literals },
    multipleChoice === undefined ? {} : { multipleChoice },
    defaultValue === undefined ? {} : { defaultValue },
  );
  const report = SchemaArtifactValidator.validate(source);
  const found = report.findings.filter((finding) => messages.includes(finding.message)).map((finding) => finding.path);
  expect(found.sort()).toEqual(paths);
  expect(report.canSave).toBe(valid);
});
