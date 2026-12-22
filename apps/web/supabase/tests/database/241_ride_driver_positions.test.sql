-- Plan DM-01: the last position of each driver, the three functions of distance and the dispatch mode per market.
-- Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
delete from private.ride_route_areas where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-241'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-241');
create temp table drivers (n int primary key, id uuid not null, lat float8 not null);
insert into drivers values (1, tests.uid('provider_a'), -23.6101), (2, tests.uid('provider_b'), -23.6110),
  (3, tests.uid('provider_c'), -23.6130), (4, tests.uid('provider_d'), -23.6160), (5, tests.uid('provider_e'), -23.6250);
grant select on drivers to authenticated;
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select id, 'simulation', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true from drivers;
create function pg_temp.near(radius int default 4000, lim int default 10, fresh int default 45) returns int[] language sql as $$
  select coalesce(array_agg(d.n order by v.o), '{}') from private.ride_nearby_drivers('simulation', 'sao-paulo', -23.61, -46.63, radius, lim, fresh)
    with ordinality v(driver_id, meters, seen_at, o) join drivers d on d.id = v.driver_id $$;

-- ── Nobody reads the tables ──
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['ride_driver_positions', 'ride_market_dispatch']) t
  where has_table_privilege(r, 'private.' || t, 'select,insert,update,delete')), 'no role of the app reads or writes the tables');
select ok(not has_function_privilege('anon', 'public.admin_set_market_dispatch(text,text,integer,integer,integer)', 'execute')
  and not has_function_privilege('anon', 'public.admin_seed_ride_position(uuid,double precision,double precision)', 'execute'), 'a visitor has none of the functions');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_seed_ride_position((select id from drivers where n = 1), -23.61, -46.63)$$, 'P0001', 'not_allowed', 'a client seeds no position');
select throws_ok($$select public.admin_set_market_dispatch('sao-paulo', 'proximity')$$, 'P0001', 'not_allowed', 'a client changes no mode');

-- ── Positions ──
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_seed_ride_position(id, lat, -46.63) from drivers$$, 'an administrator seeds five positions');
select throws_ok($$select public.admin_seed_ride_position((select id from drivers where n = 1), -10, -46.63)$$, 'P0001', 'invalid_input', 'not outside the areas');
select throws_ok($$select public.admin_seed_ride_position(tests.uid('client_a'), -23.61, -46.63)$$, 'P0001', 'invalid_input', 'not for who does not drive');
select tests.clear_authentication();
select is(pg_temp.near(), array[1, 2, 3, 4, 5], 'the nearest first');
select ok((select meters between 105 and 117 from private.ride_nearby_drivers('simulation', 'sao-paulo', -23.61, -46.63, 4000, 10, 45) v join drivers d on d.id = v.driver_id and d.n = 2),
  'in metres');
select is(pg_temp.near(500), array[1, 2, 3], 'within the radius');
select is(pg_temp.near(lim => 2), array[1, 2], 'up to the limit');
select is((select count(*) from private.ride_nearby_drivers('simulation', 'outra', -23.61, -46.63, 4000, 10, 45)), 0::bigint, 'only of the market');
select is((select count(*) from private.ride_nearby_drivers('live', 'sao-paulo', -23.61, -46.63, 4000, 10, 45)), 0::bigint, 'only of the environment');
update private.ride_driver_positions set seen_at = now() - interval '46 seconds' where driver_id = (select id from drivers where n = 1);
select is(pg_temp.near(), array[2, 3, 4, 5], 'silent for longer than the limit is out');
update public.ride_drivers set status = 'rejected' where id = (select id from drivers where n = 3);
select is(pg_temp.near(), array[2, 4, 5], 'no longer approved is out');
update public.ride_drivers set online = false where id = (select id from drivers where n = 4);
select is(pg_temp.near(), array[2, 5], 'offline is out');
select is((select count(*) from private.ride_driver_positions where driver_id = (select id from drivers where n = 4)), 0::bigint, 'and the position is erased at once');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_seed_ride_position((select id from drivers where n = 4), -23.61, -46.63)$$, 'P0001', 'invalid_input', 'offline has no position');
select tests.clear_authentication();

-- On a ride, a driver is not called; with a ride for later, is
create temp table ride (leg uuid);
create function pg_temp.leg_as(state text, slot tstzrange) returns int[] language plpgsql as $$
begin
  update public.ride_legs set status = state::text, driver_slot = leg_as.slot where id = (select leg from ride);
  return pg_temp.near();
