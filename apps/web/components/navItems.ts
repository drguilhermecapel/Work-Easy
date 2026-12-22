import { UserType } from '../types';
import type { AuthContextType } from '../contexts/AuthContext';
import { DEFAULT_SETTINGS } from '../config/features';
import type { Surfaces } from '../config/features';
import { roleModeFor, type RoleMode } from '../lib/roleMode';
import { menu } from '../copy/cliente/menu';

export interface NavItem {
  label: string;
  to: string;
}

export interface NavModel {
  /** Links shown in the menu, in order. */
  items: NavItem[];
  /** Highlighted call to action (becoming a provider), when it applies. */
  cta: NavItem | null;
}

const CATEGORIES: NavItem = { label: 'Categorias', to: '/categorias' };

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
  simple = false,
  role: RoleMode | null = null,
  work = false,
): NavModel => {
  if (simple && auth.mode !== 'demo') return simpleNavModel(auth, role, work);
  if (auth.mode === 'demo') {
    return auth.user.type === UserType.CLIENT
      ? {
          items: [CATEGORIES, { label: 'Buscar', to: '/search' }, { label: 'Meus Pedidos', to: '/dashboard' }, ...(surfaces.ensaio ? [{ label: 'Ensaio de corrida', to: '/corridas' }] : [])],
          cta: { label: 'Sou Profissional', to: '/register-provider' },
        }
      : { items: [{ label: 'Meu Painel', to: '/dashboard' }], cta: null };
  }

  if (!auth.session) {
    return {
      items: [CATEGORIES, { label: 'Pedir serviço', to: '/pedido' }, { label: 'Corridas', to: '/corridas' }],
      cta: { label: 'Quero trabalhar', to: '/para-profissionais' },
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
  items.push({ label: 'Corridas', to: '/corridas' });
  if (auth.isAdmin) items.push({ label: 'Administração', to: '/admin' });

  return { items, cta: auth.provider ? null : { label: 'Quero trabalhar', to: '/para-profissionais' } };
};

/**
 * The simple menu (plan SC-01, ui_journeys.cliente): at most 4 destinations. Staff shifts, care, administration,
 * prototypes and the rehearsal leave the menu and stay in Minha conta > Mais, for whoever has access.
 */
const simpleNavModel = (auth: AuthContextType, stored: RoleMode | null, work: boolean): NavModel => {
  if (!auth.session) {
    return { items: [{ label: menu.pedir, to: '/pedido' }, { label: menu.corrida, to: '/corridas' }], cta: { label: menu.quero, to: '/para-profissionais' } };
  }
  if (roleModeFor(Boolean(auth.provider), stored) === 'profissional') {
    return {
      items: [{ label: work ? menu.trabalho : menu.painel, to: '/pro' }, { label: menu.pedidosRecebidos, to: '/pro/pedidos' }, { label: menu.agenda, to: '/pro/agenda' }, { label: menu.conta, to: '/conta' }],
      cta: null,
    };
  }
  return {
    items: [{ label: menu.pedir, to: '/pedido' }, { label: menu.meusServicos, to: '/meus-servicos' }, { label: menu.corrida, to: '/corridas' }, { label: menu.conta, to: '/conta' }],
    cta: auth.provider ? null : { label: menu.quero, to: '/para-profissionais' },
  };
};

export type BottomNavIcon = 'home' | 'rides' | 'orders' | 'account' | 'agenda' | 'money';

export interface BottomNavItem extends NavItem {
  icon: BottomNavIcon;
}

/**
 * The bar at the bottom of a phone screen: at most four destinations, the ones a person goes back
 * to most. Same rule as the menu: the demo persona or the real session decides, and every address
 * is a route that exists for that mode. The demo has no account screen (/profile/me only sends to
 * /dashboard, which is already the third item), so it gets three items.
 */
export const bottomNavFor = (auth: AuthContextType, simple = false, role: RoleMode | null = null, work = false): BottomNavItem[] => {
  if (simple && auth.mode !== 'demo') return simpleBottomNav(auth, role, work);
  const start: BottomNavItem[] = [
    { label: 'Início', to: '/', icon: 'home' },
    { label: 'Corridas', to: '/corridas', icon: 'rides' },
  ];
  if (auth.mode === 'demo') {
    const label = auth.user.type === UserType.CLIENT ? 'Pedidos' : 'Painel';
    return [...start, { label, to: '/dashboard', icon: 'orders' }];
  }
  if (!auth.session) {
    return [...start, { label: 'Pedir', to: '/pedido', icon: 'orders' }, { label: 'Entrar', to: '/entrar', icon: 'account' }];
  }
  const orders: BottomNavItem = auth.provider
    ? { label: work ? menu.trabalho : menu.painel, to: '/pro', icon: 'orders' }
    : { label: 'Pedidos', to: '/pedidos', icon: 'orders' };
  return [...start, orders, { label: 'Conta', to: '/conta', icon: 'account' }];
};

/** Simple mode (plan SC-01): visitor 3 items, signed in 4. */
const simpleBottomNav = (auth: AuthContextType, stored: RoleMode | null, work: boolean): BottomNavItem[] => {
  const home: BottomNavItem = { label: menu.inicio, to: '/', icon: 'home' };
  const rides: BottomNavItem = { label: menu.corrida, to: '/corridas', icon: 'rides' };
  if (!auth.session) return [home, rides, { label: menu.entrar, to: '/entrar', icon: 'account' }];
  const account: BottomNavItem = { label: menu.conta, to: '/conta', icon: 'account' };
  if (roleModeFor(Boolean(auth.provider), stored) === 'profissional') {
    return [home, { label: work ? menu.trabalho : menu.painel, to: '/pro', icon: 'orders' }, { label: menu.pedidosRecebidos, to: '/pro/pedidos', icon: 'orders' }, account];
  }
  return [home, rides, { label: menu.meusServicos, to: '/meus-servicos', icon: 'orders' }, account];
};

/** The work area (plan QT-08): what a professional opens every day. The rest is in /pro/mais. */
export const WORK_NAV: BottomNavItem[] = [
  { label: menu.inicio, to: '/pro', icon: 'home' },
  { label: menu.pedidosRecebidos, to: '/pro/pedidos', icon: 'orders' },
  { label: menu.agenda, to: '/pro/agenda', icon: 'agenda' },
  { label: menu.ganhos, to: '/pro/recebimentos', icon: 'money' },
];

/** The home link is exact; every other link is active for its whole section. */
export const isNavActive = (pathname: string, to: string): boolean =>
  to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
