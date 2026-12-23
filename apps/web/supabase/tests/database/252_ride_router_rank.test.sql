-- Plan DM-07: who arrives first by road is called first, for a minute, and every question to a map provider is counted.
-- Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
delete from private.ride_route_areas where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-252'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-252');
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-252');

-- Five drivers, from the nearest to the farthest of the pickup (-23.61, -46.63)
create temp table drivers (n int primary key, id uuid not null, lat float8 not null, handle text not null);
insert into drivers select v.n, tests.uid(v.h), v.lat, v.h from (values (1, 'provider_a', -23.6110), (2, 'provider_b', -23.6120),
  (3, 'provider_c', -23.6140), (4, 'provider_d', -23.6170), (5, 'provider_e', -23.6200)) v (n, h, lat);
create temp table t252 as select tests.uid('client_a') as a, tests.uid('client_b') as b;
create temp table step252 (n text primary key, route uuid, quote uuid, leg uuid);
grant select on drivers, t252 to anon, authenticated, service_role;
grant all on step252 to authenticated, service_role;
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select id, 'simulation', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true from drivers;
select tests.authenticate_as('admin');
select public.ride_validate_capacity(id, 4, false, false, now() + interval '1 day', 'ensaio/252') from drivers;
select public.ride_validate_vehicle_features(id, 1, 'standard', 'combustion', true, 'vistoria/252') from drivers;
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
  v_route := (public.ride_request_begin(md5('252' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, v_uid, (public.ride_measure_input(v_route, v_uid) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.clear_authentication();
  return v_route;
end $$;
create function pg_temp.price(p_n text, p_route uuid, p_at timestamptz default null) returns uuid language sql as
  $$select (public.ride_quote(md5('252' || p_n)::uuid, null, p_at, jsonb_build_array(jsonb_build_object('route_id', p_route,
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
  insert into step252 values (p_n, v_route, v_quote, v_leg);
  return v_leg;
end $$;
create function pg_temp.leg(p_n text) returns uuid language sql as $$select leg from step252 where n = p_n$$;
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
select ok(not exists (select from unnest(array['anon', 'authenticated']) r, unnest(array['public.ride_provider_used(text, text, boolean)',
    'public.ride_rank_input(uuid)', 'public.ride_rank_commit(uuid, uuid, jsonb)', 'private.ride_approach_way(private.ride_market_dispatch, uuid, uuid, integer)']) f
  where has_function_privilege(r, f, 'execute')), 'nobody of the app asks for the order nor writes it');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['private.ride_candidate_rank', 'private.ride_provider_usage']) t
  where has_table_privilege(r, t, 'select')), 'nor reads the tables');

-- ── Another kind of dispatch: nothing to order, and a person may measure ──
select pg_temp.near('{1,2,3,4,5}');
savepoint areas;
select pg_temp.route('areas', 'client_a') as route \gset
select is(public.ride_rank_input(:'route'), null, 'by areas there is nothing to order');
update private.ride_route_cases set status = 'awaiting_review', source_ref = null, meters = null, minutes = null where id = :'route';
select is(public.ride_measure_input(:'route', tests.uid('client_a')) ->> 'proximity', 'false', 'and the measurement is not by position');
rollback to areas;

select tests.authenticate_as('admin');
select public.admin_set_market_dispatch('sao-paulo', 'proximity');
select tests.clear_authentication();
update private.ride_driver_positions set lat = lat + 0.0001234, lng = lng - 0.0001234;

-- The question of a route, answered with the seconds of each driver by number; a missing one has no way by road
create function pg_temp.rank(p_route uuid, p_seconds jsonb) returns int language plpgsql as $$
declare v_in jsonb := public.ride_rank_input(p_route);
begin
  return public.ride_rank_commit(p_route, (v_in ->> 'request')::uuid, (select jsonb_agg(case when p_seconds ? d.n::text
      then jsonb_build_object('seconds', p_seconds -> d.n::text, 'meters', 900 + d.n) end order by k.slot)
    from private.ride_candidate_rank k join drivers d on d.id = k.driver_id where k.route_case_id = p_route));
end $$;
create function pg_temp.go(p_n text, p_route uuid) returns uuid language plpgsql as $$
declare v_quote uuid; v_ride uuid; v_leg uuid;
begin
  perform tests.authenticate_as('client_a');
  perform public.ride_choose_class(p_route, 'comum', null);
  v_quote := pg_temp.price(p_n, p_route);
  v_ride := (public.ride_request_confirm(v_quote, 9999999) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  select id into strict v_leg from public.ride_legs where ride_id = v_ride;
  insert into step252 values (p_n, p_route, v_quote, v_leg);
  return v_leg;
end $$;

-- ── What leaves the database ──
savepoint question;
select pg_temp.route('pergunta', 'client_a') as route \gset
select public.ride_rank_input(:'route') as question \gset
select is(jsonb_array_length(:'question'::jsonb -> 'drivers'), 5, 'the drivers near are in the question');
select is(:'question'::jsonb -> 'pickup', '[-46.63, -23.61]', 'with the pickup');
select ok((select bool_and(round((d ->> 0)::numeric, 3) = (d ->> 0)::numeric and round((d ->> 1)::numeric, 3) = (d ->> 1)::numeric)
  from jsonb_array_elements(:'question'::jsonb -> 'drivers') d), 'the place of each driver is rounded to about 100 meters');
select is((select array_agg(k order by k) from jsonb_object_keys(:'question'::jsonb) k), '{drivers,pickup,request}', 'and nothing else goes');
select ok(not exists (select from drivers where position(id::text in :'question') > 0) and position(:'route' in :'question') = 0, 'no code of a driver nor of the ride');
select is(public.ride_rank_input(:'route'), null, 'a repeated request does not ask again');
select is(public.ride_rank_commit(:'route', gen_random_uuid(), '[{"seconds": 1, "meters": 1}]'), 0, 'an answer to another question changes nothing');
select throws_ok(format('select public.ride_rank_commit(%L, gen_random_uuid(), %L)', :'route', '{}'), 'P0001', 'invalid_input', 'an answer out of shape is refused');
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select tests.uid('client_a'), 'simulation', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true;
insert into private.ride_driver_positions select (jsonb_populate_record(p, jsonb_build_object('driver_id', tests.uid('client_a')))).*
  from private.ride_driver_positions p where p.driver_id = (select id from drivers where n = 1);
update private.ride_candidate_rank set ranked_at = now() - interval '30 seconds';
select is(jsonb_array_length(public.ride_rank_input(:'route') -> 'drivers'), 5, 'the passenger who also drives is not a candidate of the own ride');
rollback to question;

-- ── The fastest first ──
savepoint fastest;
select pg_temp.route('rapido', 'client_a') as route \gset
select is(pg_temp.rank(:'route', '{"2": 300, "3": 90, "4": 200, "5": 600}'), 5, 'the answer of the router is kept');
select pg_temp.go('rapido', :'route');
select is(pg_temp.open('rapido'), '{3}', 'the first offer goes to the shortest time by road, not to the nearest');
select is((select row(approach_minutes, approach_meters, by_road)::text from private.ride_driver_offers where leg_id = pg_temp.leg('rapido')), '(2,903,t)',
  'with the time and the way of the router');
select pg_temp.tick('rapido');
select is(pg_temp.open('rapido'), '{4}', 'then the second fastest');
select pg_temp.tick('rapido');
select is(pg_temp.open('rapido'), '{2}', 'the third');
select pg_temp.tick('rapido');
select is(pg_temp.open('rapido'), '{5}', 'the fourth');
select pg_temp.tick('rapido');
select is(pg_temp.open('rapido'), '{1}', 'and the nearest in a straight line, with no way by road, is the last');
select is((select by_road from private.ride_driver_offers where leg_id = pg_temp.leg('rapido') and state = 'offered'), false, 'counted as without a time by road');
rollback to fastest;

-- ── When the order no longer holds ──
savepoint old;
select pg_temp.route('velho', 'client_a') as route \gset
select pg_temp.rank(:'route', '{"1": 500, "2": 300, "3": 90, "4": 200, "5": 600}');
update private.ride_candidate_rank set ranked_at = now() - interval '61 seconds';
select pg_temp.go('velho', :'route');
select is(pg_temp.open('velho'), '{1}', 'after 60 seconds the straight line decides again');
rollback to old;
savepoint moved;
select pg_temp.route('andou', 'client_a') as route \gset
select pg_temp.rank(:'route', '{"1": 500, "2": 300, "3": 90, "4": 200, "5": 600}');
update private.ride_driver_positions set lat = lat - 0.004 where driver_id = (select id from drivers where n = 3);
select pg_temp.go('andou', :'route');
select is(pg_temp.open('andou'), '{4}', 'who moved more than 300 meters is compared by the straight line of now');
rollback to moved;
savepoint silent;
select pg_temp.route('mudo', 'client_a') as route \gset
select public.ride_rank_input(:'route') is not null;
select pg_temp.go('mudo', :'route');
select is(pg_temp.open('mudo'), '{1}', 'a question without an answer changes nothing');
select ok(not (select by_road from private.ride_driver_offers where leg_id = pg_temp.leg('mudo')), 'and the offer says so');
delete from private.ride_driver_positions where driver_id = (select id from drivers where n = 1);
select is((select count(*)::int from private.ride_candidate_rank), 4, 'who goes offline leaves the order too');
rollback to silent;

-- ── Nobody measures by hand where the dispatch is by position ──
select pg_temp.route('mao', 'client_a') as route \gset
update private.ride_route_cases set status = 'awaiting_review', source_ref = null, meters = null, minutes = null where id = :'route';
select is(public.ride_measure_input(:'route', tests.uid('client_a')) ->> 'proximity', 'true', 'the server is told so');

-- ── The count of each provider ──
select tests.authenticate_service();
select public.ride_provider_used('openrouteservice', 'matrix', true) from generate_series(1, 3);
select public.ride_provider_used('openrouteservice', 'matrix', false);
select tests.clear_authentication();
select is((select row(calls, failures)::text from private.ride_provider_usage where provider = 'openrouteservice' and kind = 'matrix'), '(4,1)', 'questions and failures add up by day');
select throws_ok($$select public.ride_provider_used('https://example.test/?q=rua', 'route', true)$$, '23514', null, 'only the name of a provider fits');
select is((select occurrences from private.ops_daily_counts() where id = 'L04'), 0::bigint, 'far from the limit there is no signal');
update private.ride_provider_usage set calls = 400;
select is((select occurrences from private.ops_daily_counts() where id = 'L04'), 1::bigint, 'at 80% of the free plan the daily e-mail tells');
update private.ride_provider_usage set calls = 40, failures = 10;
select is((select occurrences from private.ops_daily_counts() where id = 'L04'), 1::bigint, 'and also when one in five fails');
update private.ride_provider_usage set day = day - 91;
select public.ride_provider_used('osrm', 'route', true);
select is((select array_agg(provider) from private.ride_provider_usage), '{osrm}', 'after 90 days the count is erased');

select * from finish();
rollback;
