-- Plan CP-12: a change of the trip with the car moving, its price, and the stops ahead. Fictitious data only.
begin;
select no_plan();
select tests.setup_fixture();
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r
  where has_function_privilege(r, 'private.ride_revision_meter_from(public.ride_legs, jsonb)', 'execute')), 'the meter is not open to anybody');
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
create temp table ids (k text primary key, id uuid not null);
grant select, insert on ids to authenticated;
create function pg_temp.id(p text) returns uuid language sql as $$select id from ids where k = p$$;
create function pg_temp.pt(p_lat numeric, p_lng numeric, p_label text) returns jsonb language sql as $$select jsonb_build_object('lat', p_lat, 'lng', p_lng, 'label', p_label)$$;
create function pg_temp.route(p_k text, p_from jsonb, p_to jsonb, p_stops jsonb, p_meters int, p_minutes int) returns void language plpgsql as $$
begin
  perform tests.authenticate_as('provider_b');
  insert into ids select p_k, (public.ride_prepare_route(gen_random_uuid(), null, 'Saúde', 'Jabaquara', p_from, p_to, null) ->> 'id')::uuid;
  perform public.ride_route_waypoints(pg_temp.id(p_k), p_stops, '');
  perform tests.authenticate_as('admin');
  perform public.ride_claim_route(pg_temp.id(p_k));
  perform public.ride_verify_route(pg_temp.id(p_k), p_meters, p_minutes, 'ficticio/251');
  perform tests.authenticate_as('provider_b');
end $$;
create function pg_temp.view() returns jsonb language sql as $$select public.ride_search_view(pg_temp.id('leg'))$$;

-- A driver, and an immediate ride with one stop
select tests.authenticate_as('client_b');
select public.ride_apply_driver('sedan');
select tests.authenticate_as('admin');
select public.ride_review_driver(tests.uid('client_b'), true, d) from (select (now() + interval '3 days')::date as d) x;
select tests.authenticate_as('client_b');
select public.ride_configure_shift('Saúde', now(), now() + interval '6 hours');
select public.ride_set_online(true);
select pg_temp.route('first', pg_temp.pt(-23.60, -46.64, 'Embarque'), pg_temp.pt(-23.65, -46.64, 'Destino'), jsonb_build_array(pg_temp.pt(-23.62, -46.64, 'Parada um')), 6000, 20);
insert into ids select 'quote', (public.ride_quote(gen_random_uuid(), null, null, jsonb_build_array(jsonb_build_object('origin', 'Saúde', 'destination', 'Jabaquara',
  'route_id', pg_temp.id('first'), 'payer', 'passenger'))) ->> 'id')::uuid;
insert into ids select 'ride', (public.ride_consent(pg_temp.id('quote'), true) ->> 'ride_id')::uuid;
select tests.clear_authentication();
insert into ids select 'leg', id from public.ride_legs where ride_id = pg_temp.id('ride');
select tests.authenticate_as('client_b');
select public.ride_accept_offer(pg_temp.id('leg'), gen_random_uuid());
select public.ride_transition(pg_temp.id('leg'), 'arriving', gen_random_uuid());
select tests.authenticate_as('provider_b');
select is(pg_temp.view() #>> '{stops,0,label}', 'Parada um', 'the screen reads the stops of the ride');
select set_config('tests.pin251', public.ride_issue_pin(pg_temp.id('leg')) ->> 'pin', true);
select tests.authenticate_as('client_b');
select public.ride_verify_boarding(pg_temp.id('leg'), current_setting('tests.pin251'), gen_random_uuid());
select is(public.driver_reach_waypoint(pg_temp.id('leg'), 0), 1, 'the driver passed the first stop');
select tests.authenticate_as('provider_b');
select is(pg_temp.view() -> 'stops', '[]'::jsonb, 'a stop already made is not ahead any more');
select tests.clear_authentication();

-- 111 m for each 0.001 degree: 222 m at the point of the price, and 333 m more until the proposal
update private.ride_events set at = now() - interval '90 seconds' where leg_id = pg_temp.id('leg') and to_status = 'boarded';
insert into private.ride_observations values
  (pg_temp.id('leg'), now() - interval '80 seconds', -23.620, -46.64, 5, true),
  (pg_temp.id('leg'), now() - interval '50 seconds', -23.622, -46.64, 5, true),
  (pg_temp.id('leg'), now() - interval '2 seconds', -23.625, -46.64, 5, true);
select pg_temp.route('change', pg_temp.pt(-23.622, -46.64, 'Posição de embarcado'), pg_temp.pt(-23.66, -46.64, 'Outro destino'),
  jsonb_build_array(pg_temp.pt(-23.63, -46.64, 'Parada nova')), 5000, 15);
select lives_ok($$insert into ids select 'proposal', (public.ride_propose_amendment(pg_temp.id('leg'), pg_temp.id('change'), gen_random_uuid()) ->> 'id')::uuid$$,
  'the car went on 333 m while the price was calculated, and the change is accepted');
select tests.clear_authentication();
select ok((select consumed_meters between 221 and 224 and consumed_minutes = 1 from private.ride_amendments where id = pg_temp.id('proposal')),
  'the price counts only what was travelled up to where the new route starts');
select tests.authenticate_as('provider_b');
select is(public.ride_decide_amendment(pg_temp.id('proposal'), true) ->> 'status', 'pending', 'the driver also agrees');
select tests.clear_authentication();
insert into private.ride_observations values (pg_temp.id('leg'), now() - interval '1 second', -23.632, -46.64, 5, true);
select tests.authenticate_as('client_b');
select is(public.ride_decide_amendment(pg_temp.id('proposal'), true) ->> 'status', 'applied', 'and a kilometre further on, the agreement still holds');
select is(public.driver_navigation(pg_temp.id('leg')) #>> '{target,label}', 'Parada nova', 'the driver goes to the new stop, and does not skip it');
select tests.authenticate_as('provider_b');
select is(pg_temp.view() #>> '{stops,0,label}' || ' / ' || (pg_temp.view() #>> '{destination,label}'), 'Parada nova / Outro destino', 'the screen reads the new trip');

-- A point the car never was at
select pg_temp.route('far', pg_temp.pt(-23.61, -46.64, 'Longe do carro'), pg_temp.pt(-23.66, -46.64, 'Outro destino'), '[]', 5000, 15);
select throws_ok($$select public.ride_propose_amendment(pg_temp.id('leg'), pg_temp.id('far'), gen_random_uuid())$$, 'P0001', 'ride_revision_anchor_changed',
  'a route from another place is refused, as before');

-- A stop made while a change waits: the change ends, so the car is not sent back to the stop
select pg_temp.route('late', pg_temp.pt(-23.632, -46.64, 'Posição de embarcado'), pg_temp.pt(-23.67, -46.64, 'Terceiro destino'),
  jsonb_build_array(pg_temp.pt(-23.63, -46.64, 'Parada nova')), 5000, 15);
insert into ids select 'late-proposal', (public.ride_propose_amendment(pg_temp.id('leg'), pg_temp.id('late'), gen_random_uuid()) ->> 'id')::uuid;
select tests.authenticate_as('client_b');
select is(public.driver_reach_waypoint(pg_temp.id('leg'), 0), 1, 'the driver makes the stop before answering');
select throws_ok($$select public.ride_decide_amendment(pg_temp.id('late-proposal'), true)$$, 'P0001', 'quote_unavailable', 'the change asked before it no longer holds');
select is(public.driver_navigation(pg_temp.id('leg')) #>> '{target,label}', 'Outro destino', 'and the car goes on');
select * from finish();
rollback;
