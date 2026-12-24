-- Plan DM-13: cancelling, waiting and the passenger who does not come, by a rule of the market.
-- Live-mode rules with fictitious data only, inside this transaction. Time passes by moving the rows back.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from pg_proc p join pg_namespace n on n.oid = p.pronamespace, unnest(array['anon', 'authenticated', 'service_role']) r
  where n.nspname = 'private' and (p.proname ~ '^ride_cancellation_|_cancellation_rule$' or p.proname in ('ride_no_show_at', 'ride_pickup_meters', 'contest_ride_cancellation'))
    and has_function_privilege(r, p.oid, 'execute')), 'nothing private here is called from the app');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r, unnest(array['ride_cancellation_rules', 'ride_cancellation_fees']) t
  where has_table_privilege(r, 'private.' || t, 'select,insert,update,delete')), 'nor the tables');
select ok(not has_function_privilege('anon', 'public.ride_cancel_preview(uuid)', 'execute') and not has_function_privilege('anon', 'public.ride_no_show(uuid, uuid)', 'execute'),
  'a visitor has nothing to cancel');

insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('live', 'Bairro A', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-255');
insert into private.ride_market_areas (environment, market, area) values ('live', 'sao-paulo', 'Bairro A');
update private.ride_deployment set environment = 'live';
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('live', now() - interval '1 day', 500, 200, 40, 1200, 1000);
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online) values
  (tests.uid('provider_a'), 'live', 'sedan', 'approved', current_date + 3, tests.uid('admin'), true);
create function pg_temp.id(n int) returns uuid language sql as $$select ('25500000-0000-4000-8000-000000000' || (200 + n))::uuid$$;
-- One ride at a time: accepted 10 minutes ago, with the driver on the way
create function pg_temp.ride(n int, p_status text default 'arriving', p_ago interval default '10 minutes', p_pickup interval default '-5 minutes') returns void language plpgsql as $$
declare v_route uuid := ('25500000-0000-4000-8000-000000000' || (300 + n))::uuid; v_ride uuid := ('25500000-0000-4000-8000-000000000' || (100 + n))::uuid;
begin
  set local session_replication_role = replica;
  insert into private.ride_route_cases (id, environment, request_key, creator_id, passenger_id, origin_area, destination_area, status, valid_until) values
    (v_route, 'live', gen_random_uuid(), tests.uid('client_a'), tests.uid('client_a'), 'Bairro A', 'Bairro A', 'verified', now() + interval '1 day');
  insert into private.ride_route_points (route_id, origin, destination, initial_digest, delete_by) values
    (v_route, '{"lat": -23.61, "lng": -46.63, "label": "Embarque fictício"}', '{"lat": -23.625, "lng": -46.64, "label": "Destino fictício"}', '\x00', now() + interval '1 day');
  insert into public.rides (id, quote_id, environment, passenger_id) values (v_ride, gen_random_uuid(), 'live', tests.uid('client_a'));
  insert into public.ride_legs (id, ride_id, environment, seq, origin, destination, pickup_at, duration_minutes, slot, fare_cents, fee_cents, extras_cents, driver_cents, payer_id, tariff_id, driver_id, status, route_case_id)
    select pg_temp.id(n), v_ride, 'live', 1, 'Bairro A', 'Bairro A', now() + p_pickup, 15, tstzrange(now() + p_pickup, now() + p_pickup + interval '15 minutes'), 1200, 120, 0, 1080,
      tests.uid('client_a'), (select id from private.ride_tariffs where environment = 'live' order by valid_from desc limit 1), tests.uid('provider_a'), p_status, v_route;
  insert into private.ride_events (actor_id, operation_key, leg_id, action, from_status, to_status, at)
    values (tests.uid('provider_a'), gen_random_uuid(), pg_temp.id(n), 'accept_offer', 'requested', 'accepted', now() - p_ago);
  set local session_replication_role = origin;
end $$;
create function pg_temp.arrived(n int, p_ago interval) returns void language sql as $$
  insert into private.ride_pickup_arrivals (leg_id, arrived_at) values (pg_temp.id(n), now() - p_ago) on conflict (leg_id) do update set arrived_at = excluded.arrived_at$$;
