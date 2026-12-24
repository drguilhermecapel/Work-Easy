-- Plan DM-05: what the sender takes for the driver's phone, the notices of a ride that changed, "offer seen" and the
-- privacy item "value and destination in the offer". Live-mode rules with fictitious data only, inside this transaction.
begin;
select no_plan();
select tests.setup_fixture();
create temp table c245 (k text primary key, id uuid);
grant select, insert on c245 to authenticated;
grant select on c245 to service_role;
create function pg_temp.c(p text) returns uuid language sql as $$select id from c245 where k = p$$;
create function pg_temp.offers() returns jsonb language sql as $$select public.ride_dashboard() -> 'offers'$$;
create function pg_temp.claims() returns text language sql as
  $$select coalesce(string_agg(kind || ':' || transport, ' ' order by kind, transport), '') from public.claim_ride_offer_alerts()$$;

select ok(private.ride_offer_details_on(), 'the demonstration always shows the whole offer');

update private.ride_deployment set environment = 'live';
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'live';
insert into private.ride_area_authorizations (area, legal_ref, privacy_ref, ops_ref, until_at, quote_enabled, dispatch_enabled, monetization_enabled)
  select a, 'ficticio', 'ficticio', 'ficticio', now() + interval '1 day', true, true, true from unnest(array['Bairro A', 'Bairro B']) a;
insert into private.ride_approach_routes (environment, origin_area, destination_area, minutes, meters, reference, valid_until)
  values ('live', 'Bairro A', 'Bairro A', 6, 1500, 'DOC-245-APPROACH', now() + interval '1 day');
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into private.ride_receipt_policy values ('live', 'ficticio', 7, true, now() + interval '1 day');
insert into private.ride_dossier_policy (approval_ref, privacy_version, until_at, retention_days) values ('ficticio', 'test', now() + interval '1 day', 7);
update private.ride_signal_settings set location_enabled = true;
insert into public.admins (user_id) values (tests.create_user('apoio_245', 'Suplente de ensaio'));
with pilot as (
  insert into private.ride_pilot (period, approved_ref, budget_cents)
    values (tstzrange(now() - interval '10 minutes', now() + interval '3 hours'), 'ficticio', 100000) returning id, period
), coverage as (
  insert into private.ride_coverage (pilot, period, lead_id, backup_id)
    select id, period, tests.uid('admin'), tests.uid('apoio_245') from pilot returning id
)
insert into private.ride_support_channels (coverage_id, channel, address, team, verified_ref)
  select id, 'email', 'plantao@example.test', 'Equipe de ensaio', 'ficticio' from coverage;

select tests.authenticate_as('client_b');
select public.ride_apply_driver('compact');
insert into c245 values ('dossier', public.ride_begin_dossier('Nome Fictício', 'XXX0A00', 'Sedã de Ensaio', 'TESTE-01', 'test'));
select tests.clear_authentication();
insert into storage.objects (bucket_id, name)
  select 'ride-driver-files', tests.uid('client_b') || '/' || pg_temp.c('dossier') || '/' || kind || '-' || gen_random_uuid() || '.jpg'
    from unnest(array['driver_photo', 'vehicle_photo', 'driver_license', 'municipal_permit', 'vehicle_license', 'vehicle_certificate', 'insurance']) kind;
select public.ride_dossier_attach(tests.uid('client_b'), pg_temp.c('dossier'), split_part(split_part(name, '/', 3), '-', 1), name)
  from storage.objects where bucket_id = 'ride-driver-files' and split_part(name, '/', 2) = pg_temp.c('dossier')::text;
select tests.authenticate_as('client_b');
select public.ride_submit_dossier(pg_temp.c('dossier'));
select tests.authenticate_as('admin');
select public.ride_decide_dossier(pg_temp.c('dossier'), true, current_date + 2, current_date + 3, current_date + 4, '');
select tests.authenticate_as('client_b');
select public.ride_configure_shift('Bairro A', now(), now() + interval '3 hours');
select public.ride_set_online(true);

-- ── The address of the phone ──
select throws_ok($$select public.ride_device('android', 'ficticio-ficticio-245', true)$$, 'P0001', 'push_disabled', 'no address is kept while the notice is off');
select tests.clear_authentication();
update private.ride_signal_settings set push_enabled = true;
insert into public.ride_drivers (id, environment, vehicle, status, online) values (tests.uid('provider_c'), 'live', 'sedan', 'pending', false);
insert into private.ride_devices (driver_id, transport, token, expires_at)
  values (tests.uid('provider_c'), 'android', 'ficticio-ficticio-245', now() + interval '20 days');
select tests.authenticate_as('client_b');
select lives_ok($$select public.ride_device('android', 'ficticio-ficticio-245', true)$$, 'a phone used before by a driver who is offline is registered');
select tests.clear_authentication();
select is((select array_agg(driver_id) from private.ride_devices), array[tests.uid('client_b')], 'and stops calling the previous one');
select ok((select expires_at between now() + interval '29 days' and now() + interval '31 days' from private.ride_devices), 'the address lasts 30 days');

