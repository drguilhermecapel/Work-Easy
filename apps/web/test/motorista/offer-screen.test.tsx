import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { motorista as t } from '../../copy/corrida/motorista';
import type { RideDashboard } from '../../services/rides';
import { expectAccessibleScreen } from '../a11y/contract';
import { leg, offer, panel, ride } from './fixtures';

// Plan DM-05: the offer takes the whole screen, rings until it is answered and is counted by the clock of the server.
const world = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, calls: [] as { name: string; args?: Record<string, unknown> }[], stop: vi.fn(), ring: vi.fn(), cue: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ authUser: { id: 'driver-a' }, isAuthenticated: true, loading: false, mode: 'backend' }) }));
vi.mock('../../lib/useJourney', () => ({ useJourney: () => ({ ready: true, isNew: true }) }));
vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../platform/offerSound', () => ({ ringOffer: world.ring }));
vi.mock('../../platform/newOrderCue', () => ({ newOrderCue: world.cue }));
vi.mock('../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({ rpc: async (name: string, args?: Record<string, unknown>) => {
    world.calls.push({ name, args });
    const answer = name in world.answers ? world.answers[name] : {};
    return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer, error: null };
  } }),
}));
vi.mock('../../components/mobility/RideAmendmentPanel', () => ({ RideAmendmentPanel: () => null }));
vi.mock('../../components/mobility/RideCityMap', () => ({ default: () => null }));
const { default: DriveMode } = await import('../../pages/motorista/DriveMode');

const called = (name: string) => world.calls.filter(call => call.name === name).map(call => call.args);
const Address = () => <p data-testid="address">{useLocation().search}</p>;
const open = (dashboard: RideDashboard, address = '/motorista') => {
  world.answers.ride_dashboard = dashboard;
  return render(<MemoryRouter initialEntries={[address]}><Address /><Routes><Route path="/motorista" element={<DriveMode />} /></Routes></MemoryRouter>);
};
const at = (seconds: number, clock = 0) => new Date(Date.now() + clock + seconds * 1000).toISOString();
const online = { online: true };
const offering = (extra = {}) => panel({ offers: [offer({ expires_at: at(20), ...extra })] }, online);

beforeEach(() => {
  Object.assign(world, { answers: { ride_offer_assistance: null, driver_navigation: null }, calls: [] });
  world.ring.mockReset().mockReturnValue(world.stop);
  world.stop.mockReset();
  world.cue.mockReset();
});

describe('oferta em tela cheia', () => {
  it('cobre a tela, leva o foco e esconde o resto', async () => {
    open(offering());
    const dialog = await screen.findByRole('dialog', { name: t.oferta.titulo });
    expect(dialog).toHaveClass('fixed', 'inset-0');
    await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
    expect(screen.queryByText(t.mais.titulo)).toBeNull();
    expectAccessibleScreen();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('toca até a resposta; se ela falhar, não volta a tocar', async () => {
    open(offering());
    const decline = await screen.findByRole('button', { name: t.oferta.recusar });
    // The effects of the screen run just after it shows
    await waitFor(() => expect(world.ring).toHaveBeenCalledTimes(1));
    expect(world.stop).not.toHaveBeenCalled();
    world.answers.driver_decide_offer = new Error('Failed to fetch');
    fireEvent.click(decline);
    await waitFor(() => expect(world.stop).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(called('driver_decide_offer')).toHaveLength(1));
    expect(world.ring).toHaveBeenCalledTimes(1);
  });

  it('sem valor nem destino, diz quando eles aparecem', async () => {
    open(offering({ destination: null, driver_cents: null, trip_meters: null, trip_minutes: null }));
    expect(await screen.findByText(t.oferta.semDetalhe)).toBeVisible();
    expect(screen.queryByText(t.oferta.voceRecebe, { exact: false })).toBeNull();
    expect(screen.getByText('Bairro A')).toBeVisible();
    expect(screen.getByRole('button', { name: t.oferta.aceitar })).toBeEnabled();
  });

  it.each([[-600_000, 'atrasado'], [600_000, 'adiantado']])('com o relógio do servidor %i ms à frente (celular %s), conta certo', async clock => {
    open({ ...panel({ offers: [offer({ expires_at: at(20, clock) })] }, online), now: at(0, clock) });
    expect(await screen.findByRole('timer')).toHaveTextContent(/^(19|20) s$/);
  });
});

describe('quem chega pelo aviso', () => {
  it('registra que veio do aviso e limpa o endereço', async () => {
    open(offering(), '/motorista?oferta=leg-1');
    await screen.findByRole('dialog');
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(''));
    expect(called('driver_offer_seen')).toEqual([{ p_leg: 'leg-1', p_via: 'push' }]);
  });

  it('sem aviso, registra que a tela mostrou', async () => {
    open(offering());
    await screen.findByRole('dialog');
    await waitFor(() => expect(called('driver_offer_seen')).toEqual([{ p_leg: 'leg-1', p_via: 'app' }]));
  });

  it('tarde demais: diz que a oferta acabou, e a próxima apaga o recado', async () => {
    open(panel({}, online), '/motorista?oferta=leg-1');
    expect(await screen.findByText(t.oferta.encerrada)).toBeVisible();
    // The screen starts to listen in an effect, just after the text shows
    await act(async () => {});
    world.answers.ride_dashboard = offering({ leg_id: 'leg-2' });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await screen.findByRole('dialog');
    expect(screen.queryByText(t.oferta.encerrada)).toBeNull();
  });

  it('do cancelamento: diz que o passageiro cancelou, com um som', async () => {
    open(panel({ rides: [ride(leg('cancelled'))] }, online), '/motorista?corrida=leg-1');
    expect(await screen.findByText(t.passageiroCancelou)).toBeVisible();
    await waitFor(() => expect(world.cue).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(''));
    expect(screen.getByText(t.passageiroCancelou)).toBeVisible();
  });
});
