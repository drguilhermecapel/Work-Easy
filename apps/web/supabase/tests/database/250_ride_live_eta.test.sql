-- Plan DM-08: the forecast by the route, the order to the router, what is learned from each ride and the minutes of the price.
-- Live-mode rules with fictitious data only, inside this transaction. Time passes by moving the rows back.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from pg_proc p, unnest(array['anon', 'authenticated']) r
    where p.proname in ('ride_eta_slot', 'ride_eta_factor', 'ride_priced_minutes', 'ride_live_remaining', 'ride_line_seconds', 'request_ride_live_route',
      'ride_eta_track', 'ride_eta_finish', 'ride_eta_step', 'calibrate_ride_eta', 'ride_live_route_claim', 'ride_live_route_commit')
      and has_function_privilege(r, p.oid, 'execute')), 'nothing here is open to people');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['ride_live_routes', 'ride_eta_samples', 'ride_eta_calibration']) t
  where has_table_privilege(r, 'private.' || t, 'select,insert,update,delete')), 'nor the tables, not even to the functions');

insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Bairro A', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-250');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Bairro A');
update private.ride_deployment set environment = 'live';
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online) values
  (tests.uid('provider_a'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true);
set local session_replication_role = replica;
insert into private.ride_route_cases (id, environment, request_key, creator_id, passenger_id, origin_area, destination_area, status, valid_until) values
  ('25000000-0000-4000-8000-000000000003', 'live', gen_random_uuid(), tests.uid('client_a'), tests.uid('client_a'), 'Bairro A', 'Bairro A', 'verified', now() + interval '1 day');
insert into private.ride_route_points (route_id, origin, destination, initial_digest, delete_by) values
  ('25000000-0000-4000-8000-000000000003', '{"lat": -23.61, "lng": -46.63, "label": "Embarque fictício"}', '{"lat": -23.625, "lng": -46.64, "label": "Destino fictício"}', '\x00', now() + interval '1 day');
insert into public.rides (id, quote_id, environment, passenger_id)
  select ('25000000-0000-4000-8000-00000000010' || n)::uuid, gen_random_uuid(), 'live', tests.uid('client_a') from generate_series(0, 1) n;
insert into public.ride_legs (id, ride_id, environment, seq, origin, destination, pickup_at, duration_minutes, slot, fare_cents, fee_cents, extras_cents, driver_cents, payer_id, tariff_id, driver_id, status, route_case_id)
  select ('25000000-0000-4000-8000-00000000020' || n)::uuid, ('25000000-0000-4000-8000-00000000010' || n)::uuid, 'live', 1, 'Bairro A', 'Bairro A', now() + make_interval(mins => 5 - 60 * n), 15,
    tstzrange(now() + make_interval(mins => 5 - 60 * n), now() + make_interval(mins => 20 - 60 * n)), 1200, 120, 0, 1080, tests.uid('client_a'),
    (select id from private.ride_tariffs where environment = 'live' order by valid_from desc limit 1), tests.uid('provider_a'),
    case n when 0 then 'accepted' else 'completed' end, case n when 0 then '25000000-0000-4000-8000-000000000003'::uuid end
    from generate_series(0, 1) n;
set local session_replication_role = origin;
create function pg_temp.leg() returns uuid language sql as $$select '25000000-0000-4000-8000-000000000200'::uuid$$;
create function pg_temp.event(p_to text, p_ago interval) returns void language sql as $$
  insert into private.ride_events (actor_id, operation_key, leg_id, action, from_status, to_status, at)
    values (tests.uid('provider_a'), gen_random_uuid(), pg_temp.leg(), p_to, case p_to when 'accepted' then 'requested' when 'arriving' then 'accepted' when 'boarded' then 'arriving' else 'boarded' end, p_to, now() - p_ago)$$;
create function pg_temp.at(p_lat float8, p_lng float8 default -46.63) returns jsonb language sql as
  $$select jsonb_build_object('lat', p_lat, 'lng', p_lng, 'at', now(), 'accuracy_m', 10)$$;
create function pg_temp.minutes(p_position jsonb) returns numeric language sql as $$
  select round(extract(epoch from private.ride_arrival_forecast(l, p_position) - now()) / 60, 1) from public.ride_legs l where id = pg_temp.leg()$$;
create function pg_temp.pass(p_position jsonb) returns void language sql as $$select private.ride_position_hook(tests.uid('provider_a'), pg_temp.leg(), p_position)$$;
create function pg_temp.status(p_to text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.ride_legs set status = p_to where id = pg_temp.leg();
  set local session_replication_role = origin;
end $$;
create function pg_temp.live() returns private.ride_live_routes language sql as $$select r from private.ride_live_routes r where leg_id = pg_temp.leg()$$;
create temp table orders (request uuid, n serial);
create or replace function private.request_ride_live_route(p_leg uuid, p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$ begin insert into pg_temp.orders (request) values (p_request); end $$;
update private.ride_signal_settings set location_enabled = true;

-- ── A market that calls by area keeps everything as it was ──
select pg_temp.status('arriving');
select pg_temp.pass(pg_temp.at(-23.62));
select is((select count(*)::int from private.ride_live_routes), 0, 'nothing is stored');
select is(pg_temp.minutes(pg_temp.at(-23.62)), 5.2, 'the straight line goes on');

-- ── The way to the pickup ──
insert into private.ride_market_dispatch (environment, market, mode) values ('live', 'sao-paulo', 'proximity');
select pg_temp.status('accepted');
select pg_temp.pass(pg_temp.at(-23.62));
select is((select count(*)::int from orders), 0, 'before the driver starts, only a market that shows the car since the acceptance uses the position');
insert into private.ride_driver_positions (driver_id, environment, market, area, lat, lng, accuracy_m, observed_at)
  values (tests.uid('provider_a'), 'live', 'sao-paulo', 'Bairro A', -23.62, -46.63, 10, now());
select pg_temp.status('arriving');
select pg_temp.event('arriving', interval '0');
select is((select count(*)::int from orders), 1, 'the route is asked for as the driver starts');
select pg_temp.pass(pg_temp.at(-23.62));
select is((select count(*)::int from orders), 1, 'and not again before 30 seconds');
select is(pg_temp.minutes(pg_temp.at(-23.62)), 5.2, 'meanwhile, the straight line');

select tests.authenticate_service();
select is(public.ride_live_route_claim('25000000-0000-4000-8000-000000000200', gen_random_uuid()), null, 'another code brings nothing');
select tests.clear_authentication();
grant select on orders to service_role;
select tests.authenticate_service();
select is(public.ride_live_route_claim('25000000-0000-4000-8000-000000000200', (select request from orders)), '[[-46.63, -23.62], [-46.63, -23.61]]'::jsonb, 'the order brings the two points');
select is(public.ride_live_route_claim('25000000-0000-4000-8000-000000000200', (select request from orders)), null, 'once');
select throws_ok($$select public.ride_live_route_commit('25000000-0000-4000-8000-000000000200', (select request from orders), 0, '[[-46.63,-23.62],[-46.63,-23.61]]')$$,
  'P0001', 'invalid_route_measurement', 'a route has a time');
select is(public.ride_live_route_commit('25000000-0000-4000-8000-000000000200', gen_random_uuid(), 600, '[[-46.63,-23.62],[-46.63,-23.61]]'), false, 'an old answer changes nothing');
select is(public.ride_live_route_commit('25000000-0000-4000-8000-000000000200', (select request from orders), 600, '[[-46.63,-23.62],[-46.63,-23.61]]'), true, 'the answer is stored');
select tests.clear_authentication();
select is(pg_temp.minutes(pg_temp.at(-23.615)), 5.0, 'half of a route of 10 minutes: 5 minutes');
select is(pg_temp.minutes(pg_temp.at(-23.612)), 2.0, 'and it falls with the position');
insert into private.ride_eta_calibration (environment, market, kind, slot, factor, samples)
  values ('live', 'sao-paulo', 'pickup', private.ride_eta_slot('live', 'sao-paulo', now()), 1.5, 1);
select is(pg_temp.minutes(pg_temp.at(-23.615)), 7.5, 'times the factor of the hour');
delete from private.ride_eta_calibration;
select is((private.ride_arrival_forecast(l, pg_temp.at(-23.61) || jsonb_build_object('at', now() - interval '5 minutes'))), now(), 'never in the past')
  from public.ride_legs l where id = pg_temp.leg();

select pg_temp.pass(pg_temp.at(-23.614));
select is((select count(*)::int from orders), 1, 'on the route, nobody outside is asked');
select ok(pg_temp.minutes(pg_temp.at(-23.618)) between 4.4 and 4.5, 'the car does not go back on the route by an error of the GPS');
select is((pg_temp.live()).base_kind || ' ' || (pg_temp.live()).base_seconds, 'pickup 600', 'the first route is the forecast to be judged');

-- 0.003 degree of longitude is about 300 m
select pg_temp.pass(pg_temp.at(-23.614, -46.627));
select is((select count(*)::int from orders), 1, 'off the route, no new order before 30 seconds');
update private.ride_live_routes set requested_at = now() - interval '31 seconds';
select pg_temp.pass(pg_temp.at(-23.614, -46.627));
select is((select count(*)::int from orders), 2, 'and then one');
select is((pg_temp.live()).base_seconds, 600::float8, 'the forecast to be judged is still the first one');
update private.ride_live_routes set requested_at = now() - interval '31 seconds', failures = 3;
select pg_temp.pass(pg_temp.at(-23.614, -46.627));
select is((select count(*)::int from orders), 2, 'a router that does not answer three times is left alone');

-- The driver gets there 12 minutes after starting
update private.ride_live_routes set started_at = clock_timestamp() - interval '12 minutes';
insert into private.ride_pickup_arrivals (leg_id) values (pg_temp.leg());
select results_eq($$select phase, kind, estimated_seconds, shown_seconds, round(actual_seconds / 10.0)::int from private.ride_eta_samples$$,
  $$values ('pickup', 'pickup', 600, 600, 72)$$, 'the arrival leaves what was forecast and what happened');
select is((select count(*)::int from private.ride_live_routes), 0, 'and the route goes away');
select pg_temp.pass(pg_temp.at(-23.61));
select is((select count(*)::int from private.ride_live_routes), 0, 'waiting at the pickup starts nothing');

-- ── The trip, with the route the price was made of ──
update private.ride_route_points set router_minutes = 20,
  geometry = '{"type": "LineString", "coordinates": [[-46.63,-23.61],[-46.63,-23.625],[-46.64,-23.625]]}' where route_id = '25000000-0000-4000-8000-000000000003';
update private.ride_driver_positions set lat = -23.61;
select pg_temp.status('boarded');
select pg_temp.event('boarded', interval '0');
select pg_temp.pass(pg_temp.at(-23.61));
select is((select count(*)::int from orders), 2, 'needs no order');
select is(pg_temp.minutes(pg_temp.at(-23.61)), 20.0, 'the whole route ahead');
select ok(pg_temp.minutes(pg_temp.at(-23.625)) between 7 and 9, 'at the corner, what is left of it');
update private.ride_route_points set destination = '{"lat": -23.605, "lng": -46.63, "label": "Outro destino fictício"}' where route_id = '25000000-0000-4000-8000-000000000003';
select pg_temp.pass(pg_temp.at(-23.61));
select is((select count(*)::int from orders), 3, 'another destination asks for another route');
select ok((pg_temp.live()).base_kind is null and pg_temp.minutes(pg_temp.at(-23.61)) = 2.6, 'its forecast is not judged, and the line is to the new one');
update private.ride_live_routes set target = target || '{"route": "outra"}', requested_at = null;
select pg_temp.pass(pg_temp.at(-23.61));
select ok((select count(*) from orders) = 3 and (pg_temp.live()).path is not null, 'a change agreed on the way comes with its own route: no order');
select pg_temp.event('completed', interval '0');
select is((select count(*)::int from private.ride_eta_samples where phase = 'trip'), 0, 'nothing learned from a trip that changed');
select is((select count(*)::int from private.ride_live_routes), 0, 'the end clears the route');

-- A trip without changes, and one that somebody forgot to end
insert into private.ride_live_routes (leg_id, phase, environment, market, started_at, target, base_kind, base_seconds, shown_seconds)
  values (pg_temp.leg(), 'trip', 'live', 'sao-paulo', now() - interval '3 hours', '{}', 'trip', 1200, 1200);
select private.ride_eta_finish(pg_temp.leg(), 'trip', now());
select is((select count(*)::int from private.ride_eta_samples where phase = 'trip'), 0, 'nine times the forecast teaches nothing');
insert into private.ride_live_routes (leg_id, phase, environment, market, started_at, target, base_kind, base_seconds, shown_seconds)
  values (pg_temp.leg(), 'trip', 'live', 'sao-paulo', now() - interval '30 minutes', '{}', 'trip', 1200, 1200);
select private.ride_eta_finish(pg_temp.leg(), 'trip', now());
select is((select actual_seconds from private.ride_eta_samples where phase = 'trip'), 1800, 'a normal one does');
insert into private.ride_live_routes (leg_id, phase, environment, market, started_at, target) values (pg_temp.leg(), 'pickup', 'live', 'sao-paulo', now(), '{}');
insert into private.ride_events (actor_id, operation_key, leg_id, action, from_status, to_status) values (tests.uid('client_a'), gen_random_uuid(), pg_temp.leg(), 'cancel', 'accepted', 'cancelled');
select is((select count(*)::int from private.ride_live_routes), 0, 'a cancelled ride leaves no route');

-- ── What is learned ──
delete from private.ride_eta_samples;
-- Without the rides themselves: the role of replica below skips the foreign key
create function pg_temp.sample(p_ratio numeric, p_times int, p_kind text default 'trip', p_at timestamptz default now()) returns void language sql as $$
  insert into private.ride_eta_samples (leg_id, phase, environment, market, kind, slot, estimated_seconds, shown_seconds, actual_seconds, at)
    select gen_random_uuid(), 'trip', 'live', 'sao-paulo', p_kind, private.ride_eta_slot('live', 'sao-paulo', now()), 1000, 1000, (1000 * p_ratio)::int, p_at from generate_series(1, p_times) $$;
create function pg_temp.factor(p_least int default 1, p_kind text default 'trip') returns numeric language sql as $$
  select private.calibrate_ride_eta(); select private.ride_eta_factor('live', 'sao-paulo', p_kind, now(), p_least)$$;
set local session_replication_role = replica;
select is(pg_temp.factor(), 1::numeric, 'without rides, the router as it is');
select pg_temp.sample(1.6, 1);
select is(pg_temp.factor(), 1.10, 'the first ride already moves the factor, a little');
select is(pg_temp.factor(20), 1::numeric, 'but not the price');
select pg_temp.sample(1.6, 19);
select is(pg_temp.factor(20), 1.48, 'twenty rides move both');
select is(pg_temp.factor(1, 'line'), 1::numeric, 'each kind of forecast has its own factor');
select pg_temp.sample(4, 60);
select is(pg_temp.factor(), 2.0, 'with a ceiling');
delete from private.ride_eta_samples;
select pg_temp.sample(0.3, 60);
select is(pg_temp.factor(), 0.7, 'and a floor');
delete from private.ride_eta_samples;
select pg_temp.sample(1.6, 20, 'trip', now() - interval '29 days');
select is(pg_temp.factor(), 1::numeric, 'after 28 days a ride no longer counts');
set local session_replication_role = origin;
select is(private.ride_eta_slot('live', 'sao-paulo', '2030-01-16 11:00+00'), 6::smallint, 'eight in the morning of a working day there');
select is(private.ride_eta_slot('live', 'sao-paulo', '2030-01-19 21:00+00'), 40::smallint, 'and six in the evening of a Saturday');
select ok(exists (select from cron.job where jobname = 'workeasy-ride-eta-calibration'), 'learned every day');

-- ── The price ──
insert into private.ride_eta_calibration (environment, market, kind, slot, factor, samples)
  values ('live', 'sao-paulo', 'trip', private.ride_eta_slot('live', 'sao-paulo', now()), 1.3, 20);
select is(private.ride_priced_minutes('live', 'Bairro A', 15), 20, 'the minutes of the price follow the hour');
update private.ride_eta_calibration set samples = 19;
select is(private.ride_priced_minutes('live', 'Bairro A', 15), 15, 'not with fewer than 20 rides');
update private.ride_eta_calibration set samples = 20;
update private.ride_market_dispatch set mode = 'areas';
select is(private.ride_priced_minutes('live', 'Bairro A', 15), 15, 'nor in a market that calls by area');
update private.ride_market_dispatch set mode = 'proximity';
update private.ride_network set module_enabled = true, quote_enabled = true where environment = 'live';
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  values ('Bairro A', 'test-legal', 'test-privacy', 'test-ops', now() + interval '1 day', true, true, true);
update private.ride_route_cases set status = 'awaiting_review', meters = null, minutes = null where id = '25000000-0000-4000-8000-000000000003';
select tests.authenticate_service();
select public.ride_measure_commit('25000000-0000-4000-8000-000000000003', tests.uid('client_a'),
  (public.ride_measure_input('25000000-0000-4000-8000-000000000003', tests.uid('client_a')) ->> 'version')::bigint, 3000, 15,
  '{"type": "LineString", "coordinates": [[-46.63,-23.61],[-46.64,-23.625]]}');
select tests.clear_authentication();
select is((select c.minutes || ' ' || p.router_minutes from private.ride_route_cases c join private.ride_route_points p on p.route_id = c.id where c.id = '25000000-0000-4000-8000-000000000003'),
  '20 15', 'the measured route keeps the minutes of the price and those of the router');
select * from finish();
rollback;
