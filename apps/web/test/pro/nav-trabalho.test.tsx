import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { BackendAuth } from '../../contexts/AuthContext';
import { menu } from '../../copy/cliente/menu';
import { UserType } from '../../types';
import { expectAccessibleScreen } from '../a11y/contract';

const account = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => account.current }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: false }));
const { default: BottomNav } = await import('../../components/BottomNav');
const { default: ProNav } = await import('../../components/pro/ProNav');

// Plan QT-08: inside the work area the bar at the bottom of a phone is the one of who works. The rule itself, page by
// page, is in test/web/nav-jornada.test.tsx.

const backend = (patch: object = {}) =>
  ({ mode: 'backend', user: { id: 'u', name: 'Pessoa', type: UserType.CLIENT, isHealthProfessional: false }, switchRole: () => {}, isAuthenticated: true, loading: false, session: {}, authUser: null, profile: null, provider: { id: 'p' }, isAdmin: false, careAccess: false, ...patch }) as unknown as BackendAuth;
const show = (path: string, auth = backend()) => {
  account.current = auth;
  document.body.innerHTML = '';
  render(<MemoryRouter initialEntries={[path]}><BottomNav /></MemoryRouter>);
  const bar = screen.getByRole('navigation', { name: 'Navegação principal no celular' });
  const links = within(bar).getAllByRole('link');
  return { labels: links.map(link => link.textContent), current: links.filter(link => link.getAttribute('aria-current')).map(link => link.textContent) };
};
const turn = (modes: object) => localStorage.setItem('we-ui-journeys-2', JSON.stringify(modes));
const working = ['Início', 'Pedidos', 'Agenda', 'Ganhos'];
/** The simple bar of whoever has a registration, on the pages of who needs a service. */
const asking = [menu.inicio, menu.trabalho, menu.meusServicos, menu.conta];

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  turn({ trabalho: 'opt_in' });
});

describe('bar of the work area', () => {
  it.each([
    ['/pro', ['Início']],
    ['/pro/pedidos', ['Pedidos']],
    ['/pro/agenda', ['Agenda']],
    ['/pro/ganhos', ['Ganhos']],
    ['/pro/mais', []],
  ])('has the four tabs on %s and marks only the current one', (path, current) => {
    expect(show(path)).toEqual({ labels: working, current });
    expectAccessibleScreen();
  });

  it('gives way to the one of who needs a service, with "Trabalho" for the way in, and stays with it in the account', () => {
    expect(show('/conta').labels).toEqual(working);
    expect(show('/').labels).toEqual(asking);
    expect(show('/conta').labels).toEqual(asking);
    expect(show('/pro').labels).toEqual(working);
    expect(show('/conta').labels).toEqual(working);
  });

  it('is the one of who needs a service for whoever has no registration yet', () => {
    expect(show('/pro/cadastro', backend({ provider: null })).labels).toEqual([menu.inicio, menu.pedirCurto, menu.meusServicos, menu.conta]);
  });

  it('is never shown with the switch off', () => {
    turn({ trabalho: 'off' });
    expect(show('/pro').labels).toEqual(asking);
  });

  // The bar from before the simple menu, for who works on the simple screens and asks for services on the old ones
  it('keeps the old bar outside while the screens of the client are off', () => {
    turn({ trabalho: 'opt_in', cliente: 'off' });
    expect(show('/conta').labels).toEqual(['Início', 'Corridas', 'Trabalho', 'Conta']);
    expect(show('/pro').labels).toEqual(working);
    turn({ trabalho: 'off', cliente: 'off' });
    expect(show('/pro').labels).toEqual(['Início', 'Corridas', 'Painel', 'Conta']);
  });
});

describe('tabs at the top of the work area', () => {
  const tabs = () => {
    account.current = backend();
    render(<MemoryRouter initialEntries={['/pro']}><ProNav /></MemoryRouter>);
    return screen.getByRole('navigation', { name: 'Ferramentas do profissional' });
  };

  it('are the same four, only where neither the bar of the phone nor the menu at the top shows them', () => {
    const nav = tabs();
    expect(within(nav).getAllByRole('link').map(link => link.textContent)).toEqual(working);
    expect(nav).toHaveClass('max-md:hidden', 'xl:hidden');
  });

  it('are the ten of before, on every width, with the switch off', () => {
    turn({ trabalho: 'off' });
    const nav = tabs();
    expect(within(nav).getAllByRole('link')).toHaveLength(10);
    expect(nav).not.toHaveClass('max-md:hidden');
  });
});
