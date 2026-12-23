-- Loaded only in a fresh disposable clone by scripts/test-ride-proximity-races.mjs. The clone has the schema and no
-- migration seed, so every reference row below is written here and is fictitious.
insert into private.ride_deployment (environment) values ('simulation');
insert into private.ride_network (environment) values ('simulation');
insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
  values ('simulation', '2020-01-01Z', 400, 200, 20, 1000, 1000);
select tests.setup_fixture();
update private.ride_network set module_enabled = true, quote_enabled = true, dispatch_enabled = true where environment = 'simulation';
insert into private.ride_dispatch_rules (environment, enabled, wave_size, lifetime_seconds, external_navigation) values ('simulation', true, 3, 90, true);
insert into public.markets (id, country, city, locale, currency, minor_unit, timezone)
  values ('ensaio', 'BR', 'Cidade de ensaio', 'pt-BR', 'BRL', 2, 'America/Sao_Paulo');
insert into private.ride_markets (environment, code, country, city, language, currency, minor_unit, timezone)
  values ('simulation', 'ensaio', 'BR', 'Cidade de ensaio', 'pt-BR', 'BRL', 2, 'America/Sao_Paulo');
insert into private.ride_market_areas (environment, market, area) values ('simulation', 'ensaio', 'Saúde'), ('simulation', 'ensaio', 'Jabaquara');
insert into private.ride_modalities (code, par, label, operational, flow, position) values ('car', 'PAR-601', 'Carro', true, 'quote', 1);
insert into private.ride_market_modalities (environment, market, modality, status, source_url, consulted_on, note, authorization_ref, valid_until)
  values ('simulation', 'ensaio', 'car', 'pilot', 'https://example.invalid/243-races', '2026-12-22', 'Ensaio de concorrência com dados fictícios.', 'ficticio-243', 'infinity');
insert into private.ride_routes (environment, origin, destination, meters, minutes) values ('simulation', 'Saúde', 'Jabaquara', 4400, 18), ('simulation', 'Jabaquara', 'Saúde', 4400, 18);
insert into private.ride_route_areas (environment, area, boundary, source_ref) values
  ('simulation', 'Saúde', '((-46.65,-23.63),(-46.65,-23.60),(-46.62,-23.60),(-46.62,-23.63))', 'ficticio-243'),
  ('simulation', 'Jabaquara', '((-46.66,-23.67),(-46.66,-23.64),(-46.62,-23.64),(-46.62,-23.67))', 'ficticio-243');
insert into private.ride_market_dispatch (environment, market, mode) values ('simulation', 'ensaio', 'proximity');
insert into private.ride_class_policies (environment, area, code, label, surcharge_cents, seats, luggage, standard, electric, pets, priority_wait_minutes, modality, valid_until, evidence_ref)
  values ('simulation', 'Saúde', 'comum', 'Comum', 0, 4, 0, 'standard', false, false, null, 'car', 'infinity', 'ficticio-243');

create table tests.prox_drivers (n int primary key, handle text not null, id uuid not null, lat float8 not null);
insert into tests.prox_drivers select v.n, v.h, tests.uid(v.h), v.lat
  from (values (1, 'provider_a', -23.6110), (2, 'provider_b', -23.6120), (3, 'provider_c', -23.6140)) v (n, h, lat);
insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
  select id, 'simulation', 'sedan', 'approved', '2099-01-01', tests.uid('admin'), true from tests.prox_drivers;
grant select on tests.prox_drivers to authenticated;
select tests.authenticate_as('admin');
select public.ride_validate_capacity(id, 4, false, false, now() + interval '1 day', 'ensaio/243') from tests.prox_drivers;
select public.ride_validate_vehicle_features(id, 1, 'standard', 'combustion', true, 'vistoria/243') from tests.prox_drivers;
select tests.clear_authentication();
create table tests.prox_steps (n text primary key, quote uuid not null, leg uuid);
grant select on tests.prox_steps to authenticated;
insert into public.households (id, owner_id, name) values (md5('243-casa')::uuid, tests.uid('client_b'), 'Casa de ensaio');

-- Nothing open, and only these drivers near, all just heard from
create function tests.prox_near(p_drivers int[]) returns void language plpgsql as $$
begin
  update public.ride_legs set status = 'cancelled' where status in ('requested', 'accepted', 'arriving');
  delete from private.ride_driver_positions;
  update public.ride_drivers set online = true;
  update private.ride_market_dispatch set wave_size = 1;
  perform tests.authenticate_as('admin');
  perform public.admin_seed_ride_position(id, lat, -46.63) from tests.prox_drivers where n = any(p_drivers);
  perform tests.clear_authentication();
end $$;
-- A request up to the price: only the confirmation is left
create function tests.prox_price(p_n text, p_who text) returns uuid language plpgsql as $$
declare v_route uuid; v_quote uuid; v_uid uuid := tests.uid(p_who);
begin
  perform tests.authenticate_as(p_who);
  v_route := (public.ride_request_begin(md5('243' || p_n)::uuid, '{"lat":-23.61,"lng":-46.63,"label":"Embarque de ensaio"}',
    '{"lat":-23.65,"lng":-46.64,"label":"Destino de ensaio"}', '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, v_uid, (public.ride_measure_input(v_route, v_uid) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.authenticate_as(p_who);
  perform public.ride_choose_class(v_route, 'comum', null);
  v_quote := (public.ride_quote(md5('243' || p_n)::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', v_route,
    'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'id')::uuid;
  perform tests.clear_authentication();
  insert into tests.prox_steps values (p_n, v_quote);
  return v_quote;
end $$;
create function tests.prox_quote(p_n text) returns uuid language sql stable as $$select quote from tests.prox_steps where n = p_n$$;
create function tests.prox_ask(p_n text, p_who text default 'client_a') returns uuid language plpgsql as $$
declare v_quote uuid := tests.prox_price(p_n, p_who); v_ride uuid; v_leg uuid;
begin
  perform tests.authenticate_as(p_who);
  v_ride := (public.ride_request_confirm(v_quote, 9999999) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  select id into strict v_leg from public.ride_legs where ride_id = v_ride;
  update tests.prox_steps set leg = v_leg where n = p_n;
  return v_leg;
end $$;
-- One line: state of the leg, its driver and who holds an open offer
create function tests.prox_state(p_leg uuid) returns text language sql stable as $$
  select l.status || ' ' || coalesce((select d.n::text from tests.prox_drivers d where d.id = l.driver_id), '-') || ' '
    || coalesce((select string_agg(d.n::text, ',' order by d.n) from private.ride_driver_offers o join tests.prox_drivers d on d.id = o.driver_id
      where o.leg_id = l.id and o.state = 'offered'), '-')
  from public.ride_legs l where l.id = p_leg
$$;
