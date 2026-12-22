-- Plan CP-05: the one-tap path leaves the same state as the manual one, a repeated call makes no second ride, and a
-- price above the one shown is never accepted. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-238'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-238')
on conflict do nothing;
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-238');
create temp table t238 as select tests.uid('client_a') as a, tests.uid('client_b') as driver;
grant select on t238 to anon, authenticated, service_role;
create function pg_temp.spot(p_lat numeric, p_lng numeric, p_label text) returns jsonb language sql immutable as
  $$select jsonb_build_object('lat', p_lat, 'lng', p_lng, 'label', p_label)$$;
create function pg_temp.begin(p_n text, p_notice text) returns jsonb language sql as
  $$select public.ride_request_begin(md5('238' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), p_notice)$$;
create function pg_temp.price(p_n text, p_route uuid) returns uuid language sql as
  $$select (public.ride_quote(md5('238' || p_n)::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', p_route,
      'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'id')::uuid$$;
create temp table step238 (n text primary key, route uuid, quote uuid, answer jsonb, again jsonb);
grant all on step238 to authenticated, service_role;

select tests.authenticate_as('client_b');
select public.ride_apply_driver('sedan');
select tests.authenticate_as('admin');
select public.ride_review_driver((select driver from t238), true, private_date.d) from (select (now() + interval '3 days')::date as d) private_date;
select public.ride_validate_capacity((select driver from t238), 4, false, false, now() + interval '1 day', 'ensaio/238');
select public.ride_validate_vehicle_features((select driver from t238), 1, 'standard', 'combustion', true, 'vistoria/238');
select tests.authenticate_as('client_b');
select public.ride_configure_shift('Saúde', now(), now() + interval '6 hours');
select public.ride_set_online(true);
select tests.clear_authentication();

-- ── Who calls what ──
select ok(not has_function_privilege('anon', 'public.ride_request_begin(uuid, jsonb, jsonb, text)', 'execute')
      and not has_function_privilege('anon', 'public.ride_request_confirm(uuid, int)', 'execute'), 'a visitor cannot ask for a ride');
select ok(not has_function_privilege('authenticated', 'private.ride_other_open(uuid, uuid)', 'execute'), 'the check of the open ride stays private');

-- ── The notice of the first ride ──
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.begin('um', null)$$, 'P0001', 'ride_notice_required', 'the first ride needs the notice accepted');
select throws_ok($$select pg_temp.begin('um', '2020-01')$$, 'P0001', 'ride_notice_required', 'an old version of the notice does not count');
insert into step238 (n, route) select 'um', (pg_temp.begin('um', '2026-12') ->> 'route')::uuid;
select is((select array_agg(version || granted order by at) from public.consents where purpose = 'ride_notice'), array['2026-12true'],
  'the acceptance is in the consent history, once, with its version');
select is((pg_temp.begin('um', null) ->> 'route')::uuid, (select route from step238 where n = 'um'), 'the same key finds the same route, without the notice');

-- ── The chain, each link repeated ──
select tests.authenticate_service();
select public.ride_measure_commit(route, (select a from t238), (public.ride_measure_input(route, (select a from t238)) ->> 'version')::bigint, 2000, 12,
  '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}') from step238 where n = 'um';
select tests.authenticate_as('client_a');
select public.ride_choose_class(route, 'comum', null) from step238 where n = 'um';
update step238 set quote = pg_temp.price('um', route) where n = 'um';
select is(pg_temp.price('um', route), quote, 'the same key finds the same quote') from step238 where n = 'um';
create temp table fare238 as select (public.ride_quote(md5('238um')::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', route,
  'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'total_cents')::int as cents from step238 where n = 'um';

select is((select public.ride_request_confirm(quote, (select cents - 1 from fare238)) from step238 where n = 'um'),
  (select jsonb_build_object('status', 'price_changed', 'total_cents', cents) from fare238), 'a price above the one shown is not accepted: the new one comes back');
select is((select public.ride_request_confirm(quote, null) ->> 'status' from step238 where n = 'um'), 'price_changed', 'without a price shown nothing is accepted');
select tests.clear_authentication();
select is((select count(*)::int from public.rides), 0, 'no ride until the price is accepted');

select tests.authenticate_as('client_b');
select throws_ok(format('select public.ride_request_confirm(%L, 999999)', (select quote from step238 where n = 'um')), 'P0001', 'not_allowed', 'nobody confirms the quote of another person');

select tests.authenticate_as('client_a');
update step238 set answer = public.ride_request_confirm(quote, (select cents from fare238)) where n = 'um';
update step238 set again = public.ride_request_confirm(quote, (select cents from fare238)) where n = 'um';
select is((select answer ->> 'status' from step238 where n = 'um'), 'requested', 'the ride is asked for');
select is((select again from step238 where n = 'um'), (select answer from step238 where n = 'um'), 'confirming again answers the same ride');
-- A whole repetition with the same key, as a lost answer would cause
select is((pg_temp.begin('um', '2026-12') ->> 'route')::uuid, route, 'the repeated call goes through the beginning') from step238 where n = 'um';
select lives_ok(format('select public.ride_choose_class(%L, %L, null)', route, 'comum'), 'and through the choice') from step238 where n = 'um';
select is(pg_temp.price('um', route), quote, 'and through the quote') from step238 where n = 'um';
select tests.clear_authentication();
select is((select count(*)::int from public.rides), 1, 'one ride');
select is((select count(*)::int from public.ride_legs), 1, 'one leg');
select is((select count(*)::int from public.consents where user_id = (select a from t238) and purpose = 'ride_notice'), 1, 'one acceptance');

-- ── Another key while the ride runs ──
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.begin('dois', null)$$, 'P0001', 'ride_already_requested', 'a second request while one is open is refused');

-- ── The same state as the manual path ──
select tests.clear_authentication();
create function pg_temp.state(p_quote uuid) returns jsonb language sql security definer as $$
  select jsonb_build_object(
    'quote', (select jsonb_build_object('status', q.status, 'total', q.total_cents, 'required', cardinality(q.required_users), 'scheduled', q.scheduled_at) from private.ride_quotes q where q.id = p_quote),
    'consent', (select jsonb_agg(c.accepted) from private.ride_consents c where c.quote_id = p_quote),
    'leg', (select jsonb_agg(jsonb_build_object('status', l.status, 'fare', l.fare_cents, 'fee', l.fee_cents, 'minutes', l.duration_minutes, 'from', l.origin, 'to', l.destination, 'payer', l.payer_id, 'seq', l.seq))
              from public.ride_legs l where l.source_quote_id = p_quote),
    'route', (select jsonb_agg(jsonb_build_object('status', c.status, 'meters', c.meters, 'minutes', c.minutes, 'class', f.class_code))
                from public.ride_legs l join private.ride_route_cases c on c.id = l.route_case_id join private.ride_route_preferences f on f.route_id = c.id where l.source_quote_id = p_quote)) $$;
create temp table one238 as select pg_temp.state((select quote from step238 where n = 'um')) as state;
create temp table legs238 as select id from public.ride_legs;
grant select on one238, legs238 to authenticated;
select tests.authenticate_as('client_a');
select public.ride_transition(l.id, 'cancelled', gen_random_uuid()) from legs238 l;
insert into step238 (n, route) select 'mao', (public.ride_prepare_route(md5('238mao')::uuid, null, 'Saúde', 'Jabaquara',
  pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), null) ->> 'id')::uuid;
select tests.authenticate_service();
select public.ride_measure_commit(route, (select a from t238), (public.ride_measure_input(route, (select a from t238)) ->> 'version')::bigint, 2000, 12,
  '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}') from step238 where n = 'mao';
select tests.authenticate_as('client_a');
select public.ride_choose_class(route, 'comum', null) from step238 where n = 'mao';
update step238 set quote = pg_temp.price('mao', route) where n = 'mao';
select public.ride_consent(quote, true) from step238 where n = 'mao';
select tests.clear_authentication();
select is(pg_temp.state((select quote from step238 where n = 'mao')), (select state from one238), 'one tap leaves the same route, class, quote, consent and leg as the manual path');
select is((select state -> 'leg' -> 0 ->> 'status' from one238), 'requested', 'and that state is a ride looking for a driver');

-- ── Closed network, outside the areas ──
truncate legs238;
insert into legs238 select id from public.ride_legs where status = 'requested';
select tests.authenticate_as('client_a');
select public.ride_transition(l.id, 'cancelled', gen_random_uuid()) from legs238 l;
select throws_ok($$select public.ride_request_begin(gen_random_uuid(), pg_temp.spot(-20, -46.63, 'Longe daqui'), pg_temp.spot(-23.65, -46.64, 'Destino'), null)$$,
  'P0001', 'route_unavailable', 'a point outside the areas is refused');
select throws_ok($$select public.ride_request_begin(gen_random_uuid(), '{"lat": 1, "lng": 2}', pg_temp.spot(-23.65, -46.64, 'Destino'), null)$$, 'P0001', 'invalid_point', 'a point needs a name');
select tests.clear_authentication();
update private.ride_network set dispatch_enabled = false where environment = 'simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.begin('tres', null)$$, 'P0001', 'ride_feature_disabled', 'with the requests closed nothing starts');
select tests.clear_authentication();
select * from finish();
rollback;