end $$;
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
select tests.authenticate_as('client_a');
create temp table asked as select (public.ride_quote(gen_random_uuid(), null, null, '[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]') ->> 'id')::uuid as id;
select lives_ok($$select public.ride_consent((select id from asked), true)$$, 'a passenger asks for a ride');
select tests.clear_authentication();
insert into ride select l.id from public.ride_legs l join public.rides r on r.id = l.ride_id where r.passenger_id = tests.uid('client_a');
set local session_replication_role = replica;
update public.ride_legs set driver_id = (select id from drivers where n = 2) where id = (select leg from ride);
select is(pg_temp.leg_as('accepted', tstzrange(now() + interval '2 hours', now() + interval '3 hours')), array[2, 5], 'a ride for later does not count');
select is(pg_temp.leg_as('accepted', tstzrange(now(), now() + interval '1 hour')), array[5], 'on the way to a pickup is out');
select is(pg_temp.leg_as('boarded', tstzrange(now() - interval '2 hours', now() - interval '1 hour')), array[5], 'on a ride that runs late is out');
select is(pg_temp.leg_as('completed', tstzrange(now() - interval '1 hour', now() + interval '1 hour')), array[2, 5], 'after the ride is back');
set local session_replication_role = origin;

-- ── Areas and routes ──
select is(private.ride_point_area('simulation', -23.61, -46.63), 'Saúde', 'the area of a point');
select is(private.ride_point_area('simulation', -23.65, -46.64), 'Jabaquara', 'the other area');
select ok(private.ride_point_area('simulation', -10, -46.63) is null and private.ride_point_area('simulation', null, -46.63) is null, 'outside every area is nobody''s');
-- 0.01 degree of latitude is 1,112 m
select ok((select offset_m < 1 and done_m between 555 and 557 and total_m between 1111 and 1113
  from private.ride_route_progress('[[-46.63,-23.61],[-46.63,-23.62]]', -23.615, -46.63)), 'half of a route');
select ok((select offset_m between 101 and 103 and done_m between 555 and 557
  from private.ride_route_progress('[[-46.63,-23.61],[-46.63,-23.62]]', -23.615, -46.629)), 'off the route by a block');
select ok((select done_m between 555 and 557 from private.ride_route_progress('[[-46.63,-23.61],[-46.63,-23.62],[-46.63,-23.61]]', -23.615, -46.63)), 'a street both ways: the first pass');
select ok((select done_m between 1667 and 1669 from private.ride_route_progress('[[-46.63,-23.61],[-46.63,-23.62],[-46.63,-23.61]]', -23.615, -46.63, 1200)), 'and the way back once there');
select ok((select done_m = 0 from private.ride_route_progress('[[-46.63,-23.61],[-46.63,-23.61],[-46.63,-23.62]]', -23.61, -46.63)), 'a repeated point breaks nothing');

-- ── Mode of each market ──
select is((private.ride_dispatch_config('simulation', 'Saúde')).mode, 'areas', 'without configuration, by areas');
select is((private.ride_dispatch_config('simulation', 'lugar nenhum')).mode, 'areas', 'an area of no market too');
select tests.authenticate_as('admin');
select is(public.admin_set_market_dispatch('sao-paulo', 'proximity') ->> 'offer_seconds', '20', 'the rehearsal turns proximity on');
select throws_ok($$select public.admin_set_market_dispatch('outra', 'areas')$$, 'P0001', 'invalid_input', 'only a market that exists');
select throws_ok($$select public.admin_set_market_dispatch('sao-paulo', 'proximity', 60)$$, '23514', null, 'an offer lasts at most 20 seconds');
select tests.clear_authentication();
select ok((select c.mode = 'proximity' and c.max_candidates = 6 and c.radius_m = 4000 and c.fresh_seconds = 45 and c.search_seconds = 120 and c.wave_size = 1
  from private.ride_dispatch_config('simulation', 'Saúde') c), 'with the numbers of the plan');
select is((private.ride_dispatch_config('live', 'Saúde')).mode, 'areas', 'the live network does not change with it');
select is((select count(*) from public.audit_log where action = 'ride.market_dispatch_set'), 1::bigint, 'the change is on record');

-- ── Live network ──
insert into private.ride_market_dispatch (environment, market, mode, radius_m) values ('live', 'sao-paulo', 'proximity', 3000);
-- The deployment only changes while nothing is in use; the test needs the reading alone
set local session_replication_role = replica;
update private.ride_deployment set environment = 'live';
set local session_replication_role = origin;
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_seed_ride_position((select id from drivers where n = 2), -23.61, -46.63)$$, 'P0001', 'not_allowed', 'no made-up position');
select throws_ok($$select public.admin_set_market_dispatch('sao-paulo', 'proximity')$$, 'P0001', 'not_allowed', 'one administrator does not turn proximity on');
select ok(public.admin_set_market_dispatch('sao-paulo', 'areas') @> '{"mode":"areas","radius_m":3000}', 'but goes back to areas alone, and the numbers stay');
select tests.clear_authentication();

-- ── Retention ──
select ok((select command like '%ride_driver_positions%1 hour%' from cron.job where jobname = 'workeasy-driver-position-retention'), 'a silent device leaves nothing after one hour');
select * from finish();
rollback;
