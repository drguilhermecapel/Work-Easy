-- Plan DM-03: the dispatch by position. The nearest driver first, one offer at a time and one per driver, the next one
-- when it expires, and a search that ends on the server. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
delete from private.ride_route_areas where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-243'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-243');
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-243');

-- Five drivers, from the nearest to the farthest of the pickup (-23.61, -46.63)
create temp table drivers (n int primary key, id uuid not null, lat float8 not null, handle text not null);
insert into drivers select v.n, tests.uid(v.h), v.lat, v.h from (values (1, 'provider_a', -23.6110), (2, 'provider_b', -23.6120),
  (3, 'provider_c', -23.6140), (4, 'provider_d', -23.6170), (5, 'provider_e', -23.6200)) v (n, h, lat);
create temp table t243 as select tests.uid('client_a') as a, tests.uid('client_b') as b;
create temp table step243 (n text primary key, route uuid, quote uuid, leg uuid);
grant select on drivers, t243 to anon, authenticated, service_role;
grant all on step243 to authenticated, service_role;
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select id, 'simulation', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true from drivers;
select tests.authenticate_as('admin');
select public.ride_validate_capacity(id, 4, false, false, now() + interval '1 day', 'ensaio/243') from drivers;
select public.ride_validate_vehicle_features(id, 1, 'standard', 'combustion', true, 'vistoria/243') from drivers;
select tests.clear_authentication();

create function pg_temp.near(p_drivers int[]) returns void language plpgsql as $$
begin
  delete from private.ride_driver_positions;
  perform tests.authenticate_as('admin');
  perform public.admin_seed_ride_position(id, lat, -46.63) from drivers where n = any(p_drivers);
  perform tests.clear_authentication();
end $$;
create function pg_temp.spot(p_lat numeric, p_lng numeric, p_label text) returns jsonb language sql immutable as
  $$select jsonb_build_object('lat', p_lat, 'lng', p_lng, 'label', p_label)$$;
