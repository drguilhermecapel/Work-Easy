import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { leitura } from '../../copy/corrida/leitura';
import { motorista as t } from '../../copy/corrida/motorista';
import { simpleButton } from '../../components/ui/classes';
import { WAIT_MS } from '../../lib/useRideNetwork';
import type { RideDashboard } from '../../services/rides';
import type { NavigationContext } from '../../services/driverJourney';
import { expectAccessibleScreen } from '../a11y/contract';
import { leg, offer, panel, ride } from './fixtures';

// Plan DM-04: one question and one main button per state, on the calls of the database.
const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as { name: string; args?: Record<string, unknown> }[],
  /** The passenger asked to change the ride and waits for the driver. */
  change: false,
}));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'driver-a' }, isAuthenticated: true, loading: false, mode: 'backend' }) }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      world.calls.push({ name, args });
      const answer = name in world.answers ? await world.answers[name] : {};
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer, error: null };
    },
  }),
}));
vi.mock('../../components/mobility/RideAmendmentPanel', async () => {
  const { useEffect } = await import('react');
  return { RideAmendmentPanel: ({ onAttention }: { onAttention?: (asked: boolean) => void }) => {
    useEffect(() => { onAttention?.(world.change); }, [onAttention]);
    return <p>painel de mudanças</p>;
  } };
});
vi.mock('../../components/mobility/RideCityMap', () => ({ default: () => <figure aria-label="Mapa" /> }));
const { default: DriveMode } = await import('../../pages/motorista/DriveMode');

const nav = (extra: Partial<NavigationContext> = {}): NavigationContext => ({
  phase: 'arriving', index: 0, simulation: true, target: { lat: -23.61, lng: -46.63, label: 'Portão 2' }, stops: [], origin: null, destination: null,
  instruction: null, geometry: null, external_allowed: true, pickup_deviation_seconds: null, arrived: false, near: null, ...extra,
});
const called = (name: string) => world.calls.filter(call => call.name === name).map(call => call.args);
const button = (name: string) => screen.findByRole('button', { name });
const open = (dashboard?: RideDashboard, point?: NavigationContext) => {
  if (dashboard) world.answers.ride_dashboard = dashboard;
  world.answers.driver_navigation = point ?? null;
  return render(<MemoryRouter initialEntries={['/motorista']}><DriveMode /></MemoryRouter>);
};
/** The full-width main buttons of the screen, by the look of the kit. */
const mains = () => [...screen.queryAllByRole('button'), ...screen.queryAllByRole('link')].filter(item => simpleButton.split(' ').every(name => item.classList.contains(name))).map(item => item.textContent?.trim());
const soon = (seconds = 20) => new Date(Date.now() + seconds * 1000).toISOString();
const online = { online: true };

beforeEach(() => {
  localStorage.clear();
  Object.assign(world, { answers: { ride_offer_assistance: null }, calls: [], change: false });
  vi.spyOn(window, 'open').mockReturnValue(null);
});

describe('uma ação principal por estado', () => {
  it.each<[string, RideDashboard, NavigationContext | undefined, string, string[]]>([
    ['cadastro', panel({ driver: null }), undefined, t.cadastro.titulo, [t.cadastro.fazer]],
    ['cadastro vencido', panel({ simulation: false }, { valid_until: '2000-01-01' }), undefined, t.cadastro.titulo, [t.cadastro.atualizar]],
    ['offline', panel(), undefined, t.offline.titulo, [t.offline.ficar]],
    ['offline sem horário', panel({ simulation: false }), undefined, t.offline.titulo, [t.offline.turno]],
    ['oferta', panel({ offers: [offer({ expires_at: soon() })] }, online), undefined, t.oferta.titulo, [t.oferta.aceitar]],
    ['confirmada', panel({ rides: [ride(leg('accepted'))] }, online), nav({ phase: 'accepted' }), t.caminho.confirmada, [t.caminho.estouIndo]],
    ['a caminho', panel({ rides: [ride(leg('arriving'))] }, online), nav(), t.caminho.titulo, [t.navegar.acao]],
    ['a caminho, perto', panel({ rides: [ride(leg('arriving'))] }, online), nav({ near: true }), t.caminho.titulo, [t.caminho.cheguei]],
    ['no local', panel({ rides: [ride(leg('arriving'))] }, online), nav({ arrived: true }), t.local.titulo, [t.local.iniciar]],
    ['parada', panel({ rides: [ride(leg('boarded'))] }, online), nav({ phase: 'boarded', stops: [{ lat: 1, lng: 1, label: 'Parada' }] }), t.viagem.titulo, [t.viagem.chegueiParada]],
    ['em viagem', panel({ rides: [ride(leg('boarded'))] }, online), nav({ phase: 'boarded' }), t.viagem.titulo, [t.viagem.finalizar]],
  ])('%s', async (_name, dashboard, point, title, expected) => {
    open(dashboard, point);
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
    await waitFor(() => expect(mains()).toEqual(expected));
    expectAccessibleScreen();
    // Nothing on the screen asks the driver to type minutes
    expect(document.querySelector('input[type=number]')).toBeNull();
  });

  it('online espera, e a única ação é sair', async () => {
    open(panel({}, online));
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo })).toBeVisible();
    expect(mains()).toEqual([]);
    fireEvent.click(await button(t.online.sair));
    await waitFor(() => expect(called('ride_set_online')).toEqual([{ p_online: false }]));
  });
});

