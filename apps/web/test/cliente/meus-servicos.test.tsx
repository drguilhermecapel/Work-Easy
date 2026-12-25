import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { expectAccessibleScreen } from '../a11y/contract';
import { isEq, profileRow, type FakeSupabase } from '../web/fakeSupabase';
import { situacaoCliente } from '../../copy/cliente/atendimento';
import { meusServicos as t } from '../../copy/cliente/meusServicos';
import { ERROR_ACTION_LABELS } from '../../copy/comum/erros';

// "Meus serviços" (plan SC-01): each line says for which day it is and what is happening.
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: MeusServicos } = await import('../../pages/cliente/MeusServicos');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const OFFLINE = { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };
type Row = Record<string, unknown>;

const request = (id: string, patch: Row = {}): Row => ({
  id,
  occupation_slug: 'diarista',
  status: 'open',
  created_at: '2026-12-24T12:00:00Z',
  wanted_day: '2026-12-26',
  wanted_period: 'manha',
  ...patch,
});
const booking = (id: string, patch: Row = {}): Row => ({
  id,
  client_id: USER_ID,
  provider_id: 'prov-1',
  occupation_slug: 'diarista',
  status: 'paid',
  // 22:30 on the 26th in São Paulo, already the 27th in Greenwich
  period: '["2026-12-27 01:30:00+00","2026-12-27 02:30:00+00")',
  created_at: '2026-12-24T12:00:00Z',
  ...patch,
});

let requests: Row[] = [];
let bookings: Row[] = [];
let proposals: Row[] = [];

beforeEach(() => {
  requests = [];
  bookings = [];
  proposals = [];
  fake.reset();
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
  fake.tables = {
    profiles: call => ({ data: isEq(call, 'id', USER_ID) ? profileRow(USER_ID) : [], error: null }),
    requests: () => ({ data: requests, error: null }),
    bookings: () => ({ data: bookings, error: null }),
    proposals: () => ({ data: proposals, error: null }),
    providers: () => ({ data: [], error: null }),
  };
  fake.rpcs = { is_admin: () => ({ data: false, error: null }) };
});

const renderList = () =>
  render(
    <AuthProvider>
      <MemoryRouter>
        <MeusServicos />
      </MemoryRouter>
    </AuthProvider>,
  );

/** The lines that lead to an address, once the list is there. */
const linesTo = async (address: string) => {
  await screen.findAllByRole('listitem');
  return screen.getAllByRole('link').filter(link => link.getAttribute('href') === address);
};
const lineTo = async (address: string) => {
  const lines = await linesTo(address);
  expect(lines).toHaveLength(1);
  return lines[0];
};
const group = (name: string) => within(screen.getByRole('region', { name }));

describe('Meus serviços', () => {
  it('says for which day each request is and what is happening, each line being one link', async () => {
    requests = [
      request('waiting'),
      request('soon', { wanted_day: '2026-12-24', wanted_period: null }),
      request('dayless', { wanted_day: null, wanted_period: null }),
      request('unanswered', { status: 'closed' }),
      request('unchosen', { status: 'closed' }),
      request('gone', { status: 'canceled' }),
    ];
    proposals = [{ request_id: 'unchosen', valid_until: '2026-12-20' }];
    renderList();
    expect(await lineTo('/pedidos/waiting')).toHaveTextContent('DiaristaPara sábado, 26/12 · Esperando resposta');
    expect(await lineTo('/pedidos/soon')).toHaveTextContent('O quanto antes · Esperando resposta');
    expect(await lineTo('/pedidos/dayless')).toHaveTextContent('Pedido em 24/12/2026 · Esperando resposta');
    expect(await lineTo('/pedidos/unanswered')).toHaveTextContent('Para sábado, 26/12 · Encerrado sem resposta');
    expect(await lineTo('/pedidos/unchosen')).toHaveTextContent(/· Encerrado$/);
    expect(await lineTo('/pedidos/gone')).toHaveTextContent('Para sábado, 26/12 · Cancelado');
    expect(group(t.groups.andamento).getAllByRole('listitem')).toHaveLength(3);
    expect(group(t.groups.encerrado).getAllByRole('listitem')).toHaveLength(3);
    expectAccessibleScreen();
  });

  it('puts a request with answers among what needs the person, and counts only the ones that can be chosen', async () => {
    requests = [request('one'), request('two'), request('late')];
    proposals = [
      { request_id: 'one', valid_until: null },
      { request_id: 'two', valid_until: null },
      { request_id: 'two', valid_until: '2999-01-01' },
      { request_id: 'two', valid_until: '2020-01-01' },
      { request_id: 'late', valid_until: '2020-01-01' },
    ];
    renderList();
    expect(await lineTo('/pedidos/one')).toHaveTextContent(`1 resposta${t.escolher}`);
    expect(await lineTo('/pedidos/two')).toHaveTextContent(`2 respostas${t.escolher}`);
    expect(group(t.groups.voce).getAllByRole('listitem')).toHaveLength(2);
    expect(group(t.groups.andamento).getByRole('link')).toHaveTextContent(t.esperando);
    // An answer the professional took back is not asked for
    expect(fake.tableCalls.find(call => call.table === 'proposals')?.filters).toContainEqual(['in', 'status', ['sent', 'accepted']]);
  });

  it('shows a request that became a service once, as the service', async () => {
    requests = [request('chosen', { status: 'matched' })];
    bookings = [booking('agreed')];
    renderList();
    expect(await lineTo('/atendimentos/agreed')).toHaveTextContent(situacaoCliente.paid);
    expect(await linesTo('/pedidos/chosen')).toHaveLength(0);
  });

  it('gives the day of a service in the time of the market, whatever the clock of the device', async () => {
    const deviceZone = process.env.TZ;
    process.env.TZ = 'Asia/Tokyo';
    try {
      bookings = [booking('agreed'), booking('as-provider', { client_id: 'someone', provider_id: USER_ID })];
      requests = [request('waiting')];
      renderList();
      expect(await lineTo('/atendimentos/agreed')).toHaveTextContent(`Para sábado, 26/12 · ${situacaoCliente.paid}`);
      expect(await lineTo('/pedidos/waiting')).toHaveTextContent('Para sábado, 26/12');
      expect(await linesTo('/atendimentos/as-provider')).toHaveLength(0);
    } finally {
      process.env.TZ = deviceZone;
    }
  });

  it('without the number of answers still lists the requests, and does not say that nobody answered', async () => {
    requests = [request('waiting'), request('ended', { status: 'closed' })];
    fake.tables.proposals = () => OFFLINE;
    renderList();
    expect(await lineTo('/pedidos/waiting')).toHaveTextContent('Para sábado, 26/12 · Aberto');
    expect(await lineTo('/pedidos/ended')).toHaveTextContent(/· Encerrado$/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('when the list does not load, says so and tries again', async () => {
    fake.tables.requests = () => OFFLINE;
    const user = userEvent.setup();
    renderList();
    const retry = await screen.findByRole('button', { name: ERROR_ACTION_LABELS.retry });
    expect(screen.queryByText(t.emptyTitle)).not.toBeInTheDocument();
    requests = [request('waiting')];
    fake.tables.requests = () => ({ data: requests, error: null });
    await user.click(retry);
    expect(await screen.findByText(t.groups.andamento)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('with nothing yet, says what will appear here and offers the first request', async () => {
    renderList();
    expect(await screen.findByRole('heading', { name: t.emptyTitle })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.newRequest })).toHaveAttribute('href', '/pedido');
    expect(fake.tableCalls.some(call => call.table === 'proposals')).toBe(false);
  });
});
