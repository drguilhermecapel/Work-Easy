import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import type { AuthContextType, BackendAuth } from '../../contexts/AuthContext';
import { bottomNavFor } from '../../components/navItems';
import { UserType } from '../../types';
import { expectAccessibleScreen } from '../a11y/contract';

const persona = { id: 'u', name: 'Pessoa', type: UserType.CLIENT, isHealthProfessional: false };
const demo = (type: UserType = UserType.CLIENT) =>
  ({ mode: 'demo', user: { ...persona, type }, switchRole: () => {}, isAuthenticated: true, loading: false }) as AuthContextType;
const backend = (patch: Partial<BackendAuth> = {}) =>
  ({ mode: 'backend', user: persona, switchRole: () => {}, isAuthenticated: false, loading: false, session: null, authUser: null, profile: null, provider: null, isAdmin: false, careAccess: false, ...patch }) as BackendAuth;
const session = {} as Session;
const provider = { id: 'p' } as BackendAuth['provider'];

// The component reads the account from the hook; each test picks the account
const account = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => account.current }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: false }));

const { default: BottomNav } = await import('../../components/BottomNav');
const { default: PageStatus } = await import('../../components/PageStatus');
const { default: AppShell } = await import('../../AppShell');

const pairs = (auth: AuthContextType) => bottomNavFor(auth).map(item => [item.label, item.to, item.icon]);

describe('bottomNavFor', () => {
  it('gives the demo client the home, the rides and the fictitious requests', () => {
    expect(pairs(demo())).toEqual([['Início', '/', 'home'], ['Corridas', '/corridas', 'rides'], ['Pedidos', '/dashboard', 'orders']]);
    expect(pairs(demo(UserType.PROVIDER)).at(-1)).toEqual(['Painel', '/dashboard', 'orders']);
  });

  it('gives a visitor the request form and the sign-in', () => {
    expect(pairs(backend())).toEqual([['Início', '/', 'home'], ['Corridas', '/corridas', 'rides'], ['Pedir', '/pedido', 'orders'], ['Entrar', '/entrar', 'account']]);
  });

  it('gives a signed-in client the requests and the account', () => {
    expect(pairs(backend({ session }))).toEqual([['Início', '/', 'home'], ['Corridas', '/corridas', 'rides'], ['Pedidos', '/pedidos', 'orders'], ['Conta', '/conta', 'account']]);
  });

  it('gives a provider the Pro panel and the account', () => {
    expect(pairs(backend({ session, provider }))).toEqual([['Início', '/', 'home'], ['Corridas', '/corridas', 'rides'], ['Painel', '/pro', 'orders'], ['Conta', '/conta', 'account']]);
  });

  it('never has more than four items, nor a prototype address with a backend', () => {
    for (const auth of [demo(), demo(UserType.PROVIDER), backend(), backend({ session }), backend({ session, provider, isAdmin: true, careAccess: true })]) {
      expect(bottomNavFor(auth).length).toBeLessThanOrEqual(4);
    }
    for (const auth of [backend(), backend({ session }), backend({ session, provider })]) {
      for (const { to } of bottomNavFor(auth)) expect(['/dashboard', '/profile/me', '/search']).not.toContain(to);
    }
  });
});

const renderNav = (auth: AuthContextType, path = '/') => {
  account.current = auth;
  return render(
    <MemoryRouter initialEntries={[path]}>
      <BottomNav />
    </MemoryRouter>,
  );
};
const bar = () => screen.getByRole('navigation', { name: 'Navegação principal no celular' });
const links = () => within(bar()).getAllByRole('link').map(link => [link.textContent, link.getAttribute('href')]);