describe('a corrida em cinco toques', () => {
  it('fica online, aceita, chega, inicia com o código e finaliza', async () => {
    open(panel());
    const next = (dashboard: RideDashboard, point?: NavigationContext) => { world.answers.ride_dashboard = dashboard; world.answers.driver_navigation = point ?? null; };

    const go = await button(t.offline.ficar);
    const expires = soon();
    next(panel({ offers: [offer({ expires_at: expires })] }, online));
    fireEvent.click(go);

    const accept = await button(t.oferta.aceitar);
    expect(screen.getByText(/18,00/)).toBeVisible();
    expect(screen.getByText(t.oferta.buscar(4, '1,2'))).toBeVisible();
    next(panel({ rides: [ride(leg('arriving'))] }, online), nav());
    fireEvent.click(accept);

    const arrive = await button(t.caminho.cheguei);
    expect(called('driver_accept_now')).toEqual([{ p_leg: 'leg-1', p_key: expect.any(String), p_expires: expires }]);
    next(panel({ rides: [ride(leg('arriving'))] }, online), nav({ arrived: true }));
    fireEvent.click(arrive);

    fireEvent.change(await screen.findByLabelText(t.local.codigo), { target: { value: '12a3456' } });
    expect(called('ride_mark_at_pickup')).toHaveLength(1);
    world.answers.ride_verify_boarding = { ok: true };
    next(panel({ rides: [ride(leg('boarded'))] }, online), nav({ phase: 'boarded' }));
    fireEvent.click(await button(t.local.iniciar));

    const finish = await button(t.viagem.finalizar);
    expect(called('ride_verify_boarding')).toEqual([{ p_leg: 'leg-1', p_pin: '123456', p_key: expect.any(String) }]);
    expect(JSON.stringify(localStorage)).not.toContain('123456');
    next(panel({ rides: [ride(leg('completed'))] }, online));
    fireEvent.click(finish);

    expect(await screen.findByRole('heading', { level: 1, name: t.resumo.titulo })).toHaveFocus();
    expect(called('ride_transition')).toEqual([{ p_leg: 'leg-1', p_to: 'completed', p_key: expect.any(String) }]);
    expect(mains()).toEqual([t.resumo.continuar]);
    fireEvent.click(await button(t.resumo.continuar));
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo })).toBeVisible();
  });
});

describe('navegar', () => {
  const going = panel({ rides: [ride(leg('arriving'))] }, online);
  it('pergunta o aplicativo uma vez, abre o ponto e passa a vez ao "Cheguei"', async () => {
    const first = open(going, nav());
    fireEvent.click(await button(t.navegar.acao));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.navegar.waze }));
    expect(window.open).toHaveBeenLastCalledWith(expect.stringContaining('waze.com/ul?ll=-23.61%2C-46.63'), '_blank', 'noopener,noreferrer');
    expect(mains()).toEqual([t.caminho.cheguei]);
    first.unmount();
    open(going, nav());
    fireEvent.click(await button(t.navegar.acao));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.open).toHaveBeenCalledTimes(2);
  });

  it('sem permissão para outros aplicativos, mostra o mapa da tela', async () => {
    open(going, nav({ external_allowed: false }));
    expect(await button(t.caminho.cheguei)).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.navegar.acao })).toBeNull();
    expect(screen.getByText(t.navegar.mapa)).toBeVisible();
  });

  it('sem o ponto, a corrida continua', async () => {
    // The fixture without a point answers as the database does when it cannot be read
    open(going);
    expect(await screen.findByText(t.navegar.semPonto)).toBeVisible();
    fireEvent.click(await button(t.caminho.cheguei));
    expect(await screen.findByLabelText(t.local.codigo)).toBeVisible();
  });
});

