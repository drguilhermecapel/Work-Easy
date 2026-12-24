-- Plan DM-06: who may join the channel of a ride, what is sent to it, and the position "since the accept", per market
-- and off by default. Live-mode rules with fictitious data only, inside this transaction.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from unnest(array['private.ride_share_from_accept(public.ride_legs)', 'private.ride_live_topic(public.ride_legs)',
    'private.ride_live_deliver(text,text,jsonb)', 'private.ride_live_publish(uuid,text,jsonb)', 'private.install_ride_live_policy()',
    'private.forget_ride_live_messages()', 'private.ride_position_hook(uuid,uuid,jsonb)', 'private.ride_live_state()',
    'private.ride_activation_apply_live_position(jsonb)']) f, unnest(array['anon', 'authenticated', 'service_role']) r
  where has_function_privilege(r, f, 'execute')), 'nobody publishes or changes the rule from the app');
select ok(has_function_privilege('authenticated', 'public.ride_live_can_read(text)', 'execute')
  and not has_function_privilege('anon', 'public.ride_live_can_read(text)', 'execute'), 'only who signed in is checked for the channel');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r where has_table_privilege(r, 'private.ride_live_marks', 'select,insert,update,delete')),
  'the marks are closed');
select ok(private.ride_live_deliver('ride:x', 'state', '{}') is not null, 'sending never fails, with or without the realtime service');
select lives_ok($$select private.forget_ride_live_messages()$$, 'nor does the cleaning of what was sent');
select ok(not exists (select from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname <> 'ride_live_read' and qual ~ 'ride')
  and not exists (select from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'ride_live_read' and cmd <> 'SELECT'),
  'the policy of the channel is for reading only');

