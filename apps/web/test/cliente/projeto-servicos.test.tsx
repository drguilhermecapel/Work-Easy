import { Suspense } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { isEq, profileRow, type FakeSupabase } from '../web/fakeSupabase';
import { projectDraftKey } from '../../lib/requestDraft';
import { onOldScreens } from '../fixtures/telasAntigas';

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
      bookings: () => ({ data: [], error: null }),
      service_project_plans: () => ({ data: null, error: null }),
    };
    fake.rpcs = {
      is_admin: () => ({ data: false, error: null }),
      care_access: () => ({ data: false, error: null }),
    };
  });
  // The way in is a link of the old list; "Meus serviços" does not offer it
  onOldScreens();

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
      call.op === 'select' && call.columns === 'id, occupation_slug, status, created_at, wanted_day, wanted_period' && isEq(call, 'client_id', clientId),
    )).toBe(true);
  });

  function setLinkedSteps() {
    const requests = [
      { ...request, id: 'req-plumbing', occupation_slug: 'encanador', status: 'matched' },
      { ...request, id: 'req-cleaning', status: 'matched' },
      { ...request, id: 'req-electric', occupation_slug: 'eletricista-residencial-e-comercial', status: 'matched' },
    ];
    sessionStorage.setItem(projectDraftKey(clientId), JSON.stringify(requests.map((row, index) => ({
      id: index + 1,
      occupation: row.occupation_slug,
      after: index === 1 ? [1] : [],
      requestId: row.id,
    }))));
    fake.tables.requests = call => ({ data: requests.filter(row => isEq(call, 'client_id', row.client_id)), error: null });
    return requests.map((row, index) => ({
      id: `appointment-${index + 1}`,
      client_id: clientId,
      request_id: row.id,
      origin: 'platform',
      status: 'accepted',
      period: index === 0 ? '[2030-08-19T12:00:00Z,2030-08-19T13:00:00Z)' : '[2030-08-19T13:00:00Z,2030-08-19T15:00:00Z)',
    }));
  }

  it('flags a changed schedule and a partial cancellation on the dependent step only', async () => {
    const user = userEvent.setup();
    const rows = setLinkedSteps();
    rows.push({ ...rows[0], id: 'other-appointment', client_id: otherId });
    fake.tables.bookings = call => {
      const ids = call.filters.find(([op, column]) => op === 'in' && column === 'request_id')?.[2] as string[];
      return { data: rows.filter(row => ids?.includes(row.request_id) && isEq(call, 'client_id', row.client_id)), error: null };
    };
    renderAt('/pedidos/projeto');
    const plumbing = (await screen.findByRole('heading', { name: '1. Encanador' })).closest('li')!;
    const cleaning = screen.getByRole('heading', { name: '2. Diarista' }).closest('li')!;
    const unrelated = screen.getByRole('heading', { name: /^3. Eletricista/ }).closest('li')!;
    expect(await within(plumbing).findByRole('link', { name: 'Ver atendimento · Aceito' })).toHaveAttribute('href', '/atendimentos/appointment-1');
    expect(within(cleaning).queryByRole('status')).not.toBeInTheDocument();
    expect(within(unrelated).getByRole('link', { name: 'Ver atendimento · Aceito' })).toHaveAttribute('href', '/atendimentos/appointment-3');

    rows[0].period = '[2030-08-19T12:00:00Z,2030-08-19T14:00:00Z)';
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await within(cleaning).findByText(/começa antes do término previsto/)).toBeInTheDocument();
    expect(within(unrelated).queryByRole('status')).not.toBeInTheDocument();

    rows[0].status = 'canceled';
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await within(cleaning).findByText('Etapa cancelada — 1. Encanador.')).toBeInTheDocument();
    expect(within(plumbing).getByRole('link', { name: 'Ver atendimento · Cancelado' })).toBeInTheDocument();
    expect(within(cleaning).getByRole('link', { name: 'Ver atendimento · Aceito' })).toBeInTheDocument();
    expect(within(unrelated).queryByRole('status')).not.toBeInTheDocument();
    expect(fake.tableCalls.filter(call => call.table === 'bookings').every(call =>
      call.op === 'select' && call.columns === 'id, request_id, period, status' &&
      isEq(call, 'client_id', clientId) && isEq(call, 'origin', 'platform'),
    )).toBe(true);
    expect(fake.rpcCalls.every(call => ['is_admin', 'care_access', 'ride_network_open'].includes(call.name))).toBe(true);
    expect(fake.functionCalls).toHaveLength(0);
  });

  it('reports a past forecast only while the prerequisite is open and withdraws stale calendar data', async () => {
    const user = userEvent.setup();
    const rows = setLinkedSteps();
    rows[0].period = '[2020-08-19T12:00:00Z,2020-08-19T14:00:00Z)';
    fake.tables.bookings = () => ({ data: rows, error: null });
    renderAt('/pedidos/projeto');
    expect(await screen.findByText('Horário previsto passou e a etapa segue em aberto — 1. Encanador.')).toBeInTheDocument();
    rows[0].status = 'completed';
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await screen.findByRole('link', { name: 'Ver atendimento · Concluído' })).toBeInTheDocument();
    expect(screen.queryByText(/Horário previsto passou/)).not.toBeInTheDocument();

    fake.tables.bookings = () => ({ data: null, error: { code: '42501', message: 'permission denied' } });
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await screen.findByText(/Agenda indisponível/)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Ver atendimento/ })).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Adicionar serviço' })).toBeEnabled();
  });

  it('uses one replacement appointment and calls for review if more than one candidate remains', async () => {
    const user = userEvent.setup();
    const rows = setLinkedSteps();
    rows[0].status = 'canceled';
    rows.push({ ...rows[0], id: 'replacement', status: 'accepted' });
    fake.tables.bookings = () => ({ data: rows, error: null });
    renderAt('/pedidos/projeto');
    const plumbing = (await screen.findByRole('heading', { name: '1. Encanador' })).closest('li')!;
    expect(await within(plumbing).findByRole('link', { name: 'Ver atendimento · Aceito' })).toHaveAttribute('href', '/atendimentos/replacement');
    expect(within(plumbing).queryByRole('link', { name: 'Ver atendimento · Cancelado' })).not.toBeInTheDocument();

    rows[0].status = 'accepted';
    await user.click(screen.getByRole('button', { name: 'Atualizar pedidos' }));
    expect(await within(plumbing).findByText(/mais de um atendimento/)).toBeInTheDocument();
    expect(within(plumbing).queryByRole('link', { name: /Ver atendimento/ })).not.toBeInTheDocument();
  });

  it('publishes an in-app notice only after confirmation from the saved dependent step', async () => {
    const user = userEvent.setup();
    const rows = setLinkedSteps();
    rows[0].status = 'canceled';
    const steps = JSON.parse(sessionStorage.getItem(projectDraftKey(clientId))!);
    sessionStorage.removeItem(projectDraftKey(clientId));
    fake.tables.service_project_plans = () => ({ data: { revision: 2, steps }, error: null });
    fake.tables.bookings = () => ({ data: rows, error: null });
    fake.rpcs.publish_service_project_notice = () => ({ data: true, error: null });

    renderAt('/pedidos/projeto');
    const prepare = await screen.findByRole('button', { name: 'Preparar aviso ao profissional' });
    expect(screen.getAllByRole('button', { name: 'Preparar aviso ao profissional' })).toHaveLength(1);
    await user.click(prepare);
    expect(fake.rpcCalls.some(call => call.name === 'publish_service_project_notice')).toBe(false);
    expect(screen.getByText(/combine com você uma revisão do horário/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar aviso no atendimento' }));

    expect(await screen.findByText(/Aviso disponível no atendimento/)).toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name === 'publish_service_project_notice').map(call => call.args)).toEqual([{
      p_booking: 'appointment-2',
      p_expected_revision: 2,
      p_expected_period: rows[1].period,
    }]);
    expect(fake.functionCalls).toHaveLength(0);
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

  it('saves on the account from an older browser draft and loads it in a new session', async () => {
    const user = userEvent.setup();
    const steps = [{ id: 1, occupation: 'diarista', after: [], requestId: null }];
    sessionStorage.setItem(projectDraftKey(clientId), JSON.stringify(steps));
    let accountPlan: { revision: number; steps: typeof steps } | null = null;
    fake.tables.service_project_plans = call => ({ data: isEq(call, 'client_id', clientId) ? accountPlan : null, error: null });
    fake.rpcs.save_my_service_project = () => {
      accountPlan = { revision: 1, steps };
      return { data: { status: 'saved', revision: 1 }, error: null };
    };
    const { unmount } = renderAt('/pedidos/projeto');
    await user.click(await screen.findByRole('button', { name: 'Salvar na minha conta' }));
    expect(await screen.findByText('Plano salvo na sua conta.')).toBeInTheDocument();
    expect(fake.rpcCalls.find(call => call.name === 'save_my_service_project')?.args).toEqual({
      p_expected_revision: 0,
      p_steps: steps,
    });
    unmount();
    sessionStorage.clear();

    renderAt('/pedidos/projeto');
    expect(await screen.findByRole('heading', { name: '1. Diarista' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Salvar na minha conta' })).toBeDisabled();
  });

  it('preserves the local edits on conflict and lets the user explicitly load the account version', async () => {
    const user = userEvent.setup();
    const local = [{ id: 1, occupation: 'diarista', after: [], requestId: null }];
    const newest = [{ id: 1, occupation: 'encanador', after: [], requestId: null }];
    sessionStorage.setItem(projectDraftKey(clientId), JSON.stringify({ revision: 1, steps: local }));
    let latest = { revision: 1, steps: [] as typeof newest };
    fake.tables.service_project_plans = () => ({ data: latest, error: null });
    fake.rpcs.save_my_service_project = () => {
      latest = { revision: 2, steps: newest };
      return { data: { status: 'conflict' }, error: null };
    };
    renderAt('/pedidos/projeto');
    await user.click(await screen.findByRole('button', { name: 'Salvar na minha conta' }));
    expect(await screen.findByText(/Seu rascunho continua neste navegador/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '1. Diarista' })).toBeInTheDocument();
    expect(fake.rpcCalls.find(call => call.name === 'save_my_service_project')?.args?.p_expected_revision).toBe(1);

    await user.click(await screen.findByRole('button', { name: 'Carregar plano da conta' }));
    await user.click(screen.getByRole('button', { name: 'Manter rascunho' }));
    expect(screen.getByRole('heading', { name: '1. Diarista' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Carregar plano da conta' }));
    await user.click(screen.getByRole('button', { name: 'Usar plano da conta' }));
    expect(screen.getByRole('heading', { name: '1. Encanador' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '1. Diarista' })).not.toBeInTheDocument();
    expect(JSON.parse(sessionStorage.getItem(projectDraftKey(clientId)) ?? '{}')).toEqual({ revision: 2, steps: newest });
  });
});
