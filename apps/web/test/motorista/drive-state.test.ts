import { describe, expect, it } from 'vitest';
import { driveView } from '../../pages/motorista/driveState';
import { ME, NOW, leg, offer, panel, ride } from './fixtures';

const view = (dashboard: ReturnType<typeof panel>, extra: { arrived?: boolean; followed?: string } = {}) =>
  driveView({ dashboard, userId: ME, now: NOW, today: '2030-05-01', ...extra });
const online = { online: true };

describe('estado da tela do motorista', () => {
  it.each([
    ['cadastro', panel({ driver: null })],
    ['offline', panel()],
    ['online', panel({}, online)],
    ['oferta', panel({ offers: [offer()] }, online)],
    ['a_caminho', panel({ rides: [ride(leg('arriving'))] }, online)],
    ['em_viagem', panel({ rides: [ride(leg('boarded'))] }, online)],
  ])('%s', (state, dashboard) => expect(view(dashboard).state).toBe(state));

  it('no_local, depois de dizer que chegou', () => {
    expect(view(panel({ rides: [ride(leg('arriving'))] }), { arrived: true }).state).toBe('no_local');
    expect(view(panel({ rides: [ride(leg('boarded'))] }), { arrived: true }).state).toBe('em_viagem');
  });

  it('resumo, só da corrida seguida aqui e até ser fechado', () => {
    const done = panel({ rides: [ride(leg('completed'))] }, online);
    expect(view(done, { followed: 'leg-1' })).toMatchObject({ state: 'resumo', leg: { id: 'leg-1' } });
    expect(view(done).state).toBe('online');
    expect(view(panel({ rides: done.rides, offers: [offer()] }, online), { followed: 'leg-1' }).state).toBe('oferta');
  });

  it('cadastro em análise, recusado ou vencido não recebe corrida', () => {
    for (const driver of [{ status: 'pending' }, { status: 'rejected' }, { valid_until: '2030-04-30' }, { valid_until: null }])
      expect(view(panel({ offers: [offer()] }, { ...online, ...driver })).state).toBe('cadastro');
  });

  it('a corrida em andamento vem antes de tudo, mesmo com o cadastro vencido', () => {
    const rides = [ride(leg('accepted', { id: 'depois' })), ride(leg('boarded', { id: 'agora' }))];
    expect(view(panel({ rides, offers: [offer()] }, { ...online, valid_until: '2000-01-01' }))).toMatchObject({ state: 'em_viagem', leg: { id: 'agora' }, later: [{ id: 'depois' }] });
  });

  it('a corrida marcada só ocupa a tela 30 minutos antes', () => {
    const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
    const far = view(panel({ rides: [ride(leg('accepted', { pickup_at: at(31) }))] }, online));
    expect(far).toMatchObject({ state: 'online', later: [{ id: 'leg-1' }] });
    expect(view(panel({ rides: [ride(leg('accepted', { pickup_at: at(30) }))] }, online))).toMatchObject({ state: 'a_caminho', later: [] });
  });

  it('mostra a oferta que termina primeiro e nunca uma que já terminou', () => {
    const at = (seconds: number) => new Date(NOW + seconds * 1000).toISOString();
    const offers = [offer({ leg_id: 'fim', expires_at: at(0) }), offer({ leg_id: 'b', expires_at: at(20) }), offer({ leg_id: 'a', expires_at: at(9) })];
    expect(view(panel({ offers }, online)).offer?.leg_id).toBe('a');
    expect(view(panel({ offers: offers.slice(0, 1) }, online)).state).toBe('online');
    expect(view(panel({ offers, dispatch_enabled: false }, online)).state).toBe('online');
  });

  it('ignora corridas de outra pessoa', () => {
    expect(view(panel({ rides: [ride(leg('boarded', { driver_id: 'outra' }))] })).state).toBe('offline');
  });
});
