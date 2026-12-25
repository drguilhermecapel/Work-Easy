import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expectAccessibleScreen } from '../a11y/contract';
import { isEq, profileRow, type FakeSupabase, type TableCall } from '../web/fakeSupabase';
import { combinado } from '../../copy/cliente/combinado';
import { meusServicos } from '../../copy/cliente/meusServicos';
import { pedido } from '../../copy/cliente/pedido';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { ERROR_ACTION_LABELS } from '../../copy/comum/erros';
import { EMPTY_GUIDED, whenToKeep } from '../../pages/cliente/pedidoGuiadoModel';
import type { WantedPeriod } from '../../services/requests';

// The live wait of a request (plan SC-06), behind ui_journeys.cliente.
const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', live: false }));

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey }, liveUpdatesEnabled: state.live }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: PedidoDetalhe } = await import('../../pages/cliente/PedidoDetalhe');
const fake = supabase as unknown as FakeSupabase;

const USER_ID = 'user-1';
const NOW = new Date('2030-01-02T12:00:00Z').getTime();
const REQUEST = {
  id: 'req-1',
  client_id: USER_ID,
  occupation_slug: 'diarista',
  neighborhood_id: 'nb-pinheiros',
  description: 'Faxina de apartamento de 2 quartos',
  preferred_dates: 'Amanhã, à tarde',
  urgent: false,
  wanted_day: null,
  wanted_period: null,
  status: 'open',
  expires_at: '2030-01-08T12:00:00Z',
  created_at: '2030-01-02T11:59:00Z',
};
const PROPOSAL = {
  id: 'prop-1',
  request_id: 'req-1',
  provider_id: 'prov-1',
  price_cents: 18000,
  message: 'Posso ir no sábado.',
  valid_until: null,
  available_from: null,
  status: 'sent',
  created_at: '2030-01-02T12:00:05Z',
};

const live = (overrides: Record<string, unknown> = {}) => ({
  status: 'open',
  expires_at: REQUEST.expires_at,
  notified: 3,
  proposals: 0,
  eligible: 'many',
  renotify_after: '2030-01-03T11:59:00Z',
  ...overrides,
});

type Row = Record<string, unknown>;
const OFFLINE = { data: null, error: { name: 'TypeError', message: 'Failed to fetch' } };

let request: Row = REQUEST;
let bookings: Row[] = [];
let proposals: Row[] = [];
let status = live();

const setup = () => {
  fake.reset();
  fake.session = { access_token: 't', user: { id: USER_ID, email: 'maria@example.com' } };
  fake.tables = {
    profiles: () => ({ data: profileRow(USER_ID), error: null }),
    neighborhoods: () => ({ data: [{ id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' }], error: null }),
    requests: (call: TableCall) => {
      if (call.op === 'update') request = { ...request, ...(call.payload as object) };
      return { data: isEq(call, 'id', 'req-1') ? request : [request], error: null };
    },
    proposals: () => ({ data: proposals, error: null }),
    bookings: () => ({ data: bookings, error: null }),
    providers: () => ({ data: [{ id: 'prov-1', display_name: 'Ana Souza Diarista', slug: 'ana-diarista' }], error: null }),
    waitlist_entries: () => ({ data: null, error: null }),
  };
  fake.rpcs = {
    is_admin: () => ({ data: false, error: null }),
    request_live_status: () => ({ data: status, error: null }),
    renotify_request: () => ({ data: 2, error: null }),
    request_responders: () => ({
      data: [
        {
          provider_id: 'prov-1',
          first_name: 'Ana',
          neighborhood: 'Vila Mariana',
          approved_at: '2029-12-01T15:00:00Z',
          registry_confirmed: false,
          background_checked_at: '2029-12-02T15:00:00Z',
          rating_avg: 4.8,
          rating_count: 12,
        },
      ],
      error: null,
    }),
  };
};

const renderDetail = () =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/pedidos/req-1']}>
        <Routes>
          <Route path="/pedidos/:id" element={<PedidoDetalhe />} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

const statusCalls = () => fake.rpcCalls.filter(call => call.name === 'request_live_status').length;
const updates = () => fake.tableCalls.filter(call => call.table === 'requests' && call.op === 'update').map(call => call.payload);
const person = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
/** What the request keeps for a chosen day, in the words of the guided request. */
const dayText = (day: string, period: WantedPeriod) => whenToKeep({ ...EMPTY_GUIDED, when: 'day', day, period }, '2030-01-02');
/** How many times a text is on the screen. */
const times = (text: string) => (document.body.textContent ?? '').split(text).length - 1;

/** Opens "Mais opções" and then the edit form, whose title takes the focus. */
const openEdit = async (user: ReturnType<typeof person>) => {
  await user.click(await screen.findByText(t.mais));
  await user.click(screen.getByRole('button', { name: t.editar }));
  expect(await screen.findByRole('heading', { name: t.editarTitulo })).toHaveFocus();
};

const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: NOW });
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.live = false;
  request = REQUEST;
  bookings = [];
  proposals = [];
  status = live();
  vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '+55 11 90000-0000');
  setup();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  setVisibility('visible');
});

