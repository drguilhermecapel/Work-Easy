import { features } from '../config/features';

/**
 * Address of /corridas/convite for a link handed to another person, or null when this build
 * has no site to point to. Ask before issuing an invite: the token is returned only once.
 */
export function invitePageUrl(routerHref: string): string | null {
  const site = features.siteUrl;
  if (import.meta.env.VITE_ROUTER === 'hash' && !site) return null;
  return site ? new URL('corridas/convite', site + '/').href : new URL(routerHref, window.location.href).href;
}
