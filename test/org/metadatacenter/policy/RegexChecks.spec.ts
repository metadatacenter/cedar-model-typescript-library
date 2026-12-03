import { RegexChecks, RegexPolicy, RegexVerdict } from '../../../../src/policy';
import { RegexCancellation } from '../../../../src/org/metadatacenter/policy/RegexPolicy';

/**
 * A document's checks, run against a policy that answers only when a test says so. Each request
 * keeps its signal, so a test can see which checks a run cancelled.
 */
interface Request {
  pattern: string;
  value: string | null;
  signal?: RegexCancellation;
  answer: (verdict: RegexVerdict) => void;
}

class ManualPolicy extends RegexPolicy {
  public readonly requests: Request[] = [];
  public disposed = false;

  public constructor(private readonly automatic: RegexVerdict | null = null) {
    super();
  }

  public override evaluate(pattern: string, value: string | null = null, signal?: RegexCancellation): Promise<RegexVerdict> {
    if (this.automatic !== null) return Promise.resolve(this.automatic);
    return new Promise((answer) => this.requests.push({ pattern, value, signal, answer }));
  }

  public override dispose(): void {
    this.disposed = true;
    super.dispose();
  }
}

const setup = (automatic: RegexVerdict | null = null) => {
  const policy = new ManualPolicy(automatic);
  let changes = 0;
  const checks = new RegexChecks(() => changes++, policy);
  return { policy, checks, changes: () => changes };
};

const inspect = (value: string, pattern = '[a-z]+') => RegexChecks.inspect(pattern, value);
const flush = () => new Promise<void>((resolve) => setImmediate(resolve));
const values = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => `v${from + index}`);
const aborted = (request: Request) => request.signal?.aborted === true;

describe('input limits', () => {
  test('refuse a pattern longer than 10,000 characters or a value longer than 1,000,000 without evaluating it', () => {
    const { policy, checks } = setup();
    const verdicts = checks.run(() => [
      RegexChecks.inspect('a'.repeat(10001), 'a'),
      RegexChecks.inspect('a'.repeat(10001)),
      RegexChecks.inspect('a', 'a'.repeat(1000001)),
      RegexChecks.inspect('a'.repeat(10000), 'a'),
      RegexChecks.inspect('a', 'a'.repeat(1000000)),
      RegexChecks.inspect('a'),
    ]);
    expect(verdicts).toEqual(['limit', 'limit', 'limit', 'pending', 'pending', 'pending']);
    expect(policy.requests.map((request) => [request.pattern.length, request.value?.length ?? null])).toEqual([
      [10000, 1],
      [1, 1000000],
      [1, null],
    ]);
  });
});

describe('a check', () => {
  test('outside a run is pending, even once settled', async () => {
    const { policy, checks } = setup();
    expect(checks.run(() => inspect('abc'))).toBe('pending');
    policy.requests[0].answer('match');
    await flush();
    expect(inspect('abc')).toBe('pending');
    expect(checks.run(() => inspect('abc'))).toBe('match');
  });

  test('is evaluated once and its verdict kept while runs use it', async () => {
    const { policy, checks, changes } = setup();
    checks.run(() => inspect('abc'));
    checks.run(() => inspect('abc'));
    expect(policy.requests).toHaveLength(1);
    policy.requests[0].answer('mismatch');
    await flush();
    expect(changes()).toBe(1);
    expect(checks.run(() => inspect('abc'))).toBe('mismatch');
    expect(policy.requests).toHaveLength(1);
  });

  test('reports a change only once every check has settled', async () => {
    const { policy, checks, changes } = setup();
    checks.run(() => [inspect('abc'), inspect('def')]);
    policy.requests[0].answer('match');
    await flush();
    expect(changes()).toBe(0);
    expect(checks.pending).toBe(true);
    policy.requests[1].answer('match');
    await flush();
    expect(changes()).toBe(1);
    expect(checks.pending).toBe(false);
  });
});

describe('a run', () => {
  test('forgets and cancels the checks it did not use', async () => {
    const { policy, checks } = setup();
    checks.run(() => [inspect('abc'), inspect('def')]);
    checks.run(() => inspect('abc'));
    expect(policy.requests.map(aborted)).toEqual([false, true]);
    checks.run(() => [inspect('abc'), inspect('def')]);
    expect(policy.requests.map((request) => request.value)).toEqual(['abc', 'def', 'def']);
  });

  test('ignores the verdict of a check it forgot', async () => {
    const { policy, checks, changes } = setup();
    checks.run(() => inspect('abc'));
    checks.run(() => null);
    policy.requests[0].answer('match');
    await flush();
    expect(changes()).toBe(0);
    expect(checks.run(() => inspect('abc'))).toBe('pending');
    expect(policy.requests).toHaveLength(2);
  });

  test('nested in another shares its scope', () => {
    const { policy, checks } = setup();
    const verdicts = checks.run(() => [inspect('abc'), checks.run(() => inspect('def')), inspect('ghi')]);
    expect(verdicts).toEqual(['pending', 'pending', 'pending']);
    checks.run(() => [inspect('abc'), inspect('def'), inspect('ghi')]);
    expect(policy.requests).toHaveLength(3);
    expect(policy.requests.some(aborted)).toBe(false);
  });

  test('that throws still ends its scope', async () => {
    const { policy, checks } = setup();
    expect(() =>
      checks.run(() => {
        inspect('abc');
        throw new Error('The validator failed.');
      }),
    ).toThrow('The validator failed.');
    policy.requests[0].answer('match');
    await flush();
    expect(inspect('abc')).toBe('pending');
    checks.run(() => inspect('def'));
    expect(policy.requests.map(aborted)).toEqual([true, false]);
  });
});

