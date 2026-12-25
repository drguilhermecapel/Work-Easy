import { useEffect } from 'react';

/** The table of pages stays out of the first load: it comes when the device is free, or with the first link touched. */
const ahead = (target?: EventTarget | null): void => {
  import('./routePrefetch').then(({ linkOf, prefetchRoute }) => prefetchRoute(linkOf(target ?? null))).catch(() => {});
};

/**
 * Loads the chunk of a page when the pointer or the keyboard reaches a link to it, so the click
 * finds it ready. Event delegation on the document: no link has to be changed, and it works for
 * both router flavours (clean URLs and hash URLs). Render once, inside AppShell.
 */
const RoutePrefetcher = () => {
  useEffect(() => {
    const warm = window.setTimeout(ahead, 3000);
    const onIntent = (event: Event) => ahead(event.target);
    const events = ['pointerover', 'focusin', 'touchstart'] as const;
    events.forEach(name => document.addEventListener(name, onIntent, { passive: true }));
    return () => {
      window.clearTimeout(warm);
      events.forEach(name => document.removeEventListener(name, onIntent));
    };
  }, []);
  return null;
};

export default RoutePrefetcher;
