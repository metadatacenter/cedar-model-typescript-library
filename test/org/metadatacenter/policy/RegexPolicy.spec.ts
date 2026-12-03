import { REGEX_WORKER_SOURCE, RegexPolicy, RegexPolicyOptions, RegexVerdict, RegexWorker } from '../../../../src/policy';
import { RegexCancellation } from '../../../../src/org/metadatacenter/policy/RegexPolicy';

/**
 * The policy runs each expression in a worker it may terminate at any moment. A scripted worker
 * stands in for one, so each test says exactly when the worker becomes ready and what it answers.
 */
interface Request {
  id: number;
  pattern: string;
  value: string | null;
}

const isRequest = (value: unknown): value is Request =>
  value !== null && typeof value === 'object' && 'id' in value && 'pattern' in value && 'value' in value;

class ScriptedWorker implements RegexWorker {
  public onmessage: ((event: { data: unknown }) => void) | null = null;
  public onerror: (() => void) | null = null;
  public readonly requests: Request[] = [];
  public terminated = false;
  public refusesMessages = false;

  public postMessage(value: unknown): void {
    if (this.refusesMessages) throw new Error('The worker cannot take a message.');
    if (isRequest(value)) this.requests.push(value);
  }

  public terminate(): void {
    this.terminated = true;
  }

  public emit(data: unknown): void {
    this.onmessage?.({ data });
  }

  public ready(): void {
    this.emit({ ready: true });
  }

  public answer(result: string, id = this.requests[this.requests.length - 1].id): void {
    this.emit({ id, result });
  }
}

/** A policy whose workers are scripted, with every worker it created. */
const scripted = (options: Omit<RegexPolicyOptions, 'workerFactory'> = {}) => {
  const workers: ScriptedWorker[] = [];
  const policy = new RegexPolicy({
    ...options,
    workerFactory: () => {
      const worker = new ScriptedWorker();
      workers.push(worker);
      return worker;
    },
  });
  return { policy, workers };
};

/** The verdict a promise has settled on so far, or undefined while it is pending. */
const observe = (promise: Promise<RegexVerdict>) => {
  const seen: { verdict?: RegexVerdict } = {};
  void promise.then((verdict) => {
    seen.verdict = verdict;
  });
  return seen;
};

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('a worker answer', () => {
  test.each(['valid', 'match', 'mismatch', 'invalid', 'timeout'])('passes on the verdict %s', async (result) => {
    const { policy, workers } = scripted();
    const verdict = policy.evaluate('[a-z]+', 'abc');
    workers[0].ready();
    workers[0].answer(result);
    await expect(verdict).resolves.toBe(result);
  });

  test('is sent only once the worker is ready, and only once', async () => {
    const { policy, workers } = scripted();
    const seen = observe(policy.evaluate('[a-z]+', 'abc'));
    workers[0].emit({});
    expect(workers[0].requests).toEqual([]);
    workers[0].ready();
    workers[0].ready();
    expect(workers[0].requests).toEqual([{ id: expect.any(Number), pattern: '[a-z]+', value: 'abc' }]);
    workers[0].answer('match');
    await flush();
    expect(seen.verdict).toBe('match');
  });

  test('is ignored unless it answers the current request with a known verdict', async () => {
    const { policy, workers } = scripted();
    const seen = observe(policy.evaluate('[a-z]+', 'abc'));
    workers[0].ready();
    const { id } = workers[0].requests[0];
    workers[0].emit(null);
    workers[0].emit('match');
    workers[0].answer('limit', id);
    workers[0].answer('unknown', id);
    workers[0].answer('match', id + 1);
    await flush();
    expect(seen.verdict).toBeUndefined();
    workers[0].answer('match', id);
    await flush();
    expect(seen.verdict).toBe('match');
  });

  test('arriving after its request finished changes nothing', async () => {
    const { policy, workers } = scripted();
    const verdict = policy.evaluate('[a-z]+', 'abc');
    workers[0].ready();
    const { id } = workers[0].requests[0];
    workers[0].answer('match', id);
    await expect(verdict).resolves.toBe('match');
    expect(() => workers[0].answer('mismatch', id)).not.toThrow();
  });

  test('from a worker the policy has replaced is ignored', async () => {
    const { policy, workers } = scripted({ workTimeoutMs: 100 });
    const first = policy.evaluate('a', 'a');
    workers[0].ready();
    // A message the replaced worker had already dispatched.
    const late = workers[0].onmessage;
    const second = observe(policy.evaluate('b', 'b'));
    await jest.advanceTimersByTimeAsync(100);
    await expect(first).resolves.toBe('timeout');
    workers[1].ready();
    late?.({ data: { id: workers[1].requests[0].id, result: 'match' } });
    await flush();
    expect(second.verdict).toBeUndefined();
    workers[1].answer('mismatch');
    await flush();
    expect(second.verdict).toBe('mismatch');
  });
});

