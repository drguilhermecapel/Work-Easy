/** Local PostgreSQL only. Creates and drops its own database; a busy source database is left alone.
 * Against the local Supabase stack (psql and pg_dump run inside its database container):
 *   RIDE_TEST_DB_CONTAINER=supabase_db_workeasy PGHOST=127.0.0.1 PGPORT=5432 npm run test:races
 * The source has the project's migrations and 00_helpers.test.sql installed. No provider requests.
 * Every race is a pair of real sessions released by the harness gate and asserted on the final state. */
import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { act, dumpTestDatabase, overlap, race as release, run, withRaceDatabase } from './ride-race-harness.mjs';

const HOLD = 0.3; // seconds each racer keeps its transaction open after its call
const BEHIND = 0.1; // seconds a racer may be sent after the other, still inside the other's transaction
const key = (name) => `md5('206-race-${name}')::uuid`;
let database;
let gates = 0;
/** Runs [role, expression, seconds behind] in concurrent sessions (a null role is the database owner, as
 * pg_cron runs the minute job). The harness gate releases them together (or BEHIND apart, so that the side
 * that usually loses the start also arrives first). Each then keeps its transaction open for HOLD seconds:
 * starts closer than HOLD prove the transactions overlapped. No assertion depends on who arrives first. */
async function race(...sessions) {
  gates++;
  const settled = await release(
    database,
    sessions.map(([role, expression, behind]) => [
      role,
      `select 't0='||extract(epoch from clock_timestamp()); select 'r='||coalesce((${expression})::text,'')`,
      behind,
    ]),
    { hold: HOLD },
  );
  const results = settled.map((result, i) => {
    const ok = result.status === 'fulfilled';
    const out = ok ? result.value : (result.reason.output ?? '');
    const message = ok ? '' : result.reason.message;
    return {
      role: sessions[i][0],
      ok,
      value: /^r=(.*)$/m.exec(out)?.[1],
      error: ok ? null : (/ERROR:\s+(.*)/.exec(message)?.[1] ?? message),
      t0: Number(/^t0=(.*)$/m.exec(out)?.[1]),
    };
  });
  for (const result of results) assert.ok(Number.isFinite(result.t0), 'sessão parou antes da largada: ' + result.error);
  const starts = results.map((result) => result.t0);
  assert.ok(Math.max(...starts) - Math.min(...starts) < HOLD, 'as sessões não ficaram abertas ao mesmo tempo');
  return results;
}
/** Exactly one of the two racers is served; the other is refused with the expected code. */
function onlyOne(results, code) {
  assert.deepEqual(results.map((x) => x.ok).sort(), [false, true], JSON.stringify(results));
  assert.equal(results.find((x) => !x.ok).error, code);
  return results.find((x) => x.ok);
}
const bothServed = (results) =>
  assert.deepEqual(
    results.map((x) => x.error),
    [null, null],
  );
const query = (sql) => run(database, sql);
const json = async (sql) => JSON.parse(await query(sql));
const uid = (role) => query(`select tests.uid('${role}');`);
const same = (a, b) => new Date(a).getTime() === new Date(b).getTime();
const later = (at, minutes) => new Date(new Date(at).getTime() + minutes * 60000).toISOString();
const book = (name, seats, operation) =>
  `public.ride_book_shuttle_seat(${key('departure-' + name)},${seats},1500,${key(operation)})`;
const rebook = (seat, name, operation) =>
  `public.ride_rebook_shuttle_seat('${seat}',${key('departure-' + name)},${key(operation)})`;
const seat = (name) => query(`select id from private.ride_shuttle_seats where operation_key=${key('seat-' + name)};`);
const departure = (name) =>
  json(`select jsonb_build_object('state',d.state,'total',d.seats_total,
      'confirmed',(select coalesce(sum(s.seats),0) from private.ride_shuttle_seats s where s.departure_id=d.id and s.state='confirmed'),
      'holders',(select coalesce(jsonb_agg(s.passenger_id order by s.passenger_id),'[]') from private.ride_shuttle_seats s
        where s.departure_id=d.id and s.state='confirmed'),
      'released',(select count(*) from private.ride_shuttle_seats s where s.departure_id=d.id and s.state='released'),
      'events',(select coalesce(jsonb_object_agg(e.action,e.n),'{}') from (select action,count(*) as n
        from private.ride_shuttle_events where departure_id=d.id group by action) e))
    from private.ride_shuttle_departures d where d.id=${key('departure-' + name)};`);
/** The leg born from a fixture quote. slot_fits: the slot is the pickup plus the duration. calendar_fits:
 * the driver's calendar covers the slot, and nobody's calendar is kept on a leg without a driver. */
const leg = (quote) =>
  json(`select jsonb_build_object('id',l.id,'ride',l.ride_id,'status',l.status,'driver',l.driver_id,'pickup',l.pickup_at,
      'minutes',l.duration_minutes,'fare',l.fare_cents,'fee',l.fee_cents,'driver_cents',l.driver_cents,'quote',l.source_quote_id,
      'slot_fits',l.slot=tstzrange(l.pickup_at,l.pickup_at+make_interval(mins=>l.duration_minutes),'[)'),
      'calendar_fits',case when l.driver_id is null then l.driver_slot is null else coalesce(l.driver_slot @> l.slot,false) end,
      'reserve',(select t.state from private.ride_reserve_terms t where t.leg_id=l.id))
    from public.ride_legs l join public.rides r on r.id=l.ride_id join private.ride_quotes q on q.id=r.quote_id
    where q.request_key=${key('quote-' + quote)};`);
