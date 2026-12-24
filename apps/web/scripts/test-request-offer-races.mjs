// Five providers accept the same call at the same instant (plan SC-12): one booking, four refusals.
// Same disposable database and barrier as the other races (ride-race-harness.mjs).
import assert from 'node:assert/strict';
import { act, race, run, withRaceDatabase } from './ride-race-harness.mjs';

const providers = ['provider_a', 'provider_b', 'provider_c', 'provider_d', 'provider_e'];
const uid = role => `tests.uid('${role}')`;

await withRaceDatabase({ prefix: 'request_offer_test_', referenceTables: ['public.platform_settings'] }, async database => {
  const query = sql => run(database, sql);
  await query(`select tests.setup_fixture();
    update public.platform_settings set value = 'true' where key in ('call_now_enabled', 'instant_booking_enabled');
    insert into public.provider_occupations (provider_id, occupation_slug, is_primary, approved)
      select id, 't-reparo', false, true from public.providers on conflict (provider_id, occupation_slug) do update set approved = true;
    insert into public.provider_neighborhoods (provider_id, neighborhood_id)
      select p.id, n.id from public.providers p, public.neighborhoods n where n.slug = 't-bairro-1' on conflict do nothing;
    insert into public.availability (provider_id, weekday, start_time, end_time)
      select id, d, '00:00', '23:59' from public.providers, generate_series(0, 6) d;
    insert into public.services (provider_id, occupation_slug, title, price_min_cents, unit, duration_minutes, active, instant_booking)
      select id, 't-reparo', 'Conserto', 9000, 'servico', 60, true, true from public.providers;`);
  const ask = client => query(`insert into public.requests (client_id, occupation_slug, neighborhood_id, description, urgent)
    select ${uid(client)}, 't-reparo', id, 'Torneira vazando agora', true from public.neighborhoods where slug = 't-bairro-1' returning id;`);
  const call = (client, request) => act(database, client, `select public.call_now('${request}', 9000)`);
  const offer = (request, role) => query(`select id from public.request_offers where request_id = '${request}' and provider_id = ${uid(role)};`);
  const reset = () => query(`update public.bookings set status = 'canceled' where status = 'accepted';
    update public.request_offers set created_at = created_at - interval '2 days', sent_at = sent_at - interval '2 days';
    update public.booking_events set at = at - interval '2 days';`);

  for (let round = 0; round < 3; round += 1) {
    const request = await ask('client_a');
    // The owner taps twice: one call
    const taps = await race(database, [0, 1].map(() => ['client_a', `select public.call_now('${request}', 9000)`]));
    assert.deepEqual(taps.map(tap => tap.value), ['5', '5'], taps.map(tap => tap.reason?.message).join('\n'));
    const ids = await Promise.all(providers.map(role => offer(request, role)));
    const results = await race(database, providers.map((role, i) => [role, `select public.accept_request_offer('${ids[i]}', 30)`]));
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1, results.map(r => r.reason?.message ?? r.value).join('\n'));
    for (const loser of results.filter(result => result.status === 'rejected')) assert.match(loser.reason.message, /request_not_open/);
    assert.equal(await query(`select count(*) from public.bookings where request_id = '${request}' and status = 'accepted';`), '1');
    assert.equal(await query(`select count(*) from public.request_offers where request_id = '${request}' and status = 'expired';`), '4');
    await reset();
  }

  // The client cancels while a provider accepts: whichever comes first holds, and never both
  for (const [cancelBehind, acceptBehind] of [[0, 0], [0.1, 0], [0, 0.1]]) {
    const request = await ask('client_a');
    await call('client_a', request);
    const id = await offer(request, 'provider_c');
    const both = await race(database, [
      ['client_a', `update public.requests set status = 'canceled' where id = '${request}'`, cancelBehind],
      ['provider_c', `select public.accept_request_offer('${id}', 30)`, acceptBehind],
    ]);
    const reasons = both.map(result => result.reason?.message ?? '').join('\n');
    assert.doesNotMatch(reasons, /deadlock/);
    assert.equal(both.filter(result => result.status === 'fulfilled').length, 1, reasons);
    const state = await query(`select status from public.requests where id = '${request}';`);
    assert.equal(state, both[1].status === 'fulfilled' ? 'matched' : 'canceled');
    await reset();
  }

  // The routine runs while someone accepts
  const request = await ask('client_b');
  await call('client_b', request);
  const id = await offer(request, 'provider_d');
  const mixed = await race(database, [['provider_d', `select public.accept_request_offer('${id}', 60)`], [null, 'select private.advance_request_calls()']]);
  assert.deepEqual(mixed.map(result => result.status), ['fulfilled', 'fulfilled'], mixed.map(r => r.reason?.message).join('\n'));
  console.log('Chamar agora: cinco aceites, cancelamento e rotina concorrentes passaram.');
});
