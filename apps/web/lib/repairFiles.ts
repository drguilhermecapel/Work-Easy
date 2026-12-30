// A file of a page that this phone kept wrong: the server answered with a page in the place of the code, and that answer
// is kept for a year, by the browser and by the worker of the installed app (DD251). A reload alone reads the wrong one again.

const isPiece = (url: string): boolean => /\/assets\/[^/?]+\.(?:js|css)$/.test(url);
const isPage = (response?: Response): boolean => /text\/html/i.test(response?.headers.get('content-type') ?? '');
/** The button may not hang on a slow network. */
const WAIT_MS = 8000;

/** Throws away what is wrong and asks the server again for the files this tab used. The caller reloads whatever happens. */
export const repairFiles = async (): Promise<void> => {
  const urls = new Set(performance.getEntriesByType('resource').map(entry => entry.name).filter(isPiece));
  try {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const url = request.url.split('?')[0];
        if (!isPiece(url) || !isPage(await cache.match(request))) continue;
        await cache.delete(request);
        urls.add(url);
      }
    }
  } catch {
    // No cache storage here (private browsing, an old browser): the files of the browser are still asked again
  }
  const signal = AbortSignal.timeout(WAIT_MS);
  await Promise.allSettled([...urls].map(url => fetch(url, { cache: 'reload', signal })));
};