create function pg_temp.driver_at(p_lat float8, p_accuracy float8 default 10, p_ago interval default '0') returns void language sql as $$
  insert into private.ride_driver_positions (driver_id, environment, market, area, lat, lng, accuracy_m, observed_at, seen_at)
    values (tests.uid('provider_a'), 'live', 'sao-paulo', 'Bairro A', p_lat, -46.63, p_accuracy, now() - p_ago, now() - p_ago)
    on conflict (driver_id) do update set lat = excluded.lat, accuracy_m = excluded.accuracy_m, observed_at = excluded.observed_at, seen_at = excluded.seen_at$$;
create function pg_temp.fee(n int) returns private.ride_cancellation_fees language sql security definer as $$select f from private.ride_cancellation_fees f where leg_id = pg_temp.id(n)$$;
create function pg_temp.review(n int) returns boolean language sql security definer as $$select exists (select from private.ride_interruption_costs where leg_id = pg_temp.id(n))$$;
create function pg_temp.cancel(n int, p_who text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_who);
  v := public.ride_transition(pg_temp.id(n), 'cancelled', md5('cancel' || n)::uuid) ->> 'status';
  perform tests.clear_authentication();
  return v;
end $$;
create function pg_temp.preview(n int, p_who text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(p_who);
  v := public.ride_cancel_preview(pg_temp.id(n));
  perform tests.clear_authentication();
  return v;
end $$;
create function pg_temp.absent(n int, p_who text default 'provider_a') returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(p_who);
  v := public.ride_no_show(pg_temp.id(n), md5('absent' || n)::uuid) ->> 'status';
  perform tests.clear_authentication();
  return v;
end $$;

-- ── A market without a rule stays as it was ──
select pg_temp.ride(1);
select pg_temp.arrived(1, '9 minutes');
select pg_temp.driver_at(-23.61);
select is(pg_temp.preview(1, 'client_a'), null, 'without a rule there is nothing to say');
select throws_ok('select pg_temp.absent(1)', 'P0001', 'ride_no_show_unavailable', 'nor a way to end the wait');
select tests.clear_authentication();
select is(pg_temp.cancel(1, 'client_a'), 'cancelled', 'the passenger cancels');
select ok(pg_temp.review(1) and (pg_temp.fee(1)).leg_id is null, 'and the manual review opens, as before');

-- ── Two administrators turn the rule on ──
select tests.create_user('admin_b', 'Admin B');
insert into public.admins (user_id) values (tests.uid('admin_b'));
create function pg_temp.propose(p_key text, p_payload jsonb default '{"no_show_minutes": 5}', p_target jsonb default '{"market": "sao-paulo"}') returns uuid language sql as $$
  select (public.admin_ride_activation_propose(md5(p_key)::uuid, 'cancellation_rule', p_target, p_payload, 'Tempo combinado com os motoristas', now() + interval '30 days') ->> 'id')::uuid $$;
create function pg_temp.live() returns jsonb language sql as $$
  select d -> 'live' -> 0 from jsonb_array_elements(public.admin_ride_activation_overview() -> 'domains') d where d ->> 'domain' = 'cancellation_rule' $$;
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.propose('cliente')$$, 'P0001', 'not_allowed', 'a client does not touch the rule');
select tests.authenticate_as('admin');
select is(pg_temp.live(), '{"market": "sao-paulo", "enabled": false, "no_show_minutes": null}', 'the console shows the market without a rule');
select throws_ok($$select pg_temp.propose('curto', '{"no_show_minutes": 2}')$$, 'P0001', 'invalid_input', 'the driver waits at least 3 minutes');
select throws_ok($$select pg_temp.propose('longo', '{"no_show_minutes": 21}')$$, 'P0001', 'invalid_input', 'and at most 20');
select throws_ok($$select pg_temp.propose('taxa', '{"no_show_minutes": 5, "no_show_fee_cents": 500}')$$, 'P0001', 'invalid_input', 'a fee cannot even be proposed');
select throws_ok($$select pg_temp.propose('praca', p_target => '{"market": "nenhuma"}')$$, 'P0001', 'invalid_input', 'nor a market that does not exist');
select pg_temp.propose('certa') as proposal \gset
select throws_ok(format('select public.admin_ride_activation_decide(gen_random_uuid(), %L, true, null)', :'proposal'), 'P0001', 'ride_activation_own_proposal', 'whoever proposes does not approve');
select is((pg_temp.live() ->> 'enabled')::boolean, false, 'and until somebody approves nothing changes');
select tests.authenticate_as('admin_b');
select lives_ok(format('select public.admin_ride_activation_decide(gen_random_uuid(), %L, true, null)', :'proposal'), 'another administrator approves');
select is(pg_temp.live(), '{"market": "sao-paulo", "enabled": true, "no_show_minutes": 5}', 'the rule is on');
select throws_ok($$select pg_temp.propose('igual')$$, 'P0001', 'ride_activation_no_change', 'the same rule is not a change');
select tests.clear_authentication();
select is(private.ride_domain_active('cancellation_rule'), 1, 'the console counts it');
select is((select count(*)::int from private.ride_cancellation_rules where fee_cents_after_free <> 0 or no_show_fee_cents <> 0), 0, 'with no amount in it');
select throws_ok($$update private.ride_cancellation_rules set no_show_fee_cents = 1$$, '23514', null, 'and the live environment refuses one');

