-- Plan CP-06: the search for a driver as the passenger sees it, and a stop that never cancels a ride just accepted.
-- Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-239'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-239')
on conflict do nothing;
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref) values
  ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', now() + interval '1 day', 'ficticio-239');
create temp table t239 as select tests.uid('client_a') as a, tests.uid('client_b') as driver;
grant select on t239 to anon, authenticated, service_role;
create function pg_temp.spot(p_lat numeric, p_lng numeric, p_label text) returns jsonb language sql immutable as
  $$select jsonb_build_object('lat', p_lat, 'lng', p_lng, 'label', p_label)$$;
create function pg_temp.begin(p_n text, p_notice text) returns jsonb language sql as
  $$select public.ride_request_begin(md5('239' || p_n)::uuid, pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), pg_temp.spot(-23.65, -46.64, 'Destino de ensaio'), p_notice)$$;
create function pg_temp.price(p_n text, p_route uuid) returns uuid language sql as
  $$select (public.ride_quote(md5('239' || p_n)::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', p_route,
      'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'id')::uuid$$;
create temp table step239 (n text primary key, route uuid, quote uuid, leg uuid);
grant all on step239 to authenticated, service_role;

select tests.authenticate_as('client_b');
select public.ride_apply_driver('sedan');
select tests.authenticate_as('admin');
select public.ride_review_driver((select driver from t239), true, private_date.d) from (select (now() + interval '3 days')::date as d) private_date;
select public.ride_validate_capacity((select driver from t239), 4, false, false, now() + interval '1 day', 'ensaio/239');
select public.ride_validate_vehicle_features((select driver from t239), 1, 'standard', 'combustion', true, 'vistoria/239');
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
  perform public.ride_measure_commit(v_route, (select a from t239), (public.ride_measure_input(v_route, (select a from t239)) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.authenticate_as('client_a');
  perform public.ride_choose_class(v_route, 'comum', null);
  v_quote := pg_temp.price(p_n, v_route);
  v_ride := (public.ride_request_confirm(v_quote, 9999999) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  select id into strict v_leg from public.ride_legs where ride_id = v_ride;
  insert into step239 values (p_n, v_route, v_quote, v_leg);
  return v_leg;
end $$;
select pg_temp.ask('um');

select ok(not has_function_privilege('anon', 'public.ride_search_view(uuid)', 'execute')
      and not has_function_privilege('anon', 'public.ride_search_stop(uuid, uuid)', 'execute'), 'a visitor has no search');

-- ── Reading ──
select tests.authenticate_as('client_a');
select is((select public.ride_search_view(leg) - 'seconds' - 'fare_cents' from step239 where n = 'um'),
  jsonb_build_object('status', 'requested', 'option', 'comum', 'stops', '[]'::jsonb, 'origin', pg_temp.spot(-23.61, -46.63, 'Embarque de ensaio'), 'destination', pg_temp.spot(-23.65, -46.64, 'Destino de ensaio')),
  'the screen gets the points and the option back');
select ok((select (public.ride_search_view(leg) ->> 'seconds')::int between 0 and 60 and (public.ride_search_view(leg) ->> 'fare_cents')::int > 0 from step239 where n = 'um'),
  'and how long the search has lasted, by the clock of the server');
select tests.authenticate_as('client_b');
select throws_ok(format('select public.ride_search_view(%L)', (select leg from step239 where n = 'um')), 'P0001', 'not_allowed', 'the driver does not read the search');
select throws_ok(format('select public.ride_search_stop(%L, gen_random_uuid())', (select leg from step239 where n = 'um')), 'P0001', 'not_allowed', 'nor stops it');

-- ── Stopping ──
select tests.authenticate_as('client_a');
select throws_ok(format('select public.ride_search_stop(%L, null)', (select leg from step239 where n = 'um')), 'P0001', 'not_allowed', 'a stop needs its key');
select is((select public.ride_search_stop(leg, md5('239a')::uuid) from step239 where n = 'um'), 'cancelled', 'a search with no driver ends');
select is((select public.ride_search_stop(leg, md5('239a')::uuid) from step239 where n = 'um'), 'cancelled', 'the repeated call answers the same');
select is((select public.ride_search_stop(leg, md5('239b')::uuid) from step239 where n = 'um'), 'cancelled', 'also with another key');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_events e join step239 s on s.leg = e.leg_id where s.n = 'um' and e.action = 'cancelled'), 1, 'one cancellation is recorded');

-- ── Trying again, and a driver who accepts first ──
select lives_ok($$select pg_temp.ask('dois')$$, 'after stopping, the same trip can be asked for again');
select tests.authenticate_as('client_b');
select is(public.ride_accept_offer((select leg from step239 where n = 'dois'), md5('239c')::uuid) ->> 'status', 'accepted', 'the driver accepts');
select tests.authenticate_as('client_a');
select is((select public.ride_search_stop(leg, md5('239d')::uuid) from step239 where n = 'dois'), 'accepted', 'a stop that comes after the acceptance says so');
select tests.clear_authentication();
select is((select l.status from public.ride_legs l join step239 s on s.leg = l.id where s.n = 'dois'), 'accepted', 'and leaves the ride with its driver');

-- ── The steps measured ──
select ok(private.journey_step_allowed('corrida', 'motorista') and private.journey_step_allowed('corrida', 'sem_motorista')
      and private.journey_step_allowed('corrida', 'busca_cancelada') and not private.journey_step_allowed('corrida', 'outro'), 'the three new steps are allowed');
select * from finish();
rollback;