-- ── One offer ──
create function pg_temp.measured(p text, p_label text) returns void language plpgsql as $$
declare v uuid;
begin
  perform tests.authenticate_as('client_a');
  v := (public.ride_prepare_route(gen_random_uuid(), null, 'Bairro A', 'Bairro B', '{"label":"Rua Ficticia 1","lat":-23.60,"lng":-46.64}',
    jsonb_build_object('label', p_label, 'lat', -23.61, 'lng', -46.65), null) ->> 'id')::uuid;
  insert into c245 values (p, v);
  perform tests.authenticate_as('admin');
  perform public.ride_claim_route(v);
  perform public.ride_verify_route(v, 3000, 15, 'ficticio/mapa');
  perform tests.clear_authentication();
end $$;
select pg_temp.measured('route', 'Rua Ficticia 2');
update private.ride_dispatch_rules set enabled = true where environment = 'live';
select tests.authenticate_as('client_a');
insert into c245 select 'quote', (public.ride_quote(gen_random_uuid(), null, null, jsonb_build_array(jsonb_build_object(
  'origin', 'Bairro A', 'destination', 'Bairro B', 'payer', 'passenger', 'route_id', pg_temp.c('route')))) ->> 'id')::uuid;
insert into c245 select 'ride', (public.ride_consent(pg_temp.c('quote'), true) ->> 'ride_id')::uuid;
select tests.clear_authentication();
insert into c245 select 'leg', id from public.ride_legs where ride_id = pg_temp.c('ride');
select is((select count(*)::int from private.ride_driver_offers where leg_id = pg_temp.c('leg') and state = 'offered'), 1, 'the ride is offered to the driver');

savepoint offered;
select ok((select kind = 'offer' and notice is null and leg = pg_temp.c('leg') and token = 'ficticio-ficticio-245'
    and expires_at = (select o.expires_at from private.ride_driver_offers o where o.leg_id = pg_temp.c('leg'))
  from public.claim_ride_offer_alerts()), 'the sender receives the leg, the address and the validity of the offer');
select is(pg_temp.claims(), '', 'and does not take the same offer twice');
rollback to offered;
update public.ride_drivers set online = false where id = tests.uid('client_b');
select is(pg_temp.claims(), '', 'a driver who is offline is not called');
rollback to offered;
update private.ride_devices set expires_at = now();
select is(pg_temp.claims(), '', 'nor is an address past its validity');
rollback to offered;
update private.ride_signal_settings set push_enabled = false;
select is(pg_temp.claims(), '', 'nor anybody with the notice off');
rollback to offered;
select is((select array_agg(k order by k) from (select jsonb_object_keys(to_jsonb(a)) as k from public.claim_ride_offer_alerts() a) x),
  array['attempt', 'device', 'expires_at', 'kind', 'leg', 'notice', 'token', 'transport'], 'no value, place or name goes to the sender');
rollback to offered;

-- ── Value and destination in the offer ──
select tests.authenticate_as('client_b');
select ok((public.ride_dashboard() ->> 'now')::timestamptz between now() and clock_timestamp(), 'the panel tells the time of the server');
select ok(pg_temp.offers() -> 0 ->> 'origin' = 'Bairro A' and (pg_temp.offers() -> 0 ->> 'approach_minutes')::int = 6
  and pg_temp.offers() -> 0 ->> 'expires_at' is not null, 'the offer says where to pick up and until when');
select ok(not exists (select from unnest(array['destination', 'driver_cents', 'trip_minutes', 'trip_meters', 'cost_cents']) k
  where pg_temp.offers() -> 0 ->> k is not null), 'value, destination and size of the trip wait for the signal');
select ok(public.driver_opportunities()::text !~ 'Bairro B' and public.driver_opportunities() -> 0 ->> 'driver_cents' is null, 'and the list of opportunities follows it');
select tests.clear_authentication();
update private.ride_signal_settings set offer_details_enabled = true, offer_details_ref = 'PARECER-245', offer_details_until = now() + interval '10 days';
select tests.authenticate_as('client_b');
select ok(pg_temp.offers() -> 0 ->> 'destination' = 'Bairro B' and (pg_temp.offers() -> 0 ->> 'driver_cents')::int > 0
  and (pg_temp.offers() -> 0 ->> 'trip_meters')::int = 3000, 'with the signal on the driver sees them');
