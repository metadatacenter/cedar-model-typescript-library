import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { RegexChecks, RegexPolicy } from '../src/policy';
import { CedarBuilders } from '../src';
import { PatternMatcher } from '../src/org/metadatacenter/policy/PatternMatcher';

const bytes = readFileSync(join(__dirname, 'resources/concordance/regex-policy.json'));
const corpus = JSON.parse(bytes.toString()) as {
  cases: { id: string; pattern: string; value: string | null; expected: string; steps: number }[];
};

test('pins the normative regex corpus to Java', () => {
  const lock = JSON.parse(readFileSync(join(__dirname, 'resources/concordance/regex-policy-lock.json'), 'utf8'));
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(lock.sha256);
  expect(corpus.cases).toHaveLength(lock.caseCount);
});

// The steps are Java's. An equal count means the work runs out at the same point in both libraries.
test.each(corpus.cases)('$id', ({ pattern, value, expected, steps }) => {
  expect(PatternMatcher.run(pattern, value)).toEqual({ verdict: expected, steps });
});

test.each(corpus.cases)('the policy an editor uses answers $id the same', async ({ pattern, value, expected }) => {
  expect(await new RegexPolicy().evaluate(pattern, value)).toBe(expected);
});

// Java's builders refuse a field for every verdict but a match, so the ones here do too, whether or not a
// report scope holds the pattern's answer. An empty default states none, so no pattern is applied to it.
test.each(corpus.cases.filter(({ value }) => value !== ''))('builds a field only where $id allows one', async (entry) => {
  const build = () => {
    CedarBuilders.textFieldBuilder().withSchemaName('Field').withRegex(entry.pattern).withDefaultValue(entry.value).build();
  };
  if (entry.pattern === '' || entry.expected === 'valid' || entry.expected === 'match') {
    expect(build).not.toThrow();
    await RegexChecks.validate(build);
  } else {
    expect(build).toThrow(/pattern/);
    await expect(RegexChecks.validate(build)).rejects.toThrow(/pattern/);
  }
});

test('report scopes retain current answers and cancel obsolete values', async () => {
  let changes = 0;
  const checks = new RegexChecks(() => changes++);
  expect(checks.run(() => RegexChecks.inspect('(a+)+', 'a'.repeat(40) + '!'))).toBe('pending');
  expect(checks.run(() => RegexChecks.inspect('a+', 'aaa'))).toBe('pending');
  await checks.settled();
  expect(checks.run(() => RegexChecks.inspect('a+', 'aaa'))).toBe('match');
  expect(changes).toBe(1);
  expect(checks.pending).toBe(false);
  checks.run(() => {});
  expect(RegexChecks.inspect('a', 'a')).toBe('pending');
  checks.dispose();
});

test('async report boundaries wait for checks discovered after compilation', async () => {
  const result = await RegexChecks.validate(() => {
    const syntax = RegexChecks.inspect('a+');
    return syntax === 'valid' ? RegexChecks.inspect('a+', 'aaa') : syntax;
  });
  expect(result).toBe('match');
});