-- A measured route of one person, up to the choice of the option
create function pg_temp.route(p_n text, p_who text) returns uuid language plpgsql as $$
declare v_route uuid; v_uid uuid := tests.uid(p_who);
begin
  perform tests.authenticate_as(p_who);
  v_route := (public.ride_request_begin(md5('243' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, v_uid, (public.ride_measure_input(v_route, v_uid) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.clear_authentication();
  return v_route;
end $$;
create function pg_temp.price(p_n text, p_route uuid, p_at timestamptz default null) returns uuid language sql as
  $$select (public.ride_quote(md5('243' || p_n)::uuid, null, p_at, jsonb_build_array(jsonb_build_object('route_id', p_route,
      'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'id')::uuid$$;
create function pg_temp.ask(p_n text, p_who text default 'client_a') returns uuid language plpgsql as $$
declare v_route uuid := pg_temp.route(p_n, p_who); v_quote uuid; v_ride uuid; v_leg uuid;
begin
  perform tests.authenticate_as(p_who);
  perform public.ride_choose_class(v_route, 'comum', null);
  v_quote := pg_temp.price(p_n, v_route);
  v_ride := (public.ride_request_confirm(v_quote, 9999999) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  select id into strict v_leg from public.ride_legs where ride_id = v_ride;
  insert into step243 values (p_n, v_route, v_quote, v_leg);
  return v_leg;
end $$;
create function pg_temp.leg(p_n text) returns uuid language sql as $$select leg from step243 where n = p_n$$;
-- Who holds an open offer of the leg, and who had one that ended
create function pg_temp.open(p_n text) returns int[] language sql as $$
  select coalesce(array_agg(d.n order by d.n), '{}') from private.ride_driver_offers o join drivers d on d.id = o.driver_id
    where o.leg_id = pg_temp.leg(p_n) and o.state = 'offered'$$;
create function pg_temp.round(p_n text) returns text language sql as $$select status from private.ride_dispatch_rounds where leg_id = pg_temp.leg(p_n)$$;
create function pg_temp.status(p_n text) returns text language sql as $$select status from public.ride_legs where id = pg_temp.leg(p_n)$$;
-- The clock: the open offer of the leg ends now, and the job of 5 seconds runs
create function pg_temp.tick(p_n text) returns int language plpgsql as $$
begin
  update private.ride_driver_offers set expires_at = statement_timestamp() - interval '1 second' where leg_id = pg_temp.leg(p_n) and state = 'offered';
  update private.ride_dispatch_rounds set next_scan = statement_timestamp() - interval '1 second' where leg_id = pg_temp.leg(p_n);
  return private.recover_proximity_dispatch();
end $$;
create function pg_temp.end_ride(p_n text) returns void language sql as
  $$update public.ride_legs set status = 'cancelled' where id = pg_temp.leg(p_n) and status = 'requested'$$;

-- ── Closed to the app ──
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array[
    'private.ride_nearby_plan(uuid, private.ride_market_dispatch, jsonb, text, text, integer, integer, uuid, uuid)', 'private.recover_proximity_dispatch()',
    'private.dispatch_ride_leg_nearby(public.ride_legs, private.ride_dispatch_rounds, private.ride_market_dispatch)',
    'private.ride_activation_apply_proximity(jsonb)', 'private.ride_approach_plan(uuid, public.ride_legs)', 'private.expiring_items(timestamptz)']) f
  where has_function_privilege(r, f, 'execute')), 'no role of the app calls the functions of the dispatch');

-- ── A market without configuration: by areas, as before ──
select pg_temp.near('{1,2,3,4,5}');
select is((private.ride_dispatch_config('simulation', 'Saúde')).mode, 'areas', 'the start');
savepoint areas;
insert into private.ride_driver_shifts (driver_id, area, period) select id, 'Saúde', tstzrange(now(), now() + interval '6 hours', '[)') from drivers;
select pg_temp.ask('areas');
select is((select count(*)::int from private.ride_driver_offers where leg_id = pg_temp.leg('areas') and state = 'offered'), 3, 'by areas the wave of three stays');
select ok((select bool_and(expires_at - offered_at = interval '90 seconds') from private.ride_driver_offers where leg_id = pg_temp.leg('areas')), 'with its 90 seconds');
select is(private.recover_proximity_dispatch(), 0, 'and the fast job has nothing to do');
rollback to areas;

-- ── By position, with no declared way between areas ──
delete from private.ride_approach_routes where environment = 'simulation';
select tests.authenticate_as('admin');
select public.admin_set_market_dispatch('sao-paulo', 'proximity');
select tests.clear_authentication();

-- Price, class and quote look at the positions
savepoint supply;
select pg_temp.near('{}');
select pg_temp.route('ninguem', 'client_a') as route \gset
select tests.authenticate_as('client_a');
select throws_ok(format('select public.ride_choose_class(%L, %L, null)', :'route', 'comum'), 'P0001', 'offer_unavailable', 'nobody near: the option is refused');
select is(jsonb_path_query_array(public.ride_class_options(:'route'::uuid), '$[*].available'), '[false]', 'and shows as unavailable');
select tests.clear_authentication();
select is(public.ride_estimate_options((select a from t243), 'Saúde', 'Jabaquara', 2000, 12, -23.61, -46.63) -> 'options' -> 0 ->> 'available', 'false', 'also in the price before asking');
select pg_temp.near('{4}');
select is(public.ride_estimate_options((select a from t243), 'Saúde', 'Jabaquara', 2000, 12, -23.61, -46.63) -> 'options' -> 0 ->> 'approach_minutes', '4',
  'with one driver at 780 m, the arrival comes from the position: 1.40 times, at 18 km/h');
select is(public.ride_estimate_options((select a from t243), 'Saúde', 'Jabaquara', 2000, 12) -> 'options' -> 0 ->> 'available', 'false', 'without the pickup there is no "near"');
select tests.authenticate_as('client_a');
select lives_ok(format('select public.ride_choose_class(%L, %L, null)', :'route', 'comum'), 'one driver near: the option is accepted');
select lives_ok(format('select pg_temp.price(%L, %L)', 'ninguem', :'route'), 'and so is the quote');
select tests.clear_authentication();
rollback to supply;

-- ── The nearest first, one at a time, 20 seconds each ──
savepoint sequence;
select pg_temp.near('{1,2,3,4,5}');
select pg_temp.ask('um');
select is(pg_temp.open('um'), '{1}', 'the nearest gets the offer, alone');
select ok((select expires_at - offered_at = interval '20 seconds' and approach_minutes = 1 and approach_meters between 150 and 160
  from private.ride_driver_offers where leg_id = pg_temp.leg('um')), 'for 20 seconds, with the way by position');
select is(private.recover_proximity_dispatch(), 0, 'nothing is due before the offer ends');
select is(pg_temp.tick('um'), 1, 'the job sees the end of the offer');
select is(pg_temp.open('um'), '{2}', 'and the second nearest is next');
select tests.authenticate_as('provider_b');
select public.ride_decline_offer(pg_temp.leg('um'), md5('243-no')::uuid);
select tests.clear_authentication();
select is(pg_temp.open('um'), '{3}', 'a refusal calls the third at once');
-- The one of now loses the signal, and another one gets busy
update private.ride_driver_positions set seen_at = now() - interval '46 seconds' where driver_id = (select id from drivers where n = 4);
select pg_temp.tick('um');
select is(pg_temp.open('um'), '{5}', 'who has not been heard from for more than 45 seconds is skipped');
select pg_temp.tick('um');
select is(pg_temp.open('um'), '{}', 'nobody gets a second offer of the same search');
select is(pg_temp.round('um'), 'waiting', 'with room for more, the search goes on');
select ok((select next_scan <= statement_timestamp() + interval '5 seconds' from private.ride_dispatch_rounds where leg_id = pg_temp.leg('um')), 'and looks again in 5 seconds');
update private.ride_driver_positions set seen_at = now() where driver_id = (select id from drivers where n = 4);
select pg_temp.tick('um');
select is(pg_temp.open('um'), '{4}', 'who came back is called');
select tests.authenticate_as('provider_d');
select public.ride_accept_offer(pg_temp.leg('um'), md5('243-yes')::uuid);
select tests.clear_authentication();
select is(pg_temp.status('um') || ' ' || pg_temp.round('um'), 'accepted assigned', 'the acceptance works as before');
select ok((select lower(driver_slot) = now() and upper(driver_slot) = now() + interval '16 minutes' from public.ride_legs where id = pg_temp.leg('um')), 'and takes the driver from now to the end of the ride');
select is((select count(*)::int from private.ride_nearby_drivers('simulation', 'sao-paulo', -23.61, -46.63, 4000, 10, 45, (select id from drivers where n = 4))), 0, 'so the same driver is not near for anybody else');
rollback to sequence;

-- ── Who is near and cannot go ──
savepoint busy;
select pg_temp.near('{1,2,3}');
insert into private.ride_driver_shifts (driver_id, area, period) select id, 'Saúde', tstzrange(now() - interval '1 hour', now() + interval '10 minutes', '[)') from drivers where n = 1;
insert into public.households (id, owner_id, name) values (md5('243-casa')::uuid, tests.uid('client_b'), 'Casa de ensaio');
insert into public.bookings (provider_id, client_id, occupation_slug, household_id, period, price_cents, status, origin)
  select (select id from drivers where n = 2), h.owner_id, 't-reparo', h.id, tstzrange(now() + interval '5 minutes', now() + interval '2 hours', '[)'), 10000, 'accepted', 'platform'
    from public.households h where h.id = md5('243-casa')::uuid;
select pg_temp.ask('ocupados');
select is(pg_temp.open('ocupados'), '{3}', 'a shift that ends before the ride and a service in the window are not called');
rollback to busy;

-- ── One open offer per driver, one open search per passenger ──
savepoint single;
select pg_temp.near('{1,2}');
select pg_temp.ask('um');
select pg_temp.ask('dois', 'client_b');
select is(pg_temp.open('um') || pg_temp.open('dois'), '{1,2}', 'the second search takes the next driver, not the one already called');
select pg_temp.tick('dois');
select is(pg_temp.open('dois'), '{}', 'with only a taken driver left, nobody is called');
select throws_ok($$select pg_temp.ask('tres')$$, 'P0001', 'ride_already_requested', 'a second search of the same person is refused');
select tests.clear_authentication();
rollback to single;

-- ── Six drivers, and up to two more in place of refusals ──
savepoint cap;
update private.ride_market_dispatch set max_candidates = 2 where environment = 'simulation';
select pg_temp.near('{1,2,3,4,5}');
select pg_temp.ask('um');
select pg_temp.tick('um');
select is(pg_temp.open('um'), '{2}', 'the second and last');
savepoint silent;
select pg_temp.tick('um');
select is(pg_temp.open('um')::text || pg_temp.round('um'), '{}no_driver', 'two silent drivers: nobody else is called, and the passenger sees it');
select is(pg_temp.status('um'), 'requested', 'the request is still open until its time');
rollback to silent;
select tests.authenticate_as('provider_b');
select public.ride_decline_offer(pg_temp.leg('um'), md5('243-no2')::uuid);
select tests.clear_authentication();
select is(pg_temp.open('um'), '{3}', 'a refusal gives room for one more');
rollback to cap;

-- ── The end of the search ──
savepoint ending;
select pg_temp.near('{1,2}');
select pg_temp.ask('um');
update private.ride_dispatch_rounds set started_at = statement_timestamp() - interval '105 seconds' where leg_id = pg_temp.leg('um');
select pg_temp.tick('um');
select ok((select expires_at <= started_at + interval '120 seconds' from private.ride_driver_offers o join private.ride_dispatch_rounds r using (leg_id)
  where o.leg_id = pg_temp.leg('um') and o.state = 'offered'), 'the last offer does not go past the end of the search');
update private.ride_dispatch_rounds set started_at = statement_timestamp() - interval '117 seconds' where leg_id = pg_temp.leg('um');
select pg_temp.tick('um');
select is(pg_temp.open('um'), '{}', 'with less than 5 seconds left, no new offer');
update private.ride_dispatch_rounds set started_at = statement_timestamp() - interval '120 seconds' where leg_id = pg_temp.leg('um');
select pg_temp.tick('um');
select is(pg_temp.status('um') || ' ' || pg_temp.round('um'), 'cancelled no_driver', 'at 120 seconds the server ends the search');
select is(pg_temp.tick('um'), 0, 'once');
select tests.authenticate_as('client_a');
select is((select l ->> 'status' || ' ' || (l ->> 'dispatch_state') from jsonb_array_elements(public.ride_dashboard() -> 'rides') r, jsonb_array_elements(r -> 'legs') l
  where l ->> 'id' = pg_temp.leg('um')::text), 'cancelled no_driver', 'and the passenger reads that nobody came');
select tests.clear_authentication();
select lives_ok($$select pg_temp.ask('dois')$$, 'and can ask again');
select tests.authenticate_as('provider_a');
select throws_ok($$select public.ride_accept_offer(pg_temp.leg('um'), md5('243-late')::uuid)$$, 'P0001', 'offer_unavailable', 'a late acceptance is refused');
select tests.clear_authentication();
rollback to ending;

-- ── A position that got old between the offer and the acceptance ──
savepoint stale;
select pg_temp.near('{1}');
select pg_temp.ask('um');
update private.ride_driver_positions set seen_at = now() - interval '46 seconds';
select tests.authenticate_as('provider_a');
select throws_ok($$select public.ride_accept_offer(pg_temp.leg('um'), md5('243-old')::uuid)$$, 'P0001', 'offer_unavailable', 'the acceptance checks the position again');
select tests.clear_authentication();
rollback to stale;

-- ── A scheduled ride in the same market keeps the areas ──
savepoint later;
select pg_temp.near('{1}');
select is((private.ride_leg_dispatch(l)).mode, 'proximity', 'a ride for now goes by position') from (select l from public.ride_legs l where id = pg_temp.ask('um')) x (l);
update public.rides set scheduled_at = now() + interval '10 minutes' where id = (select ride_id from public.ride_legs where id = pg_temp.leg('um'));
select is((private.ride_leg_dispatch(l)).mode, 'areas', 'the same ride with a time set goes by areas') from public.ride_legs l where id = pg_temp.leg('um');
select is(private.ride_approach_minutes((select id from drivers where n = 1), l), null, 'where, without a declared way, nobody is offered it') from public.ride_legs l where id = pg_temp.leg('um');
rollback to later;

-- ── The live network: evidence, validity and two administrators ──
select tests.create_user('admin_b', 'Admin B');
insert into public.admins (user_id) values (tests.uid('admin_b'));
create function pg_temp.live() returns jsonb language sql as $$select private.ride_proximity_state('sao-paulo')$$;
create function pg_temp.propose(p_key text) returns uuid language sql as $$
  select (public.admin_ride_activation_propose(md5(p_key)::uuid, 'proximity', '{"market": "sao-paulo"}', '{}', 'PAR-2026-03', now() + interval '60 days') ->> 'id')::uuid$$;
select is(pg_temp.live() ->> 'enabled', 'false', 'off by default');
select tests.authenticate_as('admin');
select throws_ok($$select pg_temp.propose('sem-posicao')$$, 'P0001', 'ride_feature_disabled', 'without the position of the drivers it cannot be proposed');
select tests.clear_authentication();
update private.ride_signal_settings set location_enabled = true;
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(md5('x')::uuid, 'proximity', '{"market": "outra"}', '{}', 'PAR-2026-03', now() + interval '60 days')$$, 'P0001', 'invalid_input', 'nor for an unknown market');
select pg_temp.propose('certa') as proposal \gset
select throws_ok(format('select public.admin_ride_activation_decide(%L, %L, true, null)', md5('eu')::uuid, :'proposal'), 'P0001', null, 'who proposes does not approve');
select tests.authenticate_as('admin_b');
select lives_ok(format('select public.admin_ride_activation_decide(%L, %L, true, null)', md5('outra')::uuid, :'proposal'), 'another administrator does');
select tests.clear_authentication();
select ok(pg_temp.live() @> '{"enabled": true, "evidence_ref": "PAR-2026-03", "offer_seconds": 20, "max_candidates": 6, "radius_m": 4000}', 'on, with the numbers of the plan');
select is(private.ride_domain_active('proximity') || ' ' || private.ride_domain_active('signal'), '1 1', 'and counted in "what is on"');
update private.ride_market_dispatch set valid_until = now() where environment = 'live';
select is(pg_temp.live() ->> 'enabled', 'false', 'when the validity ends it is off at once');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Área de ensaio 243') on conflict do nothing;
select is((private.ride_dispatch_config('live', 'Área de ensaio 243')).mode, 'areas', 'and the dispatch is by areas');
update private.ride_market_dispatch set valid_until = now() + interval '7 days' where environment = 'live';
select is((private.ride_dispatch_config('live', 'Área de ensaio 243')).mode, 'proximity', 'while it is valid, by position');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_ride_activation_disable(md5('parar')::uuid, 'proximity', '{"market": "sao-paulo"}', 'Teste de parada')$$, 'one administrator turns it off');
select tests.clear_authentication();
select is(pg_temp.live() ->> 'enabled', 'false', 'at once');
update private.ride_market_dispatch set valid_until = now() + interval '7 days' where environment = 'simulation';
select is((select days_left from private.expiring_items() where item = 'ride_proximity'), 7, 'the end of the validity is announced');
select * from finish();
rollback;
