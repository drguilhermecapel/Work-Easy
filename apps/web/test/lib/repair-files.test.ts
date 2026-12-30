import { existsSync, readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import { repairFiles } from '../../lib/repairFiles';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const site = 'https://app.example.com';
const used = (...paths: string[]) =>
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue(paths.map(path => ({ name: site + path })) as unknown as PerformanceEntryList);
const type = (value: string) => new Response('x', { headers: { 'content-type': value } });

it('throws away the page kept in the place of a file, and asks again for the files of the tab', async () => {
  const kept = new Map([
    [`${site}/assets/chevron-a1.js?__WB_REVISION__=1`, type('text/html; charset=utf-8')],
    [`${site}/assets/Home-b2.js`, type('application/javascript')],
    [`${site}/index.html`, type('text/html')],
  ]);
  const cache = {
    keys: async () => [...kept.keys()].map(url => ({ url })),
    match: async ({ url }: { url: string }) => kept.get(url),
    delete: async ({ url }: { url: string }) => kept.delete(url),
  };
  vi.stubGlobal('caches', { keys: async () => ['precache'], open: async () => cache });
  const ask = vi.fn(async () => new Response(''));
  vi.stubGlobal('fetch', ask);
  used('/assets/Home-b2.js', '/rest/v1/requests', '/favicon.png');
  await repairFiles();
  expect([...kept.keys()]).toEqual([`${site}/assets/Home-b2.js`, `${site}/index.html`]);
  // Nothing but the files of the app is asked again
  expect(ask.mock.calls.map(call => (call as unknown[])[0])).toEqual([`${site}/assets/Home-b2.js`, `${site}/assets/chevron-a1.js`]);
  expect((ask.mock.calls[0] as unknown[])[1]).toMatchObject({ cache: 'reload' });
});

it('goes on without cache storage and without a network', async () => {
  vi.stubGlobal('caches', undefined);
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
  used('/assets/Home-b2.js');
  await expect(repairFiles()).resolves.toBeUndefined();
});

// Without it, Cloudflare answers a missing file with the home page, and that answer is kept for a year
it('keeps the not-found page of the files, and none at the root, which would close the routes of the app', () => {
  expect(readFileSync('public/assets/404.html', 'utf8')).toMatch(/noindex/);
  expect(existsSync('public/404.html')).toBe(false);
});
