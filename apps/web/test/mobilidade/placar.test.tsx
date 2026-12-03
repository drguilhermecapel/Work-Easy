import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RideScoreboard from '../../pages/admin/RideScoreboard';
import { firstWindowCapabilities } from '../../lib/o17FirstWindow';
import { adminRoutes } from '../../pages/admin/routes';
import { o17Scoreboard, type ScoreCriterion, type ScoreMarket, type ScorePlatform, type Scoreboard } from '../../services/o17Scoreboard';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true, isAdmin: true }),
}));
vi.mock('../../services/o17Scoreboard', () => ({
  o17Scoreboard: {
    read: vi.fn(),
    prepareFirstWindow: vi.fn(),
    saveCriterion: vi.fn(),
    removeCriterion: vi.fn(),
    freeze: vi.fn(),
    exclude: vi.fn(),
    recordAcceptance: vi.fn(),
    recordProof: vi.fn(),
    recordAvailability: vi.fn(),
  },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const par = (id: string, title: string, extra: Partial<Scoreboard['pars'][number]> = {}) => ({
  id,
  stage: Number(id[4]),
  title,
  credited: false,
  modalities: [],
  missing_modalities: [],
  accepted: false,
  acceptances: [],
  criteria: 0,
  excluded: 0,
  frozen: 0,
  live_proofs: 0,
  rehearsal_proofs: 0,
  available: 0,
  first_trips: 0,
  ...extra,
});
const criterion = (id: string, extra: Partial<ScoreCriterion> = {}): ScoreCriterion => ({
  id,
  par_id: 'PAR-603',
  subcapability: 'Táxi com preço final',
  country: 'BR',
  city: 'São Paulo',
  market: 'corrida_avulsa',
  platform: 'todas',
  modality: 'taxi',
  excluded: false,
  excluded_reason: null,
  excluded_at: null,
  frozen: true,
  live_proof: false,
  created_at: '2026-11-28T12:00:00Z',
  proofs: [],
  availability: [],
  ...extra,
});
const taxi = criterion('c-taxi', { live_proof: true });
const moto = criterion('c-moto', { subcapability: 'Moto com capacete', modality: 'moto' });
const draft = criterion('c-rio', { city: 'Rio de Janeiro', frozen: false });
const board: Scoreboard = {
  environment: 'simulation',
  credited: 0,
  total: 47,
  score: '0/47',
  stages: [1, 2, 3, 4, 5, 6].map((stage) => ({ stage, credited: 0, total: [7, 7, 8, 8, 8, 9][stage - 1] })),
  pars: [
    par('PAR-101', 'Encontrar e confirmar os pontos'),
    par('PAR-603', 'Táxi e moto por regime local', { criteria: 3, frozen: 2, live_proofs: 1, modalities: ['taxi', 'moto'] }),
  ],
  journeys: [
    {
      country: 'BR',
      city: 'Rio de Janeiro',
      market: 'corrida_avulsa',
      freeze: null,
      denominator: 1,
      excluded: 0,
      live_proofs: 0,
      rehearsal_proofs: 0,
      available: 0,
      first_trips: 0,
      criteria: [draft],
    },
    {
      country: 'BR',
      city: 'São Paulo',
      market: 'corrida_avulsa',
      freeze: { id: 'f1', country: 'BR', city: 'São Paulo', market: 'corrida_avulsa', reference: 'ATO-1', criteria: 2, frozen_at: '2026-11-28T12:00:00Z' },
      denominator: 2,
      excluded: 0,
      live_proofs: 1,
      rehearsal_proofs: 0,
      available: 0,
      first_trips: 0,
      criteria: [taxi, moto],
    },
  ],
};
const open = () =>
  render(
    <MemoryRouter>
      <RideScoreboard />
    </MemoryRouter>,
  );
const panel = async (name: string) => fireEvent.click(await screen.findByRole('button', { name }));
const form = (name: string) => screen.getByRole('form', { name });
const change = (label: string, value: string) =>
  fireEvent.change(within(form('Salvar critério local')).getByLabelText(label), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(o17Scoreboard.read).mockResolvedValue(board);
});

describe('rascunho das duas jornadas do primeiro turno em São Paulo', () => {
  const ids = [
    101, 102, 103, 104, 105, 106, 107,
    201, 202, 203, 206, 207,
    301, 302, 303, 304, 305, 306, 307, 308,
    401, 402, 406, 407, 408,
  ].map((n) => 'PAR-' + n);
  const markets: ScoreMarket[] = ['corrida_avulsa', 'transporte_prestador'];

  function mockDraft(criteria: ScoreCriterion[] = []) {
    const snapshot = (): Scoreboard => ({
      ...board,
      pars: ids.map((id) => par(id, id)),
      journeys: markets.map((market) => {
        const rows = criteria.filter((c) => c.market === market);
        return { ...board.journeys[1], market, criteria: rows, freeze: null, denominator: rows.length, live_proofs: 0 };
      }),
    });
    vi.mocked(o17Scoreboard.read).mockImplementation(async () => snapshot());
    const commit = (market: ScoreMarket, platform: ScorePlatform) => {
      const existing = criteria.filter((row) => row.market === market);
      const missing = firstWindowCapabilities(market).filter((item) => !existing.some((row) => row.par_id === item.par));
      for (const { par, subcapability } of missing)
        criteria.push(criterion(market + par, { market, platform, modality: 'car', par_id: par, frozen: false, subcapability }));
      return { added: missing.length, existing: ids.length - missing.length };
    };
    vi.mocked(o17Scoreboard.prepareFirstWindow).mockImplementation(async (market, platform) => commit(market, platform));
    return { criteria, commit };
  }

  async function openPilot() {
    open();
    await panel('Denominador local');
    const view = await screen.findByRole('form', { name: 'Preparar primeira janela de São Paulo' });
    const f = within(view);
    const market = f.getByLabelText('Jornada do piloto');
    const platform = f.getByLabelText('Plataforma do piloto');
    const prepare = f.getByRole('button', { name: 'Preparar critérios faltantes' });
    const select = (journey: ScoreMarket, channel: ScorePlatform) => {
      fireEvent.change(market, { target: { value: journey } });
      fireEvent.change(platform, { target: { value: channel } });
    };
    return { f, view, market, platform, prepare, select };
  }

  afterEach(() => {
    for (const operation of [o17Scoreboard.saveCriterion, o17Scoreboard.removeCriterion, o17Scoreboard.freeze,
      o17Scoreboard.exclude, o17Scoreboard.recordAcceptance, o17Scoreboard.recordProof, o17Scoreboard.recordAvailability])
      expect(operation).not.toHaveBeenCalled();
  });

  it('exibe os 25 IDs do roteiro e prepara cada jornada em uma única operação', async () => {
    const { criteria } = mockDraft();
    const { view, market, platform, prepare, select } = await openPilot();
    const values = (field: HTMLElement) => within(field).getAllByRole('option').map((o) => o.getAttribute('value')).sort();
    expect(values(market)).toEqual(['', ...markets]);
    expect(values(platform)).toEqual(['', 'android', 'ios', 'todas', 'web']);
    expect(prepare).toBeDisabled();
    fireEvent.change(market, { target: { value: 'corrida_avulsa' } });
    expect(prepare).toBeDisabled();
    const descriptions: string[] = [];
    for (const [journey, channel] of [['corrida_avulsa', 'android'], ['transporte_prestador', 'todas']] as const) {
      select(journey, channel);
      const summary = within(view).getByText('Conferir os 25 critérios da jornada');
      if (!summary.closest('details')?.open) fireEvent.click(summary);
      const entries = within(view).getAllByRole('listitem');
      expect(entries.map((item) => item.textContent?.match(/PAR-\d{3}/)?.[0]).sort()).toEqual(ids);
      const booking = within(view).getByText(/PAR-105/);
      expect(booking).toBeVisible();
      descriptions.push(booking.textContent ?? '');
      expect(prepare).toBeEnabled();
      fireEvent.click(prepare);
      expect(await within(view).findByText(/25 de 25 critérios correspondem/)).toBeVisible();
      expect(criteria.filter((c) => c.market === journey)).toHaveLength(25);
      expect(prepare).toBeDisabled();
      select(journey, 'ios');
      expect(prepare).toBeDisabled();
    }
    expect(descriptions[0]).toMatch(/reserv/i);
    expect(descriptions[1]).toMatch(/atendimento/i);
    expect(descriptions[1]).not.toBe(descriptions[0]);
    const calls = vi.mocked(o17Scoreboard.prepareFirstWindow).mock.calls;
    expect(calls).toEqual([
      ['corrida_avulsa', 'android', expect.stringMatching(UUID)],
      ['transporte_prestador', 'todas', expect.stringMatching(UUID)],
    ]);
    expect(calls[0][2]).not.toBe(calls[1][2]);
  });

  it.each([
    ['subcapacidade personalizada', { par_id: 'PAR-101', subcapability: 'Entrada lateral validada' }],
    ['PAR adicional fora do denominador', { par_id: 'PAR-603', subcapability: 'Táxi conveniado' }],
    ['mesmo PAR em outra plataforma', { par_id: 'PAR-101', platform: 'ios' as const }],
  ])('conserva o rascunho inteiro para revisão quando já existe %s', async (_scenario, extra) => {
    const original = criterion('manual', { platform: 'web', modality: 'car', frozen: false, ...extra });
    const { criteria } = mockDraft([original]);
    const { view, prepare, select } = await openPilot();
    select('corrida_avulsa', 'web');
    expect(within(view).getByText(/Revise os registros/)).toBeVisible();
    expect(within(view).getByText(original.par_id + ' · ' + original.subcapability, { exact: false })).toBeVisible();
    expect(prepare).toBeDisabled();
    fireEvent.click(prepare);
    expect(o17Scoreboard.prepareFirstWindow).not.toHaveBeenCalled();
    expect(criteria).toEqual([original]);
    select('transporte_prestador', 'web');
    expect(prepare).toBeEnabled();
  });

  it('completa o rascunho compatível sem substituir o ID que a operação já cadastrou', async () => {
    const appointment = firstWindowCapabilities('transporte_prestador').find((item) => item.par === 'PAR-105')!;
    const original = criterion('manual', {
      par_id: appointment.par, subcapability: appointment.subcapability, market: 'transporte_prestador',
      platform: 'web', modality: 'car', frozen: false,
    });
    const { criteria } = mockDraft([original]);
    const { prepare, select } = await openPilot();
    select('transporte_prestador', 'web');
    expect(prepare).toBeEnabled();
    expect(screen.getByText(/1 de 25 critérios correspondem/)).toBeVisible();
    fireEvent.click(prepare);
    expect(await screen.findByText(/24 incluídos e 1 já cadastrados/)).toBeVisible();
    expect(criteria.map((row) => row.par_id).sort()).toEqual(ids);
    expect(criteria.find((row) => row.par_id === 'PAR-105')).toBe(original);
    expect(o17Scoreboard.prepareFirstWindow).toHaveBeenCalledTimes(1);
  });

  it('respeita o congelamento de toda a jornada mesmo quando outra plataforma é escolhida', async () => {
    const { f, prepare, select } = await openPilot();
    select('corrida_avulsa', 'android');
    expect(f.getByText(/já está congelado/)).toBeVisible();
    expect(prepare).toBeDisabled();
    fireEvent.click(prepare);
    expect(o17Scoreboard.prepareFirstWindow).not.toHaveBeenCalled();
    select('transporte_prestador', 'android');
    expect(prepare).toBeEnabled();
  });

  it('reutiliza a chave da jornada após falha sem persistência', async () => {
    mockDraft();
    vi.mocked(o17Scoreboard.prepareFirstWindow).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { f, prepare, select } = await openPilot();
    select('corrida_avulsa', 'ios');
    fireEvent.click(prepare);
    expect(await f.findByRole('alert')).toBeVisible();
    fireEvent.click(prepare);
    expect(await f.findByText(/25 de 25 critérios correspondem/)).toBeVisible();
    expect(prepare).toBeDisabled();
    const calls = vi.mocked(o17Scoreboard.prepareFirstWindow).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0]).toEqual(['corrida_avulsa', 'ios', expect.stringMatching(UUID)]);
    expect(calls[1]).toEqual(calls[0]);
  });

  it('relê o denominador após a perda da resposta de uma preparação já persistida', async () => {
    const { commit } = mockDraft();
    vi.mocked(o17Scoreboard.prepareFirstWindow).mockImplementationOnce(async (market, platform) => {
      commit(market, platform);
      throw new TypeError('Failed to fetch');
    });
    const { f, prepare, select } = await openPilot();
    select('transporte_prestador', 'web');
    fireEvent.click(prepare);
    expect(await f.findByText(/25 de 25 critérios correspondem/)).toBeVisible();
    expect(await f.findByRole('status')).toHaveTextContent('A consulta ao placar confirmou os 25 critérios');
    expect(f.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(prepare).toBeDisabled());
    fireEvent.click(prepare);
    expect(o17Scoreboard.prepareFirstWindow).toHaveBeenCalledTimes(1);
  });
});