select ok(pg_temp.offers()::text !~ 'Rua Ficticia', 'and never the exact address');
select tests.clear_authentication();
select ok(exists (select from private.expiring_items() where item = 'ride_signal_offer_details' and days_left = 10), 'the end of the signal is announced');
select is((select count(*)::int from jsonb_array_elements(private.ride_activation_live_signal('{}')) s where s ->> 'signal' = 'offer_details' and (s ->> 'enabled')::boolean), 1, 'the release console lists it');
select is(private.ride_activation_disable_signal('{"target":{"signal":"offer_details"}}') #>> '{after,enabled}', 'false', 'it is turned off alone');
select ok((select push_enabled and location_enabled from private.ride_signal_settings), 'without touching the others');
select is(private.ride_activation_apply_signal(jsonb_build_object('target', '{"signal":"offer_details"}'::jsonb, 'evidence_ref', 'PARECER-245',
  'valid_until', now() - interval '1 minute')) ->> 'enabled', 'true', 'and on, by the approval');
select ok(not private.ride_offer_details_on(), 'past its validity it no longer counts');
select is(private.expire_ride_signals(), 1, 'and the job turns it off');
rollback to offered;

-- ── The offer was seen ──
select tests.authenticate_as('client_b');
select lives_ok($$select public.driver_offer_seen(pg_temp.c('leg'), 'push')$$, 'the owner of the offer says that it was seen');
select lives_ok($$select public.driver_offer_seen(pg_temp.c('leg'), 'app')$$, 'again');
select throws_ok($$select public.driver_offer_seen(pg_temp.c('leg'), 'fax')$$, 'P0001', 'invalid_input', 'by a known way only');
select tests.authenticate_as('client_a');
select throws_ok($$select public.driver_offer_seen(pg_temp.c('leg'), 'app')$$, 'P0001', 'not_allowed', 'nobody else does');
select tests.clear_authentication();
select is((select array_agg(via) from private.ride_offer_views), array['push'], 'the first time counts');
delete from private.ride_driver_offers where leg_id = pg_temp.c('leg');
select is((select count(*)::int from private.ride_offer_views), 0, 'it leaves with the offer');
rollback to offered;

-- ── The passenger changed or cancelled ──
select tests.authenticate_as('client_b');
select public.driver_accept_now(pg_temp.c('leg'), gen_random_uuid(), (select (o ->> 'expires_at')::timestamptz from jsonb_array_elements(pg_temp.offers()) o));
select tests.clear_authentication();
select is((select driver_id from public.ride_legs where id = pg_temp.c('leg')), tests.uid('client_b'), 'the driver has the ride');
select is(pg_temp.claims(), '', 'nothing to tell yet');
savepoint riding;
select pg_temp.measured('route2', 'Rua Ficticia 3');
select tests.authenticate_as('client_a');
select lives_ok($$select public.ride_propose_amendment(pg_temp.c('leg'), pg_temp.c('route2'), gen_random_uuid())$$, 'the passenger asks for another destination');
select tests.clear_authentication();
select is(pg_temp.claims(), 'change:android', 'and the driver is told');
rollback to riding;
select tests.authenticate_as('client_a');
select lives_ok($$select public.ride_transition(pg_temp.c('leg'), 'cancelled', gen_random_uuid())$$, 'the passenger cancels');
select tests.clear_authentication();
savepoint cancelled;
create temp table taken on commit drop as select * from public.claim_ride_offer_alerts();
select ok((select kind = 'cancelled' and leg = pg_temp.c('leg') and attempt = 1 from taken), 'the driver is told');
select is(pg_temp.claims(), '', 'once');
update private.ride_driver_notices set leased_until = now();
select is(pg_temp.claims(), 'cancelled:android', 'and again when the first sending gave no answer');
select public.ack_ride_driver_notice(notice) from taken;
select is((select count(*)::int from private.ride_driver_notices), 0, 'delivered, it leaves the queue');
rollback to cancelled;
update private.ride_driver_notices set created_at = now() - interval '6 minutes';
select is(pg_temp.claims(), '', 'news of more than 5 minutes ago is not sent');
select is((select count(*)::int from private.ride_driver_notices), 0, 'and is not kept');
rollback to cancelled;
select public.drop_ride_device(device_id, 'outro-codigo') from private.ride_driver_notices;
select is((select count(*)::int from private.ride_devices), 1, 'an address that changed meanwhile stays');
select public.drop_ride_device(device_id, 'ficticio-ficticio-245') from private.ride_driver_notices;
select is((select count(*)::int from private.ride_devices) + (select count(*)::int from private.ride_driver_notices), 0, 'a dead address leaves with its queue');
rollback to riding;
select tests.authenticate_as('client_b');
select lives_ok($$select public.driver_stop_leg(pg_temp.c('leg'), gen_random_uuid(), 'cancelled', 'car')$$, 'the driver cancels');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_driver_notices), 0, 'and is not told what the driver did');

-- ── Closed to everybody else ──
select ok(not exists (select from unnest(array['anon', 'authenticated']) r cross join unnest(array['public.claim_ride_offer_alerts()',
    'public.ack_ride_driver_notice(uuid)', 'public.drop_ride_device(uuid, text)']) f where has_function_privilege(r, f, 'execute')), 'only the sender takes and answers');
select ok(not has_function_privilege('anon', 'public.driver_offer_seen(uuid, text)', 'execute'), 'a visitor sees no offer');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r cross join unnest(array['private.ride_driver_notices', 'private.ride_offer_views']) t
  where has_table_privilege(r, t, 'select')), 'and nobody reads the tables');
select * from finish();
rollback;