describe('input limits', () => {
  test('refuse a pattern longer than 10,000 characters or a value longer than 1,000,000 without a worker', async () => {
    const { policy, workers } = scripted();
    await expect(policy.evaluate('a'.repeat(10001), 'a')).resolves.toBe('limit');
    await expect(policy.evaluate('a', 'a'.repeat(1000001))).resolves.toBe('limit');
    expect(workers).toHaveLength(0);
  });

  test('admit a pattern of exactly 10,000 characters and a value of exactly 1,000,000', async () => {
    const { policy, workers } = scripted();
    const pattern = policy.evaluate('a'.repeat(10000), null);
    workers[0].ready();
    workers[0].answer('valid');
    await expect(pattern).resolves.toBe('valid');
    const value = policy.evaluate('a*', 'a'.repeat(1000000));
    workers[0].answer('match');
    await expect(value).resolves.toBe('match');
  });

  test('refuse a request once the queue holds the limit', async () => {
    const { policy, workers } = scripted({ queueLimit: 1 });
    const running = observe(policy.evaluate('a', 'a'));
    const queued = observe(policy.evaluate('b', 'b'));
    await expect(policy.evaluate('c', 'c')).resolves.toBe('limit');
    workers[0].ready();
    workers[0].answer('match');
    workers[0].answer('mismatch');
    await flush();
    expect([running.verdict, queued.verdict]).toEqual(['match', 'mismatch']);
  });
});

