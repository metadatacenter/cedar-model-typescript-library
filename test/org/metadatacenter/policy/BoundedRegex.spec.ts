import * as fs from 'node:fs';
import * as path from 'node:path';
import { BoundedRegex } from '../../../../src/org/metadatacenter/policy/BoundedRegex';

const recorded = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../../itest/resources/concordance/regex-policy.json'), 'utf8')) as {
  cases: { id: string; pattern: string; value: string; expected: string }[];
};

/** The answer the engine itself gives, for a pattern known to be cheap. */
function engine(pattern: string, value: string | null): string {
  try {
    const expression = new RegExp(`^(?:${pattern})$`);
    return value === null ? 'valid' : expression.test(value) ? 'match' : 'mismatch';
  } catch {
    return 'invalid';
  }
}

describe('a pattern answered while a document is read', () => {
  it.each(recorded.cases.map((entry) => [entry.id, entry] as const))('gives the answer Java recorded, or none: %s', (_id, entry) => {
    expect([entry.expected, null]).toContain(BoundedRegex.verdict(entry.pattern, entry.value));
  });

  it.each([
    ['[0-9]+', 'ab', 'mismatch'],
    ['[0-9]+', '12', 'match'],
    ['^[A-Z][^A-Z]*$', 'Default Value', 'mismatch'],
    ['\\d{3}-\\d{2,4}', '123-4', 'mismatch'],
    ['yes|no', 'maybe', 'mismatch'],
    ['a)|(?:b', 'b', 'match'],
    ['(?=.*x).*', 'aby', 'mismatch'],
    ['(?<year>\\d{4})', '2020', 'match'],
    ['a{,2}', 'a{,2}', 'match'],
    ['([', null, 'invalid'],
    ['*a', null, 'invalid'],
    ['a{2}{3}', null, 'invalid'],
    ['a{3,1}', null, 'invalid'],
    ['[b-a]', null, 'invalid'],
    ['\\', null, 'invalid'],
    ['[0-9]+', null, 'valid'],
  ])('answers %s against %s', (pattern, value, expected) => {
    expect(BoundedRegex.verdict(pattern, value)).toBe(expected);
    expect(engine(pattern, value)).toBe(expected);
  });

  it.each([
    ['nested repetition', '(a+)+b'],
    ['a repeated choice', '(a|a)*b'],
    ['an optional run', 'a?'.repeat(40) + 'a'.repeat(40)],
    ['many open repetitions', '.*.*.*.*.*x'],
    ['a counted repetition of a counted repetition', '((a{1000}){1000}){1000}'],
    ['repetition inside an assertion', '(?=(a+)+$)a*b'],
    ['a back reference', '(a*)\\1b'],
    ['a pattern of unusual length', 'a'.repeat(1001)],
  ])('gives no answer for %s, without running it', (_what, pattern) => {
    const started = performance.now();
    expect(BoundedRegex.verdict(pattern, 'a'.repeat(5000))).toBeNull();
    expect(performance.now() - started).toBeLessThan(50);
  });

  it('agrees with the engine on generated patterns, and answers each of them quickly', () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) % limit;
    };
    const parts =
      'a b - 1 . \\d \\w \\. \\ [ ] [a-c] [^b] [b-a] ( ) (?: (?= (?! (?<= (?<! (?<n> | * + ? {2} {1,3} {3,1} {,2} { } {2,} ^ $ \\1 \\p{L} [\\]] [^] []'.split(
        ' ',
      );
    const values = [null, '', 'a', 'ab', 'aab-1', 'ab.ab.ab1', 'a'.repeat(60), 'ab'.repeat(200) + 'c'];
    const answers = new Map<string | null, number>();
    let slowest = 0;
    for (let i = 0; i < 60000; i++) {
      const pattern = Array.from({ length: 1 + random(9) }, () => parts[random(parts.length)]).join('');
      const value = values[random(values.length)];
      const started = performance.now();
      const answer = BoundedRegex.verdict(pattern, value);
      slowest = Math.max(slowest, performance.now() - started);
      answers.set(answer, (answers.get(answer) ?? 0) + 1);
      if (answer !== null && answer !== engine(pattern, value))
        throw new Error(`${JSON.stringify([pattern, value])}: ${answer}, but the engine says ${engine(pattern, value)}`);
    }
    for (const answer of ['valid', 'match', 'mismatch', 'invalid', null]) expect(answers.get(answer)).toBeGreaterThan(100);
    expect(slowest).toBeLessThan(250);
  });
});
