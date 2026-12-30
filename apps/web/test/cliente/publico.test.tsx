import { lazy, Suspense } from 'react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_MESSAGES } from '../../lib/errors';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter, Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { agendar } from '../../copy/cliente/agendar';
import { combinado } from '../../copy/cliente/combinado';
import { naHora } from '../../copy/cliente/naHora';
import { paginaProfissional as t } from '../../copy/cliente/paginaProfissional';
import { formatCents } from '../../lib/money';
import { CLIENT_ID, newWorld, noAdmin, worldTables, type FakeSupabase } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: PaginaPrestador } = await import('../../pages/publico/PaginaPrestador');
const { default: Agendar } = await import('../../pages/publico/Agendar');
const fake = supabase as unknown as FakeSupabase;

const PROVIDER_ID = 'prov-1';

const page = (overrides: Record<string, unknown> = {}) => ({
  provider: {
    id: PROVIDER_ID,
    display_name: 'Ana Diarista',
    slug: 'ana-diarista',
    bio: 'Dez anos de experiência com limpeza residencial.',
    avatar_path: null,
    plan: 'free',
    base_neighborhood: { id: 'nb-lapa', name: 'Lapa', slug: 'lapa' },
  },
  occupations: [
    {
      slug: 'diarista',
      name: 'Diarista',
      is_primary: true,
      registry_name: null,
      registry_number: null,
      registry_uf: null,
      registry_status: 'not_required',
      rating_ranking: true,
    },
  ],
  neighborhoods: [
    { id: 'nb-lapa', name: 'Lapa', slug: 'lapa', zone: 'Oeste' },
    { id: 'nb-moema', name: 'Moema', slug: 'moema', zone: 'Sul' },
  ],
  services: [
    { id: 'svc-1', occupation_slug: 'diarista', title: 'Faxina completa', description: 'Casa de até 3 quartos', price_min_cents: 18000, price_max_cents: 25000, unit: 'dia', duration_minutes: 90 },
  ],
  availability: [
    { weekday: 1, start_time: '08:00:00', end_time: '12:00:00' },
    { weekday: 1, start_time: '14:00:00', end_time: '18:00:00' },
    { weekday: 3, start_time: '09:00:00', end_time: '13:00:00' },
  ],
  reviews: [
    { rating: 5, comment: 'Impecável', occupation_slug: 'diarista', created_at: '2030-01-05T15:00:00Z' },
    { rating: 4, comment: null, occupation_slug: 'diarista', created_at: '2030-01-02T15:00:00Z' },
  ],
  ...overrides,
});

/** The address the screen opened, for the pages that are not under test. */
const Where = () => {
  const { pathname, search } = useLocation();
  return <p>{pathname + search}</p>;
};

const renderAt = (path: string) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/p/:slug" element={<PaginaPrestador />} />
          <Route path="/agendar/:slug" element={<Agendar />} />
          <Route path="/atendimentos/:id" element={<p>Tela do atendimento</p>} />
        </Routes>
      </MemoryRouter>
    </AuthProvider>,
  );

