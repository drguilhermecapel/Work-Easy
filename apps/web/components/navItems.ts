import { UserType } from '../types';
import type { AuthContextType } from '../contexts/AuthContext';
import { DEFAULT_SETTINGS } from '../config/features';
import type { Surfaces } from '../config/features';
import { roleModeFor, type RoleMode } from '../lib/roleMode';
import type { NavMode } from '../lib/useSimpleNav';
import { menu } from '../copy/cliente/menu';

export interface NavItem {
  label: string;
  to: string;
  /** Active only on its own page, not on the ones under it. */
  exact?: boolean;
}

export interface NavModel {
  /** Links shown in the menu, in order. */
  items: NavItem[];
  /** Highlighted call to action (becoming a provider), when it applies. */
  cta: NavItem | null;
}

const CATEGORIES: NavItem = { label: 'Categorias', to: '/categorias' };
const WORK_DOOR: NavItem = { label: menu.quero, to: '/para-profissionais' };
const WORK_AREA: NavItem = { label: menu.trabalho, to: '/pro' };

/**
 * Menu for the current account. Without a backend the demo persona decides
 * (the screens are fictitious); with a backend only the real session counts:
 * visitor, client, provider and admin links appear only for who can use them.
 * Access is always enforced by the database; the menu only hides dead ends.
 * The care line is listed only for accounts with careAccess (docs/DECISOES.md, D12).
 * surface_* switches take parts out of the menu without deleting them (plan, decision 1).
 */
export const navModelFor = (
  auth: AuthContextType,
  surfaces: Surfaces = DEFAULT_SETTINGS.surfaces,
  mode: Partial<NavMode> = {},
): NavModel => {
  if (mode.simple && auth.mode !== 'demo') return simpleNavModel(auth, mode.rides);
  if (auth.mode === 'demo') {
    return auth.user.type === UserType.CLIENT
      ? {
          items: [CATEGORIES, { label: 'Buscar', to: '/search' }, { label: 'Meus Pedidos', to: '/dashboard' }, ...(surfaces.ensaio ? [{ label: 'Ensaio de corrida', to: '/corridas' }] : [])],
          cta: { label: 'Sou Profissional', to: '/register-provider' },
        }
      : { items: [{ label: 'Meu Painel', to: '/dashboard' }], cta: null };
  }

  const oldRides: NavItem[] = mode.ridesShown === false ? [] : [{ label: 'Corridas', to: '/corridas' }];
  if (!auth.session) {
    return {
      items: [CATEGORIES, { label: 'Pedir serviço', to: '/pedido' }, ...oldRides],
      cta: WORK_DOOR,
    };
  }

  const items: NavItem[] = auth.provider
    ? [
        { label: 'Área profissional', to: '/pro' },
        { label: 'Pedidos recebidos', to: '/pro/pedidos' },
        { label: 'Agenda', to: '/pro/agenda' },
        { label: 'Atendimentos', to: '/atendimentos' },
        ...(auth.careAccess ? [{ label: 'Cuidado', to: '/pro/plantoes' }] : []),
        { label: 'Pedir serviço', to: '/pedido' },
      ]
    : [
        CATEGORIES,
        { label: 'Pedir serviço', to: '/pedido' },
        { label: 'Meus pedidos', to: '/pedidos' },
        { label: 'Atendimentos', to: '/atendimentos' },
        ...(auth.careAccess ? [{ label: 'Cuidado', to: '/cuidado' }] : []),
      ];

  if (surfaces.staffing) items.push({ label: 'Plantões', to: '/plantoes' });
  items.push(...oldRides);
  if (auth.isAdmin) items.push({ label: 'Administração', to: '/admin' });

  return { items, cta: auth.provider ? null : WORK_DOOR };
};

/**
 * The simple menu (plan SC-01, ui_journeys.cliente): at most 4 destinations and the way to work. Staff shifts, care,
 * administration, prototypes and the rehearsal leave the menu and stay in Minha conta, for whoever has access.
 * "Corrida" is listed only while rides are being taken (DD237): with the network closed, that tap could only end in "not yet".
 */
const simpleNavModel = (auth: AuthContextType, rides = false): NavModel => {
  const ask: NavItem = { label: menu.pedir, to: '/pedido' };
  const ride: NavItem[] = rides ? [{ label: menu.corrida, to: '/corridas' }] : [];
  if (!auth.session) return { items: [ask, ...ride], cta: WORK_DOOR };
  return {
    items: [ask, { label: menu.meusServicos, to: '/meus-servicos' }, ...ride, { label: menu.conta, to: '/conta' }],
    cta: auth.provider ? WORK_AREA : WORK_DOOR,
  };
};

