import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reloadStaleTab } from '../../lib/staleTab';

// A tab opened before a publication asks for page files that no longer exist (DD237): one reload brings the new site.

const reload = vi.fn();
const page = (entry: string) => `<!doctype html><div id="root"></div><script type="module" crossorigin src="${entry}"></script>`;
const answer = (body: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body)));

beforeEach(() => {
  reload.mockClear();
  sessionStorage.clear();
  const entry = document.createElement('script');
  entry.setAttribute('type', 'module');
  entry.setAttribute('src', '/assets/index-antigo.js');
  document.head.append(entry);
});
afterEach(() => {
  document.head.querySelectorAll('script').forEach(item => item.remove());
  vi.unstubAllGlobals();
});

describe('a tab left open through a publication', () => {
  it('reloads once when the site already serves another version, however many times the screen fails', async () => {
    answer(page('/assets/index-novo.js'));
    await reloadStaleTab(reload);
    await reloadStaleTab(reload);
    expect(reload).toHaveBeenCalledTimes(1);
    // The publication after that one counts again
    answer(page('/assets/index-novissimo.js'));
    await reloadStaleTab(reload);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('does nothing with the same version, offline or in front of another page (a Wi-Fi login)', async () => {
    answer(page('/assets/index-antigo.js'));
    await reloadStaleTab(reload);
    answer('<title>Entre na rede</title><script type="module" src="/portal.js"></script>');
    await reloadStaleTab(reload);
    vi.stubGlobal('fetch', vi.fn(async () => Promise.reject(new TypeError('offline'))));
    await reloadStaleTab(reload);
    expect(reload).not.toHaveBeenCalled();
  });
});
