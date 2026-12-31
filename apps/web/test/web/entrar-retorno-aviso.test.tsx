import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { profileRow, type FakeSupabase, type TableCall } from './fakeSupabase';

// FD-09: a notice link opened without a session (e-mail, WhatsApp button) lands on the item right after the
// sign-in. The item screens are wrapped in RequireSession, which sends the visitor to /entrar?next=<path>, and
// Entrar honours `next` through safeNext.
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('./fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const { default: RequireSession } = await import('../../components/RequireSession');
const { refreshPublicSettings } = await import('../../config/features');
const { CONSENT_VERSIONS } = await import('../../config/legal');
const { REQUIRED_CONSENTS } = await import('../../services/account');
const { routeFor } = await import('../../supabase/functions/_shared/notifications');
const fake = supabase as unknown as FakeSupabase;

const BOOKING = '33333333-3333-4333-8333-333333333333';
const REQUEST = '8f3c2a10-1111-4111-8111-111111111111';

function Where() {
  const location = useLocation();
  return <output data-testid="where">{`${location.pathname}${location.search}${location.hash}`}</output>;
}

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/entrar" element={<><Entrar /><Where /></>} />
          <Route path="/atendimentos/:id" element={<RequireSession><p>Tela do atendimento</p></RequireSession>} />
          <Route path="/pedidos/:id" element={<RequireSession><p>Tela do pedido</p></RequireSession>} />
          <Route path="/pro/ganhos" element={<RequireSession><Where /></RequireSession>} />
          <Route path="/pro/cadastro" element={<RequireSession><p>Tela do cadastro</p></RequireSession>} />
          <Route path="/" element={<p>Página inicial</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

describe('a notice link opened without a session (plan FD-09)', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    refreshPublicSettings();
    fake.reset();
    fake.tables = {
      platform_settings: () => ({ data: [], error: null }),
      profiles: (call: TableCall) => ({ data: call.op === 'select' ? profileRow('user-1') : null, error: null }),
      providers: () => ({ data: null, error: null }),
      // Who already accepted the current texts: the sign-in has nothing more to ask
      consents: () => ({
        data: REQUIRED_CONSENTS.map(purpose => ({ id: purpose, user_id: 'user-1', purpose, version: CONSENT_VERSIONS[purpose], granted: true, at: '2030-01-01T10:00:00Z' })),
        error: null,
      }),
    };
    fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
  });

  it.each([
    ['pagamento_recebido', { booking_id: BOOKING }, 'Tela do atendimento'],
    ['pedido_expirado', { request_id: REQUEST }, 'Tela do pedido'],
    ['cadastro_aprovado', {}, 'Tela do cadastro'],
  ])('%s: goes to the sign-in with the item as the return address, and opens the item after it', async (template, params, screenText) => {
    const route = routeFor(template, params);
    expect(route).not.toBeNull();
    renderAt(route as string);
    expect(await screen.findByTestId('where')).toHaveTextContent(`/entrar?next=${encodeURIComponent(route as string)}`);
    expect(screen.queryByText(screenText)).not.toBeInTheDocument();

    act(() => fake.signIn({ id: 'user-1', email: 'pessoa@exemplo.invalid' }));
    expect(await screen.findByText(screenText)).toBeInTheDocument();
  });

  it.each(['#conta', '#recebimento'])('restores the receiving step %s after login', async hash => {
    const route = '/pro/ganhos?origem=app' + hash;
    renderAt(route);
    expect(await screen.findByTestId('where')).toHaveTextContent('/entrar?next=' + encodeURIComponent(route));
    act(() => fake.signIn({ id: 'user-1', email: 'pessoa@exemplo.invalid' }));
    expect(await screen.findByText(route)).toBeInTheDocument();
  });

  it('does not forward unrelated fragments to sign-in', async () => {
    renderAt('/pro/ganhos#outro');
    expect((await screen.findByTestId('where')).textContent).toBe('/entrar?next=%2Fpro%2Fganhos');
  });

  it('refuses a return address on another site and goes to the start instead', async () => {
    renderAt(`/entrar?next=${encodeURIComponent('//evil.example/pedidos')}`);
    await screen.findByTestId('where');
    act(() => fake.signIn({ id: 'user-1', email: 'pessoa@exemplo.invalid' }));
    expect(await screen.findByText('Página inicial')).toBeInTheDocument();
  });
});
