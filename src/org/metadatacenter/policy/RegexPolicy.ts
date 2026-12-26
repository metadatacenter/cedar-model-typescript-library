import { PatternMatcher } from './PatternMatcher';

/**
 * A check that could not finish must never be interpreted as a successful validation. This policy answers
 * `limit` where a pattern takes too much work. A policy of a host's own may also answer `timeout` or `unavailable`.
 */
export type RegexVerdict = 'valid' | 'match' | 'mismatch' | 'invalid' | 'timeout' | 'unavailable' | 'limit' | 'cancelled';

/** Structural AbortSignal subset; the policy declarations do not require DOM or Node types. */
export interface RegexCancellation {
  readonly aborted: boolean;
  addEventListener(type: 'abort', listener: () => void, options?: { once?: boolean }): void;
  removeEventListener(type: 'abort', listener: () => void): void;
}

/** How long checks may run together before the page gets a turn. The answers do not depend on it. */
const TURN_MS = 10;

/**
 * Checks answered in the order they were asked for, some at a time, so that many costly patterns never hold
 * up a page. `PatternMatcher` answers each one as the Java validator does.
 */
export class RegexPolicy {
  private readonly queue: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  private closed = false;

  public evaluate(pattern: string, value: string | null = null, signal?: RegexCancellation): Promise<RegexVerdict> {
    return new Promise((resolve) => {
      this.queue.push(() => resolve(this.closed || signal?.aborted ? 'cancelled' : PatternMatcher.verdict(pattern, value)));
      if (this.running) return;
      this.running = true;
      queueMicrotask(() => this.next());
    });
  }

  private next(): void {
    const started = Date.now();
    while (this.queue.length && (this.closed || Date.now() - started < TURN_MS)) this.queue.shift()!();
    this.running = this.queue.length > 0;
    if (this.running) this.timer = setTimeout(() => this.next());
  }

  /** Every check still waiting is answered as cancelled. */
  public dispose(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.next();
  }
}