describe('o passageiro não apareceu (plano DM-13)', () => {
  const wait = (seconds: number, extra: object = {}) => ({ now: new Date().toISOString(), fee_cents: 0, later_cents: 0, free_until: null, no_show_at: soon(seconds), no_show_cents: 0, ...extra });
  const here = () => open(panel({ rides: [ride(leg('arriving'))] }, online), nav({ arrived: true }));

  it('conta o tempo e só depois oferece encerrar', async () => {
    world.answers.ride_cancel_preview = wait(125);
    here();
    expect(await screen.findByText(/^Espere mais 2:0[3-5]\./)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.espera.acao })).toBeNull();
    expectAccessibleScreen();
  });

  it('depois do tempo, pergunta com o custo e encerra uma vez', async () => {
    world.answers.ride_cancel_preview = wait(-1);
    world.answers.ride_no_show = { status: 'cancelled' };
    here();
    fireEvent.click(await button(t.espera.acao));
    const dialog = screen.getByRole('dialog', { name: t.espera.titulo });
    expect(dialog).toHaveTextContent(t.espera.semTaxa);
    expect(called('ride_no_show')).toHaveLength(0);
    world.answers.ride_dashboard = panel({ rides: [ride(leg('cancelled'))] }, online);
    fireEvent.click(within(dialog).getByRole('button', { name: t.espera.sim }));
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo })).toBeVisible();
    expect(called('ride_no_show')).toEqual([{ p_leg: 'leg-1', p_key: expect.any(String) }]);
    // It was the driver who ended it
    expect(screen.queryByText(t.passageiroCancelou)).toBeNull();
  });

  it('com taxa na regra, diz quanto o passageiro paga', async () => {
    world.answers.ride_cancel_preview = wait(-1, { no_show_cents: 800 });
    here();
    fireEvent.click(await button(t.espera.acao));
    expect((screen.getByRole('dialog').textContent ?? '').replace(/\u00a0/g, ' ')).toContain(t.espera.comTaxa('R$ 8,00'));
  });

  it('sem regra na praça, a tela fica como era', async () => {
    world.answers.ride_cancel_preview = null;
    here();
    await waitFor(() => expect(called('ride_cancel_preview')).toHaveLength(1));
    expect(screen.queryByText(/^Espere mais/)).toBeNull();
    expect(screen.queryByRole('button', { name: t.espera.acao })).toBeNull();
  });

  it('longe do ponto, o servidor recusa e a tela diz o que fazer', async () => {
    world.answers.ride_cancel_preview = wait(-1);
    world.answers.ride_no_show = new Error('ride_no_show_far');
    here();
    fireEvent.click(await button(t.espera.acao));
    fireEvent.click(await button(t.espera.sim));
    expect(await screen.findByRole('alert')).toHaveTextContent('chegue mais perto');
    expect(await screen.findByLabelText(t.local.codigo)).toBeVisible();
  });
});

