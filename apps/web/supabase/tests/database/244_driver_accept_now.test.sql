-- Plan DM-04: accept and go in one transaction, the reason of a stop, and what the driver's screen reads. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
delete from private.ride_route_areas where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-244'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-244');
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-244');

-- Five drivers, from the nearest to the farthest of the pickup (-23.61, -46.63)
create temp table drivers (n int primary key, id uuid not null, lat float8 not null, handle text not null);
insert into drivers select v.n, tests.uid(v.h), v.lat, v.h from (values (1, 'provider_a', -23.6110), (2, 'provider_b', -23.6120),
  (3, 'provider_c', -23.6140), (4, 'provider_d', -23.6170), (5, 'provider_e', -23.6200)) v (n, h, lat);
create temp table t244 as select tests.uid('client_a') as a, tests.uid('client_b') as b;
create temp table step244 (n text primary key, route uuid, quote uuid, leg uuid);
grant select on drivers, t244 to anon, authenticated, service_role;
grant all on step244 to authenticated, service_role;
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select id, 'simulation', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true from drivers;
select tests.authenticate_as('admin');
select public.ride_validate_capacity(id, 4, false, false, now() + interval '1 day', 'ensaio/244') from drivers;
select public.ride_validate_vehicle_features(id, 1, 'standard', 'combustion', true, 'vistoria/244') from drivers;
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
  v_route := (public.ride_request_begin(md5('244' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, v_uid, (public.ride_measure_input(v_route, v_uid) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.clear_authentication();
  return v_route;
end $$;
create function pg_temp.price(p_n text, p_route uuid, p_at timestamptz default null) returns uuid language sql as
  $$select (public.ride_quote(md5('244' || p_n)::uuid, null, p_at, jsonb_build_array(jsonb_build_object('route_id', p_route,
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
  insert into step244 values (p_n, v_route, v_quote, v_leg);
  return v_leg;
end $$;
create function pg_temp.leg(p_n text) returns uuid language sql as $$select leg from step244 where n = p_n$$;

create function pg_temp.offer(p_n text) returns timestamptz language sql as
  $$select expires_at from private.ride_driver_offers where leg_id = pg_temp.leg(p_n) and state = 'offered'$$;
create function pg_temp.status(p_n text) returns text language sql as $$select status from public.ride_legs where id = pg_temp.leg(p_n)$$;
create function pg_temp.events(p_n text) returns text language sql as
  $$select string_agg(action, ' ' order by action) from private.ride_events where leg_id = pg_temp.leg(p_n) and actor_id = (select id from drivers where n = 1)$$;

-- ── Closed to who is not signed in ──
select ok(not has_function_privilege('anon', 'public.driver_accept_now(uuid, uuid, timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.driver_stop_leg(uuid, uuid, text, text)', 'execute'), 'a visitor calls neither');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r
  where has_table_privilege(r, 'private.ride_driver_stops', 'select')), 'and nobody reads the reasons from the app');

delete from private.ride_approach_routes where environment = 'simulation';
select tests.authenticate_as('admin');
select public.admin_set_market_dispatch('sao-paulo', 'proximity');
select tests.clear_authentication();
select pg_temp.near('{1}');
select pg_temp.ask('um');
grant execute on function pg_temp.leg(text), pg_temp.offer(text), pg_temp.status(text) to authenticated;
select pg_temp.offer('um') as until \gset
select pg_temp.leg('um') as leg \gset

-- ── Accept and go, together ──
savepoint accept;
select tests.authenticate_as('provider_b');
select throws_ok(format('select public.driver_accept_now(%L, %L, %L)', :'leg', md5('b')::uuid, :'until'), 'P0001', 'offer_unavailable', 'only who has the offer accepts');
select tests.authenticate_as('provider_a');
select throws_ok(format('select public.driver_accept_now(%L, %L, %L)', :'leg', md5('old')::uuid, now()), 'P0001', 'offer_unavailable', 'and only that offer');
select is(public.driver_accept_now(:'leg', md5('go')::uuid, :'until') ->> 'status', 'arriving', 'one tap accepts and goes');
select is(public.driver_accept_now(:'leg', md5('go')::uuid, :'until') ->> 'status', 'arriving', 'the same tap again gives the same answer');
select tests.clear_authentication();
select is(pg_temp.status('um') || ': ' || pg_temp.events('um'), 'arriving: accept_offer arriving', 'and leaves one event of each');

-- ── What the screen reads ──
select tests.authenticate_as('provider_a');
select is(public.driver_navigation(:'leg') -> 'arrived', 'false'::jsonb, 'not arrived yet');
select is(public.driver_navigation(:'leg') -> 'near', 'true'::jsonb, 'at 111 m of the pickup, near');
select tests.clear_authentication();
update private.ride_driver_positions set lat = -23.6120;
select tests.authenticate_as('provider_a');
select is(public.driver_navigation(:'leg') -> 'near', 'false'::jsonb, 'at 222 m, not near');
select tests.clear_authentication();
update private.ride_driver_positions set seen_at = now() - interval '46 seconds';
select tests.authenticate_as('provider_a');
select is(public.driver_navigation(:'leg') -> 'near', 'null'::jsonb, 'with an old position the server does not guess');
select public.ride_mark_at_pickup(:'leg');
select is(public.driver_navigation(:'leg') -> 'arrived', 'true'::jsonb, 'arrived');

-- ── Stop, with the reason ──
select throws_ok(format('select public.driver_stop_leg(%L, %L, %L, null)', :'leg', md5('s')::uuid, 'cancelled'), 'P0001', 'invalid_input', 'without a reason it does not cancel');
select throws_ok(format('select public.driver_stop_leg(%L, %L, %L, %L)', :'leg', md5('s')::uuid, 'completed', 'car'), 'P0001', 'invalid_ride_transition', 'nor does it finish a ride');
select tests.authenticate_as('client_a');
select throws_ok(format('select public.driver_stop_leg(%L, %L, %L, %L)', :'leg', md5('s')::uuid, 'cancelled', 'car'), 'P0001', 'not_allowed', 'the passenger does not answer for the driver');
select tests.authenticate_as('provider_a');
savepoint stop;
select is(public.driver_stop_leg(:'leg', md5('s')::uuid, 'cancelled', 'passenger_absent') ->> 'status', 'cancelled', 'with a reason, cancelled');
select is(public.driver_stop_leg(:'leg', md5('s')::uuid, 'cancelled', 'passenger_absent') ->> 'status', 'cancelled', 'and the repetition answers the same');
select tests.clear_authentication();
select is((select action || ' ' || reason from private.ride_driver_stops where leg_id = :'leg'), 'cancelled passenger_absent', 'the reason is stored once');
rollback to stop;
select is(public.driver_stop_leg(:'leg', md5('p')::uuid, 'unknown', 'accident') ->> 'status', 'unknown', 'a problem goes to the team');
select tests.clear_authentication();
select is((select action || ' ' || reason from private.ride_driver_stops where leg_id = :'leg'), 'unknown accident', 'with its reason');
rollback to accept;

-- ── A ride with a time set is only accepted ──
savepoint later;
-- Everything of the offer stays; only the ride now has a time, which the dispatch reads by areas
insert into private.ride_approach_routes (environment, origin_area, destination_area, minutes, meters, reference, valid_until)
  values ('simulation', 'Saúde', 'Saúde', 5, 1000, 'ficticio-244', now() + interval '1 day') on conflict do nothing;
insert into private.ride_driver_shifts (driver_id, area, period) select id, 'Saúde', tstzrange(now() - interval '1 hour', now() + interval '6 hours', '[)') from drivers where n = 1;
update public.rides set scheduled_at = now() + interval '10 minutes' where id = (select ride_id from public.ride_legs where id = :'leg');
select tests.authenticate_as('provider_a');
select is(public.driver_accept_now(:'leg', md5('later')::uuid, :'until') ->> 'status', 'accepted', 'a scheduled ride does not start by itself');
select is(public.driver_accept_now(:'leg', md5('later')::uuid, :'until') ->> 'status', 'accepted', 'nor on the repetition');
select tests.clear_authentication();
select is(pg_temp.events('um'), 'accept_offer', 'only the acceptance is on record');
rollback to later;

select * from finish();
rollback;
