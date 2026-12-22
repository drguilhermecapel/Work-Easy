import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { BackendAuth } from '../../contexts/AuthContext';
import { bottomNavFor, navModelFor } from '../../components/navItems';
import { DEFAULT_SETTINGS } from '../../config/features';
import { UserType } from '../../types';
import { expectAccessibleScreen } from '../a11y/contract';

const account = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => account.current }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: false }));
const { default: BottomNav } = await import('../../components/BottomNav');

// Plan QT-08: inside the work area the bar at the bottom of a phone is the one of who works.

const backend = (patch: object = {}) =>
  ({ mode: 'backend', user: { id: 'u', name: 'Pessoa', type: UserType.CLIENT, isHealthProfessional: false }, switchRole: () => {}, isAuthenticated: true, loading: false, session: {}, authUser: null, profile: null, provider: { id: 'p' }, isAdmin: false, careAccess: false, ...patch }) as unknown as BackendAuth;
const show = (path: string, auth = backend()) => {
  account.current = auth;
  render(<MemoryRouter initialEntries={[path]}><BottomNav /></MemoryRouter>);
  const bar = screen.getByRole('navigation', { name: 'Navegação principal no celular' });
  const links = within(bar).getAllByRole('link');
  return { labels: links.map(link => link.textContent), current: links.filter(link => link.getAttribute('aria-current')).map(link => link.textContent) };
};
const turn = (modes: object) => localStorage.setItem('we-ui-journeys', JSON.stringify(modes));

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  turn({ trabalho: 'opt_in' });
});

describe('bar of the work area', () => {
  it.each([
    ['/pro', ['Início']],
    ['/pro/pedidos', ['Pedidos']],
    ['/pro/agenda', ['Agenda']],
    ['/pro/recebimentos', ['Ganhos']],
    ['/pro/mais', []],
  ])('has the four tabs on %s and marks only the current one', (path, current) => {
    expect(show(path)).toEqual({ labels: ['Início', 'Pedidos', 'Agenda', 'Ganhos'], current });
    expectAccessibleScreen();
  });

  it('is the usual one outside, with "Trabalho" for the way in', () => {
    expect(show('/conta').labels).toEqual(['Início', 'Corridas', 'Trabalho', 'Conta']);
    expect(bottomNavFor(backend(), true, 'profissional', true).map(item => item.label)).toEqual(['Início', 'Trabalho', 'Pedidos', 'Conta']);
    expect(navModelFor(backend(), DEFAULT_SETTINGS.surfaces, true, 'profissional', true).items[0]).toEqual({ label: 'Trabalho', to: '/pro' });
  });

  it('is the usual one for who has no registration, and on addresses that only look alike', () => {
    expect(show('/pro/cadastro', backend({ provider: null })).labels).toEqual(['Início', 'Corridas', 'Pedidos', 'Conta']);
    expect(show2('/profissoes')).toEqual(['Início', 'Corridas', 'Trabalho', 'Conta']);
  });

  it('does not change with the switch off', () => {
    turn({ trabalho: 'off' });
    expect(show('/pro').labels).toEqual(['Início', 'Corridas', 'Painel', 'Conta']);
  });
});

const show2 = (path: string) => {
  document.body.innerHTML = '';
  return show(path).labels;
};