describe('live wait of a request (plan SC-06)', () => {
  it('shows how many were told and a new answer arrives without reloading', async () => {
    renderDetail();
    expect(await screen.findByText(t.avisados(3))).toBeInTheDocument();
    expect(screen.getByText(t.esperando)).toBeInTheDocument();
    expect(screen.queryByText(/se as notificações estiverem configuradas/)).not.toBeInTheDocument();

    proposals = [PROPOSAL];
    status = live({ proposals: 1 });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByText(t.primeira)).toBeInTheDocument();
    expect(screen.getByText(t.respostasTitulo(1))).toBeInTheDocument();
    const card = within(screen.getByRole('region', { name: t.respostasTitulo(1) })).getByRole('listitem');
    expect(within(card).getByText('Ana')).toBeInTheDocument();
    expect(within(card).getByText(/Vila Mariana/)).toBeInTheDocument();
    expect(within(card).getByText(/Cadastro conferido pela equipe em/)).toBeInTheDocument();
    expect(within(card).getByText(/Antecedentes conferidos em/)).toBeInTheDocument();
    expect(within(card).getByText(t.cartao.nota('4,8', 12))).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: t.escolher })).toBeInTheDocument();
  });

  it('with the live inbox on, the answer shows up in under 3 seconds (plan FD-07)', async () => {
    state.live = true;
    renderDetail();
    await screen.findByText(t.avisados(3));
    await waitFor(() => expect(fake.channels).toHaveLength(1));
    act(() => fake.channels[0].emit('system', { extension: 'postgres_changes', status: 'ok' }));
    await act(() => vi.advanceTimersByTimeAsync(300));
    proposals = [PROPOSAL];
    status = live({ proposals: 1 });
    act(() => fake.channels[0].emit('postgres_changes', { new: { user_id: USER_ID, topic: 'proposals', revision: 1 } }));
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(screen.getByText(t.respostasTitulo(1))).toBeInTheDocument();
  });

  it('offers a person after two hours without an answer', async () => {
    renderDetail();
    await screen.findByText(t.avisados(3));
    expect(screen.queryByRole('link', { name: t.pessoa })).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(2 * 60 * 60_000));
    expect(screen.getByRole('link', { name: t.pessoa })).toBeInTheDocument();
  });

  it('stops asking while the tab is hidden and asks again when it comes back', async () => {
    renderDetail();
    await screen.findByText(t.avisados(3));
    const before = statusCalls();
    setVisibility('hidden');
    await act(() => vi.advanceTimersByTimeAsync(40_000));
    expect(statusCalls()).toBe(before);
    setVisibility('visible');
    await waitFor(() => expect(statusCalls()).toBeGreaterThan(before));
  });

  it('says each thing once: the day and the last day for answers do not come back in other words', async () => {
    request = { ...REQUEST, wanted_day: '2030-01-05', wanted_period: 'manha', preferred_dates: 'Dia 05/01/2030, de manhã' };
    renderDetail();
    await screen.findByText(t.avisados(3));
    expect(screen.getByRole('heading', { level: 1, name: 'Diarista' })).toBeInTheDocument();
    expect(screen.getByText('Pinheiros · sábado, 05/01, de manhã')).toBeInTheDocument();
    expect(times('05/01')).toBe(1);
    expect(screen.getByText(t.abertoAte('08/01'))).toBeInTheDocument();
    expect(times('08/01')).toBe(1);
    expect(screen.queryByText(/Recebe propostas até/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: meusServicos.title })).toHaveAttribute('href', '/meus-servicos');
    expectAccessibleScreen();
  });

  it('with nobody attending there yet, says so once and offers a person, without steps or promises', async () => {
    status = live({ notified: 0, eligible: 'none' });
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.semOfertaTitulo('Pinheiros') })).toBeInTheDocument();
    expect(screen.getByText(t.semOfertaTexto('08/01'))).toBeInTheDocument();
    expect(times('08/01')).toBe(1);
    expect(screen.getByRole('link', { name: t.pessoa })).toHaveAttribute('href', expect.stringContaining('wa.me/5511900000000'));
    expect(screen.queryByRole('heading', { name: t.linhaTitulo })).not.toBeInTheDocument();
    expect(screen.queryByText(t.enviado)).not.toBeInTheDocument();
    expect(screen.queryByText(t.esperando)).not.toBeInTheDocument();
    // Nobody ever sent that notice, so nothing asks for it any more
    expect(screen.queryByRole('button', { name: /avise-me/i })).not.toBeInTheDocument();
    expect(fake.tableCalls.some(call => call.table === 'waitlist_entries')).toBe(false);
    expectAccessibleScreen();
  });

  it('calls the bairro by the name she chose when nobody attends there', async () => {
    request = { ...REQUEST, description: `Diarista em Vila Madalena (Pinheiros).\n${REQUEST.description}` };
    status = live({ notified: 0, eligible: 'none' });
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.semOfertaTitulo('Vila Madalena (Pinheiros)') })).toBeInTheDocument();
  });

  it('with the chosen day gone and nobody who answered, the next step is another day', async () => {
    request = { ...REQUEST, wanted_day: '2030-01-01', wanted_period: 'manha', preferred_dates: 'Dia 01/01/2030, de manhã' };
    status = live({ notified: 0, eligible: 'none' });
    const user = person();
    renderDetail();
    expect(await screen.findByText(t.diaJaFoi)).toBeInTheDocument();
    // The person stays at hand, below the button that solves it
    expect(screen.getAllByRole('link', { name: t.pessoa })).toHaveLength(1);
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: t.outroDia }));
    expect(await screen.findByRole('heading', { name: t.editarTitulo })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: t.voltar }));
    expect(await screen.findByRole('button', { name: t.outroDia })).toHaveFocus();
  });

  it('does not tell more people about a day that is gone, and says nothing about the day once there is an answer', async () => {
    request = { ...REQUEST, wanted_day: '2030-01-01', wanted_period: 'tarde', preferred_dates: 'Dia 01/01/2030, à tarde' };
    status = live({ renotify_after: '2030-01-02T11:00:00Z' });
    renderDetail();
    expect(await screen.findByRole('button', { name: t.outroDia })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.reavisar })).not.toBeInTheDocument();

    proposals = [PROPOSAL];
    status = live({ proposals: 1 });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByText(t.primeira)).toBeInTheDocument();
    expect(screen.queryByText(t.diaJaFoi)).not.toBeInTheDocument();
  });

  it('the day she chose, while it is today, is not gone', async () => {
    request = { ...REQUEST, wanted_day: '2030-01-02', wanted_period: 'noite', preferred_dates: 'Hoje, à noite' };
    renderDetail();
    expect(await screen.findByText(t.avisados(3))).toBeInTheDocument();
    expect(screen.queryByText(t.diaJaFoi)).not.toBeInTheDocument();
  });

  it('without a WhatsApp number, the person button leads to the help page', async () => {
    vi.stubEnv('VITE_CONCIERGE_WHATSAPP', '');
    status = live({ notified: 0, eligible: 'none' });
    renderDetail();
    expect(await screen.findByRole('link', { name: t.pessoa })).toHaveAttribute('href', '/sac');
  });

  it('starts showing answers by itself when somebody starts attending there', async () => {
    status = live({ notified: 0, eligible: 'none' });
    renderDetail();
    await screen.findByText(t.semOfertaTitulo('Pinheiros'));
    proposals = [PROPOSAL];
    status = live({ notified: 0, eligible: 'few', proposals: 1 });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByRole('button', { name: t.escolher })).toBeInTheDocument();
    expect(screen.queryByText(t.semOfertaTitulo('Pinheiros'))).not.toBeInTheDocument();
  });

  it('does not say who was told while that is not known, nor changes the story when one read fails', async () => {
    fake.rpcs.request_live_status = () => OFFLINE;
    renderDetail();
    expect(await screen.findByText(t.esperando)).toBeInTheDocument();
    expect(screen.getByText(t.enviado)).toBeInTheDocument();
    expect(screen.queryByText(/avisado/)).not.toBeInTheDocument();
    expect(screen.queryByText(t.jaAparece)).not.toBeInTheDocument();

    fake.rpcs.request_live_status = () => ({ data: live({ notified: 0, eligible: 'none' }), error: null });
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(await screen.findByText(t.semOfertaTitulo('Pinheiros'))).toBeInTheDocument();
    fake.rpcs.request_live_status = () => OFFLINE;
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(screen.getByText(t.semOfertaTitulo('Pinheiros'))).toBeInTheDocument();
  });

  it('says it could not open the request and tries again', async () => {
    fake.tables.requests = () => OFFLINE;
    const user = person();
    renderDetail();
    const retry = await screen.findByRole('button', { name: ERROR_ACTION_LABELS.retry });
    setup();
    await user.click(retry);
    expect(await screen.findByText(t.avisados(3))).toBeInTheDocument();
  });

  it('shows that the request was sent even when the list of districts takes long, and the name when it comes', async () => {
    let arrive!: (value: unknown) => void;
    const districts = fake.tables.neighborhoods;
    fake.tables.neighborhoods = (() => new Promise(resolve => { arrive = resolve; })) as never;
    renderDetail();
    expect(await screen.findByText(t.enviado)).toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 1 }).parentElement!;
    expect(heading).not.toHaveTextContent('Pinheiros');
    await act(async () => arrive(districts({} as TableCall)));
    await waitFor(() => expect(heading).toHaveTextContent('Pinheiros'));
  });

  it('for a request that is not there, the way out is only the link to her list', async () => {
    fake.tables.requests = () => ({ data: null, error: null });
    renderDetail();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual(['/meus-servicos']);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('after a day without answers, tells more providers', async () => {
    status = live({ renotify_after: '2030-01-02T11:00:00Z' });
    const user = person();
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.semRespostaTitulo })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: t.reavisar }));
    expect(await screen.findByText(t.reavisados(2))).toHaveFocus();
    expect(fake.rpcCalls.find(call => call.name === 'renotify_request')?.args).toEqual({ p_request: 'req-1' });
  });
});

