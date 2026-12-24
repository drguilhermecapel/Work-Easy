-- Loaded after 243_ride_proximity.sql, only in the disposable clone of scripts/ride-load-test.mjs (plan DM-14).
-- Everything is fictitious. Each function is one call of an application, as its own user, and never raises: what the
-- server refuses is counted in tests.load_errors, so that one refusal does not end a client of pgbench.
insert into public.platform_settings (key, value) values ('live_updates_enabled', 'true') on conflict (key) do update set value = 'true';
insert into private.ride_signal_settings (singleton, location_enabled) values (true, true)
  on conflict (singleton) do update set location_enabled = true;
update private.ride_market_dispatch set share_from_accept = true, share_ref = 'ficticio-256', share_until = now() + interval '1 day';
-- The drivers of 243 stay offline
update public.ride_drivers set online = false;

-- The simulation refuses the position of a device. Only in this clone it is accepted, so that the calls of a ride do
-- the same work as in the real mode: sample, forecast and message
do $$
declare v_old text := pg_get_functiondef('public.ride_can_transmit(uuid)'::regprocedure); v_new text := replace(v_old, 'r.environment=''live''', 'true');
begin
  if v_new = v_old then raise exception 'ride_can_transmit changed: review this fixture'; end if;
  execute v_new;
end $$;

create table tests.load_people (n int, kind text, id uuid not null, primary key (kind, n));
create table tests.load_rides (n int primary key, quote uuid, leg uuid, asked_at timestamptz);
create table tests.load_errors (step text, message text, at timestamptz default clock_timestamp());
create sequence tests.load_ask_n;
-- Stands for the service that delivers the messages: only counts them
create schema if not exists realtime;
create table realtime.messages (topic text, event text, private boolean, extension text default 'broadcast', inserted_at timestamp default (now() at time zone 'utc'));
create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
  $$insert into realtime.messages (topic, event, private) values ($3, $2, $4)$$;

create function tests.load_people(p_drivers int, p_passengers int) returns void language plpgsql as $$
begin
  insert into tests.load_people select n, 'driver', tests.create_user('carga_m' || n) from generate_series(1, p_drivers) n;
  insert into tests.load_people select n, 'passenger', tests.create_user('carga_p' || n) from generate_series(1, p_passengers) n;
  insert into public.ride_drivers (id, environment, vehicle, status, valid_until, reviewed_by, online)
    select id, 'simulation', 'sedan', 'approved', '2099-01-01', tests.uid('admin'), true from tests.load_people where kind = 'driver';
  perform tests.authenticate_as('admin');
  perform public.ride_validate_capacity(id, 4, false, false, now() + interval '1 day', 'ensaio/256'),
          public.ride_validate_vehicle_features(id, 1, 'standard', 'combustion', true, 'vistoria/256')
    from tests.load_people where kind = 'driver';
  perform tests.clear_authentication();
  insert into private.ride_driver_presence (driver_id, platform, heartbeat_at) select id, 'android', now() - interval '10 seconds' from tests.load_people where kind = 'driver';
  -- Spread over the two areas, about 7 km by 4 km
  perform private.store_driver_position(id, now(), case when random() < 0.5 then -23.628 + random() * 0.026 else -23.668 + random() * 0.026 end, -46.648 + random() * 0.026, 10, 0, 0) from tests.load_people where kind = 'driver';
end $$;
grant select on tests.load_people, tests.load_rides to authenticated;
grant insert on tests.load_errors to authenticated, service_role;

