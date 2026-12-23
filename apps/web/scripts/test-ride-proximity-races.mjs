/** Local PostgreSQL only. Creates and drops its own database; a busy source database is left alone.
 * Against the local Supabase stack (psql and pg_dump run inside its database container):
 *   RIDE_TEST_DB_CONTAINER=supabase_db_workeasy PGHOST=127.0.0.1 PGPORT=5432 npm run test:races
 * The dispatch by position (plan DM-03), the ten disputes of section 9 of the plan. Real sessions, released together by
 * the harness; whichever arrives first, the final state has one driver, one offer and one search. No provider requests. */
import assert from 'node:assert/strict';
import { act, overlap, race, run, withRaceDatabase } from './ride-race-harness.mjs';

const key = (name) => `md5('243-race-${name}')::uuid`;
const JOB = 'select private.recover_proximity_dispatch()';
const accept = (leg, name) => `select public.ride_accept_offer('${leg}', ${key(name)})`;
const served = (results) => results.map((result) => result.status === 'fulfilled');
const reason = (results) => results.find((result) => result.status === 'rejected')?.reason.message ?? '';
const none = (results, pattern) => assert.doesNotMatch(results.map((r) => r.reason?.message ?? '').join('\n'), pattern);

await withRaceDatabase({ prefix: 'ride_proximity_test_', fixture: './fixtures/243_ride_proximity.sql' }, async (database) => {
  const query = (sql) => run(database, sql);
  const near = (...drivers) => query(`select tests.prox_near('{${drivers.join(',')}}')`);
  const ask = (name, who = 'client_a') => query(`select tests.prox_ask('${name}', '${who}')`);
  const state = (leg) => query(`select tests.prox_state('${leg}')`);
  // The open offer ends in `ms`; the search began `age` seconds ago
  const offerEnds = (leg, ms) =>
    query(`update private.ride_driver_offers set expires_at = clock_timestamp() + interval '${ms} milliseconds' where leg_id = '${leg}' and state = 'offered';
      update private.ride_dispatch_rounds set next_scan = clock_timestamp() where leg_id = '${leg}';`);
  const begun = (leg, age) =>
    query(`update private.ride_dispatch_rounds set started_at = clock_timestamp() - interval '${age} seconds', next_scan = clock_timestamp() where leg_id = '${leg}'`);

  // The job does not wait for a leg somebody holds: it leaves it for the next beat, 5 s later. A slow machine meets that lock
  const nextBeat = () => query(JOB);

  // 1. Acceptance against the end of the offer
  for (const [i, behind] of [[0, 0], [0.1, 0], [0, 0.1]].entries()) {
    await near(1, 2);
    const leg = await ask('expira' + i);
    await offerEnds(leg, 0);
    const late = await race(database, [['provider_a', accept(leg, 'expira' + i), behind[0]], [null, JOB, behind[1]]]);
    assert.match(reason(late), /offer_unavailable/);
    await nextBeat();
    assert.equal(await state(leg), 'requested - 2', 'o aceite fora do prazo perde e o próximo é chamado');
  }
  for (const [i, behind] of [[0, 0], [0.1, 0], [0, 0.1]].entries()) {
    await near(1, 2);
    const leg = await ask('no-prazo' + i);
    await query(`update private.ride_dispatch_rounds set next_scan = clock_timestamp() where leg_id = '${leg}'`);
    assert.deepEqual(served(await race(database, [['provider_a', accept(leg, 'no-prazo' + i), behind[0]], [null, JOB, behind[1]]])), [true, true]);
    assert.equal(await state(leg), 'accepted 1 -', 'a tarefa não tira a oferta de quem está no prazo');
  }

  // 2. Acceptance against the passenger who cancels
  for (const [i, behind] of [[0, 0], [0.1, 0], [0, 0.1]].entries()) {
    await near(1, 2);
    const leg = await ask('cancela' + i);
    const both = await race(database, [['provider_a', accept(leg, 'cancela' + i), behind[0]],
      ['client_a', `select public.ride_search_stop('${leg}', ${key('parar' + i)})`, behind[1]]]);
    none(both, /deadlock/);
    assert.equal(both[1].status, 'fulfilled');
    assert.equal(await state(leg), served(both)[0] ? 'accepted 1 -' : 'cancelled - -');
    assert.match(both[1].value, served(both)[0] ? /accepted/ : /cancelled/, 'quem cancela lê o que valeu');
  }

  // 3. Acceptance against the end of the search
  for (const [i, behind] of [[0, 0], [0.1, 0], [0, 0.1]].entries()) {
    await near(1, 2);
    const leg = await ask('fim' + i);
    await begun(leg, 121);
    const both = await race(database, [['provider_a', accept(leg, 'fim' + i), behind[0]], [null, JOB, behind[1]]]);
    none(both, /deadlock/);
    await nextBeat();
    assert.equal(await state(leg), served(both)[0] ? 'accepted 1 -' : 'cancelled - -');
  }

  // 4. Two drivers accept at once (only possible with a wave of two)
  await near(1, 2);
  await query('update private.ride_market_dispatch set wave_size = 2');
  const two = await ask('dois-aceites');
  assert.equal(await state(two), 'requested - 1,2');
  const pair = await race(database, [['provider_a', accept(two, 'dois-a')], ['provider_b', accept(two, 'dois-b')]]);
  assert.deepEqual(served(pair).sort(), [false, true]);
  assert.match(await state(two), /^accepted [12] -$/);

  // 5. Two passengers and one driver near: one offer, and the other search goes on
  for (let i = 0; i < 3; i++) {
    await near(1);
    await query(`select tests.prox_price('disputa-a${i}', 'client_a'); select tests.prox_price('disputa-b${i}', 'client_b');`);
    const asks = await race(database, ['a', 'b'].map((side) => ['client_' + side, `select public.ride_request_confirm(tests.prox_quote('disputa-${side}${i}'), 9999999)`]));
    none(asks, /deadlock/);
    assert.deepEqual(served(asks), [true, true], reason(asks));
    assert.equal(await query("select count(*) from private.ride_driver_offers where state = 'offered'"), '1', 'um motorista, uma oferta');
    // Both searches run again at once, with the driver free: still one
    await query("update private.ride_driver_offers set state = 'withdrawn' where state = 'offered'; update private.ride_dispatch_rounds set status = 'waiting', next_scan = clock_timestamp()");
    const legs = (await query("select id from public.ride_legs where status = 'requested'")).split('\n');
    none(await race(database, legs.map((leg) => [null, `select private.dispatch_ride_leg('${leg}')`])), /./);
    assert.equal(await query("select count(*) from private.ride_driver_offers where state = 'offered'"), '1');
  }

  // 6. The position gets old between the offer and the acceptance
  await near(1);
  const stale = await ask('vencida');
  await query("update private.ride_driver_positions set seen_at = now() - interval '46 seconds'");
  await assert.rejects(act(database, 'provider_a', accept(stale, 'vencida')), /offer_unavailable/);
  await query('update private.ride_dispatch_rounds set next_scan = clock_timestamp()');
  await query(JOB);
  assert.equal(await state(stale), 'requested - -', 'a oferta de quem sumiu é retirada');

  // 7. A service in the window, confirmed while the driver accepts
  const service = (name) => `insert into public.bookings (id, provider_id, client_id, occupation_slug, household_id, period, price_cents, status, origin)
    values (${key(name)}, tests.uid('provider_a'), tests.uid('client_b'), 't-reparo', md5('243-casa')::uuid, tstzrange(now() + interval '5 minutes', now() + interval '2 hours', '[)'), 10000, 'accepted', 'platform')`;
  await near(1);
  const busy = await ask('agenda');
  const [, refused] = await overlap(database, [null, service('agenda')], ['provider_a', accept(busy, 'agenda')]);
  assert.equal(refused.status, 'rejected', 'o atendimento confirmado antes impede o aceite');
  assert.equal(await state(busy), 'requested - 1');
  await query(`delete from public.bookings where id = ${key('agenda')}`);
  await near(1);
  const first = await ask('agenda-2');
  const [, blocked] = await overlap(database, ['provider_a', accept(first, 'agenda-2')], [null, service('agenda-2')]);
  assert.equal(blocked.status, 'rejected', 'a corrida aceita antes impede o atendimento');
  assert.equal(await state(first), 'accepted 1 -');

  // 8. A second request of the same person: at the same instant, and with one already open
  await near(1, 2);
  await query("select tests.prox_price('unico-a', 'client_a'); select tests.prox_price('unico-b', 'client_a');");
  const twice = await race(database, ['a', 'b'].map((side) => ['client_a', `select public.ride_request_confirm(tests.prox_quote('unico-${side}'), 9999999)`]));
  assert.deepEqual(served(twice).sort(), [false, true]);
  assert.match(reason(twice), /ride_already_requested/);
  await query("select tests.prox_price('unico-c', 'client_a')").then(
    () => assert.rejects(act(database, 'client_a', "select public.ride_request_confirm(tests.prox_quote('unico-c'), 9999999)"), /ride_already_requested/),
    (error) => assert.match(error.message, /ride_already_requested/));
  assert.equal(await query("select count(*) from public.ride_legs where status = 'requested'"), '1');

  // 9 and 10. The application of the driver closes, and the network drops, during the trip: the trip goes on to the end
  const step = (leg, to, name) => act(database, 'provider_a', `select public.ride_transition('${leg}', '${to}', ${key(name)})`);
  for (const lost of ['app', 'rede']) {
    await near(1, 2);
    const leg = await ask('viagem-' + lost);
    await act(database, 'provider_a', accept(leg, 'viagem-' + lost));
    await step(leg, 'arriving', 'chega-' + lost);
    // The code of the boarding has its own tests; here the leg is put on board by the owner of the database
    await query(`update public.ride_legs set status = 'boarded' where id = '${leg}'`);
    if (lost === 'app') await act(database, 'provider_a', 'select public.driver_go_offline()');
    await query("update private.ride_driver_positions set seen_at = now() - interval '10 minutes', observed_at = now() - interval '10 minutes' where driver_id = tests.uid('provider_a')");
    await query('update private.ride_dispatch_rounds set next_scan = clock_timestamp()');
    await query(JOB);
    assert.equal(await state(leg), 'boarded 1 -', 'a corrida continua com o mesmo motorista');
    // While on board, nobody offers this driver another ride
    const other = await ask('outra-' + lost, 'client_b');
    assert.equal(await state(other), 'requested - 2');
    await step(leg, 'completed', 'termina-' + lost);
    assert.equal(await state(leg), 'completed 1 -');
  }
  console.log('Despacho por posição: 10 disputas passaram.');
});