describe('a request that ended', () => {
  it.each([
    ['closed by the database', { status: 'closed' }],
    ['past its last day, which the database closes a little later', { expires_at: '2030-01-02T11:59:59Z' }],
  ])('%s without an answer, says it and asks again for the same service', async (_, change) => {
    request = { ...REQUEST, ...change };
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.ninguemRespondeu })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.pedirDeNovo })).toHaveAttribute('href', '/pedido?servico=diarista');
    for (const promise of [t.enviado, t.avisados(3), t.esperando, t.mais]) expect(screen.queryByText(promise)).not.toBeInTheDocument();
    expect(screen.queryByText(/aparece aqui|se atualiza sozinha/)).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('closed with an answer nobody chose: keeps the answer in sight, without a way to choose it', async () => {
    request = { ...REQUEST, status: 'closed' };
    proposals = [PROPOSAL];
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.ninguemEscolhido })).toBeInTheDocument();
    expect(screen.queryByText(t.ninguemRespondeu)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: t.respostasTitulo(1) })).toHaveTextContent('R$ 180,00');
    expect(screen.getByRole('link', { name: t.cartao.pagina })).toHaveAttribute('href', '/p/ana-diarista');
    expect(screen.queryByRole('button', { name: t.escolher })).not.toBeInTheDocument();
  });

  it('canceled: says who did it and offers another one', async () => {
    request = { ...REQUEST, status: 'canceled' };
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.voceCancelou })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.outroPedido })).toHaveAttribute('href', '/pedido');
    expect(screen.queryByText(t.mais)).not.toBeInTheDocument();
  });

  it('with somebody chosen, leads to what was agreed instead of the steps', async () => {
    request = { ...REQUEST, status: 'matched' };
    proposals = [{ ...PROPOSAL, status: 'accepted' }];
    bookings = [{ id: 'book-1', request_id: 'req-1', period: null, status: 'accepted' }];
    renderDetail();
    expect(await screen.findByRole('heading', { name: t.escolhido('Ana') })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: combinado.verAtendimento })).toHaveAttribute('href', '/atendimentos/book-1');
    expect(screen.queryByText(t.primeira)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.escolher })).not.toBeInTheDocument();
  });
});

