import { Suspense } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isEq, profileRow, type FakeSupabase } from '../web/fakeSupabase';
import { projectDraftKey } from '../../lib/requestDraft';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { clienteRoutes } = await import('../../pages/cliente/routes');
const fake = supabase as unknown as FakeSupabase;

const clientId = 'client-1';
const otherId = 'client-2';

function renderAt(path: string) {
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Suspense fallback={<p>Carregando…</p>}>
          <Routes>
            {clienteRoutes}
            <Route path="/entrar" element={<h1>Entre na sua conta</h1>} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </AuthProvider>,
  );
}

const add = async (user: ReturnType<typeof userEvent.setup>, search: string, name: string | RegExp) => {
  await user.type(await screen.findByRole('searchbox', { name: 'Adicionar serviço' }), search);
  await user.click(await screen.findByRole('button', { name }));
};

const draftHeading = { name: 'Planejar vários serviços', level: 1 };
const request = {
  id: 'req-home-1',
  client_id: clientId,
  occupation_slug: 'diarista',
  status: 'open',
  created_at: '2030-01-05T16:00:00Z',
};

describe('/pedidos/projeto', () => {
  beforeEach(() => {
    fake.reset();
    sessionStorage.clear();
    fake.session = { access_token: 'test', user: { id: clientId, email: 'cliente@example.com' } };
    fake.tables = {
      profiles: () => ({ data: profileRow(clientId), error: null }),
      providers: () => ({ data: null, error: null }),
      requests: () => ({ data: [], error: null }),
    };
    fake.rpcs = {
      is_admin: () => ({ data: false, error: null }),
      care_access: () => ({ data: false, error: null }),
    };
  });

  it('starts from Meus pedidos, keeps dependency order and restores the plan on return', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/pedidos');
    await user.click(await screen.findByRole('link', { name: 'Planejar vários serviços' }));
    expect(await screen.findByRole('heading', draftHeading)).toBeVisible();
    await add(user, 'encanador', 'Encanador');
    await add(user, 'diarista', 'Diarista');
    await add(user, 'eletricista residencial', /^Eletricista residencial/);
    const cleaning = screen.getByRole('heading', { name: '2. Diarista' }).closest('li')!;
    await user.click(within(cleaning).getByRole('checkbox', { name: '1. Encanador' }));
    expect(within(cleaning).getByRole('button', { name: 'Subir 2. Diarista' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remover 1. Encanador' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /^Subir 3. Eletricista residencial/ }));
    expect(screen.getByRole('heading', { name: '3. Diarista' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Abrir formulário de pedido' })).toHaveAttribute('href', '/pedido');
    expect(fake.tableCalls.filter(call => call.table === 'requests' && call.op !== 'select')).toHaveLength(0);
    unmount();

    renderAt('/pedidos/projeto');
    const restored = (await screen.findByRole('heading', { name: '3. Diarista' })).closest('li')!;
    expect(within(restored).getByRole('checkbox', { name: '1. Encanador' })).toBeChecked();
    await user.click(within(restored).getByRole('checkbox', { name: '1. Encanador' }));
    await user.click(screen.getByRole('button', { name: 'Remover 1. Encanador' }));
    expect(screen.queryByRole('heading', { name: /Encanador/ })).not.toBeInTheDocument();
  });

  it('associates only an available request of the same service and reports current or missing state', async () => {
    const user = userEvent.setup();
    let rows = [request, { ...request, client_id: otherId, id: 'req-other-1' }, { ...request, occupation_slug: 'encanador', id: 'req-plumbing-1' }];
    fake.tables.requests = call => ({ data: rows.filter(row => isEq(call, 'client_id', row.client_id)), error: null });
    renderAt('/pedidos/projeto');
    await add(user, 'diarista', 'Diarista');
    await add(user, 'diarista', 'Diarista');
    const first = await screen.findByRole('combobox', { name: 'Pedido existente para 1. Diarista' });
    const second = screen.getByRole('combobox', { name: 'Pedido existente para 2. Diarista' });
    expect(within(first).getAllByRole('option').map(x => (x as HTMLOptionElement).value)).toEqual(['', request.id]);
    await user.selectOptions(first, request.id);
    expect(within(second).getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Ver pedido · Aberto' })).toHaveAttribute('href', `/pedidos/${request.id}`);

    rows = rows.map(row => row.id === request.id ? { ...row, status: 'canceled' } : row);
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await screen.findByRole('link', { name: 'Ver pedido · Cancelado' })).toBeInTheDocument();
    rows = rows.filter(row => row.id !== request.id);
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await within(first).findByRole('option', { name: 'Pedido indisponível' })).toHaveProperty('selected', true);
    expect(screen.queryByRole('link', { name: /Ver pedido/ })).not.toBeInTheDocument();
    expect(fake.tableCalls.filter(call => call.table === 'requests').every(call =>
      call.op === 'select' && call.columns === 'id, occupation_slug, status, created_at' && isEq(call, 'client_id', clientId),
    )).toBe(true);
  });

  it('redirects after logout and clears the local account plans', async () => {
    const user = userEvent.setup();
    renderAt('/pedidos/projeto');
    await add(user, 'diarista', 'Diarista');
    expect(sessionStorage.getItem(projectDraftKey(clientId))).toContain('diarista');
    await act(() => fake.auth.signOut());
    expect(await screen.findByRole('heading', { name: 'Entre na sua conta' })).toBeInTheDocument();
    expect(sessionStorage.getItem(projectDraftKey(clientId))).toBeNull();
  });

  it('keeps drafts separate when the account changes', async () => {
    const user = userEvent.setup();
    const { unmount } = renderAt('/pedidos/projeto');
    await add(user, 'diarista', 'Diarista');
    unmount();

    fake.session = { access_token: 'test-other', user: { id: otherId, email: 'outra@example.com' } };
    renderAt('/pedidos/projeto');
    expect(await screen.findByRole('heading', draftHeading)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Diarista/ })).not.toBeInTheDocument();
  });
});
