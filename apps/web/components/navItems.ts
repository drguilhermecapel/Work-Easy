import { UserType } from '../types';
import type { AuthContextType } from '../contexts/AuthContext';
import { DEFAULT_SETTINGS } from '../config/features';
import type { Surfaces } from '../config/features';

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
export const navModelFor = (auth: AuthContextType, surfaces: Surfaces = DEFAULT_SETTINGS.surfaces): NavModel => {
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
      cta: { label: 'Sou profissional', to: '/pro/cadastro' },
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

  return { items, cta: auth.provider ? null : { label: 'Sou profissional', to: '/pro/cadastro' } };
};

export type BottomNavIcon = 'home' | 'rides' | 'orders' | 'account';

export interface BottomNavItem extends NavItem {
  icon: BottomNavIcon;
}

/**
 * The bar at the bottom of a phone screen: at most four destinations, the ones a person goes back
 * to most. Same rule as the menu: the demo persona or the real session decides, and every address
 * is a route that exists for that mode. The demo has no account screen (/profile/me only sends to
 * /dashboard, which is already the third item), so it gets three items.
 */
export const bottomNavFor = (auth: AuthContextType): BottomNavItem[] => {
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
    ? { label: 'Painel', to: '/pro', icon: 'orders' }
    : { label: 'Pedidos', to: '/pedidos', icon: 'orders' };
  return [...start, orders, { label: 'Conta', to: '/conta', icon: 'account' }];
};

/** The home link is exact; every other link is active for its whole section. */
export const isNavActive = (pathname: string, to: string): boolean =>
  to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`);