describe('the worker lifecycle', () => {
  test('a ready worker takes the next request without restarting', async () => {
    const { policy, workers } = scripted();
    const first = policy.evaluate('a', 'a');
    const second = policy.evaluate('b', 'b');
    workers[0].ready();
    workers[0].answer('match');
    await expect(first).resolves.toBe('match');
    expect(workers[0].requests.map((request) => request.pattern)).toEqual(['a', 'b']);
    workers[0].answer('mismatch');
    await expect(second).resolves.toBe('mismatch');
    expect(workers).toHaveLength(1);
  });

  test('a worker that never becomes ready is unavailable and terminated', async () => {
    const { policy, workers } = scripted({ startupTimeoutMs: 50 });
    const seen = observe(policy.evaluate('a', 'a'));
    await jest.advanceTimersByTimeAsync(49);
    expect(seen.verdict).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);
    expect(seen.verdict).toBe('unavailable');
    expect(workers[0].terminated).toBe(true);
  });

  test('becoming ready ends the startup deadline', async () => {
    const { policy, workers } = scripted({ startupTimeoutMs: 200, workTimeoutMs: 1000 });
    const seen = observe(policy.evaluate('a', 'a'));
    workers[0].ready();
    await jest.advanceTimersByTimeAsync(300);
    expect(seen.verdict).toBeUndefined();
    workers[0].answer('match');
    await flush();
    expect(seen.verdict).toBe('match');
  });

  test('a request that runs too long times out, and the next request gets a fresh worker', async () => {
    const { policy, workers } = scripted({ workTimeoutMs: 100 });
    const first = observe(policy.evaluate('a', 'a'));
    workers[0].ready();
    await jest.advanceTimersByTimeAsync(99);
    expect(first.verdict).toBeUndefined();
    await jest.advanceTimersByTimeAsync(1);
    expect(first.verdict).toBe('timeout');
    expect(workers[0].terminated).toBe(true);
    const second = policy.evaluate('b', 'b');
    expect(workers).toHaveLength(2);
    workers[1].ready();
    workers[1].answer('match');
    await expect(second).resolves.toBe('match');
  });

  test("an answered request's deadline does not cut short the next one", async () => {
    const { policy, workers } = scripted({ workTimeoutMs: 100 });
    const first = policy.evaluate('a', 'a');
    const second = observe(policy.evaluate('b', 'b'));
    workers[0].ready();
    await jest.advanceTimersByTimeAsync(90);
    workers[0].answer('match');
    await expect(first).resolves.toBe('match');
    await jest.advanceTimersByTimeAsync(60);
    expect(second.verdict).toBeUndefined();
    workers[0].answer('mismatch');
    await flush();
    expect(second.verdict).toBe('mismatch');
    expect(workers[0].terminated).toBe(false);
  });

  test('an idle worker is terminated after a second, and the next request starts another', async () => {
    const { policy, workers } = scripted();
    const first = policy.evaluate('a', 'a');
    workers[0].ready();
    workers[0].answer('match');
    await expect(first).resolves.toBe('match');
    await jest.advanceTimersByTimeAsync(999);
    expect(workers[0].terminated).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    expect(workers[0].terminated).toBe(true);
    void policy.evaluate('b', 'b');
    expect(workers).toHaveLength(2);
  });

  test('a request that arrives while the worker idles keeps it', async () => {
    const { policy, workers } = scripted({ workTimeoutMs: 5000 });
    const first = policy.evaluate('a', 'a');
    workers[0].ready();
    workers[0].answer('match');
    await expect(first).resolves.toBe('match');
    await jest.advanceTimersByTimeAsync(500);
    const second = observe(policy.evaluate('b', 'b'));
    await jest.advanceTimersByTimeAsync(700);
    expect(workers[0].terminated).toBe(false);
    workers[0].answer('mismatch');
    await flush();
    expect(second.verdict).toBe('mismatch');
  });

  test('a worker error makes the current request unavailable', async () => {
    const { policy, workers } = scripted();
    const verdict = policy.evaluate('a', 'a');
    workers[0].ready();
    workers[0].onerror?.();
    await expect(verdict).resolves.toBe('unavailable');
    expect(workers[0].terminated).toBe(true);
  });

  test('an error from an idle worker ends it without failing anything', async () => {
    const { policy, workers } = scripted();
    const first = policy.evaluate('a', 'a');
    workers[0].ready();
    workers[0].answer('match');
    await expect(first).resolves.toBe('match');
    expect(() => workers[0].onerror?.()).not.toThrow();
    expect(workers[0].terminated).toBe(true);
    const second = policy.evaluate('b', 'b');
    workers[1].ready();
    workers[1].answer('mismatch');
    await expect(second).resolves.toBe('mismatch');
  });

  test('an error from a worker the policy has replaced is ignored', async () => {
    const { policy, workers } = scripted({ workTimeoutMs: 100 });
    const first = policy.evaluate('a', 'a');
    workers[0].ready();
    const late = workers[0].onerror;
    const second = observe(policy.evaluate('b', 'b'));
    await jest.advanceTimersByTimeAsync(100);
    await expect(first).resolves.toBe('timeout');
    workers[1].ready();
    late?.();
    await flush();
    expect(second.verdict).toBeUndefined();
    expect(workers[1].terminated).toBe(false);
  });

  test('a worker that refuses the request makes it unavailable', async () => {
    const { policy, workers } = scripted();
    const verdict = policy.evaluate('a', 'a');
    workers[0].refusesMessages = true;
    workers[0].ready();
    await expect(verdict).resolves.toBe('unavailable');
    expect(workers[0].terminated).toBe(true);
  });
});