describe('/p/:slug', () => {
  beforeEach(() => {
    fake.reset();
    fake.tables = worldTables(newWorld());
    fake.rpcs = { ...noAdmin, get_provider_page: () => ({ data: page(), error: null }) };
  });

  it('shows who the person is, the price and one button, without signing in', async () => {
    renderAt('/p/ana-diarista');
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Diarista' })).toBeInTheDocument();
    expect(fake.rpcCalls.find(c => c.name === 'get_provider_page')?.args).toEqual({ p_slug: 'ana-diarista' });
    expect(screen.getByText(/Dez anos de experiência/)).toBeInTheDocument();
    expect(screen.getByText('Lapa, São Paulo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.agendar })).toHaveAttribute('href', '/agendar/ana-diarista');
    // The other way out says where it leads: the request goes to everyone who serves the neighborhood
    expect(screen.getByRole('link', { name: t.outros })).toHaveAttribute('href', '/pedido?servico=diarista');

    const services = screen.getByRole('heading', { name: t.servicos }).closest('section') as HTMLElement;
    expect(within(services).getByText('Faxina completa')).toBeInTheDocument();
    expect(within(services).getByText('R$ 180,00 a R$ 250,00 por dia')).toBeInTheDocument();
    expect(within(services).getByText(t.duracao('1 h 30 min'))).toBeInTheDocument();
  });

  it('keeps the week and reporting closed at the end (DD237)', async () => {
    const user = userEvent.setup();
    renderAt('/p/ana-diarista');
    const row = async (name: string) => (await screen.findByText(name)).closest('details') as HTMLDetailsElement;
    for (const name of [t.horarios, t.denuncia]) expect((await row(name)).open).toBe(false);

    await user.click(screen.getByText(t.horarios));
    const schedule = await row(t.horarios);
    expect(schedule.open).toBe(true);
    expect(within(schedule).getByText('Segunda-feira')).toBeInTheDocument();
    expect(within(schedule).getByText('08:00 às 12:00, 14:00 às 18:00')).toBeInTheDocument();
    expect(within(schedule).getByText('Quarta-feira')).toBeInTheDocument();
    expect(within(await row(t.denuncia)).getByRole('button', { name: t.denunciarPerfil, hidden: true })).toBeInTheDocument();
  });

  it('shows the average at the top and each published review', async () => {
    renderAt('/p/ana-diarista');
    expect(await screen.findByText(t.nota('4,5', 2))).toBeInTheDocument();
    const reviews = screen.getByRole('heading', { name: t.avaliacoes }).closest('section') as HTMLElement;
    expect(within(reviews).getByText('Impecável')).toBeInTheDocument();
    expect(within(reviews).getByRole('img', { name: 'Nota 4 de 5' })).toBeInTheDocument();
  });

  it('says there are no published reviews yet', async () => {
    fake.rpcs.get_provider_page = () => ({ data: page({ reviews: [] }), error: null });
    renderAt('/p/ana-diarista');
    expect(await screen.findByText(t.semAvaliacoes)).toBeInTheDocument();
  });

  it('does not show reviews for an occupation that forbids public ratings', async () => {
    const base = page();
    fake.rpcs.get_provider_page = () => ({
      data: page({ occupations: [{ ...(base.occupations[0] as object), rating_ranking: false }], reviews: [] }),
      error: null,
    });
    renderAt('/p/ana-diarista');
    expect(await screen.findByText(t.semNotaPublica)).toBeInTheDocument();
    expect(screen.queryByText(t.semAvaliacoes)).not.toBeInTheDocument();
  });

  it('states the registry as informed or confirmed by WorkEasy, never as verified', async () => {
    const regulated = (status: string) => ({
      slug: 'psicologo',
      name: 'Psicólogo',
      is_primary: true,
      registry_name: 'CRP',
      registry_number: '06/12345',
      registry_uf: 'SP',
      registry_status: status,
      rating_ranking: false,
    });
    fake.rpcs.get_provider_page = () => ({
      data: page({
        occupations: [regulated('informed'), { ...regulated('confirmed'), slug: 'psicanalista', name: 'Psicanalista', is_primary: false }],
      }),
      error: null,
    });
    renderAt('/p/ana-diarista');
    expect(await screen.findByText('CRP nº 06/12345/SP: informado pelo profissional')).toBeInTheDocument();
    expect(screen.getByText('CRP nº 06/12345/SP: confirmado pelo WorkEasy')).toBeInTheDocument();
    expect(screen.getByText(t.registroAjuda)).toBeInTheDocument();
    expect(document.body.textContent?.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()).not.toMatch(/verificad/);
  });

  it('puts the main service first, whatever the order, and the others as tags (DD252)', async () => {
    const service = (slug: string, name: string, is_primary = false) => ({ ...page().occupations[0], slug, name, is_primary });
    fake.rpcs.get_provider_page = () => ({
      data: page({ occupations: [service('passadeira', 'Passadeira'), service('diarista', 'Diarista', true), service('baba', 'Babá')], services: [], availability: [] }),
      error: null,
    });
    renderAt('/p/ana-diarista');
    expect((await screen.findByText(t.principal)).nextElementSibling).toHaveTextContent('Diarista');
    expect(within(screen.getByRole('list', { name: t.tambem })).getAllByRole('listitem').map(item => item.textContent)).toEqual(['Passadeira', 'Babá']);
    expect(screen.getByRole('link', { name: t.pedir })).toHaveAttribute('href', '/pedido?servico=diarista');
  });

  it('asks for the service instead when the professional has no prices or hours, and says who gets the request', async () => {
    fake.rpcs.get_provider_page = () => ({ data: page({ services: [], availability: [] }), error: null });
    renderAt('/p/ana-diarista');
    await screen.findByRole('heading', { level: 1, name: 'Ana Diarista' });
    expect(screen.queryByRole('link', { name: t.agendar })).not.toBeInTheDocument();
    expect(screen.getByText(t.semServicos)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: t.pedir })).toHaveAttribute('href', '/pedido?servico=diarista');
    expect(screen.getByText(t.pedirAjuda)).toBeInTheDocument();
    expect(screen.queryByText(t.horarios)).not.toBeInTheDocument();
  });

  it('shows not found for an unknown or unapproved professional', async () => {
    fake.rpcs.get_provider_page = () => ({ data: null, error: null });
    renderAt('/p/ninguem');
    expect(await screen.findByRole('heading', { name: t.naoEncontrado })).toBeInTheDocument();
  });

  it('shows a failure in pt-BR, with a way to try again', async () => {
    const user = userEvent.setup();
    fake.rpcs.get_provider_page = () => ({ data: null, error: { message: 'Failed to fetch' } });
    renderAt('/p/ana-diarista');
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.network);
    fake.rpcs.get_provider_page = () => ({ data: page(), error: null });
    await user.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Ana Diarista' })).toBeInTheDocument();
  });
});