select pg_temp.ride(2);
select is(pg_temp.preview(2, 'client_a'), null, 'a ride accepted before the rule is not under it');
update private.ride_cancellation_rules set valid_from = now() - interval '1 day';

-- ── Free: no work for the team ──
select is(pg_temp.preview(2, 'client_a') - 'now', '{"fee_cents": 0, "later_cents": 0, "free_until": null, "no_show_at": null, "no_show_cents": 0}', 'cancelling is free, now and later');
select tests.authenticate_as('client_b');
select throws_ok('select public.ride_cancel_preview(pg_temp.id(2))', 'P0001', 'not_allowed', 'somebody else reads nothing');
select tests.clear_authentication();
select is(pg_temp.cancel(2, 'client_a'), 'cancelled', 'the passenger cancels');
select ok((pg_temp.fee(2)).fee_cents = 0 and (pg_temp.fee(2)).cancelled_by = 'passenger' and not pg_temp.review(2), 'the amount is stored and no review opens');
select ok((pg_temp.fee(2)).basis ?& array['at', 'status', 'accepted_at', 'free_until', 'arrived_at', 'no_show_at', 'pickup_meters'] and (pg_temp.fee(2)).basis::text !~ 'lat|lng|Embarque',
  'with what it was based on, and no point of the map');
select is(pg_temp.preview(2, 'client_a'), null, 'a ride already cancelled has nothing to preview');
select pg_temp.ride(3);
select is(pg_temp.cancel(3, 'provider_a'), 'cancelled', 'the driver cancels');
select ok((pg_temp.fee(3)).cancelled_by = 'driver' and not pg_temp.review(3), 'and that is settled too');
select pg_temp.ride(4);
select is(pg_temp.cancel(4, 'admin'), 'cancelled', 'the team cancels');
select ok(pg_temp.review(4) and (pg_temp.fee(4)).leg_id is null, 'which goes to the review: no rule decides for the team');

-- ── The passenger does not come ──
select pg_temp.ride(5);
select throws_ok('select pg_temp.absent(5)', 'P0001', 'ride_no_show_too_soon', 'not before the driver marks the arrival');
select pg_temp.arrived(5, '4 minutes');
select throws_ok('select pg_temp.absent(5)', 'P0001', 'ride_no_show_too_soon', 'nor before the wait ends');
select tests.clear_authentication();
select is((pg_temp.preview(5, 'provider_a') ->> 'no_show_at')::timestamptz, now() + interval '1 minute', 'the driver sees when it ends');
select is((pg_temp.preview(5, 'client_a') ->> 'no_show_at')::timestamptz, now() + interval '1 minute', 'and so does the passenger');
select pg_temp.arrived(5, '5 minutes');
select pg_temp.driver_at(-23.6115);
select throws_ok('select pg_temp.absent(5)', 'P0001', 'ride_no_show_far', '167 m from the pickup is too far');
select tests.clear_authentication();
select pg_temp.driver_at(-23.61, 150);
select throws_ok('select pg_temp.absent(5)', 'P0001', 'ride_no_show_far', 'a position without precision proves nothing');
select tests.clear_authentication();
select pg_temp.driver_at(-23.61, 10, '1 minute');
select throws_ok('select pg_temp.absent(5)', 'P0001', 'ride_no_show_far', 'nor an old one');
select tests.clear_authentication();
select pg_temp.driver_at(-23.611);
select throws_ok($$select pg_temp.absent(5, 'client_a')$$, 'P0001', 'not_allowed', 'only the driver says it');
select tests.clear_authentication();
select is(pg_temp.absent(5), 'cancelled', 'at the pickup, after the wait, the ride ends');
select ok((pg_temp.fee(5)).cancelled_by = 'no_show' and (pg_temp.fee(5)).fee_cents = 0 and ((pg_temp.fee(5)).basis ->> 'pickup_meters')::int between 105 and 115 and not pg_temp.review(5),
  'stored as an absence, with the distance');
