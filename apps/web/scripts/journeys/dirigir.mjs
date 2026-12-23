// Journey "dirigir" (plan DM-04): the driver's own screen in its 8 states, a whole ride in five taps.
//
// Only in --mock with --ui nova: the ride network is answered here, one step at a time, with invented figures. The old
// panel opens for everyone else, and a real ride is driven on two phones in the rehearsal (docs/operacao/32).
const ME = '00000000-0000-4000-8000-000000000002';
const LEG = '00000000-0000-4000-8000-0000000e0001';

const leg = status => ({
  id: LEG, seq: 1, origin: 'Rua das Flores, 10', destination: 'Praça Central', payer: 'passenger', pickup_at: null, fare_cents: 2000,
  fee_cents: 200, driver_cents: 1800, extras_cents: 0, limit_cents: 2000, status, driver_id: ME, can_cancel: status !== 'boarded',
});

export const journey = {
  title: 'Dirigir',
  session: 'profissional',
  limit: 'A rede de corridas é inventada e respondida pela própria jornada: o GPS e os aplicativos de mapa ficam para o ensaio com aparelhos.',
  async run(j) {
    const { page } = j;
    if (!j.mock || j.ui !== 'nova') return j.stop('A tela do motorista só é percorrida em --mock com --ui nova.');
    // Two rides of today, one of them cancelled and still without a value, over what was left from before
    const entry = (leg_id, kind, income) => ({ operation_id: `${leg_id}${kind}`, leg_id, kind, at_time: new Date().toISOString(), gross: income || null, income,
      reward: 0, paid: 0, fee: 0, extras: 0, toll_cents: 0, status: 'completed', protocol: null });
    const world = { driver: null, offers: [], rides: [], nav: { phase: 'arriving' } };
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const on = (name, build) => page.route(url => url.pathname.endsWith(`/rpc/${name}`), route =>
      route.fulfill({ status: 200, contentType: 'application/json', headers, body: JSON.stringify(build()) }));
    const driver = online => ({ status: 'approved', vehicle: 'sedan', valid_until: '2099-12-31', online, shifts: [] });
    const ride = status => [{ id: '00000000-0000-4000-8000-0000000e0002', kind: 'public', status: 'active', scheduled_at: null, booking_id: null, legs: [leg(status)] }];
    let statements = 0;
    // The screen reads this week and then the one before; the summary of the ride reads only this week
    await on('ride_driver_statement', () => {
      const income = world.rides.length ? 1800 : 0;
      const now = world.rides.length === 0 || statements++ % 3 < 2;
      return { from_day: '2030-01-07', until_day: '2030-01-14', simulation: true, diary: null, trends: { as_of: '2030-01-07T03:00:00Z', cells: [] },
        metrics: { income: income && 24_300, rewards: 0, paid: 0, opening: 5000, closing: 5000 + (income && 24_300) },
        entries: income && now ? [entry(LEG, 'earned', income), entry('00000000-0000-4000-8000-0000000e0003', 'cancel_pending', 0)] : [] };
    });
    await on('ride_dashboard', () => ({
      enabled: true, quote_enabled: true, dispatch_enabled: true, dispatch_waves: false, simulation: true, areas: [], quotes: [], reviews: [],
      driver: world.driver, offers: world.offers, rides: world.rides,
    }));
    await on('driver_navigation', () => ({
      index: 0, simulation: true, target: { lat: -23.55, lng: -46.63, label: 'Rua das Flores, 10' }, stops: [], origin: null, destination: null,
      instruction: null, geometry: null, external_allowed: true, pickup_deviation_seconds: null, arrived: false, near: null, ...world.nav,
    }));
    await on('ride_offer_assistance', () => null);
    await on('ride_communication', () => ({ messages: [] }));
    await on('ride_set_online', () => { world.offers = [{
      leg_id: LEG, origin: 'Rua das Flores, 10', destination: 'Praça Central', pickup_at: null, driver_cents: 1800, approach_minutes: 4,
      approach_meters: 1200, trip_meters: 5400, trip_minutes: 16, expires_at: new Date(Date.now() + 60_000).toISOString(),
    }]; world.driver = driver(true); return {}; });
    await on('driver_accept_now', () => { Object.assign(world, { offers: [], rides: ride('arriving') }); return {}; });
    await on('ride_mark_at_pickup', () => { world.nav = { phase: 'arriving', arrived: true }; return {}; });
    await on('ride_verify_boarding', () => { Object.assign(world, { rides: ride('boarded'), nav: { phase: 'boarded', target: { lat: -23.56, lng: -46.65, label: 'Praça Central' } } }); return { ok: true }; });
    await on('ride_transition', () => { world.rides = ride('completed'); return {}; });

    const tap = name => page.getByRole('button', { name, exact: true }).click();
    const title = name => page.getByRole('heading', { level: 1, name }).waitFor();
    await j.goto('/motorista');
    await title('Seu cadastro de motorista');
    await j.step('cadastro');
    world.driver = driver(false);
    await page.reload();
    await title('Você está offline');
    await j.step('offline');
    await tap('Ver meus ganhos');
    await page.getByText('Nenhuma corrida hoje.').waitFor();
    await j.step('ganhos-sem-corrida');
    await page.goBack();
    await title('Você está offline');
    await tap('Ficar online');
    await title('Nova corrida');
    await j.step('oferta');
    await tap('Aceitar');
    await title('Busque o passageiro');
    await j.step('a-caminho');
    await tap('Navegar');
    await page.getByRole('dialog').waitFor();
    await j.step('escolher-aplicativo');
    await page.keyboard.press('Escape');
    await page.locator('summary').filter({ hasText: 'Mais opções' }).click();
    await j.step('mais-opcoes');
    await tap('Cancelar esta corrida');
    await page.getByRole('dialog').waitFor();
    await j.step('motivo-do-cancelamento');
    await page.keyboard.press('Escape');
    await tap('Cheguei');
    await title('Espere o passageiro');
    await tap('Iniciar corrida');
    await j.step('no-local');
    await page.getByLabel('Código do passageiro').fill('123456');
    await tap('Iniciar corrida');
    await title('Em viagem');
    await j.step('em-viagem');
    await tap('Finalizar corrida');
    await title('Corrida finalizada');
    await page.getByText('Hoje você já fez').waitFor();
    await j.step('resumo');
    await tap('Continuar online');
    await title('Procurando corridas');
    await j.step('online');
    await tap('Ver meus ganhos');
    await page.getByText('Corridas de hoje').waitFor();
    await j.step('ganhos');
  },
};