/** The time proposals of a leg, oldest request first, each with the number of outcome rows in the audit. */
const shifts = (legId) =>
  json(`select coalesce(jsonb_agg(jsonb_build_object('state',s.state,'outcome',s.outcome,'old',s.old_pickup,'new',s.new_pickup,
      'accepted',s.accepted,'outcomes',(select count(*) from private.ride_reserve_events e where e.operation_key=s.id
        and e.action in ('shift_accepted','shift_declined','shift_conflict','shift_expired','shift_superseded','shift_unavailable')))
      order by s.created_at),'[]')
    from private.ride_reserve_shifts s where s.leg_id='${legId}';`);

await withRaceDatabase({ prefix: 'ride_mode_test_', fixture: './fixtures/206_ride_modes.sql' }, async (name) => {
  database = name;
  // The migration seeds the catalog before installing its immutable-row trigger.
  // Restore the same reference rows inside the disposable clone before opening any test session.
  const catalog = await dumpTestDatabase(process.env.PGDATABASE ?? 'postgres', '--data-only', '-t', 'private.o17_pars');
  await query(`begin;
    alter table private.o17_pars disable trigger o17_pars_immutable;
    ${catalog}
    alter table private.o17_pars enable trigger o17_pars_immutable;
    commit;`);
  assert.equal(await query(`select count(*) from private.o17_pars`), '47');
  await assert.rejects(query(`update private.o17_pars set title=title where id='PAR-101'`), /o17_record_immutable/);
  const [clientA, clientB, providerA, providerB, providerC, providerE] = await Promise.all(
    ['client_a', 'client_b', 'provider_a', 'provider_b', 'provider_c', 'provider_e'].map(uid),
  );
  const first = {};

  // A journey has one local denominator. Two finance admins preparing it on separate devices
  // must agree on the platform before a second preparation can reuse the 25 criteria.
  await query(`select tests.create_user('pilot_admin', 'Admin de ensaio');
    insert into public.admins(user_id) values(tests.uid('pilot_admin'));`);
  const pilotCapabilities = `(select jsonb_agg(jsonb_build_object('par','PAR-'||n,'subcapability','Conferir PAR-'||n) order by n)
    from unnest(array[101,102,103,104,105,106,107,201,202,203,206,207,301,302,303,304,305,306,307,308,401,402,406,407,408]) n)`;
  const preparePilot = (actor, market, platform) =>
    [actor, `public.admin_o17_prepare_first_window(${key(market + actor)},'${market}','${platform}',${pilotCapabilities})`];
  for (const [market, secondPlatform] of [['corrida_avulsa', 'ios'], ['transporte_prestador', 'android']]) {
    const preparations = await race(
      preparePilot('admin', market, 'android'),
      preparePilot('pilot_admin', market, secondPlatform),
    );
    let expectedPlatform = 'android';
    if (secondPlatform === 'ios') {
      const winner = onlyOne(preparations, 'o17_pilot_draft_conflict');
      const prepared = JSON.parse(winner.value);
      assert.deepEqual([prepared.added, prepared.existing], [25, 0]);
      expectedPlatform = winner.role === 'admin' ? 'android' : 'ios';
    } else {
      bothServed(preparations);
      const prepared = preparations.map((entry) => JSON.parse(entry.value)).sort((a, b) => a.added - b.added);
      assert.deepEqual(prepared.map(({ added, existing }) => [added, existing]), [[0, 25], [25, 0]]);
    }
    assert.equal(await query(`select platform,count(*),count(distinct par_id) from private.o17_criteria
      where market='${market}' group by platform;`), `${expectedPlatform}|25|25`);
  }

  // (a) Two passengers ask 2 seats each of a departure with 3: one is served, the sum never passes the total.
  const lastSeats = onlyOne(
    await race(['client_a', book('a', 2, 'book-a-a')], ['client_b', book('a', 2, 'book-a-b')]),
    'ride_seat_unavailable',
  );
  const a = await departure('a');
  assert.deepEqual([a.confirmed, a.holders.length, a.events], [2, 1, { booked: 1 }]);
  assert.ok(a.confirmed <= a.total);
  first.a = lastSeats.role;

  // (b) The last seat is booked while the operation cancels the departure, in both arrival orders: no seat
  // stays confirmed on a cancelled departure, and a passenger served before the cancellation is released.
  first.b = [];
  for (const [name, bookingBehind, cancelBehind] of [
    ['b1', 0, BEHIND],
    ['b2', BEHIND, 0],
  ]) {
    const [lastSeat, cancellation] = await race(
      ['client_a', book(name, 1, `book-${name}-a`), bookingBehind],
      [
        'admin',
        `public.admin_cancel_shuttle_departure(${key('departure-' + name)},'Motorista ausente no ensaio',${key('cancel-' + name)})`,
        cancelBehind,
      ],
    );
    assert.ok(cancellation.ok, cancellation.error);
    if (!lastSeat.ok) assert.equal(lastSeat.error, 'ride_seat_unavailable');
    const b = await departure(name);
    const released = lastSeat.ok ? 2 : 1;
    assert.deepEqual([b.state, b.confirmed, b.released], ['cancelled', 0, released]);
    assert.deepEqual(b.events, {
      booked: released,
      released,
      departure_cancelled: 1,
    });
    assert.equal(JSON.parse(cancellation.value).released_seats, released);
    assert.equal(
      await query(
        `select count(*) from private.ride_shuttle_seats where departure_id=${key('departure-' + name)} and passenger_id='${clientA}';`,
      ),
      lastSeat.ok ? '1' : '0',
    );
    first.b.push(lastSeat.ok ? 'reserva' : 'cancelamento');
  }

  // (c) Two seats of C1 are moved to the last place of C2: one moves at the same price, the other keeps its seat.
  const [seatA, seatB] = [await seat('c-a'), await seat('c-b')];
  const moved = onlyOne(
    await race(['client_a', rebook(seatA, 'c2', 'rebook-c-a')], ['client_b', rebook(seatB, 'c2', 'rebook-c-b')]),
    'ride_seat_unavailable',
  );
  const [c1, c2] = [await departure('c1'), await departure('c2')];
  const [mover, stayer] = moved.role === 'client_a' ? [clientA, clientB] : [clientB, clientA];
  assert.deepEqual(
    [c2.confirmed, c2.total, c2.holders.includes(mover), c2.holders.includes(stayer)],
    [2, 2, true, false],
  );
  assert.deepEqual([c1.confirmed, c1.holders, c1.events.rebooked_from, c2.events.rebooked_to], [1, [stayer], 1, 1]);
  assert.equal(
    await query(
      `select string_agg(o.state||'>'||coalesce(n.state||':'||n.seat_cents,'-'),',' order by (o.passenger_id='${mover}') desc)
       from private.ride_shuttle_seats o left join private.ride_shuttle_seats n on n.replaces=o.id where o.id in ('${seatA}','${seatB}');`,
    ),
    'rebooked>confirmed:1500,confirmed>-',
  );
  first.c = moved.role;

  // Two seats cross between departures with room: both move, so the two departure locks never wait in a circle.
  bothServed(
    await race(
      ['client_a', rebook(await seat('x-a'), 'x2', 'rebook-x-a')],
      ['client_b', rebook(await seat('x-b'), 'x1', 'rebook-x-b')],
    ),
  );
  assert.deepEqual([(await departure('x1')).holders, (await departure('x2')).holders], [[clientB], [clientA]]);
  // After every seat race: no departure sold beyond its total, no confirmed seat on a closed departure.
  assert.equal(
    await query(
      `select count(*) from private.ride_shuttle_departures d cross join lateral (select coalesce(sum(s.seats),0) as seats
         from private.ride_shuttle_seats s where s.departure_id=d.id and s.state='confirmed') taken
       where taken.seats>d.seats_total or (d.state<>'open' and taken.seats>0);`,
    ),
    '0',
  );

  // (d) Payer and driver accept the same extension at once: applied once, the fare grows once.
  const block = await leg('d');
  const extension = await query(
    `select id from private.ride_block_extensions where operation_key=${key('extension-d')};`,
  );
  const decisions = await race(
    ['client_b', `public.ride_decide_extension('${extension}',true)`],
    ['provider_d', `public.ride_decide_extension('${extension}',true)`],
  );
  assert.deepEqual(decisions.map((x) => x.value).sort(), ['applied', 'pending'], JSON.stringify(decisions));
  const extended = await leg('d');
  assert.deepEqual([block.fare, block.minutes, extended.fare, extended.minutes], [9000, 60, 13000, 90]);
  assert.deepEqual(
    [extended.fee + extended.driver_cents, extended.slot_fits, extended.calendar_fits],
    [13000, true, true],
  );
  assert.equal(
    await query(
      `select concat_ws(':',e.state,(e.new_quote='${extended.quote}')::text,e.cents,
         (select count(*) from private.ride_block_extension_decisions x where x.extension_id=e.id and x.accepted),
         (select count(*) from private.ride_quotes q where q.existing_ride_id='${block.ride}'),
         (select count(*) from private.ride_block_extensions x where x.leg_id=e.leg_id),
         (select b.extended_minutes||'/'||b.extension_cents from private.ride_leg_blocks b where b.leg_id=e.leg_id))
       from private.ride_block_extensions e where e.id='${extension}';`,
    ),
    'applied:true:4000:2:1:1:30/4000',
  );
  first.d = decisions.find((x) => x.value === 'pending').role;

  // (e) The driver accepts a new time while the passenger asks a newer one, in both arrival orders: either
  // the accepted time is where the newer request starts from, or the first request was replaced and the
  // driver is told it is gone. One proposal stays open, about the time the leg really has.
  first.e = [];
  for (const [name, driverBehind, passengerBehind] of [
    ['e1', 0, BEHIND],
    ['e4', BEHIND, 0],
  ]) {
    const reserve = await leg(name);
    const [answer, newer] = await race(
      ['provider_c', `public.driver_decide_shift(${key('shift-' + name)},true)`, driverBehind],
      [
        'client_a',
        `public.ride_shift_reservation('${reserve.id}','${later(reserve.pickup, 60)}','passenger',${key('shift-newer-' + name)})->>'state'`,
        passengerBehind,
      ],
    );
    assert.deepEqual([newer.ok, newer.value], [true, 'proposed'], JSON.stringify(newer));
    if (answer.ok) assert.equal(answer.value, 'applied');
    else assert.equal(answer.error, 'offer_unavailable');
    const shifted = await leg(name);
    const [asked, askedLater, ...others] = await shifts(reserve.id);
    assert.deepEqual(
      [others.length, asked.state, asked.outcome, asked.outcomes],
      answer.ok ? [0, 'applied', 'driver_accepted', 1] : [0, 'expired', 'superseded', 1],
    );
    assert.deepEqual(
      [askedLater.state, askedLater.outcomes, same(askedLater.old, shifted.pickup)],
      ['proposed', 0, true],
    );
    assert.ok(same(shifted.pickup, answer.ok ? asked.new : reserve.pickup));
    assert.deepEqual(
      [shifted.status, shifted.driver, shifted.reserve, shifted.slot_fits, shifted.calendar_fits],
      ['accepted', providerC, 'confirmed', true, true],
    );
    first.e.push(answer.ok ? 'motorista' : 'passageiro');
  }

  // (e) The driver answers after the window while the minute job expires the proposal, in both arrival
  // orders: one outcome, one release, and the leg returns to dispatch at the new time without a driver.
  first.expiry = [];
  for (const [name, role, driver, driverBehind, jobBehind] of [
    ['e2', 'provider_b', providerB, 0, BEHIND],
    ['e3', 'provider_a', providerA, BEHIND, 0],
  ]) {
    const overdue = await leg(name);
    await query(
      `update private.ride_reserve_shifts set expires_at=now()-interval '1 second' where id=${key('shift-' + name)} and state='proposed';`,
    );
    const [late, job] = await race(
      [role, `public.driver_decide_shift(${key('shift-' + name)},true)`, driverBehind],
      [null, 'private.ride_reservation_check()', jobBehind],
    );
    assert.ok(job.ok, job.error);
    if (late.ok) assert.equal(late.value, 'expired');
    else assert.equal(late.error, 'offer_unavailable');
    const [expired, ...others] = await shifts(overdue.id);
    assert.deepEqual(
      [others.length, expired.state, expired.outcome, expired.outcomes, expired.accepted],
      [0, 'expired', 'driver_timeout', 1, late.ok ? true : null],
    );
    const returned = await leg(name);
    assert.deepEqual(
      [returned.status, returned.driver, returned.reserve, returned.slot_fits, returned.calendar_fits],
      ['requested', null, 'awaiting_driver', true, true],
    );
    assert.ok(same(returned.pickup, expired.new));
    assert.equal(
      await query(
        `select concat_ws(':',(select count(*) from private.ride_reservation_releases x where x.leg_id='${overdue.id}' and x.reason='schedule_change'),
           (select count(*) from private.ride_declines x where x.leg_id='${overdue.id}' and x.driver_id='${driver}'));`,
      ),
      '1:1',
    );
    first.expiry.push(late.ok ? 'motorista' : 'rotina');
  }

  // (f) A class is an estimate, not a hold: two passengers may choose and book the only van of the same
  // departure at once. The hold is the assignment, and the van takes exactly one of the two legs.
  const departs = await query("select now()+interval '3 hours';");
  const [routeA, routeB] = [
    await query(`select id from private.ride_route_cases where request_key=${key('route-f-a')};`),
    await query(`select id from private.ride_route_cases where request_key=${key('route-f-b')};`),
  ];
  const choose = (route) => `public.ride_choose_class('${route}','van','${departs}')`;
  const request = (route, quote) =>
    `public.ride_consent((public.ride_quote(${key('quote-' + quote)},null,'${departs}',jsonb_build_array(jsonb_build_object(
       'route_id','${route}','origin','Jabaquara','destination','Saúde','payer','passenger')))->>'id')::uuid,true)->>'ride_id'`;
  bothServed(await race(['client_a', choose(routeA)], ['client_b', choose(routeB)]));
  bothServed(await race(['client_a', request(routeA, 'f-a')], ['client_b', request(routeB, 'f-b')]));
  const [vanA, vanB] = [await leg('f-a'), await leg('f-b')];
  assert.deepEqual([vanA.status, vanB.status, vanA.fare === vanB.fare], ['requested', 'requested', true]);
  const assigned = onlyOne(
    await race(
      ['provider_e', `public.ride_accept_offer('${vanA.id}',${key('accept-f-a')})->>'status'`],
      ['provider_e', `public.ride_accept_offer('${vanB.id}',${key('accept-f-b')})->>'status'`],
    ),
    'offer_unavailable',
  );
  assert.equal(assigned.value, 'accepted');
  const vans = [await leg('f-a'), await leg('f-b')].sort((x, y) => (x.driver ? 0 : 1) - (y.driver ? 0 : 1));
  assert.deepEqual(
    vans.map((x) => [x.status, x.driver, x.slot_fits, x.calendar_fits]),
    [
      ['accepted', providerE, true, true],
      ['requested', null, true, true],
    ],
  );
  assert.equal(
    await query(
      `select string_agg(f.class_code||':'||f.modality,',') from private.ride_route_preferences f where f.route_id in ('${routeA}','${routeB}');`,
    ),
    'van:van,van:van',
  );
  first.f = vans[0].id === vanA.id ? 'client_a' : 'client_b';

  // (g) One open request per kind (PAR-607): the same passenger asks a bike in two areas with two keys at
  // once. They lock different inventory rows, so only the per-passenger lock keeps the second one out.
  const bike = (area, operation) =>
    `public.ride_transit_request(${key(operation)},'bike',md5('206-race-transit-op')::uuid,'${area}')->>'area'`;
  const servedBike = onlyOne(
    await race(['client_b', bike('Saúde', 'bike-g-1')], ['client_b', bike('Jabaquara', 'bike-g-2'), BEHIND]),
    'ride_transit_request_open',
  );
  assert.equal(
    await query(
      `select string_agg(area||':'||status,',') from private.ride_transit_requests where passenger_id='${clientB}' and kind='bike';`,
    ),
    servedBike.value + ':pending',
  );
  first.g = servedBike.value;

  // (h) A van designation and a ride/service commitment share one driver's calendar.
  // Exercise both arrival orders, and two overlapping departures, in independent sessions.
  await query(`
    insert into public.neighborhoods(id,name,slug)
      values(${key('calendar-neighborhood')},'Saúde','t-shuttle-calendar');
    insert into public.households(id,owner_id,name,neighborhood_id)
      values(${key('calendar-house')},tests.uid('client_a'),'Família fictícia da agenda',${key('calendar-neighborhood')});
    select tests.create_user('shuttle_calendar','Motorista de ensaio da agenda');
    update public.profiles set role='provider' where id=tests.uid('shuttle_calendar');
    insert into public.providers(id,display_name,slug,status)
      values(tests.uid('shuttle_calendar'),'Motorista de ensaio da agenda','t-shuttle-calendar','approved');
    insert into public.provider_occupations(provider_id,occupation_slug,is_primary,approved)
      values(tests.uid('shuttle_calendar'),'t-reparo',true,true);
    insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by)
      values(tests.uid('shuttle_calendar'),'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'));
    insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
      values(tests.uid('shuttle_calendar'),'van','ficticio-211b-race',12,now()+interval '60 days');
    insert into private.ride_shuttle_lines(id,environment,origin_area,destination_area,operator_ref,seat_cents,minutes,evidence_ref,valid_until,enabled)
      values(${key('calendar-line')},'simulation','Saúde','Jabaquara','ficticio-211b-race',1500,40,'ficticio-211b-race',now()+interval '60 days',true);
    create function tests.shuttle_calendar_service(p_driver text,p_at timestamptz) returns uuid language sql as $$
      insert into public.bookings(client_id,provider_id,occupation_slug,household_id,period,price_cents,status,origin)
        values(tests.uid('client_a'),tests.uid(p_driver),'t-reparo',${key('calendar-house')},
          tstzrange(p_at,p_at+interval '20 minutes','[)'),10000,'accepted','platform') returning id;
    $$;
    create function tests.shuttle_calendar_care(p_driver text,p_at timestamptz) returns uuid language sql as $$
      insert into public.shifts(household_id,provider_id,period,rate_cents,status)
        values(${key('calendar-house')},tests.uid(p_driver),tstzrange(p_at,p_at+interval '20 minutes','[)'),10000,'assigned') returning id;
    $$;
    create function tests.shuttle_calendar_ride(p_at timestamptz,p_driver text default 'shuttle_calendar') returns uuid language plpgsql as $$
    declare q private.ride_quotes; r uuid; l uuid;
    begin
      insert into private.ride_quotes(environment,actor_id,request_key,passenger_id,request_legs,legs,required_users,tariff_id,expires_at,status,total_cents)
        select 'simulation',tests.uid('client_b'),gen_random_uuid(),tests.uid('client_b'),'[]','[]',array[tests.uid('client_b')],x.id,
          now()+interval '10 minutes','requested',3000 from private.ride_tariffs x where x.environment='simulation' limit 1 returning * into q;
      insert into public.rides(quote_id,environment,passenger_id) values(q.id,'simulation',tests.uid('client_b')) returning id into r;
      insert into public.ride_legs(ride_id,seq,origin,destination,pickup_at,duration_minutes,slot,fare_cents,fee_cents,extras_cents,driver_cents,
        payer_id,driver_id,tariff_id,status,environment)
      values(r,1,'Saúde','Jabaquara',p_at,20,tstzrange(p_at,p_at+interval '20 minutes','[)'),3000,300,0,2700,
        tests.uid('client_b'),tests.uid(p_driver),q.tariff_id,'accepted','simulation') returning id into l;
      return l;
    end $$;
  `);
  first.calendar = [];
  let calendarDay = 10;
  for (const kind of ['service', 'ride', 'van']) {
    for (const vanBehind of [0, BEHIND]) {
      const calendarKey = `calendar-${kind}-${calendarDay}`;
      const at = await query(`select now()+make_interval(days=>${calendarDay++});`);
      await query(`insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total)
        values(${key(calendarKey)},${key('calendar-line')},'${at}',10),
          (${key(calendarKey + '-other')},${key('calendar-line')},'${at}'::timestamptz+interval '5 minutes',10);`);
      const designate = (name) => `public.admin_designate_shuttle_driver(${key(name)},tests.uid('shuttle_calendar'))`;
      const competitor = kind === 'service'
        ? `tests.shuttle_calendar_service('shuttle_calendar','${at}')`
        : kind === 'ride' ? `tests.shuttle_calendar_ride('${at}')` : designate(calendarKey + '-other');
      const results = await race(
        ['admin', designate(calendarKey), vanBehind],
        [kind === 'van' ? 'admin' : null, competitor, vanBehind ? 0 : BEHIND],
      );
      assert.deepEqual(results.map((result) => result.ok).sort(), [false, true], JSON.stringify(results));
      assert.ok(['driver_unavailable', 'slot_unavailable'].includes(results.find((result) => !result.ok).error), JSON.stringify(results));
      const held = await query(`select
        (select count(*) from private.ride_shuttle_departures where driver_id=tests.uid('shuttle_calendar')
          and driver_slot && tstzrange('${at}'::timestamptz,'${at}'::timestamptz+interval '40 minutes','[)'))
        +(select count(*) from public.bookings where provider_id=tests.uid('shuttle_calendar') and status='accepted'
          and period && tstzrange('${at}'::timestamptz,'${at}'::timestamptz+interval '40 minutes','[)'))
        +(select count(*) from public.ride_legs where driver_id=tests.uid('shuttle_calendar') and status='accepted'
          and slot && tstzrange('${at}'::timestamptz,'${at}'::timestamptz+interval '40 minutes','[)'));`);
      assert.equal(held, '1', 'the driver must keep exactly one overlapping commitment');
      first.calendar.push(`${kind}:${results[0].ok ? 'van' : 'competitor'}`);
    }
  }

  // (i) Force the actual inverse-lock boundary of van editing vs driver erasure.
  // Session A owns the driver, session B owns the departure, and only after both
  // ownership markers are visible may they continue. There is no timing guess:
  // an old blocking calendar trigger forms driver -> departure -> driver here.
  // A new interval must fail with driver_unavailable; unchanged state progress
  // must not take the calendar lock at all. Erasure completes in both cases.
  const waitForMarker = (marker, label) => `do $$ begin
    for attempt in 1..500 loop
      if exists(select from pg_locks where locktype='advisory' and classid=520
        and objid=${marker} and objsubid=2 and granted) then return; end if;
      perform pg_sleep(.01);
    end loop;
    raise exception 'van erasure barrier missing: ${label}';
  end $$;`;
  first.erasure = [];
  for (const change of ['reschedule', 'depart']) {
    const driver = 'shuttle_erase_' + change;
    const departureKey = key('erase-departure-' + change);
    const at = await query(`select now()+interval '${change === 'depart' ? '-5 minutes' : '1 day'}';`);
    await query(`select tests.create_user('${driver}');
      update public.profiles set role='provider' where id=tests.uid('${driver}');
      insert into public.providers(id,display_name,slug,status)
        values(tests.uid('${driver}'),'Motorista de ensaio de exclusão','t-shuttle-erase-${change}','approved');
      insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by)
        values(tests.uid('${driver}'),'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'));
      insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
        values(tests.uid('${driver}'),'van','ficticio-211g-race',12,now()+interval '60 days');
      insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total,driver_id)
        values(${departureKey},${key('calendar-line')},'${at}',10,tests.uid('${driver}'));`);
    const driverHeld = randomInt(1, 2 ** 31 - 3);
    const departureHeld = driverHeld + 1;
    const proceed = driverHeld + 2;
    const timeouts = "set local statement_timeout='10s'; set local lock_timeout='5s'; set local deadlock_timeout='100ms';";
    const edit = change === 'reschedule'
      ? `public.admin_save_ride_shuttle_departure(${departureKey},${key('calendar-line')},'${at}'::timestamptz+interval '5 minutes',10)`
      : `public.admin_mark_shuttle_departed(${departureKey})`;
    const [erasure, edition] = await Promise.allSettled([
      query(`begin; ${timeouts}
        select id from public.ride_drivers where id=tests.uid('${driver}') for update;
        select pg_advisory_xact_lock(520,${driverHeld});
        ${waitForMarker(departureHeld, 'departure')}
        select pg_advisory_xact_lock(520,${proceed});
        update public.profiles set deleted_at=clock_timestamp() where id=tests.uid('${driver}');
        commit;`),
      query(`begin; ${timeouts}
        ${waitForMarker(driverHeld, 'driver')}
        select id from private.ride_shuttle_departures where id=${departureKey} for update;
        select pg_advisory_xact_lock(520,${departureHeld});
        ${waitForMarker(proceed, 'proceed')}
        select tests.authenticate_as('admin');
        select ${edit};
        commit;`),
    ]);
    for (const result of [erasure, edition]) {
      if (result.status === 'rejected') assert.doesNotMatch(result.reason.message, /40P01|deadlock detected/,
        'exclusão e edição de agenda não podem formar deadlock');
    }
    assert.equal(erasure.status, 'fulfilled', erasure.reason?.message);
    if (change === 'reschedule') {
      assert.equal(edition.status, 'rejected', 'novo horário não espera pelo motorista preso pela exclusão');
      assert.match(edition.reason.message, /driver_unavailable/);
    } else assert.equal(edition.status, 'fulfilled', edition.reason?.message);
    assert.equal(await query(`select (p.deleted_at is not null)||'|'||(d.driver_id is null)||'|'||
      (d.driver_slot is null)||'|'||d.state||'|'||(d.departs_at='${at}'::timestamptz)
      from public.profiles p cross join private.ride_shuttle_departures d
      where p.id=tests.uid('${driver}') and d.id=${departureKey};`),
    `true|true|true|${change === 'depart' ? 'departed' : 'open'}|true`,
    'a exclusão remove motorista e intervalo; a edição recusada não altera o horário');
    first.erasure.push(change);
    gates++;
  }

  // (j) An adjacent commitment can be impossible even though the published slots do not overlap.
  // Every combination uses a different driver, so neither a previous case nor the care labor limit
  // can cause the refusal. Both temporal directions and both transaction orders are deterministic:
  // overlap() starts the follower only while the leader holds its completed call uncommitted.
  // A follower van can fail early on NOWAIT; repeating it after the commit proves that the actual
  // approach rule also refuses the gap, instead of merely testing a transient lock conflict.
  first.approach = [];
  for (const kind of ['ride', 'service', 'care']) {
    for (const change of ['designate', 'reschedule']) {
      for (const position of ['before', 'after']) {
        for (const leader of ['van', 'competitor']) {
          const label = `approach-${kind}-${change}-${position}-${leader}`;
          const driver = label.replaceAll('-', '_');
          const departureId = key(label);
          const at = await query("select now()+interval '2 days';");
          const initialAt = change === 'reschedule' ? later(at, -180) : at;
          const otherAt = later(at, position === 'before' ? -21 : 41);
          await query(`
            select tests.create_user('${driver}','Motorista fictício de aproximação');
            update public.profiles set role='provider' where id=tests.uid('${driver}');
            insert into public.providers(id,display_name,slug,status)
              values(tests.uid('${driver}'),'Motorista fictício de aproximação','t-${label}','approved');
            insert into public.provider_occupations(provider_id,occupation_slug,is_primary,approved)
              values(tests.uid('${driver}'),'t-reparo',true,true),(tests.uid('${driver}'),'t-cuidado',false,true);
            insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by)
              values(tests.uid('${driver}'),'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'));
            insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
              values(tests.uid('${driver}'),'van','ficticio-van-approach-race',12,now()+interval '60 days');
            insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total,driver_id)
              values(${departureId},${key('calendar-line')},'${initialAt}',10,
                ${change === 'reschedule' ? `tests.uid('${driver}')` : 'null'});
          `);
          assert.equal(await query(`select not (tstzrange('${at}'::timestamptz,'${at}'::timestamptz+interval '40 minutes','[)')
            && tstzrange('${otherAt}'::timestamptz,'${otherAt}'::timestamptz+interval '20 minutes','[)'));`),
          't', `${label}: the test must not rely on an overlapping interval`);
          const previousArea = position === 'after' || kind === 'ride' ? 'Jabaquara' : 'Saúde';
          assert.equal(await query(`select minutes>1 from private.ride_approach_routes
            where environment='simulation' and origin_area='${previousArea}' and destination_area='Saúde'
              and valid_until>='${at}'::timestamptz+interval '1 hour';`),
          't', `${label}: a current calibrated route must exceed the one-minute gap`);

          const vanCall = change === 'designate'
            ? `public.admin_designate_shuttle_driver(${departureId},tests.uid('${driver}'))`
            : `public.admin_save_ride_shuttle_departure(${departureId},${key('calendar-line')},'${at}',10)`;
          const competitorCall = kind === 'ride'
            ? `tests.shuttle_calendar_ride('${otherAt}','${driver}')`
            : `tests.shuttle_calendar_${kind}('${driver}','${otherAt}')`;
          const timeouts = "set local statement_timeout='10s'; set local lock_timeout='5s';";
          const vanSession = ['admin', `${timeouts} select ${vanCall}`];
          const competitorSession = [null, `${timeouts} select ${competitorCall}`];
          const sessions = leader === 'van' ? [vanSession, competitorSession] : [competitorSession, vanSession];
          const results = await overlap(database, sessions[0], sessions[1]);
          const code = leader === 'competitor' || kind === 'ride' ? 'driver_unavailable' : 'slot_unavailable';
          assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'rejected'],
            `${label}: both adjacent commitments must not be accepted`);
          assert.doesNotMatch(results[1].reason.message, /40P01|deadlock detected/, `${label}: calendar locks must not deadlock`);
          assert.match(results[1].reason.message, new RegExp(`ERROR:\\s+${code}\\b`), `${label}: the refusal must be the calendar rule`);
          await assert.rejects(act(database, sessions[1][0], sessions[1][1]), new RegExp(`ERROR:\\s+${code}\\b`),
            `${label}: the insufficient gap must remain refused after the other transaction commits`);

          const final = await json(`select jsonb_build_object('assigned',d.driver_id=tests.uid('${driver}'),
            'departure',d.departs_at,'slot',case when d.driver_id is null then d.driver_slot is null
              else d.driver_slot=tstzrange(d.departs_at,d.departs_at+interval '40 minutes','[)') end,
            'rides',(select count(*) from public.ride_legs where driver_id=tests.uid('${driver}') and status='accepted'),
            'services',(select count(*) from public.bookings where provider_id=tests.uid('${driver}') and status='accepted'),
            'care',(select count(*) from public.shifts where provider_id=tests.uid('${driver}') and status='assigned'))
            from private.ride_shuttle_departures d where d.id=${departureId};`);
          assert.equal(Boolean(final.assigned), leader === 'van' || change === 'reschedule', `${label}: designation is preserved correctly`);
          assert.ok(same(final.departure, leader === 'van' ? at : initialAt), `${label}: refused rescheduling must preserve the original departure`);
          assert.equal(final.slot, true, `${label}: the derived calendar slot remains consistent`);
          assert.deepEqual([final.rides, final.services, final.care],
            ['ride', 'service', 'care'].map((candidate) => leader === 'competitor' && candidate === kind ? 1 : 0),
            `${label}: failed attempts must leave no extra commitment`);
          first.approach.push(`${kind}:${change}:${position}:${leader}`);
          gates++;
        }
      }
    }
  }

  // (k) A household owner moves the neighborhood while a registered driver's work is born.
  // The old area fits a ten-minute gap before an assigned van (5 minutes); the new one
  // needs 18 minutes. This distinguishes a current-source retry from a stale snapshot,
  // with one isolated driver/household per order and without overlapping published slots.
  await query(`insert into public.neighborhoods(id,name,slug)
    values(${key('calendar-new-neighborhood')},'Jabaquara','t-shuttle-calendar-new');`);
  first.geography = [];
  for (const kind of ['booking', 'shift']) {
    for (const leader of ['work', 'house']) {
      const label = `geography-${kind}-${leader}`;
      const driver = label.replaceAll('-', '_');
      const houseId = key(label + '-house');
      const workId = key(label + '-work');
      const departureId = key(label + '-van');
      const at = await query("select date_trunc('milliseconds',now())+interval '3 days';");
      const workAt = later(at, -30);
      const fitAt = later(at, -38);
      await query(`select tests.create_user('${driver}','Motorista fictício de geografia');
        update public.profiles set role='provider' where id=tests.uid('${driver}');
        insert into public.providers(id,display_name,slug,status)
          values(tests.uid('${driver}'),'Motorista fictício de geografia','t-${label}','approved');
        insert into public.provider_occupations(provider_id,occupation_slug,is_primary,approved)
          values(tests.uid('${driver}'),'t-reparo',true,true),(tests.uid('${driver}'),'t-cuidado',false,true);
        insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by)
          values(tests.uid('${driver}'),'simulation','van','approved',private.sp_date(now())+60,tests.uid('admin'));
        insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,valid_until)
          values(tests.uid('${driver}'),'van','ficticio-van-geography-race',12,now()+interval '60 days');
        insert into public.households(id,owner_id,name,neighborhood_id)
          values(${houseId},tests.uid('client_a'),'Casa fictícia de geografia',${key('calendar-neighborhood')});
        insert into private.ride_shuttle_departures(id,line_id,departs_at,seats_total,driver_id)
          values(${departureId},${key('calendar-line')},'${at}',10,tests.uid('${driver}'));`);
      assert.equal(await query(`select string_agg(origin_area||':'||minutes,',' order by origin_area)
        from private.ride_approach_routes where environment='simulation' and destination_area='Saúde'
          and origin_area in ('Saúde','Jabaquara') and valid_until>='${at}';`),
      'Jabaquara:18,Saúde:5', `${label}: the calibrated areas must require different transfer times`);

      const workCall = (startsAt) => kind === 'booking'
        ? `insert into public.bookings(id,client_id,provider_id,occupation_slug,household_id,period,price_cents,status,origin)
          values(${workId},tests.uid('client_a'),tests.uid('${driver}'),'t-reparo',${houseId},
            tstzrange('${startsAt}'::timestamptz,'${startsAt}'::timestamptz+interval '20 minutes','[)'),10000,'accepted','platform') returning id`
        : `insert into public.shifts(id,household_id,provider_id,period,rate_cents,status)
          values(${workId},${houseId},tests.uid('${driver}'),
            tstzrange('${startsAt}'::timestamptz,'${startsAt}'::timestamptz+interval '20 minutes','[)'),10000,'assigned') returning id`;
      const timeouts = "set local statement_timeout='10s'; set local lock_timeout='5s';";
      const workSession = [null, `${timeouts} ${workCall(workAt)}`];
      const houseSession = ['client_a', `${timeouts} update public.households set neighborhood_id=${key('calendar-new-neighborhood')}
        where id=${houseId} returning neighborhood_id`];
      const sessions = leader === 'work' ? [workSession, houseSession] : [houseSession, workSession];
      const results = await overlap(database, sessions[0], sessions[1]);
      const refused = leader === 'work' ? 'ride_work_area_frozen' : 'slot_unavailable';
      assert.deepEqual(results.map((result) => result.status), ['fulfilled', 'rejected'],
        `${label}: a commitment and a concurrent location change cannot both succeed`);
      assert.doesNotMatch(results[1].reason.message, /40P01|deadlock detected/, `${label}: source and calendar locks must not deadlock`);
      assert.match(results[1].reason.message, new RegExp(`ERROR:\\s+${refused}\\b`));
      const table = kind === 'booking' ? 'bookings' : 'shifts';
      const ref = kind === 'booking' ? 'booking_id' : 'shift_id';
      assert.equal(await query(`select (select count(*) from public.${table} where provider_id=tests.uid('${driver}'))||'|'||
        (select count(*) from private.ride_work_calendar_locations where ${ref}=${workId});`),
      leader === 'work' ? '1|1' : '0|0', `${label}: a refused creation leaves neither work nor location snapshot`);

      // Repeating after commit rules out a merely transient NOWAIT refusal. With the new
      // area the same ten-minute gap remains impossible; an exact eighteen-minute gap
      // succeeds and proves the snapshot was taken from the owner's committed location.
      await assert.rejects(act(database, sessions[1][0], sessions[1][1]), new RegExp(`ERROR:\\s+${refused}\\b`),
        `${label}: retry must obey the committed location and active work`);
      if (leader === 'house') await act(database, null, `${timeouts} ${workCall(fitAt)}`);
      const final = await json(`select jsonb_build_object('house',n.name,'area',f.area,'starts',lower(w.period),
        'gap_minutes',extract(epoch from d.departs_at-upper(w.period))/60,
        'works',(select count(*) from public.${table} where provider_id=tests.uid('${driver}')),
        'van_unchanged',d.driver_id=tests.uid('${driver}') and d.departs_at='${at}'::timestamptz
          and d.driver_slot=tstzrange('${at}'::timestamptz,'${at}'::timestamptz+interval '40 minutes','[)'))
        from public.households h join public.neighborhoods n on n.id=h.neighborhood_id
        join public.${table} w on w.household_id=h.id join private.ride_work_calendar_locations f on f.${ref}=w.id
        cross join private.ride_shuttle_departures d where h.id=${houseId} and w.id=${workId} and d.id=${departureId};`);
      const area = leader === 'house' ? 'Jabaquara' : 'Saúde';
      assert.deepEqual([final.house, final.area, final.works, final.van_unchanged], [area, area, 1, true],
        `${label}: final geography and exactly one commitment agree without changing the van`);
      assert.equal(final.gap_minutes, leader === 'house' ? 18 : 10, `${label}: the accepted gap matches the calibrated boundary`);
      assert.ok(same(final.starts, leader === 'house' ? fitAt : workAt));
      first.geography.push(`${kind}:${leader}`);
      gates++;
    }
  }

  console.log(
    `${gates} corridas concorrentes de modalidades verificadas: últimos assentos, cancelamento da partida, remarcação, ` +
      `extensão de bloco, mudança de horário da reserva, última van da classe, um pedido aberto de bicicleta, agenda de van, exclusão do motorista, aproximação entre compromissos e edição do bairro da casa. Quem chegou primeiro: ${JSON.stringify(first)}`,
  );
});