select is((select reason from private.ride_driver_stops where leg_id = pg_temp.id(5)), 'passenger_absent', 'and with the reason of the driver');
select is(pg_temp.absent(5), 'cancelled', 'the same request again answers the same');
select is((select count(*)::int from private.ride_events where leg_id = pg_temp.id(5) and to_status = 'cancelled'), 1, 'and cancels once');
select pg_temp.ride(6, p_pickup => '2 minutes');
select pg_temp.arrived(6, '6 minutes');
select throws_ok('select pg_temp.absent(6)', 'P0001', 'ride_no_show_too_soon', 'the driver who comes early waits from the time agreed');
select tests.clear_authentication();

-- ── Contested ──
select tests.authenticate_as('client_a');
select lives_ok($$select public.ride_open_help(pg_temp.id(2), 'schedule')$$, 'help about something else');
select tests.clear_authentication();
select ok(not pg_temp.review(2), 'does not open the review');
select tests.authenticate_as('client_a');
select lives_ok($$select public.ride_open_help(pg_temp.id(5), 'no_show')$$, 'the passenger says they were there');
select tests.clear_authentication();
select ok(pg_temp.review(5), 'and somebody of the team looks at it');
select is(private.ride_settlement_before_receiving(pg_temp.id(5)) #>> '{review,cancellation,by}', 'no_show', 'with what the rule was based on');
select is(private.ride_settlement_before_receiving(pg_temp.id(1)) #> '{review,cancellation}', 'null'::jsonb, 'a ride without a rule has none');

-- ── With amounts, as when the charge exists: only here, without the check of the live environment ──
alter table private.ride_cancellation_rules drop constraint ride_cancellation_live_free;
update private.ride_cancellation_rules set fee_cents_after_free = 500, no_show_fee_cents = 800, driver_share_bps = 9000;
select is((pg_temp.preview(6, 'client_a') ->> 'fee_cents')::int, 500, '10 minutes after the acceptance, it costs');
select is((pg_temp.preview(6, 'provider_a') ->> 'fee_cents')::int, 0, 'the driver who cancels charges nobody');
select is(pg_temp.cancel(6, 'client_a'), 'cancelled', 'the passenger cancels late');
select ok((pg_temp.fee(6)).fee_cents = 500 and (pg_temp.fee(6)).driver_cents = 450, 'what was shown is what is stored, with the part of the driver');
select pg_temp.ride(7, p_ago => '4 minutes');
select ok((pg_temp.preview(7, 'client_a') ->> 'fee_cents')::int = 0 and (pg_temp.preview(7, 'client_a') ->> 'later_cents')::int = 500
  and (pg_temp.preview(7, 'client_a') ->> 'free_until')::timestamptz = now() + interval '1 minute', 'within 5 minutes it is free, and it says until when');
select is(pg_temp.cancel(7, 'client_a'), 'cancelled', 'cancelled in time');
select is((pg_temp.fee(7)).fee_cents, 0, 'free');
select pg_temp.ride(8, 'accepted');
select is((pg_temp.preview(8, 'client_a') ->> 'fee_cents')::int, 0, 'and free while the driver did not leave');
select is(pg_temp.cancel(8, 'client_a'), 'cancelled', 'so it is cancelled');
select pg_temp.ride(9);
select pg_temp.arrived(9, '6 minutes');
select pg_temp.driver_at(-23.61);
select is(pg_temp.absent(9), 'cancelled', 'an absence');
select ok((pg_temp.fee(9)).fee_cents = 800 and (pg_temp.fee(9)).driver_cents = 720, 'has its own amount');
update private.ride_cancellation_rules set no_show_fee_cents = 5000;
select pg_temp.ride(10);
select is((pg_temp.preview(10, 'client_a') ->> 'no_show_cents')::int, 1200, 'never more than the ride itself');

-- ── Off again ──
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_ride_activation_disable(gen_random_uuid(), 'cancellation_rule', '{"market": "sao-paulo"}', 'Reclamações')$$, 'one administrator turns it off');
select is((pg_temp.live() ->> 'enabled')::boolean, false, 'the console shows it');
select tests.clear_authentication();
select ok(pg_temp.preview(10, 'client_a') is not null, 'a ride already accepted keeps its rule');
update private.ride_cancellation_rules set valid_from = now() - interval '1 hour' where not enabled;
select is(pg_temp.preview(10, 'client_a'), null, 'the next ones have none');
select * from finish();
rollback;