describe('BottomNav', () => {
  it.each([
    ['demo client', demo(), [['Início', '/'], ['Corridas', '/corridas'], ['Pedidos', '/dashboard']]],
    ['visitor', backend(), [['Início', '/'], ['Corridas', '/corridas'], ['Pedir', '/pedido'], ['Entrar', '/entrar']]],
    ['client', backend({ session }), [['Início', '/'], ['Corridas', '/corridas'], ['Pedidos', '/pedidos'], ['Conta', '/conta']]],
    ['provider', backend({ session, provider }), [['Início', '/'], ['Corridas', '/corridas'], ['Painel', '/pro'], ['Conta', '/conta']]],
  ])('shows the items of the %s and keeps the accessibility contract', (_name, auth, expected) => {
    renderNav(auth);
    expect(links()).toEqual(expected);
    expectAccessibleScreen();
  });

  it('marks only the section of the current page', () => {
    renderNav(backend({ session }), '/pedidos/42');
    const current = within(bar()).getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'page');
    expect(current.map(link => link.textContent)).toEqual(['Pedidos']);
  });

  it('marks the home only on the home', () => {
    renderNav(backend(), '/');
    expect(within(bar()).getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Corridas' })).not.toHaveAttribute('aria-current');
  });

  it('is a phone-only bar, fixed to the bottom, clear of the home indicator, with 44px targets', () => {
    renderNav(backend());
    expect(bar()).toHaveClass('fixed', 'bottom-0', 'md:hidden', 'print:hidden', 'bg-white', 'border-t', 'pb-[env(safe-area-inset-bottom)]');
    for (const link of within(bar()).getAllByRole('link')) expect(link).toHaveClass('min-h-14');
  });

  it('stays out of the demo profile, which has its own action bar at the bottom', () => {
    renderNav(demo(), '/profile/1');
    expect(screen.queryByRole('navigation', { name: 'Navegação principal no celular' })).toBeNull();
  });
});

describe('PageStatus', () => {
  it('keeps the plain line by default', () => {
    const { container } = render(<PageStatus />);
    expect(container.innerHTML).toBe('<div role="status" class="py-24 text-center text-gray-500 text-sm">Carregando…</div>');
  });

  it('draws a page outline that only says "Carregando…" to screen readers', () => {
    const { container } = render(<PageStatus variant="skeleton" />);
    expect(container.children).toHaveLength(1);
    const status = screen.getByRole('status');
    expect(status).toBe(container.firstElementChild);
    expect(status).toHaveTextContent(/^Carregando…$/);
    expect(within(status).getByText('Carregando…')).toHaveClass('sr-only');
    const blocks = status.querySelectorAll('[aria-hidden="true"].animate-pulse');
    expect(blocks).toHaveLength(4);
    expectAccessibleScreen();
  });
});

describe('AppShell on a phone', () => {
  it('shows the skeleton as the only child of <main>, then the footer, then the bottom bar', () => {
    account.current = demo();
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <AppShell />
      </MemoryRouter>,
    );
    // The contract of the rule in index.css that hides the footer while a page loads
    expect(readFileSync(resolve(__dirname, '../../index.css'), 'utf8')).toContain("main:has(> [role='status']:only-child) + footer");
    const main = container.querySelector('main')!;
    expect(main.children).toHaveLength(1);
    expect(main.firstElementChild).toHaveAttribute('role', 'status');
    expect(main.firstElementChild?.querySelector('.animate-pulse')).not.toBeNull();
    expect(container.querySelector("main:has(> [role='status']:only-child) + footer")).toBe(main.nextElementSibling);
    expect(main.nextElementSibling?.tagName).toBe('FOOTER');
    expect(main.nextElementSibling?.nextElementSibling).toBe(bar());
    // Room for the bar under the footer
    expect(container.firstElementChild).toHaveClass('max-md:pb-14');
  });
});

describe('AppShell header', () => {
  const mark = () => screen.queryByText('Mobilidade', { selector: 'span' });
  const at = (path: string) => {
    account.current = demo();
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell />
      </MemoryRouter>,
    );
  };

  it('shows the Mobilidade mark on every rides screen and on the trip of a booking', () => {
    for (const path of ['/corridas', '/motorista', '/corridas/motorista', '/corridas/grupos', '/corridas/empresa', '/corridas/frota', '/corridas/modalidades', '/corridas/convite', '/atendimentos/abc/mobilidade']) {
      const { unmount } = at(path);
      expect(mark(), path).not.toBeNull();
      unmount();
    }
  });

  it('keeps the site header elsewhere', () => {
    for (const path of ['/', '/pedidos', '/corridasx', '/atendimentos/abc']) {
      const { unmount } = at(path);
      expect(mark(), path).toBeNull();
      unmount();
    }
  });
});
