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

test('the policy an editor uses gives the same answers', async () => {
  const policy = new RegexPolicy();
  const verdicts = await Promise.all(corpus.cases.map(({ pattern, value }) => policy.evaluate(pattern, value)));
  expect(verdicts).toEqual(corpus.cases.map((entry) => entry.expected));
});

// Java's builders refuse a field for every verdict but a match, so the ones here do too, whether or not a
// report scope holds the pattern's answer.
test('a field is built only with a pattern that answers, and a default that matches it', async () => {
  const built = (pattern: string, value: string | null) => {
    try {
      CedarBuilders.textFieldBuilder().withSchemaName('Field').withRegex(pattern).withDefaultValue(value).build();
      return true;
    } catch {
      return false;
    }
  };
  // An empty default states none, so no pattern is applied to it.
  const stated = corpus.cases.filter(({ value }) => value !== '');
  const wanted = stated.map(({ pattern, expected }) => pattern === '' || expected === 'valid' || expected === 'match');
  const judge = () => stated.map(({ pattern, value }) => built(pattern, value));
  expect(judge()).toEqual(wanted);
  expect(await RegexChecks.validate(judge)).toEqual(wanted);
  // Two passes over every case, the costly patterns included: 4.4 s with coverage on a fast machine.
}, 60_000);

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
