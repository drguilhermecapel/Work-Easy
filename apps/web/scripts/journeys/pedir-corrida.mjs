// Journey "pedir a corrida" (plan CP-05): with an account and the position already allowed, from the destination to
// the request in three taps on the new screen (--ui nova). First ride of the account, so the notice shows. In --mock
// the search that follows is answered by this file (plan CP-06). The first answer says that the price went up, to picture that step, and the second one that the ride exists.
// The network closes right after the request: the ride stays on the screen to its end, and only then the closed answer shows.
export const journey = {
  title: 'Pedir a corrida em um toque',
  session: 'cliente',
  geolocation: { latitude: -23.5505, longitude: -46.6333 },
  limit: 'Rede e preços inventados. A rede própria está desligada em produção.',
  async run(j) {
    const { page } = j;
    if (j.ui !== 'nova') return j.stop('o pedido em um toque existe só na tela nova (--ui nova)');
    if (!j.mock) return j.stop('em endereço real, criaria uma corrida');
    const answer = (name, body) => page.route(`**/rest/v1/rpc/${name}`, route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json', body: JSON.stringify(body()),
    }));
    let open = true;
    await answer('ride_network_open', () => open);
    await j.goto('/corridas');
    // The street next to the position, from the list of the app (O35)
    await page.getByText(/^Perto d/).first().waitFor();
    await j.step('embarque-ja-preenchido');
    await page.getByRole('combobox', { name: 'Destino' }).fill('Avenida Paulista');
    await page.getByRole('option', { name: /Bela Vista/ }).first().click();
    await page.getByRole('button', { name: 'Seguir sem número' }).first().click();
    const ask = page.getByRole('button', { name: 'Continuar', exact: true });
    await ask.waitFor();
    await j.step('preco');
    await ask.click();
    const confirm = page.getByRole('button', { name: 'Concordar e pedir' });
    await confirm.waitFor();
    await j.step('confirme-o-embarque');
    // The phone's own Back returns to the price, and nothing is asked again (O35)
    await page.goBack();
    await ask.click();
    await confirm.waitFor();
    await page.route('**/functions/v1/ride-request', route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: { status: 'price_changed', quote_id: '00000000-0000-4000-8000-0000000c0001', total_cents: 1990 } }),
    }), { times: 1 });
    await confirm.click();
    const again = page.getByRole('button', { name: /^Pedir por/ });
    await again.waitFor();
    await j.step('preco-mudou');
    // From here on the server says that a ride looks for a driver (plan CP-06)
    let seconds = 12;
    let status = 'requested';
    let unpaid = null;
    await answer('ride_dashboard', () => ({
      enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: true, areas: ['Sé'], driver: null, quotes: [], reviews: [], offers: [], unpaid_leg: unpaid,
      rides: [{ id: 'r1', passenger_id: '00000000-0000-4000-8000-000000000001', booking_id: null, scheduled_at: null, in_my_journeys: true, kind: 'instant', status,
        legs: [{ id: '00000000-0000-4000-8000-0000000c0003', seq: 1, status, pickup_at: '2026-12-20T15:00:00Z', driver_id: null, payer: 'passenger', can_cancel: true, origin: 'Sé', destination: 'Bela Vista', fare_cents: 1990 }] }],
    }));
    await answer('ride_search_view', () => ({
      status: 'requested', seconds, fare_cents: 1990, option: 'comum',
      origin: { label: 'Minha posição', lat: -23.5505, lng: -46.6333 }, destination: { label: 'Avenida Paulista', lat: -23.5614, lng: -46.6565 },
    }));
    await again.click();
    const cancel = page.getByRole('button', { name: 'Cancelar pedido' });
    await cancel.waitFor();
    await j.step('procurando');
    await cancel.click();
    await j.step('cancelar-pedido');
    await page.getByRole('button', { name: 'Continuar procurando' }).click();
    await cancel.waitFor();
    open = false;
    seconds = 92;
    await page.reload();
    await page.getByRole('button', { name: 'Tentar de novo' }).waitFor();
    await j.step('demorando');
    seconds = 121;
    await page.reload();
    await page.getByRole('heading', { name: 'Nenhum motorista aceitou' }).waitFor();
    await j.step('ninguem-aceitou');
    // The Home says that there is a ride (O35)
    await j.goto('/');
    await page.getByRole('region', { name: 'Sua corrida', exact: true }).waitFor();
    await j.step('inicio-com-corrida');
    await page.goBack();
    // A driver takes the ride (plan CP-07); the data are fictitious
    status = 'arriving';
    let arrived = '2026-01-01T12:00:00Z';
    await answer('ride_cancel_preview', () => ({ now: new Date().toISOString(), fee_cents: 0, later_cents: 0, free_until: null, no_show_at: arrived && '2026-01-01T12:05:00Z', no_show_cents: 0 }));
    await answer('ride_trip_view', () => ({ status, eta: null, arrived_at: arrived, simulation: false, now: new Date().toISOString(),
      share: status === 'boarded' ? { open: true, until: null } : null,
      forecast: arrived ? null : new Date(Date.now() + 235_000).toISOString(),
      position: arrived ? null : { lat: -23.594, lng: -46.633, at: new Date().toISOString(), heading: 60 },
      driver: { name: 'Nome Fictício', number: 'TESTE-01', model: 'Sedã de Ensaio', plate: 'XXX0A00', color: 'silver', rating: 4.8, photos: {} } }));
    await answer('ride_issue_pin', () => ({ pin: '012345', expires_at: '2099-01-01T00:00:00Z' }));
    await answer('ride_communication', () => ({ role: 'passenger', status, shares: [], messages: [{ id: 'm1', mine: false, text: 'Estou na esquina', at: '2026-01-01T12:00:00Z' }] }));
    await answer('ride_passenger_updates', () => ({ external_available: true, forward: false, items: [] }));
    await page.reload();
    await page.getByText('012 345').waitFor();
    await page.getByText('Ele espera até 09:05.').waitFor();
    await j.step('motorista-chegou');
    // Giving up, with its rule (plan CP-12)
    await page.getByRole('button', { name: 'Cancelar corrida' }).click();
    await page.getByRole('dialog', { name: 'Cancelar a corrida?' }).waitFor();
    await j.step('cancelar-corrida');
    await page.getByRole('button', { name: 'Continuar com a corrida' }).click();
    await page.getByRole('button', { name: 'Mensagem ao motorista' }).click();
    await j.step('mensagem');
    // Help without leaving the ride (O35)
    await answer('ride_support_contact', () => ({ environment: 'simulation', channel: null, address: null, team: null, from: null, until: null, on_duty: false, requests: [] }));
    await page.getByRole('button', { name: 'Preciso de ajuda' }).click();
    await page.getByRole('button', { name: 'Pedir ajuda' }).waitFor();
    await j.step('ajuda-na-corrida');
    // The passenger is in the car (plan CP-08)
    status = 'boarded';
    arrived = null;
    await page.reload();
    await page.getByText('Você chega em cerca de 4 min.').waitFor();
    await j.step('em-viagem');
    // Another destination, with the difference of price before the tap that accepts it (plan CP-12)
    let changes = [];
    let agreed = false;
    await answer('ride_amendment_state', () => ({ status, can_propose: true, can_reschedule: false, anchor: { label: 'Posição', lat: -23.5505, lng: -46.6333 }, origin_area: 'Sé', destination_area: 'Bela Vista', current_cents: 1990,
      changes: changes.map(change => ({ ...change, accepted_by_me: agreed })) }));
    await page.reload();
    await page.getByRole('button', { name: 'Mudar destino' }).waitFor();
    changes = [{ id: 'c1', status: 'pending', old_cents: 1990, fare_cents: 2640, may_decide: true, destination: 'Rua Vergueiro, 1000', stops: [] }];
    await page.reload();
    await page.getByRole('group', { name: 'Confira a mudança' }).waitFor();
    await j.step('mudar-destino-preco');
    await answer('ride_decide_amendment', () => { agreed = true; return { status: 'pending' }; });
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await page.getByText('Esperando o motorista concordar').waitFor();
    await j.step('mudar-destino-espera');
    changes = [];
    await page.reload();
    await page.getByRole('button', { name: 'Adicionar parada' }).waitFor();
    // A map without streets: the journey reaches no outside address
    await page.route('https://tiles.openfreemap.org/**', route => (route.request().url().endsWith('/planet')
      ? route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify({ tilejson: '3.0.0', tiles: ['https://tiles.openfreemap.org/planet/{z}/{x}/{y}.pbf'], minzoom: 0, maxzoom: 14 }) })
      : route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } })));
    await page.getByRole('button', { name: 'Ver o carro no mapa' }).click();
    await page.locator('.ride-city-car').waitFor();
    await j.step('carro-no-mapa');
    // The emergency button and the link (plan CP-09); the link is opened by somebody without an account
    await answer('ride_safety_status', () => ({ role: 'passenger', status, simulation: false, dial: '190', cases: [], lost_checks: [], vehicle: null, location: null, policy: null, wellness: null, media_enabled: false, notice_given: false, recording_allowed: false }));
    await answer('ride_trust_overview', () => ({ role: 'passenger', can_rate: false, my_stars: null, can_block: false, blocked: false, cue: null, assistance: null, sharing: null, restrictions: [] }));
    await page.getByRole('button', { name: 'Emergência' }).click();
    await page.getByRole('link', { name: 'Ligar para 190' }).waitFor();
    await page.getByText('O que aconteceu?').waitFor();
    await j.step('emergencia');
    await page.getByRole('button', { name: 'Fechar', exact: true }).click();
    await answer('ride_share_link', () => ({ token: 'a'.repeat(64), expires_at: new Date(Date.now() + 3_600_000).toISOString() }));
    await page.getByRole('button', { name: 'Compartilhar viagem' }).click();
    await page.getByRole('button', { name: 'Parar de compartilhar' }).waitFor();
    await j.step('viagem-compartilhada');
    await answer('ride_public_progress', () => ({ status: 'boarded', simulation: false, now: new Date().toISOString(), expires_at: new Date(Date.now() + 3_600_000).toISOString(),
      forecast: new Date(Date.now() + 235_000).toISOString(), position: { lat: -23.59, lng: -46.63, at: new Date().toISOString() },
      driver: { name: 'Nome', model: 'Sedã de Ensaio', plate: 'XXX0A00', color: 'silver' } }));
    // The trip ends and the Pix is on the screen (plan CP-10); the code is not a real one
    const link = page.url();
    let paid = false;
    await answer('ride_sandbox_payment_view', () => ({ state: paid ? 'paid' : 'pending', amount_cents: 1990, refunded_cents: 0, invoice_url: null }));
    await page.route('**/functions/v1/ride-sandbox-checkout', route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: { state: 'pending', pix: { payload: '00020126CODIGO-FICTICIO-DE-ENSAIO', image: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==' } } }),
    }));
    let tip = false;
    const order = (component, total, state) => ({ id: component, leg_id: '00000000-0000-4000-8000-0000000c0003', component, method: 'pix', total, extras: 0, commission: 0, received: 0, refunded: 0,
      status: state, invoice: null, mine: true, can_invite: false, can_report_cash: false, benefit: 0, benefit_returned: 0, receipts: [], cases: [] });
    await answer('ride_order_desk', () => ({ environment: 'simulation', methods: ['pix', 'tips'], can_open: false, has_plan: true, wait: null, operator: false, invites: [], benefits: [], wallet: null,
      orders: [order('fare', 1990, 'paid'), ...(tip ? [order('tip', 1000, 'pending')] : [])] }));
    await answer('ride_add_order_component', () => 'tip');
    await page.route('**/functions/v1/ride-order-checkout', route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, contentType: 'application/json',
      body: JSON.stringify({ ok: true, data: { state: 'pending', pix: { payload: '00020126CODIGO-FICTICIO-DE-ENSAIO', image: null } } }),
    }));
    await answer('ride_rate', () => null);
    await answer('ride_aftercare', () => ({ can_rate: true, stars: null, document: {
      id: '00000000-0000-4000-8000-0000000c0003', issued_at: new Date().toISOString(), simulation: true, role: 'passenger',
      money: { fare_cents: 1990, extras_cents: 0, reversed_cents: 0, final_cents: 1990, paid_cents: 1990, due_cents: 0 },
      journey: { origin: 'Rua Vergueiro, 1000', destination: 'Avenida Paulista, 900', origin_point: null, destination_point: null, driver_name: 'Nome de Ensaio', driver_number: null, vehicle_category: 'sedan',
        vehicle_model: 'Sedã de Ensaio', vehicle_plate: 'XXX0A00', boarded_at: new Date().toISOString(), ended_at: new Date().toISOString(), meters: 4000, quoted_meters: 4000, quoted_minutes: 15, points: [] },
    } }));
    status = 'completed';
    unpaid = '00000000-0000-4000-8000-0000000c0003';
    await page.goto(link);
    await page.getByRole('button', { name: 'Copiar código Pix' }).waitFor();
    await j.step('pagar-com-pix');
    paid = true;
    unpaid = null;
    // The end of the trip, with a tip allowed (plan CP-11)
    await page.getByRole('heading', { name: 'Como foi a viagem?' }).waitFor();
    await page.getByText('Resumo da viagem', { exact: true }).waitFor();
    await j.step('fim-da-viagem');
    await page.getByRole('button', { name: '5 estrelas' }).click();
    await page.getByText('Obrigado pela sua nota.').waitFor();
    tip = true;
    await page.getByRole('button', { name: /^Gorjeta de R\$\s10,00$/ }).click();
    await page.getByRole('button', { name: 'Copiar código Pix' }).waitFor();
    await j.step('gorjeta-com-pix');
    await page.getByRole('button', { name: 'Ver detalhes' }).click();
    await page.getByRole('article', { name: 'Documento da viagem' }).waitFor();
    await j.step('recibo-completo');
    await page.getByRole('button', { name: 'Pedir outra corrida' }).click();
    await page.getByRole('heading', { name: 'Ainda não temos corridas' }).waitFor();
    await j.step('corridas-fechadas');
    open = true;
    await page.reload();
    await page.getByRole('button', { name: 'Suas viagens' }).click();
    await page.getByRole('heading', { name: 'Suas viagens' }).waitFor();
    await j.step('suas-viagens');
    await page.getByRole('button', { name: 'Ver marcadas e canceladas' }).click();
    await page.getByRole('heading', { name: 'Corridas marcadas' }).waitFor();
    await j.step('marcadas-e-canceladas');
    await page.evaluate(() => localStorage.clear());
    await j.goto('/corridas/convite#acompanhar=' + 'a'.repeat(64));
    await page.getByRole('button', { name: 'Ver a região no mapa' }).click();
    await page.locator('.ride-city-marker').waitFor();
    await j.step('acompanhar-sem-conta');
  },
};
