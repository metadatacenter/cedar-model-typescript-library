import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type * as Policy from '../src/policy';
const corpus = JSON.parse(readFileSync(resolve('itest/resources/concordance/regex-policy.json'), 'utf8'));
const bundle = resolve('dist/policy.umd.js');
test.beforeEach(async ({ page }) => {
  await page.route('https://cedar-policy.test/**', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Policy</title>' }));
  await page.goto('https://cedar-policy.test/');
});
test('matches the Java corpus and leaves the page responsive during catastrophic backtracking', async ({ page }) => {
  await page.addScriptTag({ path: bundle });
  const results = await page.evaluate(async (rows) => {
    const { RegexPolicy } = (globalThis as unknown as { CedarValidationPolicy: typeof Policy }).CedarValidationPolicy;
    const policy = new RegexPolicy();
    // JavaScriptCore abandons this backtracking itself and answers "no match" once it passes an
    // internal step limit, which a fast Mac reaches in about 250 ms, before the default work
    // timeout. A shorter timeout keeps the timeout, not the engine's limit, the one this case exercises.
    const bounded = new RegexPolicy({ workTimeoutMs: 100 });
    try {
      const actual = [];
      for (const row of rows) actual.push(await policy.evaluate(row.pattern, row.value));
      let ticks = 0;
      const timer = setInterval(() => ticks++, 10);
      const slow = await bounded.evaluate('(a+)+', 'a'.repeat(40) + '!');
      clearInterval(timer);
      const recovered = await bounded.evaluate('a+', 'aaa');
      return { actual, slow, recovered, ticks };
    } finally {
      policy.dispose();
      bounded.dispose();
    }
  }, corpus.cases);
  expect(results.actual).toEqual(corpus.cases.map((row: { expected: string }) => row.expected));
  expect(results.slow).toBe('timeout');
  expect(results.recovered).toBe('match');
  expect(results.ticks).toBeGreaterThan(3);
});
test('CSP cannot cause an unbounded synchronous fallback', async ({ page }) => {
  await page.setContent('<meta http-equiv="Content-Security-Policy" content="worker-src \'none\'">');
  await page.addScriptTag({ path: bundle });
  const verdict = await page.evaluate(async () => {
    const { RegexPolicy } = (globalThis as unknown as { CedarValidationPolicy: typeof Policy }).CedarValidationPolicy;
    const policy = new RegexPolicy({ startupTimeoutMs: 100 });
    try {
      return await policy.evaluate('(a+)+', 'a'.repeat(40) + '!');
    } finally {
      policy.dispose();
    }
  });
  expect(verdict).toBe('unavailable');
});

test('keeps worker source URLs alive through startup and releases them on disposal', async ({ page }) => {
  await page.addScriptTag({ path: bundle });
  const result = await page.evaluate(async () => {
    const { RegexPolicy } = (globalThis as unknown as { CedarValidationPolicy: typeof Policy }).CedarValidationPolicy;
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    const live = new Set<string>();
    URL.createObjectURL = (blob) => { const url = create(blob); live.add(url); return url; };
    URL.revokeObjectURL = (url) => { live.delete(url); revoke(url); };
    const policy = new RegexPolicy();
    try {
      const pending = policy.evaluate('a+', 'aa');
      const duringStartup = live.size;
      const verdict = await pending;
      policy.dispose();
      return { duringStartup, verdict, afterDisposal: live.size };
    } finally {
      policy.dispose();
      URL.createObjectURL = create;
      URL.revokeObjectURL = revoke;
    }
  });
  expect(result).toEqual({ duringStartup: 1, verdict: 'match', afterDisposal: 0 });
});
