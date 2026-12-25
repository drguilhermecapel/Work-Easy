import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import type { AuthContextType, BackendAuth } from '../../contexts/AuthContext';
import { WORK_MENU, WORK_NAV, bottomNavFor, isNavActive, isWorking, navModelFor } from '../../components/navItems';
import { DEFAULT_SETTINGS } from '../../config/features';
import type { NavMode } from '../../lib/useSimpleNav';
import { buildServiceList } from '../../pages/cliente/meusServicosList';
import { UserType } from '../../types';
import { isPrototypePath } from '../../pages/prototype/paths';

// Only the demo page test reads the account from the hook
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ mode: 'demo', isAuthenticated: true, loading: false }) }));

const persona = { id: 'u', name: 'Pessoa', type: UserType.CLIENT, isHealthProfessional: false };
const backend = (patch: Partial<BackendAuth> = {}) =>
  ({ mode: 'backend', user: persona, switchRole: () => {}, isAuthenticated: false, loading: false, session: null, authUser: null, profile: null, provider: null, isAdmin: false, careAccess: false, ...patch }) as BackendAuth;
const demo = { mode: 'demo', user: persona, switchRole: () => {}, isAuthenticated: true, loading: false } as AuthContextType;
const session = {} as Session;
const provider = { id: 'p' } as BackendAuth['provider'];
const everything = { ...DEFAULT_SETTINGS.surfaces, staffing: true, ensaio: true };
const HIDDEN = ['/plantoes', '/cuidado', '/pro/plantoes', '/admin', '/pedidos/projeto', '/dashboard', '/search', '/register-provider', '/corridas/ensaio'];

/** The simple menus as the server and the device ask for them; rides closed unless the test opens them. */
const SIMPLE: NavMode = { simple: true, work: true, role: null, rides: false, ridesShown: false };
const OPEN: NavMode = { ...SIMPLE, rides: true, ridesShown: true };
const bottom = (auth: AuthContextType, mode = SIMPLE) => bottomNavFor(auth, mode).map(item => [item.label, item.to]);
const top = (auth: AuthContextType, mode = SIMPLE) => {
  const nav = navModelFor(auth, everything, mode);
  return [...nav.items, ...(nav.cta ? [nav.cta] : [])].map(item => item.to);
};

describe('simple menu (plan SC-01, ui_journeys.cliente)', () => {
  it('gives a visitor the request, and the ride only while rides are being taken (DD237)', () => {
    expect(bottom(backend())).toEqual([['Início', '/'], ['Pedir', '/pedido'], ['Entrar', '/entrar']]);
    expect(top(backend())).toEqual(['/pedido', '/para-profissionais']);
    expect(bottom(backend(), OPEN)).toEqual([['Início', '/'], ['Pedir', '/pedido'], ['Corrida', '/corridas'], ['Entrar', '/entrar']]);
    expect(top(backend(), OPEN)).toEqual(['/pedido', '/corridas', '/para-profissionais']);
  });

  it('gives a signed-in client 4, with Meus serviços', () => {
    expect(bottom(backend({ session }))).toEqual([['Início', '/'], ['Pedir', '/pedido'], ['Meus serviços', '/meus-servicos'], ['Minha conta', '/conta']]);
    expect(top(backend({ session }))).toEqual(['/pedido', '/meus-servicos', '/conta', '/para-profissionais']);
    expect(bottom(backend({ session }), OPEN).map(([, to]) => to)).toEqual(['/', '/corridas', '/meus-servicos', '/conta']);
    expect(top(backend({ session }), OPEN)).toEqual(['/pedido', '/meus-servicos', '/corridas', '/conta', '/para-profissionais']);
  });

  it('gives whoever has a registration the way to the work area instead of the invitation to work', () => {
    const pro = backend({ session, provider });
    expect(bottom(pro)).toEqual([['Início', '/'], ['Trabalho', '/pro'], ['Meus serviços', '/meus-servicos'], ['Minha conta', '/conta']]);
    expect(bottom(pro, OPEN)).toEqual(bottom(pro));
    expect(top(pro)).toEqual(['/pedido', '/meus-servicos', '/conta', '/pro']);
  });

  it('never lists staff shifts, care, administration, prototypes or the rehearsal, whatever the access', () => {
    const accounts = [backend(), backend({ session, isAdmin: true, careAccess: true }), backend({ session, provider, isAdmin: true, careAccess: true })];
    for (const auth of accounts) {
      for (const mode of [SIMPLE, OPEN]) {
        expect(bottomNavFor(auth, mode).length).toBeLessThanOrEqual(4);
        expect(navModelFor(auth, everything, mode).items.length).toBeLessThanOrEqual(4);
        expect(top(auth, mode).filter(to => HIDDEN.includes(to) || isPrototypePath(to))).toEqual([]);
      }
    }
  });

  it('leaves the demo and the switch off exactly as before', () => {
    expect(bottomNavFor(demo, OPEN)).toEqual(bottomNavFor(demo));
    expect(navModelFor(backend({ session }), everything, { ...OPEN, simple: false })).toEqual(navModelFor(backend({ session }), everything));
  });
});

