import { RegexPolicy } from '../../../../src/policy';

const RUNAWAY: [string, string] = ['(a+)+', 'a'.repeat(40) + '!'];

describe('RegexPolicy', () => {
  test('answers a pattern alone and a pattern with a value', async () => {
    const policy = new RegexPolicy();
    const verdicts = [
      policy.evaluate('a+'),
      policy.evaluate('a+', 'aaa'),
      policy.evaluate('a+', 'b'),
      policy.evaluate('['),
      policy.evaluate(...RUNAWAY),
    ];
    expect(await Promise.all(verdicts)).toEqual(['valid', 'match', 'mismatch', 'invalid', 'limit']);
  });

  test('needs no worker, which a page may forbid', async () => {
    const worker = Object.getOwnPropertyDescriptor(globalThis, 'Worker');
    Object.defineProperty(globalThis, 'Worker', {
      configurable: true,
      get: () => {
        throw new Error('Workers are forbidden.');
      },
    });
    try {
      expect(await new RegexPolicy().evaluate('a+', 'aaa')).toBe('match');
    } finally {
      if (worker) Object.defineProperty(globalThis, 'Worker', worker);
      else delete (globalThis as { Worker?: unknown }).Worker;
    }
  });

  test('gives other work a turn between costly checks, and answers every one', async () => {
    const policy = new RegexPolicy();
    const order: string[] = [];
    const checks = Array.from({ length: 12 }, (_, i) => policy.evaluate(...RUNAWAY).then((verdict) => order.push(`${verdict} ${i}`)));
    // The first pause comes well before the last check, and a timer set beforehand runs in it.
    setTimeout(() => order.push('timer'));
    await Promise.all(checks);
    expect(order.filter((entry) => entry !== 'timer')).toEqual(Array.from({ length: 12 }, (_, i) => `limit ${i}`));
    expect(order.indexOf('timer')).toBeGreaterThan(-1);
    expect(order.indexOf('timer')).toBeLessThan(order.length - 1);
  });

  test('answers a check whose request was withdrawn as cancelled, without evaluating it', async () => {
    const policy = new RegexPolicy();
    const [early, late] = [new AbortController(), new AbortController()];
    early.abort();
    const verdicts = [policy.evaluate('a', 'a', early.signal), policy.evaluate('a', 'a', late.signal), policy.evaluate('a', 'a')];
    late.abort();
    expect(await Promise.all(verdicts)).toEqual(['cancelled', 'cancelled', 'match']);
  });

  test('disposal cancels what is waiting, also between turns, and what is asked later', async () => {
    const policy = new RegexPolicy();
    const verdicts = Array.from({ length: 12 }, () => policy.evaluate(...RUNAWAY));
    expect(await verdicts[0]).toBe('limit');
    policy.dispose();
    policy.dispose();
    expect(await verdicts[11]).toBe('cancelled');
    expect(await policy.evaluate('a', 'a')).toBe('cancelled');

    const unstarted = new RegexPolicy();
    const waiting = unstarted.evaluate('a', 'a');
    unstarted.dispose();
    expect(await waiting).toBe('cancelled');
  });
});
