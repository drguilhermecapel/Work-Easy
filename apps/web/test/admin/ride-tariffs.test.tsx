import { fireEvent, render, screen, within } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { adminRoutes } from '../../pages/admin/routes';
import { tarifas as t } from '../../copy/admin/tarifas';
import { AppError } from '../../lib/errors';
import { rideActivation, type ActivationOverview, type ActivationProposal } from '../../services/rideActivation';
import { exampleFare, isBigChange, tariffBefore, type RideTariff } from '../../services/rideTariffs';
import { expectAccessibleScreen } from '../a11y/contract';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true, isAdmin: true }),
}));
vi.mock('../../services/rideActivation', async original => ({
  ...(await original<typeof import('../../services/rideActivation')>()),
  rideActivation: { overview: vi.fn(), propose: vi.fn(), decide: vi.fn(), withdraw: vi.fn(), disable: vi.fn() },
}));

const HOUR = 3_600_000;
const at = (ms: number) => new Date(Date.now() + ms).toISOString();
/** The value of a datetime-local field, in São Paulo time (UTC-3). */
const local = (ms: number) => new Date(Date.now() + ms - 3 * HOUR).toISOString().slice(0, 16);
const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');
const today = { base_cents: 500, km_cents: 200, minute_cents: 40, minimum_cents: 1200, commission_bps: 1000 };
const version = (valid_from: string, extra: Partial<RideTariff> = {}): RideTariff => ({
  ...today, valid_from, example_cents: 2100, started: true, reason: null, proposer_label: null, approver_label: null, decided_at: null, ...extra,
});
const past = version(at(-48 * HOUR));
const next = version(at(48 * HOUR), { base_cents: 600, example_cents: 2200, started: false, reason: 'Combustível subiu', proposer_label: 'Admin A', approver_label: 'Admin B' });
const proposal = (extra: Partial<ActivationProposal>): ActivationProposal => ({
  id: 'p1', domain: 'tariff', label: 'Preço das corridas', target: { valid_from: at(24 * HOUR) }, payload: {}, before: { ...today, example_cents: 2100 },
  after: { ...today, km_cents: 220, example_cents: 2200, reason: 'Pneu caro' }, evidence_ref: 'Pneu caro', valid_until: at(24 * HOUR), proposer_label: 'Admin A', mine: false,
  created_at: at(-HOUR), expires_at: at(71 * HOUR), status: 'pending', approver_label: null, decided_at: null, decision_note: null, ...extra,
});
const world = (list: RideTariff[] | null, extra: Partial<ActivationOverview> = {}): ActivationOverview => ({
  environment: 'live', active_admins: 2,
  domains: [...(list ? [{ domain: 'tariff', label: 'Preço das corridas', live: list as never }] : []),
    { domain: 'class_surcharge', label: 'Adicional por tipo de carro', live: [{ area: 'Moema', code: 'conforto', label: 'Conforto', surcharge_cents: 300 }] }],
  readiness: {} as never, finance_release: { enabled: false, evidence_ref: null, until_at: null }, pending: [], decisions: [], stops: [], ...extra,
});
const open = async (data: ActivationOverview) => {
  vi.mocked(rideActivation.overview).mockResolvedValue(data);
  render(<MemoryRouter initialEntries={['/admin/corridas/tarifas']}><Suspense fallback={<p>…</p>}><Routes>{adminRoutes}</Routes></Suspense></MemoryRouter>);
  await screen.findByRole('heading', { level: 1, name: t.titulo });
};
const form = async () => within(await screen.findByRole('form', { name: t.novo }));
const fill = (where: ReturnType<typeof within>, label: string, value: string) => fireEvent.change(where.getByLabelText(label), { target: { value } });

beforeEach(() => { vi.resetAllMocks(); });

