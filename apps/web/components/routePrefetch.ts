// Loads the chunk of a page when the pointer or the keyboard reaches a link to it, so the click
// finds it ready. Event delegation on the document: no link has to be changed, and it works for
// both router flavours (clean URLs and hash URLs). The page chunks are the ones AppShell and the
// routes.tsx files load with lazy(); the bundler shares them, so nothing is downloaded twice.

/** Gets the path being prefetched, for the loaders that depend on it (the rules of one area). */
type Loader = (path: string) => Promise<unknown>;

// The rules of the catalog (large) are fetched with the page that shows them, and only the area it needs:
// /categorias/<area> reads that area, /servicos/<service> the area of the service.
const areaRules: Loader = path => import('../catalog').then(catalog => catalog.loadAreaPolicies(path.split('/')[2] ?? ''));
const serviceRules: Loader = path =>
  import('../catalog').then(catalog => {
    const occupation = catalog.findOccupation(path.split('/')[2]);
    return occupation ? catalog.loadAreaPolicies(occupation.areaSlug) : undefined;
  });

// Three addresses open the simple screen from inside the old page's chunk (DD237): both are fetched together, so a tap
// does not wait for one and then for the other.
export const ROUTE_LOADERS: Array<[pattern: RegExp, load: Loader]> = [
  [/^\/$/, () => import('../pages/Home')],
  [/^\/categorias$/, () => import('../pages/Categories')],
  [/^\/categorias\/[^/]+$/, path => Promise.all([import('../pages/AreaPage'), areaRules(path)])],
  [/^\/servicos\/[^/]+$/, path => Promise.all([import('../pages/OccupationPage'), serviceRules(path)])],
  [/^\/servicos\/[^/]+\/[^/]+$/, () => import('../pages/OccupationNeighborhoodPage')],
  [/^\/pedido$/, () => Promise.all([import('../pages/cliente/Pedido'), import('../pages/cliente/PedidoGuiado')])],
  [/^\/meus-servicos$/, () => import('../pages/cliente/MeusServicos')],
  [/^\/corridas$/, () => Promise.all([import('../pages/mobilidade/Corridas'), import('../pages/mobilidade/RideScreen')])],
  [/^\/para-profissionais$/, () => import('../pages/captacao/ParaProfissionais')],
  [/^\/entrar$/, () => import('../pages/conta/Entrar')],
  [/^\/conta$/, () => import('../pages/conta/Conta')],
  [/^\/pro\/cadastro$/, () => Promise.all([import('../pages/pro/Cadastro'), import('../pages/pro/CadastroRapido')])],
];

/** The route path a link points to, or null for anything that is not an in-app link. */
export const routePathOf = (href: string | null): string | null => {
  if (!href) return null;
  const path = href.startsWith('#/') ? href.slice(1) : href;
  if (!path.startsWith('/') || path.startsWith('//')) return null;
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
};

const started = new Set<string>();

/** Starts loading the page behind `href` once. Never throws: a failed prefetch only means the click loads it. */
export const prefetchRoute = (href: string | null): void => {
  const path = routePathOf(href);
  if (!path || started.has(path)) return;
  // Respect the data saver and very slow connections
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType ?? '')) return;
  const match = ROUTE_LOADERS.find(([pattern]) => pattern.test(path));
  if (!match) return;
  started.add(path);
  match[1](path).catch(() => started.delete(path));
};

/** The in-app link under an event target, if any. */
export const linkOf = (target: EventTarget | null): string | null => {
  const anchor = target instanceof Element ? target.closest('a[href]') : null;
  return anchor?.getAttribute('href') ?? null;
};
