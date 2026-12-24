import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { Session } from '@supabase/supabase-js';
import type { AuthContextType, BackendAuth } from '../../contexts/AuthContext';
import { bottomNavFor, navModelFor } from '../../components/navItems';
import { DEFAULT_SETTINGS } from '../../config/features';
import { roleModeFor } from '../../lib/roleMode';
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

const bottom = (auth: AuthContextType, role: 'cliente' | 'profissional' | null = null) => bottomNavFor(auth, true, role).map(item => [item.label, item.to]);
const top = (auth: AuthContextType, role: 'cliente' | 'profissional' | null = null) => {
  const nav = navModelFor(auth, everything, true, role);
  return [...nav.items, ...(nav.cta ? [nav.cta] : [])].map(item => item.to);
};

describe('simple menu (plan SC-01, ui_journeys.cliente)', () => {
  it('gives a visitor 3 destinations at the bottom', () => {
    expect(bottom(backend())).toEqual([['Início', '/'], ['Corrida', '/corridas'], ['Entrar', '/entrar']]);
    expect(top(backend())).toEqual(['/pedido', '/corridas', '/para-profissionais']);
  });

  it('gives a signed-in client 4, with Meus serviços', () => {
    expect(bottom(backend({ session }))).toEqual([['Início', '/'], ['Corrida', '/corridas'], ['Meus serviços', '/meus-servicos'], ['Conta', '/conta']]);
    expect(top(backend({ session }))).toEqual(['/pedido', '/meus-servicos', '/corridas', '/conta', '/para-profissionais']);
  });

  it('follows the role a professional chose on the device', () => {
    const pro = backend({ session, provider });
    expect(bottom(pro).map(([, to]) => to)).toEqual(['/', '/pro', '/pro/pedidos', '/conta']);
    expect(bottom(pro, 'cliente').map(([, to]) => to)).toEqual(['/', '/corridas', '/meus-servicos', '/conta']);
    expect(top(pro, 'cliente')).not.toContain('/para-profissionais');
    expect(roleModeFor(false, 'profissional')).toBe('cliente');
  });

  it('never lists staff shifts, care, administration, prototypes or the rehearsal, whatever the access', () => {
    const accounts = [backend(), backend({ session, isAdmin: true, careAccess: true }), backend({ session, provider, isAdmin: true, careAccess: true })];
    for (const auth of accounts) {
      for (const role of ['cliente', 'profissional', null] as const) {
        expect(bottomNavFor(auth, true, role).length).toBeLessThanOrEqual(4);
        expect(navModelFor(auth, everything, true, role).items.length).toBeLessThanOrEqual(4);
        expect(top(auth, role).filter(to => HIDDEN.includes(to) || isPrototypePath(to))).toEqual([]);
      }
    }
  });

  it('leaves the demo and the switch off exactly as before', () => {
    expect(bottomNavFor(demo, true)).toEqual(bottomNavFor(demo));
    expect(navModelFor(backend({ session }), everything, false)).toEqual(navModelFor(backend({ session }), everything));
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
