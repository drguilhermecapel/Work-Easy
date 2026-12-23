-- Plan CP-08: the forecast calculated from the position of the car, the average of the driver and the colour of the car.
-- Live-mode rules with fictitious data only, inside this transaction.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from unnest(array['private.ride_driver_rating(uuid)', 'private.ride_arrival_forecast(public.ride_legs,jsonb)']) f,
    unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, f, 'execute'))
  and not has_function_privilege('anon', 'public.ride_set_vehicle_color(uuid,text)', 'execute'), 'nothing new is open to a visitor');

insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Bairro A', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-247');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Bairro A');
update private.ride_deployment set environment = 'live';
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online) values
  (tests.uid('provider_a'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true);
set local session_replication_role = replica;
insert into private.ride_route_cases (id, environment, request_key, creator_id, passenger_id, origin_area, destination_area, status, valid_until) values
  ('24700000-0000-4000-8000-000000000003', 'live', gen_random_uuid(), tests.uid('client_a'), tests.uid('client_a'), 'Bairro A', 'Bairro A', 'verified', now() + interval '1 day');
insert into private.ride_route_points (route_id, origin, destination, initial_digest, delete_by) values
  ('24700000-0000-4000-8000-000000000003', '{"lat": -23.61, "lng": -46.63, "label": "Embarque fictício"}', '{"lat": -23.625, "lng": -46.64, "label": "Destino fictício"}', '\x00', now() + interval '1 day');
insert into public.rides (id, quote_id, environment, passenger_id)
  select ('24700000-0000-4000-8000-00000000010' || n)::uuid, gen_random_uuid(), 'live', tests.uid('client_a') from generate_series(0, 5) n;
-- Leg 0 is the one under way; 1 to 5 are over and only carry the answers of passengers
insert into public.ride_legs (id, ride_id, environment, seq, origin, destination, pickup_at, duration_minutes, slot, fare_cents, fee_cents, extras_cents, driver_cents, payer_id, tariff_id, driver_id, status, route_case_id)
  select ('24700000-0000-4000-8000-00000000020' || n)::uuid, ('24700000-0000-4000-8000-00000000010' || n)::uuid, 'live', 1, 'Bairro A', 'Bairro A', now() + make_interval(mins => 5 - 60 * n), 15,
    tstzrange(now() + make_interval(mins => 5 - 60 * n), now() + make_interval(mins => 20 - 60 * n)), 1200, 120, 0, 1080, tests.uid('client_a'),
    (select id from private.ride_tariffs where environment = 'live' order by valid_from desc limit 1), tests.uid('provider_a'),
    case n when 0 then 'arriving' else 'completed' end, case n when 0 then '24700000-0000-4000-8000-000000000003'::uuid end
    from generate_series(0, 5) n;
set local session_replication_role = origin;
create function pg_temp.leg() returns uuid language sql as $$select '24700000-0000-4000-8000-000000000200'::uuid$$;
create function pg_temp.event(p_to text, p_ago interval) returns void language sql as $$
  insert into private.ride_events (actor_id, operation_key, leg_id, action, from_status, to_status, at)
    values (tests.uid('provider_a'), gen_random_uuid(), pg_temp.leg(), p_to, 'requested', p_to, now() - p_ago)$$;
create function pg_temp.at(p_lat float8, p_seconds int default 0) returns jsonb language sql as
  $$select jsonb_build_object('lat', p_lat, 'lng', -46.63, 'at', now() - make_interval(secs => p_seconds))$$;
create function pg_temp.minutes(p_position jsonb) returns numeric language sql as $$
  select round(extract(epoch from private.ride_arrival_forecast(l, p_position) - now()) / 60, 1) from public.ride_legs l where id = pg_temp.leg()$$;

-- ── Minutes from the position ──
-- 0.01 degree of latitude is 1112 m; with the factor 1.40 and 18 km/h, 5.2 minutes
select is(pg_temp.minutes(null), null, 'without a position and without a word of the driver there is no forecast');
select is(pg_temp.minutes(pg_temp.at(-23.62)), 5.2, 'the straight line, with the factor and the speed of the market');
select is(pg_temp.minutes(pg_temp.at(-23.615)), 2.6, 'falls as the car comes closer');
select is(pg_temp.minutes(pg_temp.at(-23.62, 60)), 4.2, 'and counts the time since the position');
select is(pg_temp.minutes(pg_temp.at(-23.61, 60)), 0.0, 'never in the past');
insert into private.ride_market_dispatch (environment, market, detour_factor, fallback_kmh) values ('live', 'sao-paulo', 2, 36);
select is(pg_temp.minutes(pg_temp.at(-23.62)), 3.7, 'each market has its own numbers');
delete from private.ride_market_dispatch;
insert into private.ride_arrival_estimates values (pg_temp.leg(), now() + interval '9 minutes', now());
select is(pg_temp.minutes(pg_temp.at(-23.62)), 9.0, 'what the driver just said comes first');
update private.ride_arrival_estimates set updated_at = now() - interval '3 minutes';
select is(pg_temp.minutes(pg_temp.at(-23.62)), 5.2, 'for 2 minutes');
select is(pg_temp.minutes(null), 9.0, 'and still serves when there is no position');

-- ── The screen of the passenger ──
update private.ride_signal_settings set location_enabled = true;
select pg_temp.event('accepted', interval '1 minute');
insert into private.ride_driver_positions (driver_id, environment, market, area, lat, lng, accuracy_m, heading, observed_at)
  values (tests.uid('provider_a'), 'live', 'sao-paulo', 'Bairro A', -23.62, -46.63, 10, 90, now());
create function pg_temp.view(who text) returns jsonb language plpgsql as $$
declare v jsonb;
begin perform tests.authenticate_as(who); v := public.ride_trip_view(pg_temp.leg()); perform tests.clear_authentication(); return v; end $$;
select is(pg_temp.view('client_a') -> 'position', 'null'::jsonb, 'without the rule of the market, no position on the way');
select is(round(extract(epoch from (pg_temp.view('client_a') ->> 'forecast')::timestamptz - now()) / 60, 1), 9.0, 'nor minutes that come from it');
insert into private.ride_market_dispatch (environment, market, share_from_accept, share_until) values ('live', 'sao-paulo', true, now() + interval '1 day');
select is((pg_temp.view('client_a') -> 'position') - 'at', '{"lat": -23.62, "lng": -46.63, "heading": 90}', 'with it, the car');
select is(round(extract(epoch from (pg_temp.view('client_a') ->> 'forecast')::timestamptz - now()) / 60, 1), 5.2, 'and the minutes');
select is((pg_temp.view('client_a') ->> 'now')::timestamptz, now(), 'with the clock of the server');
select throws_ok($$select pg_temp.view('client_b')$$, 'P0001', 'not_allowed', 'another person sees nothing');
select tests.clear_authentication();
select throws_ok($$select pg_temp.view('provider_a')$$, 'P0001', 'not_allowed', 'nor does the driver');
select tests.clear_authentication();
insert into private.ride_pickup_arrivals (leg_id) values (pg_temp.leg());
select is(pg_temp.view('client_a') -> 'forecast', 'null'::jsonb, 'at the pickup there is nothing left to wait for');

-- ── On the trip, to the destination ──
set local session_replication_role = replica;
update public.ride_legs set status = 'boarded' where id = pg_temp.leg();
set local session_replication_role = origin;
select pg_temp.event('boarded', interval '1 minute');
update private.ride_arrival_estimates set updated_at = now() - interval '90 seconds';
select ok(pg_temp.minutes(pg_temp.at(-23.625)) < 6 and pg_temp.minutes(pg_temp.at(-23.625)) > 4, 'the destination counts, and a word about the pickup does not');
select is(pg_temp.minutes(null), null, 'not even without a position');

-- What goes to the channel carries the minutes too
create temp table sent (payload jsonb);
create or replace function private.ride_live_deliver(p_topic text, p_event text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$ begin insert into pg_temp.sent values (p_payload); return true; end $$;
update public.platform_settings set value = 'true' where key = 'live_updates_enabled';
select private.ride_position_hook(tests.uid('provider_a'), pg_temp.leg(), pg_temp.at(-23.625));
select ok((select (payload ->> 'forecast')::timestamptz > now() from sent), 'the channel brings the forecast with the position');

-- ── The average of the passengers ──
insert into private.ride_directional_ratings (leg, direction, stars)
  select id, 'passenger', case when id::text like '%201' then 4 else 5 end from public.ride_legs where driver_id = tests.uid('provider_a') and status = 'completed' and id::text not like '%205';
insert into private.ride_directional_ratings (leg, direction, stars) values ('24700000-0000-4000-8000-000000000205', 'driver', 1);
select is(private.ride_driver_rating(tests.uid('provider_a')), null, 'four answers are too few');
insert into private.ride_directional_ratings (leg, direction, stars) values ('24700000-0000-4000-8000-000000000205', 'passenger', 5);
select is(private.ride_driver_rating(tests.uid('provider_a')), 4.8, 'with five, the average; what the driver thinks of the passenger does not count');

-- ── The colour of the car ──
update private.ride_network set module_enabled = true where environment = 'live';
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  values ('Bairro A', 'test-legal', 'test-privacy', 'test-ops', now() + interval '1 day', true, true, true);
insert into private.ride_dossier_policy (approval_ref, privacy_version, until_at, retention_days) values ('test-247', 'teste-1', now() + interval '1 day', 30)
  on conflict (singleton) do update set approval_ref = excluded.approval_ref, privacy_version = excluded.privacy_version, until_at = excluded.until_at;
insert into private.ride_dossiers (id, driver_id, status, display_name, vehicle_model, vehicle_plate, public_driver_number, vehicle_category, privacy_version, expires_at)
  values ('24700000-0000-4000-8000-000000000300', tests.uid('provider_a'), 'draft', 'Nome Fictício', 'Sedã de Ensaio', 'XXX0A00', 'TESTE-01', 'sedan', 'teste-1', now() + interval '10 days');
select tests.authenticate_as('provider_a');
select lives_ok($$select public.ride_set_vehicle_color('24700000-0000-4000-8000-000000000300', 'silver')$$, 'the driver chooses the colour');
select throws_ok($$select public.ride_set_vehicle_color('24700000-0000-4000-8000-000000000300', 'ligue 11')$$, 'P0001', 'invalid_input', 'out of the list only');
select is(public.ride_dossier() -> 'dossier' ->> 'color', 'silver', 'and reads it back');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_set_vehicle_color('24700000-0000-4000-8000-000000000300', 'red')$$, 'P0001', 'not_allowed', 'nobody else does');
select tests.clear_authentication();
update private.ride_dossiers set status = 'approved' where id = '24700000-0000-4000-8000-000000000300';
insert into private.ride_driver_credentials (driver_id, vehicle_identifier, vehicle_category, driver_document_ref, vehicle_document_ref, insurance_ref, driver_until, vehicle_until, insurance_until, inspected_by)
  values (tests.uid('provider_a'), 'XXX0A00', 'sedan', '24700000-0000-4000-8000-000000000300', 'x', 'x', current_date + 3, current_date + 3, current_date + 3, tests.uid('admin'));
select tests.authenticate_as('provider_a');
select throws_ok($$select public.ride_set_vehicle_color('24700000-0000-4000-8000-000000000300', 'red')$$, 'P0001', 'not_allowed', 'after the review it no longer changes by itself');
select tests.clear_authentication();
select is((pg_temp.view('client_a') -> 'driver') - 'photos', '{"name": "Nome Fictício", "number": "TESTE-01", "model": "Sedã de Ensaio", "plate": "XXX0A00", "color": "silver", "rating": 4.8}',
  'the passenger sees both on the card');
select * from finish();
rollback;