describe('proteções', () => {
  it('longe do ponto, pergunta antes de dizer que chegou', async () => {
    open(panel({ rides: [ride(leg('arriving'))] }, online), nav({ near: false }));
    fireEvent.click(await button(t.caminho.cheguei));
    expect(called('ride_mark_at_pickup')).toHaveLength(0);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.longe.nao }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await button(t.caminho.cheguei));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.longe.sim }));
    await waitFor(() => expect(called('ride_mark_at_pickup')).toHaveLength(1));
  });

  it('cancelar exige motivo e confirmação', async () => {
    open(panel({ rides: [ride(leg('arriving'))] }, online), nav());
    await button(t.caminho.cheguei);
    fireEvent.click(screen.getByText(t.mais.titulo));
    fireEvent.click(await button(t.parar.cancelar));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.click(sheet.getByRole('button', { name: t.parar.confirmarCancelar }));
    expect(sheet.getByText(t.parar.faltaMotivo)).toBeVisible();
    expect(called('driver_stop_leg')).toHaveLength(0);
    fireEvent.click(sheet.getByLabelText(t.parar.motivos.passenger_absent));
    world.answers.ride_dashboard = panel({ rides: [ride(leg('cancelled'))] }, online);
    fireEvent.click(sheet.getByRole('button', { name: t.parar.confirmarCancelar }));
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo })).toBeVisible();
    expect(called('driver_stop_leg')).toEqual([{ p_leg: 'leg-1', p_key: expect.any(String), p_to: 'cancelled', p_reason: 'passenger_absent' }]);
    expect(screen.queryByText(t.passageiroCancelou)).toBeNull();
  });

  it('cancelamento com a resposta perdida não vira "o passageiro cancelou"', async () => {
    open(panel({ rides: [ride(leg('arriving'))] }, online), nav());
    await button(t.caminho.cheguei);
    fireEvent.click(screen.getByText(t.mais.titulo));
    fireEvent.click(await button(t.parar.cancelar));
    const sheet = within(screen.getByRole('dialog'));
    fireEvent.click(sheet.getByLabelText(t.parar.motivos.car));
    world.answers.driver_stop_leg = new Error('Failed to fetch');
    world.answers.ride_dashboard = panel({ rides: [ride(leg('cancelled'))] }, online);
    fireEvent.click(sheet.getByRole('button', { name: t.parar.confirmarCancelar }));
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo })).toBeVisible();
    expect(screen.queryByText(t.passageiroCancelou)).toBeNull();
  });

  it('em viagem só há "Tive um problema"', async () => {
    open(panel({ rides: [ride(leg('boarded'))] }, online), nav({ phase: 'boarded' }));
    await button(t.viagem.finalizar);
    fireEvent.click(screen.getByText(t.mais.titulo));
    expect(await button(t.parar.problema)).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.parar.cancelar })).toBeNull();
  });

  it('a mudança pedida pelo passageiro aparece sozinha; sem pedido, fica em "Mais opções"', async () => {
    const going = panel({ rides: [ride(leg('arriving'))] }, online);
    const quiet = open(going, nav());
    expect((await screen.findByText('painel de mudanças')).closest('.hidden')).not.toBeNull();
    fireEvent.click(screen.getByText(t.mais.titulo));
    await waitFor(() => expect(screen.getByText('painel de mudanças').closest('.hidden')).toBeNull());
    quiet.unmount();
    world.change = true;
    open(going, nav());
    expect(await screen.findByText(t.mais.mudancas)).toBeVisible();
    expect(screen.getByText('painel de mudanças').closest('.hidden')).toBeNull();
  });

  it('avisa quando o passageiro cancela', async () => {
    open(panel({ rides: [ride(leg('arriving'))] }, online), nav());
    await button(t.caminho.cheguei);
    world.answers.ride_dashboard = panel({ rides: [ride(leg('cancelled'))] }, online);
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByText(t.passageiroCancelou)).toBeVisible();
  });

  it.each([['invalid', t.local.codigoErrado], ['locked', t.local.codigoTravado], ['unavailable', t.local.codigoAusente]])('código %s: o erro fica no campo', async (reason, text) => {
    world.answers.ride_verify_boarding = { ok: false, reason };
    open(panel({ rides: [ride(leg('arriving'))] }, online), nav({ arrived: true }));
    const field = await screen.findByLabelText(t.local.codigo);
    fireEvent.click(await button(t.local.iniciar));
    expect(field).toHaveAccessibleDescription(new RegExp(t.local.codigoCurto));
    expect(called('ride_verify_boarding')).toHaveLength(0);
    fireEvent.change(field, { target: { value: '999999' } });
    fireEvent.click(await button(t.local.iniciar));
    expect(await screen.findByText(text)).toBeVisible();
    expect(field).toHaveAccessibleDescription(expect.stringContaining(text));
    expectAccessibleScreen();
  });

  it('uma leitura de rotina não apaga o botão; sem internet ele espera a próxima leitura', async () => {
    open(panel());
    const go = await button(t.offline.ficar);
    let answer: (value: RideDashboard) => void = () => undefined;
    world.answers.ride_dashboard = new Promise<RideDashboard>(resolve => { answer = resolve; });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(go).toBeEnabled();
    fireEvent(window, new Event('offline'));
    expect(go).toBeDisabled();
    expect(screen.getByText(t.semInternet)).toBeVisible();
    fireEvent(window, new Event('online'));
    expect(go).toBeDisabled();
    await act(async () => { answer(panel()); });
    world.answers.ride_dashboard = panel();
    await waitFor(() => expect(screen.getByRole('button', { name: t.offline.ficar })).toBeEnabled());
  });

  it('a oferta que termina sai da tela', async () => {
    open(panel({ offers: [offer({ expires_at: soon(1) })] }, online));
    await button(t.oferta.aceitar);
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo }, { timeout: 3000 })).toBeVisible();
    expect(called('driver_accept_now')).toHaveLength(0);
  });
});