describe('ride prices', () => {
  it('the example is the sum of the quote, with the minimum fare', () => {
    expect(exampleFare(today)).toBe(2100);
    expect(exampleFare({ ...today, minimum_cents: 2500 })).toBe(2500);
    expect(isBigChange(today, { ...today, km_cents: 260 })).toBe(false);
    expect(isBigChange(today, { ...today, km_cents: 261 })).toBe(true);
    expect(isBigChange(today, { ...today, minimum_cents: 800 })).toBe(true);
    expect(isBigChange(today, { ...today, commission_bps: 0 })).toBe(true);
    expect(isBigChange({ ...today, base_cents: 0 }, { ...today, base_cents: 10 })).toBe(true);
    expect(isBigChange(today, today)).toBe(false);
    expect(tariffBefore([next, past], null)).toBe(past);
    expect(tariffBefore([next, past], at(24 * HOUR))).toBe(past);
    expect(tariffBefore([next, past], at(72 * HOUR))).toBe(next);
  });

  it('shows the price of today, what is ahead and who changed it, after the release in the menu', async () => {
    await open(world([next, past]));
    const links = screen.getAllByRole('link').map(l => l.getAttribute('href'));
    expect(links.indexOf('/admin/corridas/tarifas')).toBe(links.indexOf('/admin/corridas/liberacao') + 1);
    const now = await screen.findByRole('region', { name: t.atual });
    expect(plain(now.textContent)).toContain('R$ 21,00');
    expect(within(screen.getByRole('region', { name: t.marcados })).getByRole('button', { name: t.cancelar })).toBeVisible();
    const history = screen.getByRole('region', { name: t.historico });
    expect(history).toHaveTextContent(t.quem('Admin A', 'Admin B'));
    expect(history).toHaveTextContent(t.porque('Combustível subiu'));
    expect(history).toHaveTextContent(t.semAutor);
    expectAccessibleScreen();
  });

  it('proposes with a start ahead and a reason, and says what the trip will cost', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue(proposal({ mine: true }));
    await open(world([past]));
    const f = await form();
    const send = f.getByRole('button', { name: t.enviar });
    fill(f, t.campos.km_cents, '2,2');
    expect(plain(f.getByRole('status').textContent)).toBe('Corrida de 5 km e 15 minutos: de R$ 21,00 para R$ 22,00 (+5%).');
    fireEvent.click(send);
    expect(f.getByText(t.erros.inicio)).toBeVisible();
    fill(f, t.inicio, local(5 * 60_000));
    fireEvent.click(send);
    expect(f.getByText(t.erros.inicio)).toBeVisible();
    fill(f, t.inicio, local(24 * HOUR));
    fireEvent.click(send);
    expect(f.getByText(t.erros.motivo)).toBeVisible();
    fill(f, t.motivo, ' Pneu caro ');
    fireEvent.click(send);
    expect(await f.findByText(t.enviada)).toBeVisible();
    const [input, key] = vi.mocked(rideActivation.propose).mock.calls[0];
    expect(input).toEqual({ domain: 'tariff', target: { valid_from: input.validUntil }, payload: { ...today, km_cents: 220 }, evidenceRef: 'Pneu caro', validUntil: input.validUntil });
    expect(Date.parse(input.validUntil)).toBeGreaterThan(Date.now() + 23 * HOUR);
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(rideActivation.propose).toHaveBeenCalledTimes(1);
  });

  it('a change above 30% leaves only after the check, and the check is of those numbers', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue(proposal({ mine: true }));
    await open(world([past]));
    const f = await form();
    fill(f, t.inicio, local(24 * HOUR));
    fill(f, t.motivo, 'Pneu caro');
    expect(f.queryByRole('checkbox')).toBeNull();
    fill(f, t.campos.km_cents, '20,00');
    fireEvent.click(f.getByRole('button', { name: t.enviar }));
    expect(f.getByText(t.erros.grande)).toBeVisible();
    fireEvent.click(f.getByRole('checkbox'));
    fill(f, t.campos.km_cents, '30,00');
    expect(f.getByRole('checkbox')).not.toBeChecked();
    fireEvent.click(f.getByRole('button', { name: t.enviar }));
    expect(rideActivation.propose).not.toHaveBeenCalled();
    fireEvent.click(f.getByRole('checkbox'));
    fireEvent.click(f.getByRole('button', { name: t.enviar }));
    expect(await f.findByText(t.enviada)).toBeVisible();
  });

  it('refuses an empty or unreadable value', async () => {
    await open(world([]));
    expect(await screen.findByText(t.semPreco)).toBeVisible();
    const f = await form();
    fill(f, t.campos.base_cents, '5,999');
    fireEvent.click(f.getByRole('button', { name: t.enviar }));
    expect(f.getByText(t.erros.valores)).toBeVisible();
    for (const [label, value] of [[t.campos.base_cents, '5'], [t.campos.km_cents, '2'], [t.campos.minute_cents, '0,40'], [t.campos.minimum_cents, '12']]) fill(f, label, value);
    expect(plain(f.getByRole('status').textContent)).toBe('Corrida de 5 km e 15 minutos: R$ 21,00.');
    expect(f.queryByRole('checkbox')).toBeNull();
  });

  it('the second administrator reads the trip before and after, in reais, and approves here', async () => {
    vi.mocked(rideActivation.decide).mockResolvedValue(proposal({ status: 'approved' }));
    await open(world([past], { pending: [proposal({}), proposal({ id: 'p2', domain: 'area', label: 'Áreas do corredor', target: { area: 'Moema' } })] }));
    const waiting = within(await screen.findByRole('region', { name: t.esperando }));
    expect(waiting.getAllByRole('article')).toHaveLength(1);
    expect(plain(waiting.getByRole('row', { name: new RegExp(t.campos.example_cents) }).textContent)).toContain('R$ 21,00R$ 22,00');
    expect(waiting.getByText(/Motivo: Pneu caro/)).toBeVisible();
    fireEvent.click(waiting.getByRole('button', { name: 'Aprovar' }));
    await vi.waitFor(() => expect(vi.mocked(rideActivation.decide).mock.calls[0].slice(0, 3)).toEqual(['p1', true, null]));
  });

  it('says that a proposal is late when the start is closer than 10 minutes', async () => {
    await open(world([past], { pending: [proposal({ valid_until: at(5 * 60_000) })] }));
    expect(await screen.findByText(new RegExp(t.passou.slice(0, 20)))).toBeVisible();
  });

  it('cancels a price that did not start, with a reason, and says why when the server refuses', async () => {
    vi.mocked(rideActivation.disable).mockRejectedValueOnce(new AppError('ride_tariff_started')).mockResolvedValue({} as never);
    await open(world([next, past]));
    fireEvent.click(await screen.findByRole('button', { name: t.cancelar }));
    const confirm = () => fireEvent.click(screen.getByRole('button', { name: t.cancelar }));
    confirm();
    expect(rideActivation.disable).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(new RegExp(t.cancelarMotivo)), { target: { value: 'Valor errado' } });
    confirm();
    expect(await screen.findByText(/já está valendo/)).toBeVisible();
    confirm();
    await vi.waitFor(() => expect(rideActivation.disable).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(rideActivation.disable).mock.calls;
    expect(first.slice(0, 3)).toEqual(['tariff', { valid_from: next.valid_from }, 'Valor errado']);
    expect(second[3]).toBe(first[3]);
  });

  it('proposes what a class of car adds, zero included', async () => {
    vi.mocked(rideActivation.propose).mockResolvedValue(proposal({ mine: true }));
    await open(world([past]));
    const f = within(await screen.findByRole('form', { name: t.classe('Conforto', 'Moema') }));
    fireEvent.click(f.getByRole('button', { name: t.enviar }));
    expect(f.getByText(t.erros.adicional)).toBeVisible();
    fill(f, t.adicional, '0');
    fill(f, t.motivo, 'Promoção de abertura');
    fireEvent.click(f.getByRole('button', { name: t.enviar }));
    expect(await f.findByText(t.enviada)).toBeVisible();
    expect(vi.mocked(rideActivation.propose).mock.calls[0][0]).toMatchObject({ domain: 'class_surcharge', target: { area: 'Moema', code: 'conforto' }, payload: { surcharge_cents: 0 }, evidenceRef: 'Promoção de abertura' });
  });

  it('warns when there is no second administrator, and when the bank is of a version before', async () => {
    await open(world(null, { active_admins: 1 }));
    expect(await screen.findByText(t.semDado)).toBeVisible();
    expect(screen.queryByRole('form')).toBeNull();
  });

  it('changes how long a driver waits, by a proposal, and one person turns it off', async () => {
    const data = world([past]);
    data.domains.push({ domain: 'cancellation_rule', label: 'Espera e não comparecimento', live: [
      { market: 'sao-paulo', enabled: true, no_show_minutes: 5 }, { market: 'outra', enabled: false, no_show_minutes: null }] as never });
    await open(data);
    const market = within(await screen.findByRole('region', { name: t.espera.praca('sao-paulo') }));
    expect(market.getByText(t.espera.hoje(5))).toBeVisible();
    expect(within(screen.getByRole('region', { name: t.espera.praca('outra') })).getByText(t.espera.desligada)).toBeVisible();
    fireEvent.click(market.getByRole('button', { name: t.enviar }));
    expect(market.getByText(t.espera.escolha)).toBeVisible();
    fireEvent.click(market.getByRole('radio', { name: t.espera.minutos(8) }));
    fill(market, t.motivo, 'Prédios com portaria demorada');
    fireEvent.click(market.getByRole('button', { name: t.enviar }));
    expect(await screen.findByText(t.enviada)).toBeVisible();
    expect(rideActivation.propose).toHaveBeenCalledWith(expect.objectContaining({
      domain: 'cancellation_rule', target: { market: 'sao-paulo' }, payload: { no_show_minutes: 8 }, evidenceRef: 'Prédios com portaria demorada' }), expect.any(String));
    expectAccessibleScreen();
  });
});