describe('menus of who works (plan QT-08 and DD237)', () => {
  const pro = backend({ session, provider });
  const working = (path: string, mode: Partial<NavMode> = {}, auth: AuthContextType = pro) => isWorking(auth, { ...SIMPLE, ...mode }, path);

  it('are the ones of the side the page belongs to, whatever was used last', () => {
    for (const role of [null, 'cliente', 'profissional'] as const) {
      for (const path of ['/pro', '/pro/agenda', '/pro/mais']) expect(working(path, { role }), path).toBe(true);
      for (const path of ['/', '/pedido', '/pedidos/42', '/meus-servicos', '/search', '/categorias/limpeza', '/servicos/diarista', '/corridas']) {
        expect(working(path, { role }), path).toBe(false);
      }
    }
  });

  it('stay on the pages both sides share for whoever came from the work area', () => {
    for (const path of ['/conta', '/atendimentos/42', '/motorista', '/corridas/motorista', '/corridas/frota', '/sac', '/profissoes']) {
      expect(working(path), path).toBe(true);
      expect(working(path, { role: 'profissional' }), path).toBe(true);
      expect(working(path, { role: 'cliente' }), path).toBe(false);
    }
  });

  it('are never shown without a registration, nor with the journey of who works off', () => {
    expect(working('/pro', {}, backend({ session }))).toBe(false);
    expect(working('/pro', {}, demo)).toBe(false);
    expect(working('/pro', { work: false })).toBe(false);
    // With the old menus, only inside the work area, as before
    expect([working('/pro', { simple: false }), working('/conta', { simple: false })]).toEqual([true, false]);
  });

  it('have one "Início", which is only its own page, and the account at the top', () => {
    expect(WORK_MENU.map(item => [item.label, item.to])).toEqual([
      ['Início', '/pro'], ['Pedidos', '/pro/pedidos'], ['Agenda', '/pro/agenda'], ['Ganhos', '/pro/ganhos'], ['Minha conta', '/conta'],
    ]);
    const current = (path: string) => WORK_NAV.filter(item => isNavActive(path, item.to, item.exact)).map(item => item.label);
    expect([current('/pro'), current('/pro/agenda'), current('/atendimentos/42'), current('/pro/mais')]).toEqual([['Início'], ['Agenda'], ['Agenda'], []]);
  });

  it('mark Meus serviços on the screen of one request or one booking', () => {
    const current = (path: string) => bottomNavFor(backend({ session }), SIMPLE).filter(item => isNavActive(path, item.to, item.exact)).map(item => item.label);
    expect([current('/pedidos/42'), current('/atendimentos/42'), current('/pedido')]).toEqual([['Meus serviços'], ['Meus serviços'], ['Pedir']]);
  });
});

describe('Meus serviços list', () => {
  const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T12:00:00Z`;

  it('puts what needs the person first, then what is going on, then what ended, newest first', () => {
    const list = buildServiceList(
      [
        { id: 'r-aberto', occupation_slug: 'diarista', status: 'open', created_at: at(20) },
        { id: 'r-fechado', occupation_slug: 'diarista', status: 'closed', created_at: at(21) },
      ],
      [
        { id: 'b-pagar', occupation_slug: 'passadeira', status: 'accepted', created_at: at(10), role: 'client' },
        { id: 'b-andamento', occupation_slug: 'diarista', status: 'in_progress', created_at: at(22), role: 'client' },
        { id: 'b-avaliar', occupation_slug: 'diarista', status: 'completed', created_at: at(15), role: 'client' },
        { id: 'b-como-pro', occupation_slug: 'diarista', status: 'accepted', created_at: at(23), role: 'provider' },
      ],
    );
    expect(list.map(item => item.id)).toEqual(['b-avaliar', 'b-pagar', 'b-andamento', 'r-aberto', 'r-fechado']);
    expect(list[0]).toMatchObject({ group: 'voce', next: 'completed', to: '/atendimentos/b-avaliar' });
    expect(list.find(item => item.id === 'r-aberto')).toMatchObject({ kind: 'pedido', to: '/pedidos/r-aberto', next: null });
  });
});

describe('Meus serviços in the demo', () => {
  it('says the list is not available instead of showing an empty one', async () => {
    const { default: MeusServicos } = await import('../../pages/cliente/MeusServicos');
    render(
      <MemoryRouter>
        <MeusServicos />
      </MemoryRouter>,
    );
    expect(screen.getByText('Meus serviços ainda não disponível')).toBeInTheDocument();
  });
});
