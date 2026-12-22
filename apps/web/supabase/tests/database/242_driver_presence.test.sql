-- Plan DM-02: going online by the app, the heartbeat, the consent and the sweep of who went silent. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['ride_location_consents', 'ride_driver_presence']) t
  where has_table_privilege(r, 'private.' || t, 'select,insert,update,delete')), 'no role of the app reads or writes the tables');
select ok(not exists (select from unnest(array['public.driver_presence()', 'public.driver_go_offline(boolean)',
  'public.driver_go_online(double precision,double precision,double precision,text,boolean)',
  'public.driver_heartbeat(timestamptz,double precision,double precision,double precision,double precision,double precision)']) f
  where has_function_privilege('anon', f, 'execute') or not has_function_privilege('authenticated', f, 'execute')), 'only who signed in calls the functions');
select ok(not has_function_privilege('authenticated', 'private.ride_presence_sweep()', 'execute'), 'nobody sweeps from the app');

-- ── A live network, two approved drivers (one per environment rule) and one not approved ──
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Bairro A', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-242'),
  ('live', 'Bairro B', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-242');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Bairro A'), ('live', 'sao-paulo', 'Bairro B');
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  values ('Bairro A', 'test-legal', 'test-privacy', 'test-ops', now() + interval '1 day', true, true, true);
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment in ('live', 'simulation');
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by) values
  (tests.uid('provider_a'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin')),
  (tests.uid('provider_b'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'));
insert into public.ride_drivers (id, environment, vehicle, status) values (tests.uid('provider_c'), 'live', 'sedan', 'pending');
create function pg_temp.online(who text) returns boolean language sql as $$ select online from public.ride_drivers where id = tests.uid(who) $$;
create function pg_temp.silent(who text, seconds int) returns void language sql as
  $$ update private.ride_driver_presence set heartbeat_at = now() - make_interval(secs => seconds) where driver_id = tests.uid(who) $$;

select tests.authenticate_as('provider_a');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android', true)$$, 'P0001', 'location_disabled', 'the simulation refuses the GPS of a device');
select tests.clear_authentication();
set local session_replication_role = replica;
update private.ride_deployment set environment = 'live';
set local session_replication_role = origin;
-- The approval of a driver in the live network has rules of its own (test 149); here only what depends on it matters
create or replace function private.ride_driver_valid(p_driver uuid, p_day date) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select from public.ride_drivers d where d.id = p_driver and d.status = 'approved' and d.valid_until >= p_day) $$;

update private.ride_signal_settings set location_enabled = false;
select tests.authenticate_as('provider_a');
select is(public.driver_presence() ->> 'available', 'false', 'with the location off there is no button');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android', true)$$, 'P0001', 'location_disabled', 'and no going online');
select tests.clear_authentication();
update private.ride_signal_settings set location_enabled = true;

-- ── Refusals, each with its name ──
select tests.authenticate_as('provider_a');
select is(public.driver_presence() - 'shift_until', '{"available":true,"consented":false,"online":false}'::jsonb, 'now the button exists');
select throws_ok($$select public.driver_go_online(-10, -46.63, 10, 'android', true)$$, 'P0001', 'area_not_served', 'outside every area');
select throws_ok($$select public.driver_go_online(-23.65, -46.64, 10, 'android', true)$$, 'P0001', 'area_not_served', 'an area without authorization');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android', true)$$, 'P0001', 'area_not_served', 'by areas, one without a declared way to the passenger');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 900, 'android', true)$$, 'P0001', 'location_imprecise', 'a position too vague');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'web', true)$$, 'P0001', 'invalid_input', 'only the app');
select throws_ok($$select public.ride_set_online(true)$$, 'P0001', 'driver_shift_required', 'the older button still asks for a shift');
select tests.authenticate_as('provider_c');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android', true)$$, 'P0001', 'driver_ineligible', 'who is not approved');
select tests.authenticate_as('client_a');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android', true)$$, 'P0001', 'driver_ineligible', 'who does not drive');
select ok(public.driver_presence() is null, 'and has no button');
select tests.clear_authentication();
insert into private.ride_market_dispatch (environment, market, mode) values ('live', 'sao-paulo', 'proximity');
select tests.authenticate_as('provider_a');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android')$$, 'P0001', 'location_consent_required', 'not before the consent');
select tests.clear_authentication();
select is((select count(*) from private.ride_driver_shifts where driver_id = tests.uid('provider_a')), 0::bigint, 'a refusal leaves no shift');

-- ── One call ──
select tests.authenticate_as('provider_a');
select ok(public.driver_go_online(-23.61, -46.63, 10, 'android', true) @> '{"online":true,"area":"Bairro A","position":"stored","next_seconds":12}', 'one call puts the driver online');
select ok(public.driver_go_online(-23.61, -46.63, 10, 'android') @> '{"online":true}', 'touching again changes nothing');
select ok(public.driver_presence() @> '{"online":true,"consented":true}', 'the button knows');
select tests.clear_authentication();
select ok(pg_temp.online('provider_a'), 'online');
select ok((select count(*) = 1 and bool_and(upper(period) - lower(period) = interval '12 hours' and area = 'Bairro A')
  from private.ride_driver_shifts where driver_id = tests.uid('provider_a')), 'with one shift of 12 hours');
select ok((select lat = -23.61 and area = 'Bairro A' and market = 'sao-paulo' from private.ride_driver_positions where driver_id = tests.uid('provider_a')), 'and the position');
select is((select version || platform from private.ride_location_consents where driver_id = tests.uid('provider_a')), private.ride_location_consent_version() || 'android', 'and the consent on record');

-- ── Heartbeats ──
select tests.authenticate_as('provider_a');
select is(public.driver_heartbeat(now(), -23.62, -46.63, 10) ->> 'position', 'discarded', 'less than 3 seconds later is discarded');
select tests.clear_authentication();
select is((select lat from private.ride_driver_positions where driver_id = tests.uid('provider_a')), -23.61::float8, 'and changes nothing');
select pg_temp.silent('provider_a', 12);
update private.ride_driver_positions set observed_at = now() - interval '12 seconds', seen_at = now() - interval '12 seconds';
select tests.authenticate_as('provider_a');
select is(public.driver_heartbeat(now() - interval '2 seconds', -23.62, -46.63, 10, 90, 8),
  '{"online":true,"next_seconds":12,"position":"stored","offer":null,"leg":null}'::jsonb, 'the next one is stored');
select tests.clear_authentication();
select ok((select lat = -23.62 and heading = 90 and speed_mps = 8 and seen_at = now() from private.ride_driver_positions where driver_id = tests.uid('provider_a')), 'with direction and speed');
create function pg_temp.beat(at timestamptz, lat float8, accuracy float8) returns text language plpgsql as $$
declare v text;
begin
  perform pg_temp.silent('provider_a', 12);
  update private.ride_driver_positions set seen_at = now() - interval '12 seconds';
  perform tests.authenticate_as('provider_a');
  v := public.driver_heartbeat(at, lat, -46.63, accuracy) ->> 'position';
  perform tests.clear_authentication();
  return v || case when (select heartbeat_at = now() from private.ride_driver_presence where driver_id = tests.uid('provider_a')) then ', alive' else '' end
    || coalesce((select case when seen_at = now() then ', fresh' else ', old' end from private.ride_driver_positions where driver_id = tests.uid('provider_a')), ', no position');
end $$;
select is(pg_temp.beat(now() - interval '31 seconds', -23.62, 10), 'stale, alive, old', 'an old measurement does not pass for a recent one');
select is(pg_temp.beat(now() + interval '1 hour', -23.62, 10), 'stale, alive, old', 'nor does a wrong clock');
select is(pg_temp.beat(now(), -23.62, 900), 'imprecise, alive, old', 'nor a vague one');
select is(pg_temp.beat(null, null, null), 'none, alive, old', 'without GPS the app is still alive');
select is(pg_temp.beat(now(), -10, 10), 'outside, alive, no position', 'out of the areas nobody calls');
select is(pg_temp.beat(now(), -23.61, 10), 'stored, alive, fresh', 'and back again');
select tests.authenticate_as('provider_b');
select is(public.driver_heartbeat(now(), -23.605, -46.63, 10), '{"online":false,"reason":"other"}'::jsonb, 'who is not online is told so');
select tests.clear_authentication();
select is((select lat from private.ride_driver_positions where driver_id = tests.uid('provider_a')), -23.61::float8, 'and touches nobody else''s position');
select is((select count(*) from private.ride_driver_positions where driver_id = tests.uid('provider_b')), 0::bigint, 'nor writes one');

-- The notice of a new offer does not expire in the middle of a shift
insert into private.ride_devices (driver_id, transport, token, expires_at) values (tests.uid('provider_a'), 'android', 'ficticio-ficticio-ficticio', now() + interval '1 hour');
select is(pg_temp.beat(now(), -23.61, 10), 'stored, alive, fresh', 'a heartbeat');
select ok((select expires_at > now() + interval '7 hours' from private.ride_devices where driver_id = tests.uid('provider_a')), 'renews the device');

-- ── The sweep ──
select pg_temp.silent('provider_a', 170);
select is(private.ride_presence_sweep(), 0, 'before 180 seconds nobody leaves');
select pg_temp.silent('provider_a', 181);
create temp table ride (leg uuid);
set local session_replication_role = replica;
insert into public.rides (id, quote_id, environment, passenger_id) values ('24200000-0000-4000-8000-000000000001', gen_random_uuid(), 'live', tests.uid('client_a'));
with l as (insert into public.ride_legs (ride_id, environment, seq, origin, destination, pickup_at, duration_minutes, slot, driver_slot, fare_cents, fee_cents, extras_cents, driver_cents, payer_id, tariff_id, driver_id, status)
  values ('24200000-0000-4000-8000-000000000001', 'live', 1, 'Bairro A', 'Bairro A', now(), 20, tstzrange(now(), now() + interval '20 minutes'),
    tstzrange(now(), now() + interval '20 minutes'), 2000, 200, 0, 1800, tests.uid('client_a'), gen_random_uuid(), tests.uid('provider_a'), 'boarded') returning id)
insert into ride select id from l;
set local session_replication_role = origin;
select is(private.ride_presence_sweep(), 0, 'nor during a ride');
select tests.authenticate_as('provider_a');
select ok(public.driver_heartbeat(now(), -23.61, -46.63, 10) @> jsonb_build_object('next_seconds', 5, 'leg', jsonb_build_object('status', 'boarded')), 'on a ride the pace is faster');
select tests.clear_authentication();
select is((select count(*) from private.ride_observations where leg_id = (select leg from ride) and onboard), 1::bigint, 'and the ride keeps a sample');
select is(pg_temp.beat(now() + interval '10 seconds', -23.61, 10), 'stored, alive, fresh', 'another heartbeat 10 seconds later');
select is((select count(*) from private.ride_observations where leg_id = (select leg from ride)), 1::bigint, 'keeps no second sample before 15');
set local session_replication_role = replica;
update public.ride_legs set status = 'completed' where id = (select leg from ride);
set local session_replication_role = origin;
select pg_temp.silent('provider_a', 181);
select is(private.ride_presence_sweep(), 1, 'after the ride, 180 seconds of silence take the driver off');
select ok(not pg_temp.online('provider_a') and not exists (select from private.ride_driver_positions where driver_id = tests.uid('provider_a')), 'offline and without a position');
select is((select count(*) from private.ride_driver_shifts where driver_id = tests.uid('provider_a')), 0::bigint, 'the rest of the shift is given back');
select tests.authenticate_as('provider_a');
select is(public.driver_heartbeat(now(), -23.61, -46.63, 10), '{"online":false,"reason":"silence"}'::jsonb, 'and the app learns why');

-- ── Coming back and leaving ──
select ok(public.driver_go_online(-23.61, -46.63, 10, 'android') @> '{"online":true}', 'coming back asks for no new consent');
select is(public.driver_go_offline(), '{"online":false}'::jsonb, 'one touch leaves');
select is(public.driver_heartbeat(now(), -23.61, -46.63, 10) ->> 'reason', 'driver', 'a late heartbeat does not bring the driver back');
select tests.clear_authentication();
select ok(not pg_temp.online('provider_a') and not exists (select from private.ride_driver_positions where driver_id = tests.uid('provider_a')), 'nothing of the position is left');

-- A declared shift is used and kept
insert into private.ride_driver_shifts (driver_id, area, period) values (tests.uid('provider_a'), 'Bairro A', tstzrange(now() - interval '1 hour', now() + interval '1 hour', '[)'));
select tests.authenticate_as('provider_a');
select is((public.driver_go_online(-23.61, -46.63, 10, 'android') ->> 'shift_until')::timestamptz, now() + interval '1 hour', 'a declared shift is the one in force');
select tests.clear_authentication();
update private.ride_driver_shifts set period = tstzrange(now() - interval '2 hours', now() - interval '1 second', '[)') where driver_id = tests.uid('provider_a');
select is(private.ride_presence_sweep(), 1, 'the end of the shift takes the driver off');
select is((select end_reason from private.ride_driver_presence where driver_id = tests.uid('provider_a')), 'shift', 'for that reason');
select is((select count(*) from private.ride_driver_shifts where driver_id = tests.uid('provider_a')), 1::bigint, 'and a declared shift is not erased');

-- Who went online by the older button is not swept
insert into private.ride_driver_shifts (driver_id, area, period) values (tests.uid('provider_b'), 'Bairro A', tstzrange(now(), now() + interval '1 hour', '[)'));
select tests.authenticate_as('provider_b');
select lives_ok($$select public.ride_set_online(true)$$, 'the older button still works');
select tests.clear_authentication();
select is(private.ride_presence_sweep(), 0, 'and nobody waits for its heartbeat');

-- ── Withdrawing the consent, the copy of the data and the deleted account ──
select tests.authenticate_as('provider_a');
select lives_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android')$$, 'online again');
select ok(public.ride_export_my_data() -> 'driver_last_position' ->> 'area' = 'Bairro A' and jsonb_array_length(public.ride_export_my_data() -> 'location_consents') = 1
  and public.ride_export_my_data() -> 'driver_presence' ->> 'platform' = 'android', 'the copy of the data has the position, the presence and the consent');
select lives_ok($$select public.driver_go_offline(true)$$, 'withdrawing goes offline');
select throws_ok($$select public.driver_go_online(-23.61, -46.63, 10, 'android')$$, 'P0001', 'location_consent_required', 'and asks again');
select tests.authenticate_as('provider_b');
select ok(jsonb_array_length(public.ride_export_my_data() -> 'location_consents') = 0, 'nobody gets the data of another');
select tests.clear_authentication();
update public.profiles set deleted_at = now() where id = tests.uid('provider_a');
select ok(not exists (select from private.ride_driver_presence where driver_id = tests.uid('provider_a'))
  and not exists (select from private.ride_location_consents where driver_id = tests.uid('provider_a')), 'a deleted account leaves neither');
select is((select schedule from cron.job where jobname = 'workeasy-driver-presence'), '30 seconds', 'the sweep runs every 30 seconds');
select * from finish();
rollback;
