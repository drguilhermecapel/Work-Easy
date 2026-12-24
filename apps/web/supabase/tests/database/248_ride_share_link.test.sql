-- Plan CP-09: the trip shown by a link, without an account, and everything that ends the link.
-- Live-mode rules with fictitious data only, inside this transaction.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from unnest(array['private.ride_public_share_on()', 'private.forget_ride_share_links()']) f,
    unnest(array['anon', 'authenticated', 'service_role']) r where has_function_privilege(r, f, 'execute'))
  and not has_function_privilege('anon', 'public.ride_share_link(uuid)', 'execute') and not has_function_privilege('anon', 'public.ride_share_link_stop(uuid)', 'execute'),
  'a visitor neither creates nor ends a link');
select ok(has_function_privilege('anon', 'public.ride_public_progress(text)', 'execute')
  and not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['select', 'insert', 'update', 'delete']) p
    where has_table_privilege(r, 'private.ride_share_links', p)), 'and only reads, by the function');

insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Bairro A', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-248');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Bairro A');
update private.ride_deployment set environment = 'live';
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online) values
  (tests.uid('provider_a'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true);
set local session_replication_role = replica;
insert into private.ride_route_cases (id, environment, request_key, creator_id, passenger_id, origin_area, destination_area, status, valid_until) values
  ('24800000-0000-4000-8000-000000000003', 'live', gen_random_uuid(), tests.uid('client_a'), tests.uid('client_a'), 'Bairro A', 'Bairro A', 'verified', now() + interval '1 day');
insert into private.ride_route_points (route_id, origin, destination, initial_digest, delete_by) values
  ('24800000-0000-4000-8000-000000000003', '{"lat": -23.61, "lng": -46.63, "label": "Embarque fictício"}', '{"lat": -23.625, "lng": -46.64, "label": "Destino fictício"}', '\x00', now() + interval '1 day');
insert into public.rides (id, quote_id, environment, passenger_id)
  select ('24800000-0000-4000-8000-00000000010' || n)::uuid, gen_random_uuid(), 'live', tests.uid('client_a') from generate_series(0, 5) n;
-- Leg 0 is the one under way; 1 to 5 are over and only carry the answers of passengers
insert into public.ride_legs (id, ride_id, environment, seq, origin, destination, pickup_at, duration_minutes, slot, fare_cents, fee_cents, extras_cents, driver_cents, payer_id, tariff_id, driver_id, status, route_case_id)
  select ('24800000-0000-4000-8000-00000000020' || n)::uuid, ('24800000-0000-4000-8000-00000000010' || n)::uuid, 'live', 1, 'Bairro A', 'Bairro A', now() + make_interval(mins => 5 - 60 * n), 15,
    tstzrange(now() + make_interval(mins => 5 - 60 * n), now() + make_interval(mins => 20 - 60 * n)), 1200, 120, 0, 1080, tests.uid('client_a'),
    (select id from private.ride_tariffs where environment = 'live' order by valid_from desc limit 1), tests.uid('provider_a'),
    case n when 0 then 'arriving' else 'completed' end, case n when 0 then '24800000-0000-4000-8000-000000000003'::uuid end
    from generate_series(0, 5) n;
set local session_replication_role = origin;
create function pg_temp.leg() returns uuid language sql as $$select '24800000-0000-4000-8000-000000000200'::uuid$$;
update private.ride_network set module_enabled = true where environment = 'live';
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  values ('Bairro A', 'test-legal', 'test-privacy', 'test-ops', now() + interval '1 day', true, true, true);
insert into private.ride_dossier_policy (approval_ref, privacy_version, until_at, retention_days) values ('test-248', 'teste-1', now() + interval '1 day', 30)
  on conflict (singleton) do update set approval_ref = excluded.approval_ref, privacy_version = excluded.privacy_version, until_at = excluded.until_at;
insert into private.ride_dossiers (id, driver_id, status, display_name, vehicle_model, vehicle_plate, public_driver_number, vehicle_category, privacy_version, expires_at)
  values ('24800000-0000-4000-8000-000000000300', tests.uid('provider_a'), 'draft', 'Nome Fictício da Silva', 'Sedã de Ensaio', 'XXX0A00', 'TESTE-01', 'sedan', 'teste-1', now() + interval '10 days');
update private.ride_dossiers set status = 'approved', vehicle_color = 'silver' where id = '24800000-0000-4000-8000-000000000300';
insert into private.ride_driver_credentials (driver_id, vehicle_identifier, vehicle_category, driver_document_ref, vehicle_document_ref, insurance_ref, driver_until, vehicle_until, insurance_until, inspected_by)
  values (tests.uid('provider_a'), 'XXX0A00', 'sedan', '24800000-0000-4000-8000-000000000300', 'x', 'x', current_date + 3, current_date + 3, current_date + 3, tests.uid('admin'));
update private.ride_signal_settings set location_enabled = true;

create function pg_temp.make(who text) returns text language plpgsql as $$
declare v text;
begin perform tests.authenticate_as(who); v := public.ride_share_link(pg_temp.leg()) ->> 'token'; perform tests.clear_authentication(); return v; end $$;
create function pg_temp.stop(who text) returns boolean language plpgsql as $$
declare v boolean;
begin perform tests.authenticate_as(who); v := public.ride_share_link_stop(pg_temp.leg()); perform tests.clear_authentication(); return v; end $$;
create function pg_temp.share(who text default 'client_a') returns jsonb language plpgsql as $$
declare v jsonb;
begin perform tests.authenticate_as(who); v := public.ride_trip_view(pg_temp.leg()) -> 'share'; perform tests.clear_authentication(); return v; end $$;
-- As somebody without a session
create function pg_temp.look(p_token text) returns jsonb language plpgsql as $$
declare v jsonb;
begin set local role anon; v := public.ride_public_progress(p_token); reset role; return v; end $$;
create function pg_temp.become(p_status text) returns void language plpgsql as $$
begin update public.ride_legs set status = p_status where id = pg_temp.leg(); end $$;

-- ── Only on the trip, only with the switch, only the passenger ──
update private.ride_signal_settings set public_share_enabled = true, public_share_ref = 'PARECER-248', public_share_until = now() + interval '10 days';
select is(pg_temp.share(), 'null'::jsonb, 'before getting in there is nothing to share');
select throws_ok($$select pg_temp.make('client_a')$$, 'P0001', 'invalid_transition', 'nor does the server create it');
select tests.clear_authentication();
set local session_replication_role = replica;
select pg_temp.become('boarded');
set local session_replication_role = origin;
update private.ride_signal_settings set public_share_enabled = false;
select is(pg_temp.share(), '{"open": false, "until": null}', 'with the switch off the screen does not offer it');
select throws_ok($$select pg_temp.make('client_a')$$, 'P0001', 'not_allowed', 'and nobody creates a link');
select tests.clear_authentication();
update private.ride_signal_settings set public_share_enabled = true;
select throws_ok($$select pg_temp.make('client_b')$$, 'P0001', 'not_allowed', 'another person does not');
select tests.clear_authentication();
select throws_ok($$select pg_temp.make('provider_a')$$, 'P0001', 'not_allowed', 'nor does the driver');
select tests.clear_authentication();
create temp table link as select pg_temp.make('client_a') as token;
grant select on link to anon;
select ok((select token ~ '^[a-f0-9]{64}$' from link), 'the passenger does');
select ok(not exists (select from private.ride_share_links s, link where s::text like '%' || link.token || '%'), 'the base keeps no link, only its hash');
select ok((select expires_at = created_at + interval '60 minutes' from private.ride_share_links), 'for 60 minutes');
select is((pg_temp.share() ->> 'until')::timestamptz, now() + interval '60 minutes', 'and the screen says until when');

-- ── What the link shows ──
select is(pg_temp.look((select token from link)) -> 'position', 'null'::jsonb, 'without a recent position the link still opens');
set local session_replication_role = replica;
insert into private.ride_observations (leg_id, latitude, longitude, accuracy_m, onboard, observed_at)
  values (pg_temp.leg(), -23.61789, -46.63456, 10, true, now() - interval '10 seconds');
set local session_replication_role = origin;
create temp table seen as select pg_temp.look((select token from link)) as v;
select is((select v -> 'driver' from seen), '{"name": "Nome", "model": "Sedã de Ensaio", "color": "silver", "plate": "XXX0A00"}', 'the first name and the car');
select is((select (v -> 'position') - 'at' from seen), '{"lat": -23.62, "lng": -46.63}', 'the position to about 1 km');
select is((select array_agg(k order by k) from seen, jsonb_object_keys(v) k),
  array['driver', 'expires_at', 'forecast', 'now', 'position', 'simulation', 'status'], 'and nothing else');
select ok((select (v ->> 'forecast')::timestamptz between now() - interval '1 minute' and now() + interval '30 minutes'
  and v ->> 'forecast' = to_jsonb(date_trunc('minute', (v ->> 'forecast')::timestamptz)) #>> '{}' from seen), 'the forecast to the minute');
select ok((select v::text !~ 'Silva|TESTE-01|Destino|Embarque|23\.61' from seen), 'no surname, number, address or exact place');
update private.ride_observations set observed_at = now() - interval '3 minutes' where leg_id = pg_temp.leg();
select is(pg_temp.look((select token from link)) -> 'position', 'null'::jsonb, 'a position of 3 minutes ago is not shown');

-- ── What ends it ──
savepoint shared;
select is(pg_temp.look(repeat('a', 64)), null, 'a link that never existed gives nothing');
select ok(pg_temp.look('x') is null and pg_temp.look(null) is null and pg_temp.look(upper((select token from link))) is null, 'nor does a malformed one');
update private.ride_share_links set created_at = now() - interval '61 minutes', expires_at = now() - interval '1 minute';
select is(pg_temp.look((select token from link)), null, 'nor one past its hour');
select is(pg_temp.share() -> 'until', 'null'::jsonb, 'and the screen knows');
rollback to shared;
select throws_ok($$select pg_temp.stop('client_b')$$, 'P0001', 'not_allowed', 'another person does not end it');
rollback to shared;
select pg_temp.make('client_a');
select is(pg_temp.stop('client_a'), true, 'the passenger ends all of them');
select ok(pg_temp.look((select token from link)) is null and pg_temp.share() -> 'until' = 'null', 'at once');
select is(pg_temp.stop('client_a'), false, 'and once');
rollback to shared;
update private.ride_signal_settings set public_share_until = now();
select is(pg_temp.look((select token from link)), null, 'the end of the switch ends the links already sent');
select is(pg_temp.stop('client_a'), true, 'and does not stop anybody from ending one');
rollback to shared;
update public.ride_legs set status = 'completed' where id = pg_temp.leg();
select ok(pg_temp.look((select token from link)) is null, 'the end of the trip does');
select is((select count(*)::int from private.ride_share_links), 0, 'and nothing is kept');
rollback to shared;
set local session_replication_role = replica;
update public.ride_legs set driver_id = tests.uid('client_b') where id = pg_temp.leg();
set local session_replication_role = origin;
select is(pg_temp.look((select token from link)), null, 'another driver ends it');
rollback to shared;
update private.ride_share_links set created_at = now() - interval '61 minutes', expires_at = now() - interval '1 minute';
select private.purge_ride_safety();
select is((select count(*)::int from private.ride_share_links), 0, 'the old ones are cleaned');
rollback to shared;

-- ── Limits ──
update private.ride_share_links set reads = 119, minute_at = now();
select ok(pg_temp.look((select token from link)) is not null, 'the reading number 120 of the minute is answered');
select throws_ok($$select pg_temp.look((select token from link))$$, 'P0001', 'rate_limited', 'the next one waits');
reset role;
update private.ride_share_links set minute_at = now() - interval '61 seconds';
select ok(pg_temp.look((select token from link)) is not null, 'and is answered in the next minute');
select is((select reads from private.ride_share_links), 1, 'which counts from the start');
insert into private.ride_share_links (token_hash, leg, issuer, driver_id, revoked_at)
  select sha256(n::text::bytea), pg_temp.leg(), tests.uid('client_a'), tests.uid('provider_a'), now() from generate_series(1, 11) n;
select throws_ok($$select pg_temp.make('client_a')$$, 'P0001', 'rate_limited', 'twelve links an hour, the ended ones included');
rollback to shared;

-- ── The switch ──
select tests.clear_authentication();
select ok(exists (select from private.expiring_items() where item = 'ride_signal_public_share' and days_left = 10), 'its end is announced');
select is(private.ride_domain_active('signal'), 2, 'it counts among what is on');
select is((select count(*)::int from jsonb_array_elements(private.ride_activation_live_signal('{}')) s where s ->> 'signal' = 'public_share' and (s ->> 'enabled')::boolean), 1, 'the release console lists it');
select is(private.ride_activation_disable_signal('{"target":{"signal":"public_share"}}') #>> '{after,enabled}', 'false', 'it is turned off alone');
select ok((select location_enabled from private.ride_signal_settings), 'without touching the others');
select is(private.ride_activation_apply_signal(jsonb_build_object('target', '{"signal":"public_share"}'::jsonb, 'evidence_ref', 'PARECER-248',
  'valid_until', now() - interval '1 minute')) ->> 'enabled', 'true', 'and on, by the approval');
select ok(not private.ride_public_share_on(), 'past its validity it no longer counts');
select is(private.expire_ride_signals(), 1, 'and the job turns it off');
select * from finish();
rollback;