describe('the answers', () => {
  it('come before the steps, with the page of each professional, where one can report or block', async () => {
    proposals = [{ ...PROPOSAL, available_from: '2030-01-05', valid_until: '2030-01-06' }];
    renderDetail();
    const card = within(await screen.findByRole('region', { name: t.respostasTitulo(1) })).getByRole('listitem');
    expect(within(card).getByText(PROPOSAL.message)).toBeInTheDocument();
    expect(within(card).getByText(t.cartao.aPartir('sábado, 05/01'))).toBeInTheDocument();
    expect(within(card).getByText(t.cartao.vale('06/01'))).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: t.cartao.pagina })).toHaveAttribute('href', '/p/ana-diarista');
    const steps = screen.getByRole('heading', { name: t.linhaTitulo });
    expect(card.compareDocumentPosition(steps) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expectAccessibleScreen();
  });

  it('that can no longer be chosen say why and have no button; the person goes on waiting', async () => {
    proposals = [
      { ...PROPOSAL, valid_until: '2030-01-01' },
      { ...PROPOSAL, id: 'prop-2', provider_id: 'prov-2', status: 'withdrawn' },
    ];
    renderDetail();
    expect(await screen.findByText(t.cartao.venceu('01/01'))).toBeInTheDocument();
    expect(screen.getByText(t.cartao.desistiu)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.escolher })).not.toBeInTheDocument();
    expect(screen.getByText(t.esperando)).toBeInTheDocument();
  });

  it('choosing and giving up leaves the focus on the button that was touched', async () => {
    fake.rpcs.available_slots = () => ({ data: [], error: null });
    proposals = [PROPOSAL];
    const user = person();
    renderDetail();
    await user.click(await screen.findByRole('button', { name: t.escolher }));
    expect(await screen.findByRole('heading', { name: combinado.quando })).toHaveFocus();
    await user.click(await screen.findByRole('button', { name: combinado.voltar }));
    expect(screen.getByRole('button', { name: t.escolher })).toHaveFocus();
  });

  it('without a phone on the account, a time takes the person to the phone first', async () => {
    fake.tables.profiles = () => ({ data: profileRow(USER_ID, { phone: null }), error: null });
    fake.rpcs.available_slots = () => ({ data: ['["2030-01-05 11:00:00+00","2030-01-05 15:00:00+00")'], error: null });
    proposals = [PROPOSAL];
    const user = person();
    renderDetail();
    await user.click(await screen.findByRole('button', { name: t.escolher }));
    await user.click((await screen.findAllByRole('button', { name: /08:00 – 12:00$/ }))[0]);
    expect(screen.getByLabelText(combinado.telefoneTitulo)).toHaveFocus();
    expect(screen.getByLabelText(combinado.telefoneTitulo)).toHaveAccessibleDescription(expect.stringContaining(combinado.telefoneInvalido));
    expect(fake.rpcCalls.some(call => call.name === 'accept_proposal')).toBe(false);
  });
});