export type BottomNavIcon = 'home' | 'ask' | 'rides' | 'work' | 'orders' | 'account' | 'agenda' | 'money';

export interface BottomNavItem extends NavItem {
  icon: BottomNavIcon;
}

/**
 * The bar at the bottom of a phone screen: at most four destinations, the ones a person goes back
 * to most. Same rule as the menu: the demo persona or the real session decides, and every address
 * is a route that exists for that mode. The demo has no account screen (/profile/me only sends to
 * /dashboard, which is already the third item), so it gets three items.
 */
export const bottomNavFor = (auth: AuthContextType, mode: Partial<NavMode> = {}): BottomNavItem[] => {
  if (mode.simple && auth.mode !== 'demo') return simpleBottomNav(auth, mode.rides);
  const start: BottomNavItem[] = [
    { label: 'Início', to: '/', icon: 'home' },
    ...(mode.ridesShown === false ? [] : [{ label: 'Corridas', to: '/corridas', icon: 'rides' as const }]),
  ];
  if (auth.mode === 'demo') {
    const label = auth.user.type === UserType.CLIENT ? 'Pedidos' : 'Painel';
    return [...start, { label, to: '/dashboard', icon: 'orders' }];
  }
  if (!auth.session) {
    return [...start, { label: 'Pedir', to: '/pedido', icon: 'orders' }, { label: 'Entrar', to: '/entrar', icon: 'account' }];
  }
  const orders: BottomNavItem = auth.provider
    ? { label: mode.work ? menu.trabalho : menu.painel, to: '/pro', icon: 'orders' }
    : { label: 'Pedidos', to: '/pedidos', icon: 'orders' };
  return [...start, orders, { label: 'Conta', to: '/conta', icon: 'account' }];
};

/** Simple mode (plan SC-01). A signed-in person has room for one place besides these three: work, else the ride, else the request. */
const simpleBottomNav = (auth: AuthContextType, rides = false): BottomNavItem[] => {
  const home: BottomNavItem = { label: menu.inicio, to: '/', icon: 'home' };
  const ask: BottomNavItem = { label: menu.pedirCurto, to: '/pedido', icon: 'ask' };
  const ride: BottomNavItem = { label: menu.corrida, to: '/corridas', icon: 'rides' };
  if (!auth.session) return [home, ask, ...(rides ? [ride] : []), { label: menu.entrar, to: '/entrar', icon: 'account' }];
  return [
    home,
    auth.provider ? { ...WORK_AREA, icon: 'work' } : rides ? ride : ask,
    { label: menu.meusServicos, to: '/meus-servicos', icon: 'orders' },
    { label: menu.conta, to: '/conta', icon: 'account' },
  ];
};

/** The work area (plan QT-08): what a professional opens every day. The rest is in /pro/mais. */
export const WORK_NAV: BottomNavItem[] = [
  { label: menu.inicio, to: '/pro', icon: 'home', exact: true },
  { label: menu.pedidosRecebidos, to: '/pro/pedidos', icon: 'orders' },
  { label: menu.agenda, to: '/pro/agenda', icon: 'agenda' },
  { label: menu.ganhos, to: '/pro/ganhos', icon: 'money' },
];

/** The same four at the top, and the account, which the bar has no room for. */
export const WORK_MENU: NavItem[] = [...WORK_NAV, { label: menu.conta, to: '/conta' }];

/** The side of the app a page belongs to: who needs a service or who works. Null where both meet: the account, one booking, the legal texts. */
export const sideOf = (pathname: string): RoleMode | null => {
  if (isNavActive(pathname, '/pro')) return 'profissional';
  return /^\/($|(pedidos?|meus-servicos|search|categorias|servicos|corridas(?!\/(motorista|frota)))(\/|$))/.test(pathname) ? 'cliente' : null;
};

/**
 * Whether the menus are the ones of who works (plan QT-08): in the work area and, with the simple menus, on the pages
 * both sides share when the person comes from it. So there is one "Início" at a time and no mode to choose (DD237).
 */
export const isWorking = (auth: AuthContextType, { simple, work, role }: NavMode, pathname: string): boolean =>
  work && auth.mode === 'backend' && Boolean(auth.provider) && (sideOf(pathname) ?? (simple ? roleModeFor(true, role) : null)) === 'profissional';

/** The home link is exact; every other link is active for its whole section. One request or one booking belongs to the list that leads to it. */
export const isNavActive = (pathname: string, to: string, exact = to === '/'): boolean =>
  pathname === to ||
  (!exact && pathname.startsWith(`${to}/`)) ||
  (to === '/meus-servicos' && /^\/(pedidos|atendimentos)\/./.test(pathname)) ||
  (to === '/pro/agenda' && /^\/atendimentos\/./.test(pathname));