describe('retained checks', () => {
  test('number at most 1,024', () => {
    const { policy, checks } = setup();
    const verdicts = checks.run(() => [...values(0, 1025).map((value) => inspect(value)), inspect('v0')]);
    expect(verdicts.slice(0, 1024).every((verdict) => verdict === 'pending')).toBe(true);
    expect(verdicts.slice(1024)).toEqual(['limit', 'pending']);
    expect(policy.requests).toHaveLength(1024);
  });

  test('hold at most 4,000,000 key characters', () => {
    const { checks } = setup();
    // Each key, the JSON of [pattern, value], is exactly 1,000,000 characters.
    const large = (suffix: string) => 'x'.repeat(999991) + suffix;
    const verdicts = checks.run(() => [
      ...['0', '1', '2', '3'].map((suffix) => RegexChecks.inspect('a', large(suffix))),
      RegexChecks.inspect('a', ''),
    ]);
    expect(verdicts).toEqual(['pending', 'pending', 'pending', 'pending', 'limit']);
  });

  test('free their characters when a run forgets them', () => {
    const { checks } = setup();
    const large = (suffix: string) => 'x'.repeat(999991) + suffix;
    checks.run(() => ['0', '1', '2', '3'].map((suffix) => RegexChecks.inspect('a', large(suffix))));
    checks.run(() => null);
    const verdicts = checks.run(() => ['4', '5', '6', '7'].map((suffix) => RegexChecks.inspect('a', large(suffix))));
    expect(verdicts).toEqual(['pending', 'pending', 'pending', 'pending']);
  });

  test('a run refused capacity reports a change once it frees room', async () => {
    const { checks, changes } = setup();
    checks.run(() => values(0, 1024).map((value) => inspect(value)));
    const verdicts = checks.run(() => values(1000, 1100).map((value) => inspect(value)));
    expect(verdicts.filter((verdict) => verdict === 'limit')).toHaveLength(76);
    await flush();
    expect(changes()).toBe(1);
    expect(checks.run(() => values(1000, 1100).map((value) => inspect(value))).every((verdict) => verdict === 'pending')).toBe(true);
  });

  test('a run refused capacity that frees nothing reports no change', async () => {
    const { checks, changes } = setup();
    checks.run(() => values(0, 1025).map((value) => inspect(value)));
    checks.run(() => values(0, 1025).map((value) => inspect(value)));
    await flush();
    expect(changes()).toBe(0);
  });

  test('a run that frees room without being refused reports no change', async () => {
    const { checks, changes } = setup();
    checks.run(() => values(0, 10).map((value) => inspect(value)));
    checks.run(() => values(0, 5).map((value) => inspect(value)));
    await flush();
    expect(changes()).toBe(0);
  });

  test('disposal before the change is reported suppresses it', async () => {
    const { checks, changes } = setup();
    checks.run(() => values(0, 1024).map((value) => inspect(value)));
    checks.run(() => values(1000, 1100).map((value) => inspect(value)));
    checks.dispose();
    await flush();
    expect(changes()).toBe(0);
  });
});

describe('disposal', () => {
  test('cancels every check, ignores late verdicts, refuses new checks and disposes the policy', async () => {
    const { policy, checks, changes } = setup();
    checks.run(() => [inspect('abc'), inspect('def')]);
    checks.dispose();
    expect(policy.requests.map(aborted)).toEqual([true, true]);
    expect(policy.disposed).toBe(true);
    expect(checks.pending).toBe(false);
    policy.requests[0].answer('match');
    policy.requests[1].answer('match');
    await flush();
    expect(changes()).toBe(0);
    expect(checks.run(() => inspect('abc'))).toBe('cancelled');
    expect(policy.requests).toHaveLength(2);
  });
});

describe('RegexChecks.validate', () => {
  test('runs the validator again until every check has settled, then disposes the policy', async () => {
    const policy = new ManualPolicy('match');
    let runs = 0;
    const verdict = await RegexChecks.validate(() => {
      runs++;
      return RegexChecks.inspect('[a-z]+', 'abc');
    }, policy);
    expect(verdict).toBe('match');
    expect(runs).toBe(2);
    expect(policy.disposed).toBe(true);
  });

  test('disposes the policy when the validator throws', async () => {
    const policy = new ManualPolicy('match');
    await expect(
      RegexChecks.validate(() => {
        throw new Error('The validator failed.');
      }, policy),
    ).rejects.toThrow('The validator failed.');
    expect(policy.disposed).toBe(true);
  });
});