describe('cancellation', () => {
  test('cancelling the current request terminates its worker, and the next request runs on a fresh one', async () => {
    const { policy, workers } = scripted({ workTimeoutMs: 100 });
    const controller = new AbortController();
    const first = policy.evaluate('a', 'a', controller.signal);
    const second = observe(policy.evaluate('b', 'b'));
    workers[0].ready();
    await jest.advanceTimersByTimeAsync(50);
    controller.abort();
    await expect(first).resolves.toBe('cancelled');
    expect(workers[0].terminated).toBe(true);
    await flush();
    expect(workers).toHaveLength(2);
    workers[1].ready();
    expect(workers[1].requests.map((request) => request.pattern)).toEqual(['b']);
    // The cancelled request's deadline has passed, and the request that replaced it is unaffected.
    await jest.advanceTimersByTimeAsync(60);
    expect(second.verdict).toBeUndefined();
    workers[1].answer('match');
    await flush();
    expect(second.verdict).toBe('match');
  });

  test('cancelling a queued request removes it, and leaves the others queued', async () => {
    const { policy, workers } = scripted();
    const controller = new AbortController();
    const first = policy.evaluate('a', 'a');
    const second = policy.evaluate('b', 'b', controller.signal);
    const third = policy.evaluate('c', 'c');
    controller.abort();
    await expect(second).resolves.toBe('cancelled');
    workers[0].ready();
    workers[0].answer('match');
    await expect(first).resolves.toBe('match');
    workers[0].answer('mismatch');
    await expect(third).resolves.toBe('mismatch');
    expect(workers[0].requests.map((request) => request.pattern)).toEqual(['a', 'c']);
    expect(workers[0].terminated).toBe(false);
  });

  test('a finished request stops listening for cancellation', async () => {
    const listeners = new Set<string>();
    const signal: RegexCancellation = {
      aborted: false,
      addEventListener: (type) => listeners.add(type),
      removeEventListener: (type) => listeners.delete(type),
    };
    const { policy, workers } = scripted();
    const verdict = policy.evaluate('a', 'a', signal);
    expect(listeners.size).toBe(1);
    workers[0].ready();
    workers[0].answer('match');
    await expect(verdict).resolves.toBe('match');
    expect(listeners.size).toBe(0);
  });
});

describe('disposal', () => {
  test('cancels the current and queued requests, terminates the worker and leaves no timer', async () => {
    const { policy, workers } = scripted();
    const first = policy.evaluate('a', 'a');
    const second = policy.evaluate('b', 'b');
    workers[0].ready();
    policy.dispose();
    await expect(first).resolves.toBe('cancelled');
    await expect(second).resolves.toBe('cancelled');
    expect(workers[0].terminated).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
    await expect(policy.evaluate('c', 'c')).resolves.toBe('cancelled');
    expect(workers).toHaveLength(1);
  });

  test('of an idle policy leaves no timer', async () => {
    const { policy, workers } = scripted();
    const verdict = policy.evaluate('a', 'a');
    workers[0].ready();
    workers[0].answer('match');
    await expect(verdict).resolves.toBe('match');
    expect(jest.getTimerCount()).toBe(1);
    policy.dispose();
    expect(jest.getTimerCount()).toBe(0);
    expect(workers[0].terminated).toBe(true);
  });
});

describe('the default worker', () => {
  class BlobWorker extends ScriptedWorker {
    public static readonly created: BlobWorker[] = [];
    public constructor(public readonly url: string) {
      super();
      BlobWorker.created.push(this);
    }
  }

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'Worker');
    jest.restoreAllMocks();
  });

  test('runs REGEX_WORKER_SOURCE from a blob URL, and revokes the URL when the worker ends', async () => {
    Object.defineProperty(globalThis, 'Worker', { value: BlobWorker, configurable: true, writable: true });
    const blobs: Blob[] = [];
    jest.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      if (blob instanceof Blob) blobs.push(blob);
      return 'blob:regex-worker';
    });
    const revoke = jest.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const policy = new RegexPolicy();
    const verdict = policy.evaluate('a', 'a');
    expect(BlobWorker.created.map((worker) => worker.url)).toEqual(['blob:regex-worker']);
    expect(blobs).toHaveLength(1);
    expect(blobs[0].type).toBe('text/javascript');
    await expect(blobs[0].text()).resolves.toBe(REGEX_WORKER_SOURCE);
    const [worker] = BlobWorker.created;
    worker.ready();
    worker.answer('match');
    await expect(verdict).resolves.toBe('match');
    expect(revoke).not.toHaveBeenCalled();
    policy.dispose();
    expect(revoke).toHaveBeenCalledWith('blob:regex-worker');
  });
});
