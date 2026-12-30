import { UserType } from '../types';
import type { AuthContextType } from '../contexts/AuthContext';
import { roleModeFor, type RoleMode } from '../lib/roleMode';
import type { NavMode } from '../lib/useNavMode';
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

const WORK_DOOR: NavItem = { label: menu.quero, to: '/para-profissionais' };
const WORK_AREA: NavItem = { label: menu.trabalho, to: '/pro' };

/**
 * Menu for the current account. Without a backend the demo persona decides (the screens are fictitious). With one, only
 * the real session counts, and the menu has at most 4 destinations and the way to work (plan SC-01): staff shifts, care
 * and administration stay in Minha conta, for whoever has access. "Corrida" is listed only while rides are being taken
 * (DD237): with the network closed, that tap could only end in "not yet". Access is always enforced by the database;
 * the menu only hides dead ends.
 */
export const navModelFor = (auth: AuthContextType, mode: Partial<NavMode> = {}): NavModel => {
  if (auth.mode === 'demo') {
    return auth.user.type === UserType.CLIENT
      ? {
          items: [{ label: 'Categorias', to: '/categorias' }, { label: 'Buscar', to: '/search' }, { label: 'Meus Pedidos', to: '/dashboard' }],
          cta: { label: 'Sou Profissional', to: '/register-provider' },
        }
      : { items: [{ label: 'Meu Painel', to: '/dashboard' }], cta: null };
  }
  const ask: NavItem = { label: menu.pedir, to: '/pedido' };
  const ride: NavItem[] = mode.rides ? [{ label: menu.corrida, to: '/corridas' }] : [];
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
 * /dashboard, which is already the third item), so it gets three items. A signed-in person has room
 * for one place besides the other three: work, else the ride, else the request.
 */
export const bottomNavFor = (auth: AuthContextType, mode: Partial<NavMode> = {}): BottomNavItem[] => {
  const home: BottomNavItem = { label: menu.inicio, to: '/', icon: 'home' };
  if (auth.mode === 'demo') {
    return [
      home,
      ...(mode.ridesShown === false ? [] : [{ label: 'Corridas', to: '/corridas', icon: 'rides' as const }]),
      { label: auth.user.type === UserType.CLIENT ? 'Pedidos' : 'Painel', to: '/dashboard', icon: 'orders' },
    ];
  }
  const ask: BottomNavItem = { label: menu.pedirCurto, to: '/pedido', icon: 'ask' };
  const ride: BottomNavItem = { label: menu.corrida, to: '/corridas', icon: 'rides' };
  if (!auth.session) return [home, ask, ...(mode.rides ? [ride] : []), { label: menu.entrar, to: '/entrar', icon: 'account' }];
  return [
    home,
    auth.provider ? { ...WORK_AREA, icon: 'work' } : mode.rides ? ride : ask,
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
 * Whether the menus are the ones of who works (plan QT-08): in the work area and, when the person comes from it, on the
 * pages both sides share. So there is one "Início" at a time and no mode to choose (DD237).
 */
export const isWorking = (auth: AuthContextType, role: RoleMode | null, pathname: string): boolean =>
  auth.mode === 'backend' && Boolean(auth.provider) && (sideOf(pathname) ?? roleModeFor(true, role)) === 'profissional';

/** The home link is exact; every other link is active for its whole section. One request or one booking belongs to the list that leads to it. */
export const isNavActive = (pathname: string, to: string, exact = to === '/'): boolean =>
  pathname === to ||
  (!exact && pathname.startsWith(`${to}/`)) ||
  (to === '/meus-servicos' && /^\/(pedidos|atendimentos)\/./.test(pathname)) ||
  (to === '/pro/agenda' && /^\/atendimentos\/./.test(pathname));