describe('/agendar/:slug', () => {
  // Far from Brasília: the day and the slots must still be São Paulo time
  const originalTz = process.env.TZ;
  beforeAll(() => {
    process.env.TZ = 'Asia/Tokyo';
    // The slots of these tests are on 15/01/2030: the clock is fixed the day before
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2030-01-14T12:00:00-03:00'));
  });
  afterAll(() => {
    vi.useRealTimers();
    process.env.TZ = originalTz;
  });

  const SLOTS = [
    '["2030-01-15 12:00:00+00","2030-01-15 13:30:00+00")',
    '["2030-01-15 13:00:00+00","2030-01-15 14:30:00+00")',
  ];
  const HOUR = 'terça-feira, 15/01/2030 · 09:00 – 10:30';
  const slotCalls = () => fake.rpcCalls.filter(call => call.name === 'available_slots');

  beforeEach(() => {
    // The entry that a test with the history of the browser left says nothing to the router in memory of the next one
    window.history.replaceState(null, '', '/');
    sessionStorage.clear();
    localStorage.clear();
    fake.reset();
    fake.tables = worldTables(newWorld());
    fake.rpcs = {
      ...noAdmin,
      get_provider_page: () => ({ data: page(), error: null }),
      available_slots: args => ({ data: args?.p_day === '2030-01-15' ? SLOTS : [], error: null }),
      book_direct: () => ({ data: 'book-new', error: null }),
    };
    fake.session = { access_token: 't', user: { id: CLIENT_ID, email: 'maria@example.com' } };
  });

  /** The first question of someone with one service: the hour. A tap goes on to the last screen. */
  const pickSlot = async (user: ReturnType<typeof userEvent.setup>) => {
    expect(await screen.findByRole('heading', { name: agendar.quando })).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: HOUR }));
  };

  it('takes an hour of the list even when the clock of the phone is ahead', async () => {
    vi.setSystemTime(new Date('2030-01-15T10:00:00-03:00'));
    try {
      const user = userEvent.setup();
      renderAt('/agendar/ana-diarista');
      await pickSlot(user);
      expect(await screen.findByRole('heading', { name: agendar.confira })).toBeInTheDocument();
    } finally {
      vi.setSystemTime(new Date('2030-01-14T12:00:00-03:00'));
    }
  });

  it('asks one thing at a time: the free hours in São Paulo time, then the confirmation', async () => {
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByRole('heading', { level: 1, name: agendar.titulo('Ana Diarista') })).toBeInTheDocument();
    expect(await screen.findByText('Passo 1 de 2')).toBeInTheDocument();
    await pickSlot(user);
    expect(slotCalls()[0].args).toEqual({ p_provider: PROVIDER_ID, p_day: '2030-01-14', p_duration_minutes: 90 });

    expect(await screen.findByRole('heading', { name: agendar.confira })).toHaveFocus();
    expect(screen.getByText(naHora.quando('terça-feira, 15/01/2030', '09:00', '10:30'))).toBeInTheDocument();
    expect(screen.getByText('A partir de R$ 180,00 por dia')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(agendar.precoAjuda))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: HOUR })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText(agendar.recado), 'Portão azul');
    await user.click(screen.getByRole('button', { name: agendar.pedir }));

    // The booking's own screen says that the answer is still to come
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
    expect(fake.rpcCalls.find(c => c.name === 'book_direct')?.args).toEqual({
      p_provider: PROVIDER_ID,
      p_service: 'svc-1',
      p_period: '[2030-01-15T12:00:00.000Z,2030-01-15T13:30:00.000Z)',
      p_notes: 'Portão azul',
    });
  });

  it('takes the district along when the person says it, so that the professional sees it before the answer', async () => {
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    await pickSlot(user);
    await user.type(await screen.findByLabelText(agendar.bairro), 'Lapa');
    await user.click(await screen.findByRole('button', { name: /^Lapa/ }));
    await user.click(screen.getByRole('button', { name: agendar.pedir }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
    expect(fake.rpcCalls.find(c => c.name === 'book_direct')?.args).toMatchObject({ p_neighborhood: 'nb-lapa' });
  });

  it('never sends the booking with Enter in the district, nor drops one written by half without a word', async () => {
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    await pickSlot(user);
    const field = await screen.findByLabelText(agendar.bairro);
    await user.type(field, '{Enter}');
    await user.type(field, 'Zzz{Enter}');
    await user.click(screen.getByRole('button', { name: agendar.pedir }));
    expect(await screen.findByText(agendar.bairroPelaMetade)).toBeInTheDocument();
    expect(fake.rpcCalls.filter(c => c.name === 'book_direct')).toHaveLength(0);
    await user.clear(field);
    await user.click(screen.getByRole('button', { name: agendar.pedir }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
  });

  it('asks for no district when the list did not come, and books all the same', async () => {
    fake.tables.neighborhoods = () => ({ data: null, error: { message: 'Failed to fetch' } });
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    await pickSlot(user);
    await user.click(await screen.findByRole('button', { name: agendar.pedir }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
    expect(screen.queryByLabelText(agendar.bairro)).not.toBeInTheDocument();
  });

  describe('left while the booking is being sent, and opened again', () => {
    const DRAFT = 'workeasy:rascunho:agendar:ana-diarista';
    const booked = () => fake.rpcCalls.filter(call => call.name === 'book_direct');
    let answer: (() => void) | undefined;
    const open = (booking = <Where />) => {
      answer = undefined;
      fake.rpcs.book_direct = () => new Promise(resolve => { answer = () => resolve({ data: 'book-new', error: null }); }) as never;
      window.history.replaceState(null, '', '/agendar/ana-diarista');
      render(
        <AuthProvider>
          <BrowserRouter>
            <Link to="/outra">Outra tela</Link>
            <Link to="/agendar/ana-diarista">De volta</Link>
            <Suspense fallback={null}>
              <Routes>
                <Route path="/agendar/:slug" element={<Agendar />} />
                <Route path="/atendimentos/:id" element={booking} />
                <Route path="*" element={<Where />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>,
      );
    };
    const sendAndComeBack = async (user: ReturnType<typeof userEvent.setup>) => {
      await pickSlot(user);
      await user.click(await screen.findByRole('button', { name: agendar.pedir }));
      await waitFor(() => expect(answer).toBeTypeOf('function'));
      await user.click(screen.getByRole('link', { name: 'Outra tela' }));
      await user.click(screen.getByRole('link', { name: 'De volta' }));
    };

    it('ends in the booking instead of offering the same hour', async () => {
      const user = userEvent.setup();
      open();
      await sendAndComeBack(user);
      expect(await screen.findByRole('button', { name: agendar.pedir })).toBeEnabled();
      await act(async () => answer!());
      expect(await screen.findByText('/atendimentos/book-new')).toBeInTheDocument();
      expect(booked()).toHaveLength(1);
      expect(localStorage.getItem(DRAFT)).toBeNull();
    });

    it('tells who came back that it was sent, while the booking is still loading', async () => {
      const Slow = lazy(() => new Promise<never>(() => {}));
      const user = userEvent.setup();
      open(<Slow />);
      await sendAndComeBack(user);
      expect(await screen.findByRole('button', { name: agendar.pedir })).toBeEnabled();
      await act(async () => answer!());
      await waitFor(() => expect(window.location.pathname).toBe('/atendimentos/book-new'));
      expect(screen.getByText(agendar.enviado)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: agendar.pedir })).not.toBeInTheDocument();
      expect(booked()).toHaveLength(1);
    });

    it('says that the booking is opening, and moves on again who goes back to the hours before it opened', async () => {
      let arrive!: () => void;
      const Booking = lazy(() => new Promise<{ default: React.FC }>(resolve => { arrive = () => resolve({ default: Where }); }));
      const user = userEvent.setup();
      open(<Booking />);
      await pickSlot(user);
      await user.click(await screen.findByRole('button', { name: agendar.pedir }));
      await waitFor(() => expect(answer).toBeTypeOf('function'));
      await act(async () => answer!());
      await waitFor(() => expect(window.location.pathname).toBe('/atendimentos/book-new'));
      expect(screen.getByText(agendar.enviado)).toBeInTheDocument();
      await act(async () => {
        const gone = new Promise(resolve => { window.addEventListener('popstate', resolve, { once: true }); });
        window.history.back();
        await gone;
      });
      await waitFor(() => expect(window.location.pathname).toBe('/atendimentos/book-new'));
      expect(screen.queryByRole('heading', { name: agendar.quando })).not.toBeInTheDocument();
      await act(async () => arrive());
      expect(await screen.findByText('/atendimentos/book-new')).toBeInTheDocument();
      expect(booked()).toHaveLength(1);
    });

    it('leaves alone who is already booking another service of the same professional', async () => {
      const base = page();
      fake.rpcs.get_provider_page = () => ({
        data: page({ services: [...base.services, { id: 'svc-2', title: 'Passar roupa', occupation_slug: 'passadeira', price_min_cents: 9000, price_max_cents: 9000, unit: 'servico', duration_minutes: 90 }] }),
        error: null,
      });
      const user = userEvent.setup();
      open();
      await user.click(await screen.findByRole('button', { name: /^Faxina completa/ }));
      await sendAndComeBack(user);
      await user.click(await screen.findByRole('button', { name: 'Voltar' }));
      await user.click(await screen.findByRole('button', { name: 'Voltar' }));
      await user.click(await screen.findByRole('button', { name: /^Passar roupa/ }));
      await act(async () => answer!());
      expect(window.location.pathname).toBe('/agendar/ana-diarista');
      expect(screen.getByRole('heading', { name: agendar.quando })).toBeInTheDocument();
      expect(JSON.parse(localStorage.getItem(DRAFT)!).value).toMatchObject({ serviceId: 'svc-2' });
    });
  });

  it('asks which service first when there is more than one, with the price and the time of each', async () => {
    const base = page();
    fake.rpcs.get_provider_page = () => ({
      data: page({ services: [...base.services, { ...base.services[0], id: 'svc-2', title: 'Passar roupa', price_min_cents: 9000, price_max_cents: null, unit: 'servico', duration_minutes: null }] }),
      error: null,
    });
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByRole('heading', { name: agendar.servico })).toBeInTheDocument();
    expect(screen.getByText(agendar.opcao('R$ 180,00 a R$ 250,00 por dia', '1 h 30 min'))).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Passar roupa/ }));
    expect(await screen.findByRole('heading', { name: agendar.quando })).toBeInTheDocument();
    // Without a duration, one hour is looked for
    await waitFor(() => expect(slotCalls()[0].args).toMatchObject({ p_duration_minutes: 60 }));
  });

  it('confirms at once a service with automatic confirmation, for the price shown (plan SC-11)', async () => {
    const base = page();
    fake.rpcs.get_provider_page = () => ({ data: { ...base, services: base.services.map(item => ({ ...item, instant_booking: true })) }, error: null });
    fake.rpcs.book_instant = () => ({ data: 'book-now', error: null });
    fake.tables.neighborhoods = () => ({ data: [{ id: 'nb-guarulhos', city: 'Guarulhos', name: 'Guarulhos', slug: 'guarulhos', zone: 'Grande São Paulo' }], error: null });
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    await pickSlot(user);
    expect(await screen.findByRole('heading', { name: naHora.confirmar })).toBeInTheDocument();
    expect(screen.getByText(formatCents(18000), { normalizer: text => text })).toBeInTheDocument();
    // Without the place the button says what is missing
    await user.click(screen.getByRole('button', { name: naHora.agendar }));
    expect(await screen.findByRole('alert')).toHaveTextContent(agendar.faltaBairro);
    expect(fake.rpcCalls.some(c => c.name === 'book_instant')).toBe(false);
    // Any place of the region, not only the ones of the professional (DD246)
    await user.type(screen.getByLabelText(naHora.pagina.bairro), 'guaru');
    await user.click(await screen.findByRole('button', { name: 'Guarulhos' }));
    await user.click(screen.getByRole('button', { name: naHora.agendar }));
    expect(await screen.findByText('Tela do atendimento')).toBeInTheDocument();
    expect(fake.rpcCalls.find(c => c.name === 'book_instant')?.args).toMatchObject({ p_service: 'svc-1', p_price_cents: 18000, p_neighborhood: 'nb-guarulhos' });
    expect(fake.rpcCalls.some(c => c.name === 'book_direct')).toBe(false);
  });

  it('goes back to the free hours, read again, when the chosen one was lost', async () => {
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    fake.rpcs.book_direct = () => ({ data: null, error: { code: 'P0001', message: 'slot_unavailable' } });
    await pickSlot(user);
    const before = slotCalls().length;
    await user.click(await screen.findByRole('button', { name: agendar.pedir }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Este horário não está mais livre. Escolha outro horário.');
    expect(screen.getByRole('heading', { name: agendar.quando })).toBeInTheDocument();
    await waitFor(() => expect(slotCalls().length).toBeGreaterThan(before));
    expect(screen.queryByText('Tela do atendimento')).not.toBeInTheDocument();
  });

  it('explains the booking limit rule and keeps what was filled in', async () => {
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    fake.rpcs.book_direct = () => ({ data: null, error: { code: 'P0001', message: 'booking_limit' } });
    await pickSlot(user);
    await user.click(await screen.findByRole('button', { name: agendar.pedir }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.booking_limit);
    expect(screen.getByRole('heading', { name: agendar.confira })).toBeInTheDocument();
  });

  it('says when there is no free hour ahead, and never offers a period the agenda does not have', async () => {
    fake.rpcs.available_slots = () => ({ data: [], error: null });
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByText(agendar.lotado)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: agendar.outros })).toHaveAttribute('href', '/pedido?servico=diarista');
    expect(screen.queryByRole('button', { name: combinado.periodos.manha })).not.toBeInTheDocument();
  });

  it('leads from the three hours suggested to every hour of the day, the first one chosen in the calendar', async () => {
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    await user.click(await screen.findByRole('button', { name: combinado.outroHorario }));
    expect(screen.getByLabelText(combinado.dia)).toHaveValue('2030-01-14');
    expect(screen.queryByRole('button', { name: combinado.outroHorario })).not.toBeInTheDocument();
  });

  it('books a day far ahead by the calendar, also when the next two weeks are full', async () => {
    const far = ['["2030-03-02 11:00:00+00","2030-03-02 12:30:00+00")', '["2030-03-02 11:30:00+00","2030-03-02 13:00:00+00")'];
    fake.rpcs.available_slots = args => ({ data: args?.p_day === '2030-03-02' ? far : [], error: null });
    const user = userEvent.setup();
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByText(agendar.lotado)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: combinado.outroDia }));
    // The first day that was not looked at
    const day = await screen.findByLabelText(combinado.dia);
    expect(day).toHaveValue('2030-01-28');
    expect(day).toHaveAttribute('max', '2031-01-14');
    expect(document.activeElement).toContainElement(day);
    expect(await screen.findByText(combinado.nenhumNoDia)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: agendar.outros })).toHaveAttribute('href', '/pedido?servico=diarista');

    const asked = slotCalls().length;
    // Typed, the year passes by days that do not exist: nothing is asked for them
    fireEvent.change(day, { target: { value: '0002-03-02' } });
    fireEvent.change(day, { target: { value: '2032-03-02' } });
    expect(slotCalls()).toHaveLength(asked);
    fireEvent.change(day, { target: { value: '2030-03-02' } });
    // Every free hour of the day, also the ones that overlap
    const hours = await screen.findByRole('list', { name: 'sábado, 02/03/2030' });
    expect(screen.queryByRole('link', { name: agendar.outros })).not.toBeInTheDocument();
    expect(within(hours).getAllByRole('button').map(item => item.textContent)).toEqual(['08:00 – 09:30', '08:30 – 10:00']);
    await user.click(within(hours).getByRole('button', { name: '08:30 – 10:00' }));
    expect(await screen.findByText(naHora.quando('sábado, 02/03/2030', '08:30', '10:00'))).toBeInTheDocument();
  });

  it('booked after the person went to another screen, does not take them out of there', async () => {
    let answer!: () => void;
    fake.rpcs.book_direct = () => new Promise(resolve => { answer = () => resolve({ data: 'book-new', error: null }); }) as never;
    const user = userEvent.setup();
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/agendar/ana-diarista']}>
          <Link to="/outra">Outra tela</Link>
          <Routes>
            <Route path="/agendar/:slug" element={<Agendar />} />
            <Route path="*" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    await pickSlot(user);
    await user.click(await screen.findByRole('button', { name: agendar.pedir }));
    await waitFor(() => expect(answer).toBeTypeOf('function'));
    await user.click(screen.getByRole('link', { name: 'Outra tela' }));
    expect(await screen.findByText('/outra')).toBeInTheDocument();
    await act(async () => answer());
    expect(screen.getByText('/outra')).toBeInTheDocument();
    // It was booked: nothing of it waits on this phone to be sent again
    expect(JSON.stringify({ ...localStorage })).not.toMatch(/agendar:ana-diarista/);
  });

  it('lets a visitor choose first, asks to sign in at the end and comes back to the last screen', async () => {
    fake.session = null;
    const user = userEvent.setup();
    const { unmount } = render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/agendar/ana-diarista']}>
          <Routes>
            <Route path="/agendar/:slug" element={<Agendar />} />
            <Route path="/entrar" element={<Where />} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>,
    );
    await pickSlot(user);
    expect(await screen.findByText(agendar.entrarAviso)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: agendar.entrarPedir }));
    expect(await screen.findByText('/entrar?next=%2Fagendar%2Fana-diarista')).toBeInTheDocument();
    expect(fake.rpcCalls.some(c => c.name === 'book_direct')).toBe(false);
    unmount();

    fake.session = { access_token: 't', user: { id: CLIENT_ID, email: 'maria@example.com' } };
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByRole('heading', { name: agendar.confira })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: agendar.pedir })).toBeEnabled();
  });

  it('does not bring back an hour that has already passed', async () => {
    localStorage.setItem('workeasy:rascunho:agendar:ana-diarista', JSON.stringify({
      savedAt: Date.now(),
      value: { serviceId: 'svc-1', start: '2030-01-14T12:00:00.000Z', end: '2030-01-14T13:30:00.000Z', where: '', notes: '' },
    }));
    localStorage.setItem('workeasy:rascunho:agendar:ana-diarista:passo', JSON.stringify({ savedAt: Date.now(), value: 'confirmar' }));
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByRole('heading', { name: agendar.quando })).toBeInTheDocument();
  });

  it('points to a request when the professional has no bookable hours', async () => {
    fake.rpcs.get_provider_page = () => ({ data: page({ availability: [] }), error: null });
    renderAt('/agendar/ana-diarista');
    expect(await screen.findByText(agendar.semAgenda)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: agendar.pedirServico })).toHaveAttribute('href', '/pedido?servico=diarista');
  });

  it('shows not found for an unknown professional', async () => {
    fake.rpcs.get_provider_page = () => ({ data: null, error: null });
    renderAt('/agendar/ninguem');
    expect(await screen.findByRole('heading', { name: agendar.naoEncontrado })).toBeInTheDocument();
  });
});
