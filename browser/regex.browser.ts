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
test('matches the Java corpus where a page forbids workers', async ({ page }) => {
  await page.setContent('<meta http-equiv="Content-Security-Policy" content="worker-src \'none\'">');
  await page.addScriptTag({ path: bundle });
  const actual = await page.evaluate(async (rows) => {
    const { RegexPolicy } = (globalThis as unknown as { CedarValidationPolicy: typeof Policy }).CedarValidationPolicy;
    const policy = new RegexPolicy();
    try {
      return await Promise.all(rows.map((row) => policy.evaluate(row.pattern, row.value)));
    } finally {
      policy.dispose();
    }
  }, corpus.cases as { pattern: string; value: string | null }[]);
  expect(actual).toEqual(corpus.cases.map((row: { expected: string }) => row.expected));
});
test('leaves the page responsive during catastrophic backtracking', async ({ page }) => {
  await page.addScriptTag({ path: bundle });
  const results = await page.evaluate(async () => {
    const { RegexPolicy } = (globalThis as unknown as { CedarValidationPolicy: typeof Policy }).CedarValidationPolicy;
    const policy = new RegexPolicy();
    let ticks = 0;
    const timer = setInterval(() => ticks++);
    try {
      const costly = await Promise.all(Array.from({ length: 30 }, () => policy.evaluate('(a+)+', 'a'.repeat(40) + '!')));
      return { costly: [...new Set(costly)], ticks, next: await policy.evaluate('a+', 'aaa') };
    } finally {
      clearInterval(timer);
      policy.dispose();
    }
  });
  expect(results.costly).toEqual(['limit']);
  expect(results.next).toBe('match');
  expect(results.ticks).toBeGreaterThan(3);
});
