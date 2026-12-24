-- Plan DM-14: the use of a day in one row, the limits of the infrastructure and who reads them. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
delete from private.ride_route_areas where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-256'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-256');
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-256');

-- Five drivers, from the nearest to the farthest of the pickup (-23.61, -46.63)
create temp table drivers (n int primary key, id uuid not null, lat float8 not null, handle text not null);
insert into drivers select v.n, tests.uid(v.h), v.lat, v.h from (values (1, 'provider_a', -23.6110), (2, 'provider_b', -23.6120),
  (3, 'provider_c', -23.6140), (4, 'provider_d', -23.6170), (5, 'provider_e', -23.6200)) v (n, h, lat);
create temp table t256 as select tests.uid('client_a') as a, tests.uid('client_b') as b;
create temp table step256 (n text primary key, route uuid, quote uuid, leg uuid);
grant select on drivers, t256 to anon, authenticated, service_role;
grant all on step256 to authenticated, service_role;
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select id, 'simulation', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true from drivers;
select tests.authenticate_as('admin');
select public.ride_validate_capacity(id, 4, false, false, now() + interval '1 day', 'ensaio/256') from drivers;
select public.ride_validate_vehicle_features(id, 1, 'standard', 'combustion', true, 'vistoria/256') from drivers;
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
  v_route := (public.ride_request_begin(md5('256' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, v_uid, (public.ride_measure_input(v_route, v_uid) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.clear_authentication();
  return v_route;
end $$;
create function pg_temp.price(p_n text, p_route uuid, p_at timestamptz default null) returns uuid language sql as
  $$select (public.ride_quote(md5('256' || p_n)::uuid, null, p_at, jsonb_build_array(jsonb_build_object('route_id', p_route,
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
  insert into step256 values (p_n, v_route, v_quote, v_leg);
  return v_leg;
end $$;

insert into private.ride_market_dispatch (environment, market, mode) select 'simulation', market, 'proximity' from private.ride_market_areas where environment = 'simulation' and area = 'Saúde'
  on conflict (environment, market) do update set mode = 'proximity';

-- ── The most at the same time ──
create function pg_temp.at(p_hour numeric) returns timestamptz language sql stable as
  $$select tests.sp((private.sp_date(now()) - 1)::text) + make_interval(secs => p_hour * 3600)$$;
select is(private.ride_usage_peak(array[]::tstzrange[]), 0, 'nobody is zero');
select is(private.ride_usage_peak(array[tstzrange(pg_temp.at(1), pg_temp.at(2)), tstzrange(pg_temp.at(2), pg_temp.at(3))]), 1, 'one that ends when the other begins is one');
select is(private.ride_usage_peak(array[tstzrange(pg_temp.at(1), pg_temp.at(4)), tstzrange(pg_temp.at(2), pg_temp.at(3)), tstzrange(pg_temp.at(2.5), pg_temp.at(5))]), 3, 'three open together are three');

-- ── A day: two requests, one finished ride ──
select pg_temp.near('{1,2}');
select pg_temp.ask('um', 'client_a') as leg1 \gset
select pg_temp.ask('dois', 'client_b') as leg2 \gset
select tests.authenticate_as('provider_a');
select lives_ok(format($$select public.ride_accept_offer(%L, gen_random_uuid())$$, :'leg1'), 'the first is accepted');
select tests.clear_authentication();
update public.ride_legs set status = 'completed' where id = :'leg1';
delete from private.ride_events;
insert into private.ride_events (actor_id, operation_key, leg_id, action, from_status, to_status, at) values
  (tests.uid('provider_a'), gen_random_uuid(), :'leg1', 'accept_offer', 'requested', 'accepted', pg_temp.at(10)),
  (tests.uid('provider_a'), gen_random_uuid(), :'leg1', 'transition', 'boarded', 'completed', pg_temp.at(10.5)),
  -- Accepted before midnight and ended today: in progress for part of the day, and not finished in it
  (tests.uid('provider_b'), gen_random_uuid(), :'leg2', 'accept_offer', 'requested', 'accepted', pg_temp.at(10.2)),
  (tests.uid('provider_b'), gen_random_uuid(), :'leg2', 'transition', 'boarded', 'completed', pg_temp.at(24.2));
update private.ride_dispatch_rounds set started_at = pg_temp.at(9.9);
delete from private.ride_offer_history;
insert into private.ride_offer_history (leg_id, driver_id, generation, revision, state, at) values
  (:'leg1', tests.uid('provider_a'), 1, 1, 'offered', pg_temp.at(9.91)), (:'leg1', tests.uid('provider_a'), 1, 1, 'accepted', pg_temp.at(10)),
  (:'leg2', tests.uid('provider_b'), 1, 1, 'offered', pg_temp.at(9.92)), (:'leg2', tests.uid('provider_b'), 1, 1, 'offered', pg_temp.at(25));
insert into private.ride_offer_views (leg_id, generation, driver_id, revision, via, offered_at, seen_at)
  select leg_id, generation, driver_id, revision, 'app', pg_temp.at(9.9), pg_temp.at(9.9) + case leg_id when :'leg1' then interval '1 second' else interval '3 seconds' end
  from private.ride_driver_offers where (leg_id, driver_id) in ((:'leg1', tests.uid('provider_a')), (:'leg2', tests.uid('provider_b')));
delete from private.ride_driver_online_periods;
insert into private.ride_driver_online_periods (driver_id, started_at, stopped_at) values
  (tests.uid('provider_a'), pg_temp.at(-2), pg_temp.at(11)), (tests.uid('provider_b'), pg_temp.at(9), null), (tests.uid('provider_c'), pg_temp.at(12), pg_temp.at(13));
delete from private.ride_provider_usage;
insert into private.ride_provider_usage (day, provider, kind, calls) values
  (private.sp_date(now()) - 1, 'openrouteservice', 'route', 5), (private.sp_date(now()) - 1, 'openrouteservice', 'matrix', 2),
  (private.sp_date(now()) - 1, 'geoapify', 'geocode', 9), (private.sp_date(now()), 'geoapify', 'geocode', 90);

-- The contact is counted on the row of its driver
insert into private.ride_driver_presence (driver_id, platform, heartbeat_at) select id, 'android', now() - interval '10 seconds' from drivers where n <= 2;
select tests.authenticate_as('provider_a');
select public.driver_heartbeat();
select public.driver_heartbeat();
select tests.clear_authentication();
select is((select beats from private.ride_driver_presence where driver_id = tests.uid('provider_a')), 1, 'a contact counts one, and a repeated one less than 3 seconds later does not');
update private.ride_driver_presence set beats = 40 where driver_id = tests.uid('provider_b');

select private.ride_usage_rollup();
select is((select to_jsonb(u) - 'day' from private.ride_usage_daily u where day = private.sp_date(now()) - 1),
  '{"environment": "simulation", "requests": 2, "rides_completed": 1, "heartbeats": 41, "drivers_peak": 2, "rides_peak": 2, "offers": 2, "offers_seen": 2,
    "seen_p50_ms": 2000, "seen_p90_ms": 2800, "live_messages": 0, "router_calls": 7, "geocoder_calls": 9}'::jsonb, 'the row of yesterday adds up');
select is((select sum(beats) from private.ride_driver_presence), 0::bigint, 'and the count of each driver starts again');
select private.ride_usage_rollup();
select is((select row(count(*), sum(heartbeats), sum(requests), sum(offers))::text from private.ride_usage_daily), '(1,41,2,2)', 'running again changes nothing');

-- ── The limits ──
select is((select occurrences from private.ops_daily_counts() where id = 'L06'), 0::bigint, 'far from every limit there is no signal');
update private.ride_usage_daily set drivers_peak = 209, rides_peak = 0;
select is((select occurrences from private.ops_daily_counts() where id = 'L06'), 1::bigint, 'with 209 drivers the connections have already passed 70% of 200, and the drivers have not of 300');
update private.ride_usage_daily set drivers_peak = 210;
select is((select occurrences from private.ops_daily_counts() where id = 'L06'), 2::bigint, 'with 210 the search by position is also near its limit');
update private.ride_usage_daily set drivers_peak = 0, day = private.sp_date(now()), live_messages = 699999;
select is((select occurrences from private.ops_daily_counts() where id = 'L06'), 0::bigint, 'below 1.4 million messages in the month, silence');
update private.ride_usage_daily set live_messages = 700000;
select is((select occurrences from private.ops_daily_counts() where id = 'L06'), 1::bigint, 'at 1.4 million, sent and received, it tells');
update private.ride_usage_daily set day = (date_trunc('month', private.sp_date(now())::timestamp) - interval '1 day')::date;
select is((select used from private.ride_scale_signals() where id = 'messages'), 0::bigint, 'the month before does not count');
delete from private.ride_provider_usage;
insert into private.ride_provider_usage (day, provider, kind, calls) values (private.sp_date(now()), 'openrouteservice', 'matrix', 349);
select is((select occurrences from private.ops_daily_counts() where id = 'L04'), 0::bigint, '349 of 500 questions is silence');
update private.ride_provider_usage set calls = 350;
select is((select occurrences from private.ops_daily_counts() where id = 'L04'), 1::bigint, 'the map services tell from 70% too');

-- ── Who reads ──
select tests.authenticate_as('client_a');
select throws_ok('select public.admin_ride_usage()', 'P0001', 'not_allowed', 'a client does not read the use');
select tests.authenticate_as('admin');
select is((select jsonb_array_length(public.admin_ride_usage(400) -> 'days')), 1, 'the administrator reads the days');
select is((select jsonb_array_length(public.admin_ride_usage() -> 'limits')), 4, 'and the four limits');
select throws_ok('select * from private.ride_usage_daily', '42501', null, 'the table itself is closed');
select tests.clear_authentication();
select ok(not has_function_privilege('anon', 'public.admin_ride_usage(integer)', 'execute')
  and not has_function_privilege('authenticated', 'private.ride_usage_rollup(date)', 'execute'), 'and so are the functions of the server');
select ok(exists (select from cron.job where jobname = 'workeasy-ride-usage' and schedule = '12 3 * * *'), 'the summary runs every night');

select * from finish();
rollback;
