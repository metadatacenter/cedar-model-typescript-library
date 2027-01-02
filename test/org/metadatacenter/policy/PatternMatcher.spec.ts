import { CedarBuilders } from '../../../../src';
import { PatternMatcher } from '../../../../src/org/metadatacenter/policy/PatternMatcher';

/** A pattern holding an escape of Unicode mode, which the matcher refuses and an engine without that mode reads. */
const UNICODE_ESCAPE = /^(?:[^\\]|\\[^])*?\\[pPu]\{/;

/** The answer the engine itself gives, for a pattern known to be cheap. */
function engine(pattern: string, value: string | null): string {
  if (UNICODE_ESCAPE.test(pattern)) return 'invalid';
  try {
    const expression = new RegExp(`^(?:${pattern})$`);
    return value === null ? 'valid' : expression.test(value) ? 'match' : 'mismatch';
  } catch {
    return 'invalid';
  }
}

describe('the answer to a pattern', () => {
  it.each([
    ['[0-9]+', 'ab', 'mismatch'],
    ['^[A-Z][^A-Z]*$', 'Default Value', 'mismatch'],
    ['\\d{3}-\\d{2,4}', '123-4', 'mismatch'],
    ['yes|no', 'maybe', 'mismatch'],
    ['a)|(?:b', 'b', 'match'],
    ['(?=.*x).*', 'aby', 'mismatch'],
    ['(?<year>\\d{4})', '2020', 'match'],
    ['([', null, 'invalid'],
    ['a{2}{3}', null, 'invalid'],
    ['a{3,1}', null, 'invalid'],
    ['[b-a]', null, 'invalid'],
    ['\\', null, 'invalid'],
    ['[0-9]+', null, 'valid'],
  ])('is the one the engine gives: %s against %s', (pattern, value, expected) => {
    expect(PatternMatcher.verdict(pattern, value)).toBe(expected);
    expect(engine(pattern, value)).toBe(expected);
  });

  it('is the one the engine gives for generated patterns', () => {
    let seed = 7;
    const random = (limit: number) => {
      seed = (seed + 0x6d2b79f5) | 0;
      let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) % limit;
    };
    const parts =
      'a b - 1 . \\d \\w \\. \\ [ ] [a-c] [^b] [b-a] ( ) (?: (?= (?! (?<= (?<! (?<n> | * + ? {2} {1,3} {3,1} {,2} { } {2,} ^ $ \\1 \\p{L} \\P{L} \\u{1} [\\p{L}] [\\]] [^] []'.split(
        ' ',
      );
    const values = [null, '', 'a', 'ab', 'aab-1', 'ab.ab.ab1', 'a'.repeat(16), 'ab'.repeat(12) + 'c'];
    const answers = new Map<string, number>();
    for (let i = 0; i < 60000; i++) {
      const pattern = Array.from({ length: 1 + random(9) }, () => parts[random(parts.length)]).join('');
      const value = values[random(values.length)];
      const answer = PatternMatcher.verdict(pattern, value);
      answers.set(answer, (answers.get(answer) ?? 0) + 1);
      if (answer !== 'limit' && answer !== engine(pattern, value) && !pattern.match(/\(\?<n>.*\(\?<n>/))
        throw new Error(`${JSON.stringify([pattern, value])}: ${answer}, but the engine says ${engine(pattern, value)}`);
    }
    for (const answer of ['valid', 'match', 'mismatch', 'invalid']) expect(answers.get(answer)).toBeGreaterThan(100);
    expect(answers.get('limit') ?? 0).toBeLessThan(20);
  });
});

describe('an escape of Unicode mode', () => {
  it.each(['\\p{L}', '\\P{L}', '\\u{1F600}', '[\\p{L}]', '[^\\P{L}]', '[\\u{41}]', '\\p{', '\\p{2}', 'a\\\\\\p{L}', '(?<u>a)\\u{2}'])(
    'is refused: %s',
    (pattern) => {
      expect(PatternMatcher.verdict(pattern)).toBe('invalid');
      expect(() => CedarBuilders.textFieldBuilder().withSchemaName('Field').withRegex(pattern).build()).toThrow(
        'The field pattern is invalid. (/_valueConstraints/regex)',
      );
    },
  );

  it.each([
    ['\\\\p{L}', '\\p{L}'],
    ['[\\\\p{L}]', '{'],
    ['\\p', 'p'],
    ['\\pL', 'pL'],
    ['\\p\\{L\\}', 'p{L}'],
    ['p{L}', 'p{L}'],
    ['\\u', 'u'],
    ['\\u0041', 'A'],
  ])('is not what %s holds', (pattern, value) => {
    expect(PatternMatcher.verdict(pattern, value)).toBe('match');
    expect(engine(pattern, value)).toBe('match');
  });
});

describe('the work a pattern may take', () => {
  it.each([
    ['.*', 1_000_000, 'match'],
    ['[a-z ]*', 1_000_000, 'match'],
    ['(?:[a-z]+ ?)*', 200_000, 'match'],
    ['.*x', 1_000_000, 'limit'],
  ])('lets %s read long text by its cost', (pattern, length, expected) => {
    expect(PatternMatcher.verdict(pattern, 'a'.repeat(length))).toBe(expected);
  });

  const wide = Array.from({ length: 4900 }, (_, i) => String.fromCharCode(0x3000 + 2 * i)).join('');
  it.each([
    ['nested repetition', '(a+)+b', 'a'.repeat(5000)],
    ['a repeated choice', '(a|a)*b', 'a'.repeat(5000)],
    ['many open repetitions', '.*.*.*.*.*x', 'a'.repeat(5000)],
    ['an optional run', 'a?'.repeat(40) + 'a'.repeat(40), 'a'.repeat(39)],
    ['a repetition inside an assertion', '(?=(a+)+$)a*b', 'a'.repeat(5000) + 'c'],
    ['a class of many ranges', `(?:[${wide}]*)*x`, wide.repeat(200) + '!'],
    ['thousands of groups at every position', `a)|(?:${'()'.repeat(4900)}b`, 'c'.repeat(1_000_000)],
    ['thousands of groups in every turn', `(?:${'()'.repeat(4900)}a)*b`, 'a'.repeat(1_000_000)],
    ['a long back reference', '(.*)\\1*!', 'a'.repeat(20_000)],
    ['deep nesting', '('.repeat(248) + 'a' + ')*'.repeat(248), 'a'.repeat(50) + '!'],
  ])('ends %s soon', (_what, pattern, value) => {
    const started = performance.now();
    expect(PatternMatcher.verdict(pattern, value)).toBe('limit');
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