describe('administração · placar da paridade O17', () => {
  it('abre /admin/corridas/placar dentro da administração, com o link depois das modalidades', async () => {
    render(
      <MemoryRouter initialEntries={['/admin/corridas/placar']}>
        <Suspense fallback={<p>Carregando</p>}>
          <Routes>{adminRoutes}</Routes>
        </Suspense>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { level: 1, name: 'Placar da paridade de mobilidade' })).toBeInTheDocument();
    const menu = within(screen.getByRole('navigation', { name: 'Administração' }));
    const links = menu.getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(links.indexOf('/admin/corridas/placar')).toBe(links.indexOf('/admin/corridas/modalidades') + 1);
    expect(menu.getByRole('link', { name: 'Placar de corridas' })).toHaveAttribute('aria-current', 'page');
  });

  it('mostra o placar global e os três resultados lado a lado por ID, sem ler os painéis', async () => {
    open();
    expect(await screen.findByText('0/47')).toBeVisible();
    expect(screen.getByText('0 de 47 critérios com aceite registrado')).toBeVisible();
    const table = screen.getByRole('table', { name: 'Três resultados por ID' });
    for (const header of ['ID', 'Aceite técnico', 'Prova externa', 'Disponibilidade comercial', 'Placar global'])
      expect(within(table).getByRole('columnheader', { name: header })).toBeVisible();
    const row = within(table).getByRole('row', { name: /PAR-603/ });
    expect(within(row).getByText('1 de 3 com prova real')).toBeVisible();
    expect(within(row).getByText('Não creditado')).toBeVisible();
    expect(within(row).queryByText(/Falta critério/)).toBeNull();
    expect(screen.getByText(/Esta implantação é de ensaio/)).toBeVisible();
    expect(screen.getByText(/Etapa 6: 0\/9$/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Jornadas e critérios' })).toHaveAttribute('aria-pressed', 'false');
    expect(o17Scoreboard.saveCriterion).not.toHaveBeenCalled();
    expectAccessibleScreen();
  });

  it('soma os pontos técnicos das etapas antes de arredondar e mantém o crédito global', async () => {
    const acceptance = {
      id: 'acceptance', par_id: 'PAR-101', git_sha: 'a'.repeat(40), test_ref: 'CI',
      platform: 'web' as const, observed: 'Passou', recorded_at: '2026-12-03T08:00:00Z',
    };
    vi.mocked(o17Scoreboard.read).mockResolvedValue({
      ...board,
      pars: [
        par('PAR-101', 'Embarque', { accepted: true, acceptances: [acceptance, { ...acceptance, id: 'other' }] }),
        par('PAR-201', 'Oferta', { accepted: true, acceptances: [{ ...acceptance, par_id: 'PAR-201' }] }),
        par('PAR-603', 'Táxi e moto', { accepted: true, acceptances: [{ ...acceptance, par_id: 'PAR-603' }] }),
        par('PAR-604', 'Reserva', { criteria: 1, rehearsal_proofs: 1 }),
      ],
    });
    open();
    expect(await screen.findByText('7,38')).toBeVisible();
    expect(screen.getByText('3 de 47 critérios com aceite registrado')).toBeVisible();
    expect(screen.getByText(/Etapa 6: 1\/9 aceitos/)).toBeVisible();
    expect(screen.getByText('0/47')).toBeVisible();
  });

  it('mostra a modalidade que falta no ID composto e omite o aviso de ensaio na implantação real', async () => {
    vi.mocked(o17Scoreboard.read).mockResolvedValue({
      ...board,
      environment: 'live',
      pars: [par('PAR-603', 'Táxi e moto por regime local', { criteria: 1, frozen: 1, live_proofs: 1, accepted: true, modalities: ['taxi', 'moto'], missing_modalities: ['moto'] })],
    });
    open();
    const table = await screen.findByRole('table', { name: 'Três resultados por ID' });
    const row = within(table).getByRole('row', { name: /PAR-603/ });
    expect(within(row).getByText('Falta critério de moto')).toBeVisible();
    expect(within(row).getByText('Não creditado')).toBeVisible();
    expect(screen.queryByText(/Esta implantação é de ensaio/)).toBeNull();
  });

  it('abre as jornadas com o denominador congelado e o rascunho', async () => {
    open();
    await panel('Jornadas e critérios');
    expect(await screen.findByRole('heading', { name: 'BR · São Paulo · Corrida avulsa' })).toBeVisible();
    expect(screen.getByText(/pelo ato ATO-1, com 2 critérios/)).toBeVisible();
    expect(screen.getByText(/Denominador em rascunho/)).toBeVisible();
    expect(screen.getByRole('table', { name: 'Critérios de BR · São Paulo · Corrida avulsa' })).toBeVisible();
  });

  it('salva um critério e repete a mesma chave depois de uma falha', async () => {
    vi.mocked(o17Scoreboard.saveCriterion).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue(draft);
    open();
    await panel('Denominador local');
    await screen.findByRole('form', { name: 'Salvar critério local' });
    change('ID do roteiro', 'PAR-101');
    change('Subcapacidade', ' Buscar pontos ');
    change('Cidade', 'Curitiba');
    change('Mercado', 'transporte_prestador');
    change('Plataforma', 'android');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar critério' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar critério' }));
    expect(await screen.findByText('Critério PAR-101 · Buscar pontos salvo no rascunho de Curitiba.')).toBeVisible();
    const calls = vi.mocked(o17Scoreboard.saveCriterion).mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toEqual({
      criterion: null,
      par: 'PAR-101',
      subcapability: 'Buscar pontos',
      country: 'BR',
      city: 'Curitiba',
      market: 'transporte_prestador',
      platform: 'android',
      modality: null,
    });
    expect(calls[0][1]).toMatch(UUID);
    expect(calls[1][1]).toBe(calls[0][1]);
    expect(screen.getByRole('status')).toHaveTextContent('salvo no rascunho');
  });

  it('só oferece para alterar e retirar critérios de jornada não congelada', async () => {
    vi.mocked(o17Scoreboard.removeCriterion).mockResolvedValue({ id: 'c-rio', removed: true });
    open();
    await panel('Denominador local');
    const select = await screen.findByLabelText('Critério em rascunho');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Novo critério',
      'PAR-603 · Táxi com preço final · BR, Rio de Janeiro, Corrida avulsa, Todas, taxi',
    ]);
    fireEvent.change(select, { target: { value: 'c-rio' } });
    expect(within(form('Salvar critério local')).getByLabelText('Cidade')).toHaveValue('Rio de Janeiro');
    fireEvent.click(screen.getByRole('button', { name: 'Retirar critério' }));
    expect(await screen.findByText('Critério retirado do rascunho.')).toBeVisible();
    expect(o17Scoreboard.removeCriterion).toHaveBeenCalledWith('c-rio', expect.stringMatching(UUID));
  });

  it('congela o denominador de uma jornada com a referência do ato', async () => {
    vi.mocked(o17Scoreboard.freeze).mockResolvedValue({ ...board.journeys[1].freeze!, city: 'Rio de Janeiro', criteria: 1 });
    open();
    await panel('Denominador local');
    await screen.findByRole('form', { name: 'Congelar denominador' });
    const f = within(form('Congelar denominador'));
    fireEvent.change(f.getByLabelText('Cidade'), { target: { value: 'Rio de Janeiro' } });
    fireEvent.change(f.getByLabelText('Mercado'), { target: { value: 'corrida_avulsa' } });
    fireEvent.change(f.getByLabelText('Referência do ato de congelamento'), { target: { value: 'ATO-RJ' } });
    fireEvent.click(f.getByRole('button', { name: 'Congelar denominador' }));
    expect(await screen.findByText('Denominador de Rio de Janeiro congelado com 1 critérios.')).toBeVisible();
    expect(o17Scoreboard.freeze).toHaveBeenCalledWith(
      { country: 'BR', city: 'Rio de Janeiro', market: 'corrida_avulsa', reference: 'ATO-RJ' },
      expect.stringMatching(UUID),
    );
  });

  it('exige o motivo para excluir e envia o motivo com a chave', async () => {
    vi.mocked(o17Scoreboard.exclude).mockResolvedValue({ ...moto, excluded: true, excluded_reason: 'Moto sem área permitida' });
    open();
    await panel('Denominador local');
    await screen.findByRole('form', { name: 'Excluir critério por inaplicabilidade' });
    const f = within(form('Excluir critério por inaplicabilidade'));
    fireEvent.change(f.getByLabelText('Critério'), { target: { value: 'c-moto' } });
    fireEvent.submit(form('Excluir critério por inaplicabilidade'));
    expect(await screen.findByText(/Informe o motivo da inaplicabilidade/)).toBeVisible();
    expect(o17Scoreboard.exclude).not.toHaveBeenCalled();
    fireEvent.change(f.getByLabelText('Motivo da exclusão'), { target: { value: ' Moto sem área permitida ' } });
    fireEvent.click(f.getByRole('button', { name: 'Excluir critério' }));
    expect(await screen.findByText('Critério excluído por inaplicabilidade, com o motivo registrado.')).toBeVisible();
    expect(o17Scoreboard.exclude).toHaveBeenCalledWith('c-moto', 'Moto sem área permitida', expect.stringMatching(UUID));
  });

  it('registra aceite técnico com o SHA completo', async () => {
    vi.mocked(o17Scoreboard.recordAcceptance).mockResolvedValue({} as never);
    open();
    await panel('Aceites, provas e disponibilidade');
    await screen.findByRole('form', { name: 'Registrar aceite técnico' });
    const f = within(form('Registrar aceite técnico'));
    fireEvent.change(f.getByLabelText('ID do roteiro'), { target: { value: 'PAR-603' } });
    fireEvent.change(f.getByLabelText('SHA do commit'), { target: { value: 'ABC123' } });
    fireEvent.change(f.getByLabelText('Plataforma'), { target: { value: 'web' } });
    fireEvent.submit(form('Registrar aceite técnico'));
    expect(await screen.findByText('Informe o SHA completo, com 40 caracteres.')).toBeVisible();
    fireEvent.change(f.getByLabelText('SHA do commit'), { target: { value: 'AB'.repeat(20) } });
    fireEvent.change(f.getByLabelText('Referência do teste'), { target: { value: 'pgTAP 209' } });
    fireEvent.change(f.getByLabelText('Resultado observado'), { target: { value: 'Passou' } });
    fireEvent.click(f.getByRole('button', { name: 'Registrar aceite' }));
    expect(await screen.findByText('Aceite técnico de PAR-603 registrado.')).toBeVisible();
    expect(o17Scoreboard.recordAcceptance).toHaveBeenCalledWith(
      { par: 'PAR-603', gitSha: 'ab'.repeat(20), testRef: 'pgTAP 209', platform: 'web', observed: 'Passou' },
      expect.stringMatching(UUID),
    );
  });

  it('na implantação de ensaio oferece só prova de ensaio e explica por quê', async () => {
    vi.mocked(o17Scoreboard.recordProof).mockResolvedValue({} as never);
    open();
    await panel('Aceites, provas e disponibilidade');
    await screen.findByRole('form', { name: 'Registrar prova externa' });
    const f = within(form('Registrar prova externa'));
    const options = within(f.getByLabelText('Ambiente')).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(options).toEqual(['', 'simulation']);
    expect(f.queryByRole('option', { name: 'Ambiente real' })).toBeNull();
    expect(f.getByText(/Implantação de ensaio: aqui só se registra prova de ensaio/)).toBeVisible();
    fireEvent.change(f.getByLabelText('Critério congelado'), { target: { value: 'c-taxi' } });
    fireEvent.change(f.getByLabelText('Ambiente'), { target: { value: 'simulation' } });
    fireEvent.change(f.getByLabelText('Papel responsável'), { target: { value: 'Operação' } });
    fireEvent.change(f.getByLabelText('Referência do documento'), { target: { value: 'ensaio-o17-taxi' } });
    fireEvent.change(f.getByLabelText('Data da prova'), { target: { value: '2026-11-27' } });
    fireEvent.click(f.getByRole('button', { name: 'Registrar prova' }));
    expect(await screen.findByText('Prova de ensaio registrada; ela não credita o placar global.')).toBeVisible();
    expect(vi.mocked(o17Scoreboard.recordProof).mock.calls[0][0]).toMatchObject({ criterion: 'c-taxi', environment: 'simulation' });
  });

  it('registra prova só em critério congelado e repete a chave numa nova tentativa', async () => {
    vi.mocked(o17Scoreboard.recordProof).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValue({} as never);
    vi.mocked(o17Scoreboard.read).mockResolvedValue({ ...board, environment: 'live' });
    open();
    await panel('Aceites, provas e disponibilidade');
    await screen.findByRole('form', { name: 'Registrar prova externa' });
    const f = within(form('Registrar prova externa'));
    const options = within(f.getByLabelText('Critério congelado')).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(options).toEqual(['', 'c-taxi', 'c-moto']);
    fireEvent.change(f.getByLabelText('Critério congelado'), { target: { value: 'c-moto' } });
    fireEvent.change(f.getByLabelText('Ambiente'), { target: { value: 'live' } });
    fireEvent.change(f.getByLabelText('Papel responsável'), { target: { value: 'Segurança' } });
    fireEvent.change(f.getByLabelText('Referência do documento'), { target: { value: 'DOC-MOTO' } });
    fireEvent.change(f.getByLabelText('Data da prova'), { target: { value: '2026-11-27' } });
    fireEvent.click(f.getByRole('button', { name: 'Registrar prova' }));
    expect(await screen.findByRole('alert')).toBeVisible();
    fireEvent.click(f.getByRole('button', { name: 'Registrar prova' }));
    expect(await screen.findByText('Prova do ambiente real registrada.')).toBeVisible();
    const calls = vi.mocked(o17Scoreboard.recordProof).mock.calls;
    expect(calls[0][0]).toEqual({
      criterion: 'c-moto',
      environment: 'live',
      responsibleRole: 'Segurança',
      documentRef: 'DOC-MOTO',
      provedOn: '2026-11-27',
      documentSha256: null,
    });
    expect(calls[1][1]).toBe(calls[0][1]);
  });

  it('registra disponibilidade só para critério com prova do ambiente real', async () => {
    vi.mocked(o17Scoreboard.recordAvailability).mockResolvedValue({} as never);
    open();
    await panel('Aceites, provas e disponibilidade');
    await screen.findByRole('form', { name: 'Registrar disponibilidade comercial' });
    const f = within(form('Registrar disponibilidade comercial'));
    const options = within(f.getByLabelText('Critério com prova real')).getAllByRole('option').map((o) => o.getAttribute('value'));
    expect(options).toEqual(['', 'c-taxi']);
    fireEvent.change(f.getByLabelText('Critério com prova real'), { target: { value: 'c-taxi' } });
    fireEvent.change(f.getByLabelText('Início do intervalo autorizado (São Paulo)'), { target: { value: '2026-12-01T08:00' } });
    fireEvent.change(f.getByLabelText('Fim do intervalo autorizado (São Paulo)'), { target: { value: '2026-12-31T20:00' } });
    fireEvent.change(f.getByLabelText('Horário de suporte'), { target: { value: '8h às 20h' } });
    fireEvent.click(f.getByRole('button', { name: 'Registrar disponibilidade' }));
    expect(await screen.findByText('Disponibilidade comercial registrada para o recorte do critério.')).toBeVisible();
    expect(o17Scoreboard.recordAvailability).toHaveBeenCalledWith(
      {
        criterion: 'c-taxi',
        authorizedFrom: '2026-12-01T11:00:00.000Z',
        authorizedUntil: '2026-12-31T23:00:00.000Z',
        supportHours: '8h às 20h',
        firstRealTripOn: null,
      },
      expect.stringMatching(UUID),
    );
    await waitFor(() => expect(o17Scoreboard.read).toHaveBeenCalledTimes(2));
  });
});
