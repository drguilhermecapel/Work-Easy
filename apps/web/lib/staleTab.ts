// The page files of an older version leave the server with each publication. A tab left open asks for one of them, gets
// nothing and falls on the error screen (components/ErrorBoundary.tsx). When the site already serves another version, one
// reload brings it; offline, or with the same version, that screen stays, with its button. Never from anywhere else: a page
// fetched ahead of a tap fails too, and a reload then would erase what the person is typing (DD237).

const KEY = 'we-versao-recarregada';

export const reloadStaleTab = async (reload: () => void = () => window.location.reload()): Promise<void> => {
  const mine = document.querySelector('script[type=module][src]')?.getAttribute('src');
  if (!mine) return;
  try {
    const html = await (await fetch('/', { cache: 'no-store' })).text();
    const served = html.includes('id="root"') ? html.match(/type="module"[^>]*src="([^"]+)"/)?.[1] : undefined;
    // Once for each version: a server still changing from one to the other does not keep the tab reloading
    if (!served || served === mine || sessionStorage.getItem(KEY) === served) return;
    sessionStorage.setItem(KEY, served);
    reload();
  } catch {
    // Offline or private browsing: the error screen stays
  }
};
