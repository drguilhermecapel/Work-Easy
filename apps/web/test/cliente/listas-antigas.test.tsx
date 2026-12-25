import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { setDeviceChoice } from '../../lib/uiMode';
import { setRoleMode } from '../../lib/roleMode';
import { CLIENT_ID, PROVIDER_ID, newWorld, noAdmin, worldTables, type FakeSupabase } from './fake';

// The two old lists of the client area. On the simple screens each side has one list (plan SC-01, DD237).

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: Atendimentos } = await import('../../pages/cliente/Atendimentos');
const { default: Pedidos } = await import('../../pages/cliente/Pedidos');
const fake = supabase as unknown as FakeSupabase;

const Where = () => <p>{useLocation().pathname}</p>;

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/atendimentos" element={<Atendimentos />} />
          <Route path="/pedidos" element={<Pedidos />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const signInAs = (id: string) => {
  const provider = { id: PROVIDER_ID, profile_id: PROVIDER_ID, display_name: 'Ana Diarista', slug: 'ana-diarista', status: 'approved' };
  fake.tables = {
    ...worldTables(newWorld(id)),
    providers: () => ({ data: id === PROVIDER_ID ? provider : null, error: null }),
  };
  fake.session = { access_token: 't', user: { id, email: 'a@example.com' } };
};

describe('the old lists of requests and services', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    fake.reset();
    fake.rpcs = noAdmin;
  });

  it.each(['/atendimentos', '/pedidos'])('open "Meus serviços" for a client (%s)', async path => {
    signInAs(CLIENT_ID);
    renderAt(path);
    expect(await screen.findByText('/meus-servicos')).toBeInTheDocument();
  });

  it('open the agenda for who works, and "Meus serviços" while that person is asking for a service', async () => {
    signInAs(PROVIDER_ID);
    const { unmount } = renderAt('/atendimentos');
    expect(await screen.findByText('/pro/agenda')).toBeInTheDocument();
    unmount();
    setRoleMode('cliente');
    renderAt('/atendimentos');
    expect(await screen.findByText('/meus-servicos')).toBeInTheDocument();
  });

  it.each([['/atendimentos', 'Meus atendimentos'], ['/pedidos', 'Meus pedidos']])('stay as they were on the old screens (%s)', async (path, title) => {
    setDeviceChoice('antiga');
    signInAs(CLIENT_ID);
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });
});