-- From here on, what would go to the service is written down
create temp table sent (n int generated always as identity, topic text, event text, payload jsonb);
create or replace function private.ride_live_deliver(p_topic text, p_event text, p_payload jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin insert into pg_temp.sent (topic, event, payload) values (p_topic, p_event, p_payload); return true; end $$;

insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Bairro A', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-246');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Bairro A');
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  values ('Bairro A', 'test-legal', 'test-privacy', 'test-ops', now() + interval '1 day', true, true, true);
update private.ride_deployment set environment = 'live';
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'live';
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online) values
  (tests.uid('provider_a'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true),
  (tests.uid('provider_b'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true);
set local session_replication_role = replica;
insert into public.rides (id, quote_id, environment, passenger_id) values
  ('24600000-0000-4000-8000-000000000001', gen_random_uuid(), 'live', tests.uid('client_a')),
  ('24600000-0000-4000-8000-000000000002', gen_random_uuid(), 'live', tests.uid('client_b'));
insert into public.ride_legs (id, ride_id, environment, seq, origin, destination, pickup_at, duration_minutes, slot, driver_slot, fare_cents, fee_cents, extras_cents, driver_cents, payer_id, tariff_id, driver_id, status)
  select ('24600000-0000-4000-8000-00000000001' || n)::uuid, ('24600000-0000-4000-8000-00000000000' || n)::uuid, 'live', 1, 'Bairro A', 'Bairro A', now() + make_interval(mins => 5 + 60 * (n - 1)), 15,
    tstzrange(now() + make_interval(mins => 5 + 60 * (n - 1)), now() + make_interval(mins => 20 + 60 * (n - 1))),
    tstzrange(now() + make_interval(mins => 60 * (n - 1)), now() + make_interval(mins => 25 + 60 * (n - 1))),
    1200, 120, 0, 1080, tests.uid(case n when 1 then 'client_a' else 'client_b' end),
    (select id from private.ride_tariffs where environment = 'live' order by valid_from desc limit 1), tests.uid('provider_a'), 'accepted'
    from generate_series(1, 2) n;
set local session_replication_role = origin;
create function pg_temp.leg() returns uuid language sql as $$select '24600000-0000-4000-8000-000000000011'::uuid$$;
create function pg_temp.topic() returns text language sql as $$select private.ride_live_topic(l) from public.ride_legs l where id = pg_temp.leg()$$;
create function pg_temp.reads(who text) returns boolean language plpgsql as $$
declare v boolean; v_topic text := pg_temp.topic();
begin perform tests.authenticate_as(who); v := public.ride_live_can_read(v_topic); perform tests.clear_authentication(); return v; end $$;
create function pg_temp.sees(who text) returns jsonb language plpgsql as $$
declare v jsonb;
begin perform tests.authenticate_as(who); v := public.ride_progress('24600000-0000-4000-8000-000000000011'); perform tests.clear_authentication(); return v; end $$;
create function pg_temp.moves(p_to text) returns void language sql as $$
  insert into private.ride_events (actor_id, operation_key, leg_id, action, from_status, to_status, at)
    select tests.uid('provider_a'), gen_random_uuid(), id, p_to, status, p_to, now() - interval '1 minute' from public.ride_legs where id = pg_temp.leg();
  set local session_replication_role = replica;
  update public.ride_legs set status = p_to where id = pg_temp.leg();
  set local session_replication_role = origin $$;
create function pg_temp.point(p_seconds int, p_lat float8 default -23.61) returns void language sql as $$
  insert into private.ride_driver_positions (driver_id, environment, market, area, lat, lng, accuracy_m, heading, observed_at)
    values (tests.uid('provider_a'), 'live', 'sao-paulo', 'Bairro A', p_lat, -46.63, 10, 90, now() - make_interval(secs => p_seconds))
    on conflict (driver_id) do update set lat = excluded.lat, observed_at = excluded.observed_at $$;
create function pg_temp.hook(p_seconds int) returns bigint language plpgsql as $$
begin
  perform private.ride_position_hook(tests.uid('provider_a'), pg_temp.leg(), jsonb_build_object('at', now() - make_interval(secs => p_seconds), 'lat', -23.61, 'lng', -46.63, 'heading', 400));
  return (select count(*) from pg_temp.sent where event = 'position');
end $$;

-- ── Who may join ──
select is(pg_temp.reads('client_a'), true, 'the passenger joins the channel of the ride');
select is(pg_temp.reads('provider_a'), true, 'and so does its driver');
select is(pg_temp.reads('client_b'), false, 'another passenger does not');
select is(pg_temp.reads('provider_b'), false, 'nor does another driver');
select is(pg_temp.reads('admin'), false, 'nor does an administrator');
select tests.authenticate_as('client_a');
select is(public.ride_live_can_read('ride:' || pg_temp.leg()), false, 'a name made up from the ride alone is refused');
select is(public.ride_live_can_read(t), false, 'and so is ' || coalesce(t, 'an empty name'))
  from unnest(array['inbox:x', 'ride:x:y', 'ride:24600000-0000-4000-8000-000000000099:00000000', '']) t;
select tests.clear_authentication();
create temp table before as select pg_temp.topic() as topic;
grant select on before to authenticated;
set local session_replication_role = replica;
update public.ride_legs set driver_id = tests.uid('provider_b') where id = pg_temp.leg();
set local session_replication_role = origin;
select ok((select topic <> pg_temp.topic() from before), 'another driver, another channel');
select tests.authenticate_as('provider_a');
select is(public.ride_live_can_read((select topic from before)), false, 'who left the ride loses the old one');
select tests.clear_authentication();
set local session_replication_role = replica;
update public.ride_legs set driver_id = tests.uid('provider_a') where id = pg_temp.leg();
set local session_replication_role = origin;

-- ── Off, as today ──
update private.ride_signal_settings set location_enabled = true;
select is(pg_temp.sees('client_a') -> 'topic', 'null'::jsonb, 'with the live updates off there is no channel to join');
select pg_temp.moves('accepted');
select is((select count(*) from sent), 0::bigint, 'and nothing is sent');
update public.platform_settings set value = 'true' where key = 'live_updates_enabled';
select is(pg_temp.sees('client_a') ->> 'topic', pg_temp.topic(), 'with them on, the passenger learns the name of the channel');
select is(pg_temp.sees('admin') -> 'topic', 'null'::jsonb, 'an administrator does not');
select pg_temp.point(5);
select is(pg_temp.sees('client_a') -> 'position', 'null'::jsonb, 'without the rule of the market, no position after the accept');
select pg_temp.moves('arriving');
insert into private.ride_observations values (pg_temp.leg(), now() - interval '3 seconds', -23.62, -46.63, 10, false);
select is(pg_temp.sees('client_a') -> 'position', 'null'::jsonb, 'nor on the way');
select is(pg_temp.hook(2), 0::bigint, 'and none is sent');
select is((select payload - 'at' from sent where event = 'state' order by n desc limit 1), '{"status": "arriving"}', 'only the change of state is');
select is((select array_agg(distinct topic) from sent), array[pg_temp.topic()], 'to the channel of this ride');

-- ── Since the accept ──
insert into private.ride_market_dispatch (environment, market, share_from_accept, share_until) values ('live', 'sao-paulo', true, now() + interval '1 day');
select is(pg_temp.sees('client_a') -> 'position' ->> 'lat', '-23.62', 'with it, the passenger sees the last position on the way');
select pg_temp.point(1);
select is((pg_temp.sees('client_a') -> 'position') - 'at', '{"lat": -23.61, "lng": -46.63, "heading": 90}', 'the fresher one of the shift included');
select is(pg_temp.sees('provider_a') -> 'position', 'null'::jsonb, 'the driver receives no position');
select pg_temp.point(90);
select is(pg_temp.sees('client_a') -> 'position' ->> 'lat', '-23.62', 'the newest wins');
delete from private.ride_observations;
select pg_temp.point(121);
select is(pg_temp.sees('client_a') -> 'position', 'null'::jsonb, 'and after 2 minutes nothing is shown');
select pg_temp.point(70);
select is(pg_temp.sees('client_a') -> 'position', 'null'::jsonb, 'where the driver was before accepting is not shown');
select is(pg_temp.hook(3), 1::bigint, 'a position is sent');
select is((select payload - 'at' from sent where event = 'position'), '{"status": "arriving", "lat": -23.61, "lng": -46.63, "heading": null, "eta": null, "forecast": null}',
  'with where, when and the state; no name, no plate, no address');
select is(pg_temp.hook(2), 1::bigint, 'not twice within 4 seconds');
update private.ride_live_marks set sent_at = now() - interval '4 seconds';
select is(pg_temp.hook(3), 1::bigint, 'nor an older one');
select is(pg_temp.hook(1), 2::bigint, 'the next one goes after 4 seconds');
insert into private.ride_pickup_arrivals (leg_id) values (pg_temp.leg());
select ok((select payload ? 'arrived_at' from sent order by n desc limit 1), 'the arrival at the pickup is told');
update private.ride_market_dispatch set share_until = now();
update private.ride_live_marks set sent_at = now() - interval '4 seconds';
select is(pg_temp.hook(0), 2::bigint, 'when the validity ends nothing else is sent');
select pg_temp.point(1);
select is(pg_temp.sees('client_a') -> 'position', 'null'::jsonb, 'nor shown');
update private.ride_market_dispatch set share_until = null;

-- ── A ride accepted for later, or during another one ──
create function pg_temp.shares(p uuid) returns boolean language sql as $$select private.ride_share_from_accept(l) from public.ride_legs l where id = p$$;
select is(pg_temp.shares('24600000-0000-4000-8000-000000000012'), false, 'the next ride does not show where the current passenger is');
select pg_temp.moves('boarded');
select is(pg_temp.shares(pg_temp.leg()), true, 'the one under way is shared');
select is(pg_temp.reads('client_a'), true, 'and its channel stays open until the end');
select pg_temp.moves('completed');
select is(pg_temp.reads('client_a') or pg_temp.reads('provider_a'), false, 'which closes it for both');
select is(pg_temp.sees('client_a') - 'eta', '{"status": "completed", "position": null, "topic": null, "simulation": false}', 'and nothing is left to follow');
select is((select payload ->> 'status' from sent order by n desc limit 1), 'completed', 'the end is told');
select is(pg_temp.shares('24600000-0000-4000-8000-000000000012'), false, 'a ride for later waits for the 30 minutes before it');
set local session_replication_role = replica;
update public.ride_legs set pickup_at = now() + interval '20 minutes' where id = '24600000-0000-4000-8000-000000000012';
set local session_replication_role = origin;
select is(pg_temp.shares('24600000-0000-4000-8000-000000000012'), true, 'then it is shared');

-- The app of the driver sends it from the accept too
update private.ride_market_dispatch set mode = 'proximity';
-- The approval of a driver in the live network has rules of its own (test 149)
create or replace function private.ride_driver_valid(p_driver uuid, p_day date) returns boolean language sql stable security definer set search_path = '' as
  $$ select exists (select from public.ride_drivers d where d.id = p_driver and d.status = 'approved' and d.valid_until >= p_day) $$;
delete from sent;
select tests.authenticate_as('provider_a');
select ok(public.driver_go_online(-23.61, -46.63, 10, 'android', true) @> '{"online": true}', 'the driver is online');
select is(public.ride_can_transmit('24600000-0000-4000-8000-000000000012'), true, 'and may send the position of a ride just accepted');
select tests.clear_authentication();
update private.ride_driver_presence set heartbeat_at = now() - interval '4 seconds';
select tests.authenticate_as('provider_a');
select is(public.driver_heartbeat(now() - interval '6 seconds', -23.61, -46.63, 10, 45) -> 'leg' ->> 'status', 'accepted', 'the heartbeat belongs to the ride');
select tests.clear_authentication();
select is((select payload ->> 'heading' from sent where event = 'position' and topic like 'ride:24600000-0000-4000-8000-000000000012:%'), '45', 'and goes to its channel');
update private.ride_live_marks set sent_at = now() - interval '4 seconds';
select tests.authenticate_as('provider_a');
select is(public.ride_send_position('24600000-0000-4000-8000-000000000012', now(), -23.611, -46.63, 10), true, 'the older way of sending works the same');
select tests.clear_authentication();
select is((select count(*) from sent where event = 'position'), 2::bigint, 'and goes to the channel as well');
update private.ride_market_dispatch set share_from_accept = false;
select tests.authenticate_as('provider_a');
select is(public.ride_can_transmit('24600000-0000-4000-8000-000000000012'), false, 'with the rule off, not before leaving for the pickup');
select tests.clear_authentication();

-- ── Turning it on: evidence, validity and two administrators ──
delete from private.ride_market_dispatch;
select tests.create_user('admin_b', 'Admin B');
insert into public.admins (user_id) values (tests.uid('admin_b'));
create function pg_temp.propose(p_key text) returns uuid language sql as $$
  select (public.admin_ride_activation_propose(md5(p_key)::uuid, 'live_position', '{"market": "sao-paulo"}', '{}', 'PAR-2026-06', now() + interval '60 days') ->> 'id')::uuid$$;
update private.ride_signal_settings set location_enabled = false;
select tests.authenticate_as('admin');
select throws_ok($$select pg_temp.propose('sem-posicao')$$, 'P0001', 'ride_feature_disabled', 'not before the position of the drivers');
select tests.clear_authentication();
update private.ride_signal_settings set location_enabled = true;
select tests.authenticate_as('admin');
select pg_temp.propose('certa') as proposal \gset
select throws_ok(format('select public.admin_ride_activation_decide(%L, %L, true, null)', md5('eu')::uuid, :'proposal'), 'P0001', null, 'who proposes does not approve');
select tests.authenticate_as('admin_b');
select lives_ok(format('select public.admin_ride_activation_decide(%L, %L, true, null)', md5('outra')::uuid, :'proposal'), 'another administrator does');
select tests.clear_authentication();
select is((select share_from_accept || ' ' || mode || ' ' || share_ref from private.ride_market_dispatch), 'true areas PAR-2026-06', 'on, and the dispatch of the market stays as it was');
select is(private.ride_domain_active('live_position'), 1, 'and counted in "what is on"');
select is((select days_left from private.expiring_items(now() + interval '53 days') where item = 'ride_live_position'), 7, 'the end of the validity is announced');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_ride_activation_disable(md5('parar')::uuid, 'live_position', '{"market": "sao-paulo"}', 'Teste de parada')$$, 'one administrator turns it off');
select tests.clear_authentication();
select is(private.ride_live_position_state('sao-paulo') ->> 'enabled', 'false', 'at once');
select * from finish();
rollback;
