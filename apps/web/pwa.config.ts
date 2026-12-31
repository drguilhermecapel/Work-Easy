import type { ManifestOptions, VitePWAOptions } from 'vite-plugin-pwa';

// Options of the PWA plugin (vite.config.ts): the web manifest and the service worker.
// Kept apart from the Vite config so that test/seo can read them.
//
// The service worker only ever stores the files of the build (the app, its
// icons and the offline page). It never stores a response from Supabase, from
// an API, or one that carries credentials: every such request goes to the
// network, and `runtimeCaching` has no strategy that writes to a cache.

/** Same value as index.html and scripts/prerender.mjs. */
export const THEME_COLOR = '#3e5ce5';

const icon = (src: string, sizes: string, purpose?: string) => ({ src, sizes, type: 'image/png', ...(purpose ? { purpose } : {}) });

export const MANIFEST: Partial<ManifestOptions> = {
  id: '/',
  name: 'WorkEasy',
  short_name: 'WorkEasy',
  description: 'Diga o que precisa e o seu bairro em São Paulo. Os profissionais podem responder com o preço, e você escolhe.',
  lang: 'pt-BR',
  dir: 'ltr',
  start_url: '/',
  scope: '/',
  display: 'standalone',
  background_color: '#f9fafb',
  theme_color: THEME_COLOR,
  categories: ['lifestyle', 'business'],
  icons: [
    icon('/icons/icon-192.png', '192x192', 'any'),
    icon('/icons/icon-512.png', '512x512', 'any'),
    icon('/icons/icon-maskable-512.png', '512x512', 'maskable'),
    { src: '/icons/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
  ],
  // Long-press the installed icon: the screens a visitor goes back to most
  shortcuts: [
    { name: 'Buscar um serviço', short_name: 'Buscar', description: 'Procurar um serviço ou uma profissão', url: '/search', icons: [icon('/icons/icon-192.png', '192x192')] },
    { name: 'Meus serviços', short_name: 'Serviços', description: 'Ver o que você pediu', url: '/meus-servicos', icons: [icon('/icons/icon-192.png', '192x192')] },
    { name: 'Pedir um serviço', short_name: 'Pedir', description: 'Descrever o que você precisa', url: '/pedido', icons: [icon('/icons/icon-192.png', '192x192')] },
    { name: 'Minha conta', short_name: 'Conta', description: 'Dados e pedidos da sua conta', url: '/conta', icons: [icon('/icons/icon-192.png', '192x192')] },
  ],
};

// Route matchers below are copied into the service worker as source text
// (workbox-build calls .toString() on them), so each one must be
// self-contained: no variable of this file may appear inside a function.

/**
 * Screens that need the server: they never come from the cache, and while
 * the visitor is offline they show /offline.html. /pedido is not here: the
 * form and its draft work without a connection.
 */
export const NETWORK_ONLY_ROUTES: RegExp = /^\/(?:entrar|conta|pedidos|atendimentos|pro|admin|cuidado|orcamento|agendar|p)(?:\/|$)/;

export const workboxOptions = {
  // Only what the build emits: no data, no JSON, no response of any API
  globPatterns: ['**/*.{js,css,html,png,svg}'],
  // Notices with the site closed (FD-10): the worker loads this file as part of itself, so it is not in the cache list
  importScripts: ['/push-sw.js'],
  // Crawlers fetch the link-preview image; the app never shows it
  // assets/404.html is only the answer of the server for a file that is not there (DD251)
  globIgnores: ['**/og-image.png', '**/assets/404.html', '**/push-sw.js', '**/jsQR-*.js', '**/shiftQr-*.js', '**/maplibre-gl-*.js', '**/maplibre-gl-*.css'],
  navigateFallback: '/index.html',
  navigateFallbackDenylist: [
    // Files (sitemap.xml, robots.txt, the manifest...) are served as they are, not as the app
    /\/[^/?]+\.[a-z0-9]+$/i,
    NETWORK_ONLY_ROUTES,
  ],
  cleanupOutdatedCaches: true,
  runtimeCaching: [
    {
      urlPattern: ({ request, url }: { request: Request; url: URL }) =>
        request.mode === 'navigate' && /^\/(?:entrar|conta|pedidos|atendimentos|pro|admin|cuidado|orcamento|agendar|p)(?:\/|$)/.test(url.pathname),
      handler: 'NetworkOnly' as const,
      options: { precacheFallback: { fallbackURL: '/offline.html' } },
    },
    {
      // Supabase and any other API: other origins, the /v1 paths of Supabase behind a custom domain,
      // and anything that carries credentials. Straight to the network, nothing stored.
      // An image of another origin (the Asaas seal) is left to the page: what the worker fetches
      // answers to connect-src, not to img-src, and the seal was blocked from the second visit on.
      urlPattern: ({ request, url, sameOrigin }: { request: Request; url: URL; sameOrigin: boolean }) =>
        (!sameOrigin && request.destination !== 'image') ||
        /^\/(?:rest|auth|functions|storage|realtime)\/v1\//.test(url.pathname) ||
        request.headers.has('authorization') ||
        request.headers.has('apikey'),
      handler: 'NetworkOnly' as const,
    },
  ],
};

/**
 * `prompt`: a new version waits until the visitor accepts it (components/PwaUpdateNotice.tsx),
 * so a tab that is open keeps the files its own version was built with. The register script is
 * not injected into the page: the app registers the worker itself, after it starts.
 */
export const pwaOptions = (mode: string): Partial<VitePWAOptions> => ({
  disable: mode === 'native' || mode === 'test',
  registerType: 'prompt',
  injectRegister: false,
  includeAssets: ['favicon.png', 'icons/apple-touch-icon.png', 'icons/icon.svg'],
  manifest: MANIFEST,
  workbox: workboxOptions,
});
