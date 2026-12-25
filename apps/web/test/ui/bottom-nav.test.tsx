import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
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
const { default: Navbar } = await import('../../components/Navbar');
const { default: PageStatus } = await import('../../components/PageStatus');
const { default: AppShell } = await import('../../AppShell');

const pairs = (auth: AuthContextType) => bottomNavFor(auth).map(item => [item.label, item.to, item.icon]);

describe('bottomNavFor, the old bar (ui_journeys.cliente off)', () => {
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
  beforeEach(() => localStorage.clear());

  it.each([
    ['demo client', demo(), [['Início', '/'], ['Corridas', '/corridas'], ['Pedidos', '/dashboard']]],
    ['visitor', backend(), [['Início', '/'], ['Pedir', '/pedido'], ['Entrar', '/entrar']]],
    ['client', backend({ session }), [['Início', '/'], ['Pedir', '/pedido'], ['Meus serviços', '/meus-servicos'], ['Minha conta', '/conta']]],
    ['provider', backend({ session, provider }), [['Início', '/'], ['Trabalho', '/pro'], ['Meus serviços', '/meus-servicos'], ['Minha conta', '/conta']]],
  ])('shows the items of the %s and keeps the accessibility contract', (_name, auth, expected) => {
    renderNav(auth);
    expect(links()).toEqual(expected);
    expectAccessibleScreen();
  });

  it('marks only the section of the current page', () => {
    renderNav(backend({ session }), '/pedidos/42');
    const current = within(bar()).getAllByRole('link').filter(link => link.getAttribute('aria-current') === 'page');
    expect(current.map(link => link.textContent)).toEqual(['Meus serviços']);
  });

  it('marks the home only on the home', () => {
    renderNav(backend(), '/');
    expect(within(bar()).getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar()).getByRole('link', { name: 'Pedir' })).not.toHaveAttribute('aria-current');
  });

  it('keeps the bar of the side the person came from on the pages both sides share (DD237)', () => {
    account.current = backend({ session, provider });
    render(
      <MemoryRouter initialEntries={['/pro']}>
        <BottomNav />
        <Link to="/conta">Abrir a conta</Link>
        <Link to="/">Abrir o site</Link>
      </MemoryRouter>,
    );
    const names = () => links().map(([label]) => label);
    expect(names()).toEqual(['Início', 'Pedidos', 'Agenda', 'Ganhos']);
    fireEvent.click(screen.getByRole('link', { name: 'Abrir a conta' }));
    expect(names()).toEqual(['Início', 'Pedidos', 'Agenda', 'Ganhos']);
    fireEvent.click(screen.getByRole('link', { name: 'Abrir o site' }));
    expect(names()).toEqual(['Início', 'Trabalho', 'Meus serviços', 'Minha conta']);
    fireEvent.click(screen.getByRole('link', { name: 'Abrir a conta' }));
    expect(names()).toEqual(['Início', 'Trabalho', 'Meus serviços', 'Minha conta']);
  });

  it('is a phone-only bar, fixed to the bottom, clear of the home indicator, with 44px targets', () => {
    renderNav(backend());
    expect(bar()).toHaveClass('fixed', 'bottom-0', 'md:hidden', 'print:hidden', 'bg-white', 'border-t', 'pb-[env(safe-area-inset-bottom)]');
    for (const link of within(bar()).getAllByRole('link')) expect(link).toHaveClass('min-h-14');
  });

  it('gives each name the width it needs, not equal columns: "Meus serviços" fits one line on a small phone', () => {
    renderNav(backend({ session }));
    for (const place of within(bar()).getAllByRole('listitem')) expect(place).toHaveClass('flex-auto');
  });

  it('stays out of the demo profile, which has its own action bar at the bottom', () => {
    renderNav(demo(), '/profile/1');
    expect(screen.queryByRole('navigation', { name: 'Navegação principal no celular' })).toBeNull();
  });
});

describe('one menu on a phone (DD237)', () => {
  beforeEach(() => localStorage.clear());
  const top = (auth: AuthContextType, path = '/') => {
    account.current = auth;
    render(
      <MemoryRouter initialEntries={[path]}>
        <Navbar />
      </MemoryRouter>,
    );
    return screen.getByRole('button', { name: 'Abrir menu' }).parentElement!;
  };

  it('leaves the menu to the bar at the bottom: the button at the top is only for wider screens', () => {
    for (const auth of [backend(), backend({ session }), backend({ session, provider })]) {
      expect(top(auth)).toHaveClass('max-md:hidden');
      cleanup();
    }
    expect(top(demo())).not.toHaveClass('max-md:hidden');
  });

  it('gives who works the account at the top, the only place of theirs without room in the bar', () => {
    const phoneLink = () => screen.getAllByRole('link', { name: 'Minha conta' }).filter(link => link.classList.contains('md:hidden'));
    top(backend({ session, provider }), '/pro/agenda');
    expect(phoneLink().map(link => link.getAttribute('href'))).toEqual(['/conta']);
    cleanup();
    top(backend({ session, provider }), '/');
    expect(phoneLink()).toEqual([]);
  });

  it('gives every place at the top 44 px to tap, also in the list that opens on a tablet', () => {
    for (const auth of [backend(), backend({ session }), backend({ session, provider })]) {
      fireEvent.click(within(top(auth)).getByRole('button', { name: 'Abrir menu' }));
      for (const place of screen.getAllByRole('link')) expect(place).toHaveClass('min-h-11');
      cleanup();
    }
  });
});

describe('PageStatus', () => {
  it('keeps the plain line by default', () => {
    const { container } = render(<PageStatus />);
    expect(container.innerHTML).toBe('<div role="status" class="py-24 text-center text-base text-gray-600">Carregando…</div>');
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
  const header = () => screen.getByRole('navigation', { name: 'Principal' }).querySelector('.h-14');
  const at = (path: string) => {
    account.current = demo();
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AppShell />
      </MemoryRouter>,
    );
  };

  it('is the compact one on every rides screen and on the trip of a booking', () => {
    for (const path of ['/corridas', '/motorista', '/corridas/motorista', '/corridas/grupos', '/corridas/empresa', '/corridas/frota', '/corridas/modalidades', '/corridas/convite', '/atendimentos/abc/mobilidade']) {
      const { unmount } = at(path);
      expect(header(), path).not.toBeNull();
      unmount();
    }
  });

  it('is the one of the site elsewhere', () => {
    for (const path of ['/', '/pedidos', '/corridasx', '/atendimentos/abc']) {
      const { unmount } = at(path);
      expect(header(), path).toBeNull();
      unmount();
    }
  });
});