describe('a restrição da operação', () => {
  const restriction = { id: 'restricao-1', reason: 'conduct', until: '2030-01-20T12:00:00Z', appeal_until: '2030-02-01T12:00:00Z', state: 'available' };
  it.each([[true, t.online.titulo], [false, t.offline.titulo]])('aparece na espera (online: %s), com o motivo e o recurso', async (isOnline, title) => {
    open(panel({}, { online: isOnline, restrictions: [restriction] }));
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeVisible();
    const area = await screen.findByRole('region', { name: t.restricao.titulo });
    expect(area).toHaveTextContent(t.restricao.texto);
    await waitFor(() => expect(area).toHaveTextContent('Restrição: Conduta · Recurso disponível'));
    expectAccessibleScreen();
    fireEvent.click(within(area).getByRole('button', { name: 'Recorrer da restrição' }));
    await waitFor(() => expect(called('ride_appeal')).toEqual([expect.objectContaining({ p_id: 'restricao-1' })]));
  });

  it('a que a revisão retirou diz só isso, sem falar de corridas nem de prazo', async () => {
    open(panel({}, { ...online, restrictions: [{ ...restriction, state: 'lifted' }] }));
    const area = await screen.findByRole('region', { name: t.restricao.titulo });
    await waitFor(() => expect(area).toHaveTextContent('Restrição: Conduta · Restrição retirada.'));
    expect(area).not.toHaveTextContent(t.restricao.texto);
    expect(area).not.toHaveTextContent(/até|Prazo/);
    expect(within(area).queryByRole('button')).toBeNull();
  });

  it('a que foi mantida e já terminou não diz que faltam corridas nem dá prazo de recurso', async () => {
    open(panel({}, { ...online, restrictions: [{ ...restriction, until: '2020-01-20T12:00:00Z', state: 'maintained' }] }));
    const area = await screen.findByRole('region', { name: t.restricao.titulo });
    await waitFor(() => expect(area).toHaveTextContent('Restrição: Conduta · Restrição mantida · até 20/01/2020'));
    expect(area).not.toHaveTextContent(t.restricao.texto);
    expect(area).not.toHaveTextContent('Prazo de recurso');
  });

  it('fica fora da tela de quem está dirigindo e de quem não tem restrição', async () => {
    const driving = open(panel({ rides: [ride(leg('arriving'))] }, { ...online, restrictions: [restriction] }), nav());
    expect(await screen.findByRole('heading', { level: 1, name: t.caminho.titulo })).toBeVisible();
    expect(screen.queryByRole('region', { name: t.restricao.titulo })).toBeNull();
    driving.unmount();
    open(panel({}, { ...online, restrictions: [] }));
    expect(await screen.findByRole('heading', { level: 1, name: t.online.titulo })).toBeVisible();
    expect(screen.queryByRole('region', { name: t.restricao.titulo })).toBeNull();
  });
});

describe('a primeira leitura', () => {
  it('que falha é dita, e "Tentar de novo" abre a tela', async () => {
    world.answers.ride_dashboard = new Error('network');
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent(leitura.falhou);
    expect(mains()).toEqual([leitura.tentar]);
    expectAccessibleScreen();
    world.answers.ride_dashboard = panel();
    fireEvent.click(await button(leitura.tentar));
    expect(await screen.findByRole('heading', { level: 1, name: t.offline.titulo })).toBeVisible();
  });

  it('espera no máximo 8 segundos', async () => {
    world.answers.ride_dashboard = new Promise(() => undefined);
    vi.useFakeTimers();
    try {
      open();
      await act(() => vi.advanceTimersByTimeAsync(WAIT_MS - 100));
      expect(screen.queryByRole('alert')).toBeNull();
      await act(() => vi.advanceTimersByTimeAsync(200));
      expect(screen.getByRole('alert')).toHaveTextContent(leitura.falhou);
      expect(screen.getByRole('button', { name: leitura.tentar })).toBeEnabled();
    } finally {
      vi.useRealTimers();
    }
  });
});