create function tests.load_as(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;
grant execute on function tests.load_as to authenticated;

-- A contact of a driver who is free, or of one in a ride
create function tests.load_beat(p_n int) returns void language plpgsql as $$
declare v_id uuid := (select id from tests.load_people where kind = 'driver' and n = p_n); p private.ride_driver_positions;
begin
  -- About 50 meters from where the driver was, always inside the two areas
  select * into p from private.ride_driver_positions where driver_id = v_id;
  perform tests.load_as(v_id);
  perform public.driver_heartbeat(now(), least(-23.602, greatest(-23.668, p.lat + (random() - 0.5) * 0.001)),
    least(-46.622, greatest(-46.648, p.lng + (random() - 0.5) * 0.001)), 10, 90, 8);
exception when others then insert into tests.load_errors values ('beat', sqlerrm);
end $$;
create function tests.load_trip() returns void language plpgsql as $$
declare v uuid;
begin
  select l.driver_id into v from public.ride_legs l join private.ride_driver_presence p on p.driver_id = l.driver_id
    where l.status in ('accepted', 'arriving') order by p.heartbeat_at limit 1;
  if v is null then return; end if;
  perform tests.load_as(v);
  perform public.driver_heartbeat(now(), -23.62 + random() * 0.01, -46.64 + random() * 0.01, 10, 90, 8);
exception when others then insert into tests.load_errors values ('trip', sqlerrm);
end $$;

-- The request, up to the price and then the tap that asks for the car
create function tests.load_price(p_n int) returns void language plpgsql as $$
declare v_uid uuid := (select id from tests.load_people where kind = 'passenger' and n = p_n); v_route uuid; v_quote uuid;
begin
  if v_uid is null then return; end if;
  perform tests.load_as(v_uid);
  v_route := (public.ride_request_begin(md5('256' || p_n)::uuid, jsonb_build_object('lat', -23.625 + random() * 0.02, 'lng', -46.63, 'label', 'Embarque de carga'),
    '{"lat":-23.65,"lng":-46.64,"label":"Destino de carga"}', '2026-12') ->> 'route')::uuid;
  perform tests.authenticate_service();
  perform public.ride_measure_commit(v_route, v_uid, (public.ride_measure_input(v_route, v_uid) ->> 'version')::bigint, 2000, 12,
    '{"type":"LineString","coordinates":[[-46.63,-23.61],[-46.64,-23.65]]}');
  perform tests.load_as(v_uid);
  perform public.ride_choose_class(v_route, 'comum', null);
  v_quote := (public.ride_quote(md5('256' || p_n)::uuid, null, null, jsonb_build_array(jsonb_build_object('route_id', v_route,
    'origin', 'Saúde', 'destination', 'Jabaquara', 'payer', 'passenger'))) ->> 'id')::uuid;
  perform tests.clear_authentication();
  insert into tests.load_rides (n, quote) values (p_n, v_quote);
exception when others then insert into tests.load_errors values ('price', sqlerrm);
end $$;
create function tests.load_ask(p_n int) returns void language plpgsql as $$
declare v_quote uuid := (select quote from tests.load_rides where n = p_n); v_started timestamptz := clock_timestamp(); v_ride uuid;
begin
  if v_quote is null then return; end if;
  perform tests.load_as((select id from tests.load_people where kind = 'passenger' and n = p_n));
  v_ride := (public.ride_request_confirm(v_quote, 9999999) ->> 'ride_id')::uuid;
  perform tests.clear_authentication();
  update tests.load_rides set asked_at = v_started, leg = (select id from public.ride_legs where ride_id = v_ride) where n = p_n;
exception when others then insert into tests.load_errors values ('ask', sqlerrm);
end $$;

-- A driver answers the oldest offer after 3 seconds, and leaves at once
create function tests.load_accept() returns int language plpgsql as $$
declare v_leg uuid; v_driver uuid; v_n int;
begin
  select o.leg_id, o.driver_id, r.n into v_leg, v_driver, v_n from private.ride_driver_offers o join tests.load_rides r on r.leg = o.leg_id
    where o.state = 'offered' and o.offered_at < now() - interval '3 seconds' and o.expires_at > now() + interval '1 second' order by random() limit 1;
  if v_leg is null then return 0; end if;
  perform tests.load_as(v_driver);
  perform public.ride_accept_offer(v_leg, md5('256-aceite' || v_n)::uuid);
  return v_n;
exception when others then insert into tests.load_errors values ('accept', sqlerrm); return 0;
end $$;
create function tests.load_leave(p_n int) returns void language plpgsql as $$
declare l public.ride_legs := (select l from public.ride_legs l join tests.load_rides r on r.leg = l.id where r.n = p_n);
begin
  perform tests.load_as(l.driver_id);
  perform public.ride_transition(l.id, 'arriving', md5('256-saida' || p_n)::uuid);
exception when others then insert into tests.load_errors values ('leave', sqlerrm);
end $$;
-- The passenger rereads the screen (every 5 s when the live channel is off, the worst case)
create function tests.load_view() returns void language plpgsql as $$
declare v_leg uuid; v_who uuid;
begin
  select r.leg, p.id into v_leg, v_who from tests.load_rides r join tests.load_people p on p.kind = 'passenger' and p.n = r.n where r.leg is not null order by random() limit 1;
  if v_leg is null then return; end if;
  perform tests.load_as(v_who);
  perform public.ride_trip_view(v_leg);
exception when others then insert into tests.load_errors values ('view', sqlerrm);
end $$;
create function tests.load_search() returns bigint language sql as
  $$select count(*) from private.ride_nearby_drivers('simulation', 'ensaio', -23.62 + random() * 0.01, -46.63, 4000, 8, 45)$$;
