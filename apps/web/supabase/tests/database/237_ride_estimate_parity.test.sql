-- Plan CP-04: the estimate shows the price the quote charges, stores nothing about the route, and is closed to a
-- visitor until the signal "guest_price" is on. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-237'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-237')
on conflict do nothing;
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-237'),
  ('simulation', 'Saúde', 'animal', 'Com animal doméstico', 250, 4, 0, 'standard', false, true, null, 'car', now() + interval '1 day', 'ficticio-237'),
  ('simulation', 'Saúde', 'grande', 'Carro grande', 900, 8, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-237');
create temp table t237 as select tests.uid('client_a') as a, tests.uid('client_b') as driver;
grant select on t237 to anon, authenticated, service_role;
create function pg_temp.spot(p_lat numeric, p_lng numeric) returns jsonb language sql immutable as
  $$select jsonb_build_object('lat', p_lat, 'lng', p_lng)$$;
create function pg_temp.gate(p_user uuid, p_key text) returns jsonb language sql as
  $$select public.ride_estimate_gate(p_user, p_key, pg_temp.spot(-23.61, -46.63), pg_temp.spot(-23.65, -46.64))$$;

-- One approved driver on shift, able to carry a pet and four people
select tests.authenticate_as('client_b');
select public.ride_apply_driver('sedan');
select tests.authenticate_as('admin');
select public.ride_review_driver((select driver from t237), true, private_date.d) from (select (now() + interval '3 days')::date as d) private_date;
select public.ride_validate_capacity((select driver from t237), 4, false, false, now() + interval '1 day', 'ensaio/237');
select public.ride_validate_vehicle_features((select driver from t237), 1, 'standard', 'combustion', true, 'vistoria/237');
select tests.authenticate_as('client_b');
select public.ride_configure_shift('Saúde', now(), now() + interval '6 hours');
select public.ride_set_online(true);
select tests.clear_authentication();

-- ── Who calls what ──
select ok(not exists (select from unnest(array['anon', 'authenticated']) r, unnest(array[
    'public.ride_estimate_gate(uuid, text, jsonb, jsonb)', 'public.ride_estimate_options(uuid, text, text, int, int, double precision, double precision)',
    'private.ride_quote_open()', 'private.ride_guest_price_on()']) f where has_function_privilege(r, f, 'execute')),
  'only the edge function asks for a price');
select ok(has_function_privilege('anon', 'public.ride_guest_price_open()', 'execute'), 'the visitor reads whether a price can be shown');

-- ── Parity: 10 trips, the same price as the class list and as the quote ──
create temp table trip237 (n int primary key, meters int, minutes int, code text, route uuid, estimate jsonb, listed jsonb, quoted int);
grant all on trip237 to authenticated, service_role;
insert into trip237 (n, meters, minutes, code) values (1, 1, 1, 'comum'), (2, 511, 2, 'comum'), (3, 1499, 6, 'animal'), (4, 2000, 12, 'comum'),
  (5, 3333, 11, 'animal'), (6, 4400, 18, 'comum'), (7, 7777, 23, 'comum'), (8, 12345, 37, 'animal'), (9, 25001, 55, 'comum'), (10, 99999, 180, 'animal');
select tests.authenticate_as('client_a');
update trip237 set route = (public.ride_prepare_route(md5('237r' || n)::uuid, null, 'Saúde', 'Jabaquara',
  '{"lat": -23.61, "lng": -46.63, "label": "Embarque de ensaio"}', '{"lat": -23.65, "lng": -46.64, "label": "Destino de ensaio"}', null) ->> 'id')::uuid;
select tests.authenticate_as('admin');
select public.ride_claim_route(route), public.ride_verify_route(route, meters, minutes, 'ensaio/237') from trip237;
select tests.clear_authentication();

create temp table before237 as select (select count(*) from private.ride_route_cases) as cases, (select count(*) from private.ride_route_points) as points,
  (select count(*) from private.ride_quotes) as quotes, (select count(*) from private.ride_route_preferences) as preferences,
  (select count(*) from public.audit_log) as audit;
select tests.authenticate_service();
update trip237 set estimate = public.ride_estimate_options((select a from t237), 'Saúde', 'Jabaquara', meters, minutes);
select tests.clear_authentication();
select is((select array[count(*), (select count(*) from private.ride_route_points), (select count(*) from private.ride_quotes),
    (select count(*) from private.ride_route_preferences), (select count(*) from public.audit_log)] from private.ride_route_cases),
  (select array[cases, points, quotes, preferences, audit] from before237), 'ten estimates store no route, point, quote, choice or audit row');

select tests.authenticate_as('client_a');
update trip237 set listed = public.ride_class_options(route, null);
select public.ride_choose_class(route, code, null) from trip237;
update trip237 set quoted = (public.ride_quote(md5('237q' || n)::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', route,
  'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'total_cents')::int;
select tests.clear_authentication();
select is((select count(*)::int from trip237 t where t.estimate -> 'options' =
    (select jsonb_agg(jsonb_build_object('code', o -> 'code', 'label', o -> 'label', 'fare_cents', o -> 'fare_cents', 'available', o -> 'available',
       'approach_minutes', o -> 'approach_minutes', 'duration_minutes', o -> 'duration_minutes') order by i)
       from jsonb_array_elements(t.listed) with ordinality e (o, i))), 10, 'the 10 estimates equal the list of the measured route: price, arrival, duration and order');
select is((select count(*)::int from trip237 t, jsonb_array_elements(t.estimate -> 'options') o
            where o ->> 'code' = t.code and (o ->> 'fare_cents')::int = t.quoted), 10, 'the 10 estimates equal the total of the quote');
select is((select jsonb_agg(jsonb_build_array(o -> 'code', o -> 'available') order by i) from trip237 t,
    jsonb_array_elements(t.estimate -> 'options') with ordinality e (o, i) where t.n = 4),
  '[["comum", true], ["animal", true], ["grande", false]]'::jsonb, 'an option without a fit vehicle comes as unavailable');
select is((select estimate - 'options' from trip237 where n = 1), '{"market": "sao-paulo", "currency": "BRL"}'::jsonb, 'market and currency go along');

-- ── Gate ──
select tests.authenticate_service();
select is(pg_temp.gate((select a from t237), null), '{"network": true, "origin": "Saúde", "destination": "Jabaquara"}'::jsonb, 'a person inside the served areas');
select is(public.ride_estimate_gate((select a from t237), null, pg_temp.spot(-23.61, -46.63), pg_temp.spot(-22.90, -43.20)),
  '{"network": false}'::jsonb, 'a point outside the served areas has no network');
select throws_ok($$select pg_temp.gate(gen_random_uuid(), null)$$, 'P0001', 'not_allowed', 'an unknown person is refused');
select throws_ok($$select pg_temp.gate(null, repeat('a', 64))$$, 'P0001', 'not_allowed', 'a visitor is refused while the signal is off');
select throws_ok($$select public.ride_estimate_options(null, 'Saúde', 'Jabaquara', 2000, 12)$$, 'P0001', 'ride_feature_disabled', 'and gets no price');
select throws_ok($$select public.ride_estimate_options((select a from t237), 'Saúde', 'Jabaquara', 0, 12)$$, 'P0001', 'invalid_route_measurement', 'a route without length has no price');
select tests.clear_authentication();
select tests.authenticate_anon();
select is(public.ride_guest_price_open(), false, 'the visitor''s screen knows it is off');
select is(public.ride_network_open(), true, 'and that the network takes requests, whatever the price signal says (DD235)');
select tests.clear_authentication();

update private.ride_signal_settings set guest_price_enabled = true, guest_price_ref = 'PARECER-237', guest_price_until = now() + interval '10 days';
select tests.authenticate_anon();
select is(public.ride_guest_price_open(), true, 'on, with the network open');
select tests.authenticate_service();
select throws_ok($$select pg_temp.gate(null, '1.2.3.4')$$, 'P0001', 'invalid_input', 'only the digest is accepted, never an address');
select is(pg_temp.gate(null, repeat('a', 64)) -> 'network', 'true'::jsonb, 'a visitor may ask');
select is(public.ride_estimate_options(null, 'Saúde', 'Jabaquara', 2000, 12), (select estimate from trip237 where n = 4), 'and sees the same price and arrival');
select lives_ok($$select pg_temp.gate(null, repeat('a', 64)) from generate_series(2, 20)$$, 'up to 20 a day');
select throws_ok($$select pg_temp.gate(null, repeat('a', 64))$$, 'P0001', 'rate_limited', 'the 21st is refused');
select lives_ok($$select pg_temp.gate((select a from t237), null) from generate_series(2, 100)$$, 'a person has up to 100 a day');
select throws_ok($$select pg_temp.gate((select a from t237), null)$$, 'P0001', 'rate_limited', 'the 101st is refused');
select tests.clear_authentication();
select is((select calls from private.ride_public_usage where bucket = '*price'), 20, 'the total counts only visitors that were answered');
update private.ride_public_usage set calls = 1000 where bucket = '*price';
select tests.authenticate_service();
select throws_ok($$select pg_temp.gate(null, repeat('b', 64))$$, 'P0001', 'rate_limited', 'at the daily total no other visitor is answered');
select tests.clear_authentication();

update private.ride_signal_settings set guest_price_until = now() - interval '1 minute';
select is(public.ride_guest_price_open(), false, 'past its validity the price closes at once, before the hourly job');
select is(private.expire_ride_signals(), 1, 'and the job turns the switch off');

update private.ride_network set quote_enabled = false where environment = 'simulation';
select tests.authenticate_service();
select is(pg_temp.gate((select a from t237), null), '{"network": false}'::jsonb, 'with the network off nobody gets to a router, and nothing is counted');
select throws_ok($$select public.ride_estimate_options((select a from t237), 'Saúde', 'Jabaquara', 2000, 12)$$, 'P0001', 'ride_feature_disabled', 'nor to a price');
select tests.clear_authentication();
update private.ride_signal_settings set guest_price_enabled = true, guest_price_until = null;
select is(public.ride_guest_price_open(), false, 'the visitor''s signal alone does not open a closed network');
select tests.authenticate_anon();
select is(public.ride_network_open(), false, 'and the visitor reads that there are no rides yet (DD235)');
select tests.clear_authentication();

select * from finish();
rollback;