describe('canceling and editing', () => {
  it('cancels in 2 taps and a confirmation', async () => {
    const user = person();
    renderDetail();
    await user.click(await screen.findByText(t.mais));
    await user.click(screen.getByRole('button', { name: t.cancelar }));
    await user.click(await screen.findByRole('button', { name: t.cancelarSim }));
    expect(await screen.findByRole('heading', { name: t.voceCancelou })).toHaveFocus();
    expect(screen.getByRole('link', { name: t.outroPedido })).toBeInTheDocument();
    expect(updates()).toEqual([{ status: 'canceled' }]);
  });

  it('without internet the question stays open and says so; the cancel shows even if the next read fails', async () => {
    const user = person();
    renderDetail();
    await user.click(await screen.findByText(t.mais));
    await user.click(screen.getByRole('button', { name: t.cancelar }));
    const { requests } = fake.tables;
    fake.tables.requests = () => OFFLINE;
    await user.click(await screen.findByRole('button', { name: t.cancelarSim }));
    const dialog = screen.getByRole('dialog', { name: t.cancelarTitulo });
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByText(t.voceCancelou)).not.toBeInTheDocument();

    fake.tables.requests = call => (call.op === 'update' ? requests(call) : OFFLINE);
    await user.click(within(dialog).getByRole('button', { name: t.cancelarSim }));
    expect(await screen.findByRole('heading', { name: t.voceCancelou })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: ERROR_ACTION_LABELS.retry })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: t.voceCancelou })).toBeInTheDocument();
  });

  it('edits the day, the period and the urgency, and sends nothing else', async () => {
    const user = person();
    renderDetail();
    await openEdit(user);
    expect(screen.getByText(t.diaFica(REQUEST.preferred_dates))).toBeInTheDocument();
    expect(screen.getByLabelText(t.contou)).toHaveValue(REQUEST.description);
    await user.type(screen.getByLabelText(t.dia), '2030-01-05');
    await user.click(screen.getByRole('radio', { name: 'Manhã' }));
    await user.click(screen.getByLabelText(t.urgente));
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByText(t.salvo)).toHaveFocus();
    expect(updates()).toEqual([
      { urgent: true, wanted_day: '2030-01-05', wanted_period: 'manha', preferred_dates: dayText('2030-01-05', 'manha') },
    ]);
    expect(screen.getByText(`Pinheiros · sábado, 05/01, de manhã · ${t.urgente}`)).toBeInTheDocument();
    expect(screen.getByText(REQUEST.description)).toBeInTheDocument();
  });

  it.each([
    ['until December 2026', 'Diarista em Pinheiros. Dia 05/01/2030, de manhã.', 'Pinheiros'],
    ['without the day', 'Diarista em Vila Madalena (Pinheiros).', 'Vila Madalena (Pinheiros)'],
  ])('never shows the description the app wrote %s, so a new day is the only one on the screen', async (_, description, place) => {
    request = { ...REQUEST, description, wanted_day: '2030-01-05', wanted_period: 'manha', preferred_dates: 'Dia 05/01/2030, de manhã' };
    const user = person();
    renderDetail();
    expect(await screen.findByText(`${place} · sábado, 05/01, de manhã`)).toBeInTheDocument();
    expect(screen.queryByText(t.contou)).not.toBeInTheDocument();
    await openEdit(user);
    expect(screen.getByLabelText(pedido.mais)).toHaveValue('');
    await user.clear(screen.getByLabelText(t.dia));
    await user.type(screen.getByLabelText(t.dia), '2030-01-07');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByText(`${place} · segunda, 07/01, de manhã`)).toBeInTheDocument();
    expect(times('05/01')).toBe(0);
    expect(updates()).toEqual([{ wanted_day: '2030-01-07', wanted_period: 'manha', preferred_dates: dayText('2030-01-07', 'manha') }]);
  });

  it('puts a few words after the line of the app, which goes on saying the bairro as the person calls it', async () => {
    request = { ...REQUEST, description: 'Diarista em Vila Madalena (Pinheiros).' };
    const user = person();
    renderDetail();
    await openEdit(user);
    await user.type(screen.getByLabelText(pedido.mais), '2 gatos');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(within(await screen.findByRole('region', { name: t.contou })).getByText('2 gatos')).toBeInTheDocument();
    expect(updates()).toEqual([{ description: `${t.descricaoCurta('Diarista', 'Vila Madalena (Pinheiros)')}\n2 gatos` }]);
    expect(screen.getByText(/^Vila Madalena \(Pinheiros\) · /)).toBeInTheDocument();
  });

  it('from "O quanto antes" to a day, it is no longer urgent', async () => {
    request = { ...REQUEST, urgent: true, wanted_day: '2030-01-02', wanted_period: null, preferred_dates: pedido.quandoTexto.asap };
    const user = person();
    renderDetail();
    expect(await screen.findByText(`Pinheiros · ${pedido.quandoTexto.asap}`)).toBeInTheDocument();
    await openEdit(user);
    expect(screen.getByLabelText(t.dia)).toHaveValue('');
    expect(screen.getByLabelText(t.urgente)).toBeChecked();
    await user.type(screen.getByLabelText(t.dia), '2030-01-07');
    expect(screen.getByLabelText(t.urgente)).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByText('Pinheiros · segunda, 07/01, em qualquer horário')).toBeInTheDocument();
    expect(updates()).toEqual([
      { urgent: false, wanted_day: '2030-01-07', wanted_period: 'qualquer', preferred_dates: dayText('2030-01-07', 'qualquer') },
    ]);
  });

  it('refuses a day that passed, next to the day', async () => {
    const user = person();
    renderDetail();
    await openEdit(user);
    await user.type(screen.getByLabelText(t.dia), '2029-12-31');
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(screen.getByLabelText(t.dia)).toHaveFocus();
    expect(screen.getByLabelText(t.dia)).toHaveAccessibleDescription(t.diaPassou);
    expect(updates()).toEqual([]);
  });

  it('keeps what was typed when saving fails, and going back leaves the request as it was', async () => {
    const user = person();
    renderDetail();
    await openEdit(user);
    const words = screen.getByLabelText(t.contou);
    await user.clear(words);
    await user.type(words, 'Faxina e passar roupa');
    const { requests } = fake.tables;
    fake.tables.requests = call => (call.op === 'update' ? OFFLINE : requests(call));
    await user.click(screen.getByRole('button', { name: t.salvar }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(t.contou)).toHaveValue('Faxina e passar roupa');
    await user.click(screen.getByRole('button', { name: t.voltar }));
    expect(screen.getByRole('button', { name: t.editar })).toHaveFocus();
    expect(screen.getByText(REQUEST.description)).toBeInTheDocument();
    expect(screen.queryByText(t.salvo)).not.toBeInTheDocument();
  });

  it('after an answer, what was told no longer changes and the form says why', async () => {
    proposals = [PROPOSAL];
    const user = person();
    renderDetail();
    await openEdit(user);
    expect(screen.getByText(t.descricaoTravada)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});

describe('the screen from before', () => {
  it('stays when the switch is off', async () => {
    state.journey = 'off';
    localStorage.setItem('we-ui-journeys-2', JSON.stringify({ cliente: 'off' }));
    renderDetail();
    expect(await screen.findByText('Propostas recebidas (0)')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Meus pedidos' })).toHaveAttribute('href', '/pedidos');
    expect(statusCalls()).toBe(0);
  });
});
