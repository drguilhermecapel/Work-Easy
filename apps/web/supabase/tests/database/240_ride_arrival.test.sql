-- Plan CP-07: who comes, the arrival at the pickup and the notices of a ride, for the passenger alone.
-- Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-240'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-240')
on conflict do nothing;
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-240');
create temp table t240 as select tests.uid('client_a') as a, tests.uid('client_b') as driver;
grant select on t240 to anon, authenticated, service_role;
create function pg_temp.spot(p_lat numeric, p_lng numeric, p_label text) returns jsonb language sql immutable as
  $$select jsonb_build_object('lat', p_lat, 'lng', p_lng, 'label', p_label)$$;
create function pg_temp.begin(p_n text, p_notice text) returns jsonb language sql as
  $$select public.ride_request_begin(md5('240' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), p_notice)$$;
create function pg_temp.price(p_n text, p_route uuid) returns uuid language sql as
  $$select (public.ride_quote(md5('240' || p_n)::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', p_route,
      'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'id')::uuid$$;
create temp table step240 (n text primary key, route uuid, quote uuid, leg uuid);
grant all on step240 to authenticated, service_role;

select tests.authenticate_as('client_b');
select public.ride_apply_driver('sedan');
select tests.authenticate_as('admin');
select public.ride_review_driver((select driver from t240), true, private_date.d) from (select (now() + interval '3 days')::date as d) private_date;
select public.ride_validate_capacity((select driver from t240), 4, false, false, now() + interval '1 day', 'ensaio/240');
select public.ride_validate_vehicle_features((select driver from t240), 1, 'standard', 'combustion', true, 'vistoria/240');
select tests.authenticate_as('client_b');
select public.ride_configure_shift('Saúde', now(), now() + interval '6 hours');
select public.ride_set_online(true);
select tests.clear_authentication();

-- One whole request of client_a
create function pg_temp.ask(p_n text) returns uuid language plpgsql as $$
declare v_route uuid; v_quote uuid; v_ride uuid; v_leg uuid;
begin
  perform tests.authenticate_as('client_a');
  v_route := (pg_temp.begin(p_n, '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, (select a from t240), (public.ride_measure_input(v_route, (select a from t240)) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.authenticate_as('client_a');
  perform public.ride_choose_class(v_route, 'comum', null);
  v_quote := pg_temp.price(p_n, v_route);
  v_ride := (public.ride_request_confirm(v_quote, 9999999) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  select id into strict v_leg from public.ride_legs where ride_id = v_ride;
  insert into step240 values (p_n, v_route, v_quote, v_leg);
  return v_leg;
end $$;
update public.platform_settings set value = 'true' where key = 'live_updates_enabled';
insert into private.ride_passenger_contact (environment, external_enabled) values ('simulation', true)
  on conflict (environment) do update set external_enabled = true;
select tests.authenticate_as('client_a');
select public.ride_passenger_updates(true);
select pg_temp.ask('um');
create function pg_temp.sent() returns text[] language sql as
  $$select coalesce(array_agg(template order by created_at, template), '{}') from public.notifications where user_id = (select a from t240)$$;
create function pg_temp.leg() returns uuid language sql as $$select leg from step240 where n = 'um'$$;

select ok(not has_function_privilege('anon', 'public.ride_trip_view(uuid)', 'execute'), 'a visitor has no trip view');
select is(pg_temp.sent(), '{}', 'asking for the ride sends nothing to who asked');

select tests.authenticate_as('client_b');
select public.ride_accept_offer(pg_temp.leg(), md5('240c')::uuid);
select throws_ok('select public.ride_trip_view(pg_temp.leg())', 'P0001', 'not_allowed', 'the view is of the passenger alone');
select tests.authenticate_as('client_a');
select is(public.ride_trip_view(pg_temp.leg()) - 'topic' - 'now', jsonb_build_object('status', 'accepted', 'eta', null, 'simulation', true, 'arrived_at', null, 'driver', null, 'position', null, 'forecast', null, 'share', null),
  'accepted: no position, and no identity outside the live mode');
select ok(public.ride_issue_pin(pg_temp.leg()) ->> 'pin' ~ '^[0-9]{6}$', 'the code of six digits is available from the acceptance');
select throws_ok('select public.ride_issue_pin(pg_temp.leg())', 'P0001', 'ride_pin_wait', 'and a new one still waits 20 seconds');
select tests.clear_authentication();
select is(pg_temp.sent(), array['corrida_aceita'], 'the acceptance is told');

select tests.authenticate_as('client_b');
select public.ride_transition(pg_temp.leg(), 'arriving', md5('240d')::uuid);
select tests.authenticate_as('client_a');
select is(public.ride_trip_view(pg_temp.leg()) ->> 'arrived_at', null, 'on the way: not there yet');
select tests.clear_authentication();
select is(pg_temp.sent(), array['corrida_aceita'], 'setting off right after accepting is not a second message');
create temp table inbox240 as select revision from public.user_inbox where user_id = (select a from t240) and topic = 'rides';
select tests.authenticate_as('client_b');
select public.ride_mark_at_pickup(pg_temp.leg());
select public.ride_mark_at_pickup(pg_temp.leg());
select tests.authenticate_as('client_a');
select ok(public.ride_trip_view(pg_temp.leg()) ->> 'arrived_at' is not null, 'the arrival shows');
select tests.clear_authentication();
select is(pg_temp.sent(), array['corrida_aceita', 'corrida_chegou'], 'the arrival is told once');
select ok((select u.revision > i.revision from public.user_inbox u, inbox240 i where u.user_id = (select a from t240) and u.topic = 'rides'), 'and rings the open screen');
select ok(not exists (select from public.notifications where user_id = (select a from t240) and (params <> '{}' or template not like 'corrida_%')), 'the notices carry no name, place or price');
select is(private.notification_route('corrida_chegou', '{}'), '/corridas', 'a tap opens the ride');

-- ── Without the choice of the person, nothing leaves the app ──
select tests.authenticate_as('client_a');
select public.ride_passenger_updates(false);
select tests.clear_authentication();
select private.emit_ride_notice(l, 'completed') from public.ride_legs l where id = pg_temp.leg();
select is(pg_temp.sent(), array['corrida_aceita', 'corrida_chegou'], 'who turned the notices off receives none');
delete from private.ride_passenger_notices where leg_id = pg_temp.leg() and event = 'completed';
update private.ride_notice_preferences set forward_updates = true where owner_id = (select a from t240);
select private.emit_ride_notice(l, 'completed') from public.ride_legs l where id = pg_temp.leg();
select ok('corrida_concluida' = any(pg_temp.sent()), 'the end of the ride is told');
select * from finish();
rollback;
