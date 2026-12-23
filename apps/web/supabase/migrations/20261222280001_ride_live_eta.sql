-- Plan DM-08: when the car gets there, by the streets, and corrected by what the rides showed.
--
--   private.ride_live_routes      the route the driver is following now, one row per ride, gone when the phase ends
--   private.ride_eta_samples      what was forecast and what happened, for each finished phase; no place is kept
--   private.ride_eta_calibration  how much longer than the router says, by market and time of day (daily task)
--   ride_arrival_forecast         what is left of the route x the factor; without a route, the straight line of CP-08
--   ride_measure_commit, ride_estimate_options   the same factor on the minutes of the price
--
-- Only in a market with dispatch by position ("proximity"). Elsewhere nothing is stored and no price changes.
-- The factor comes from the clock and from finished rides, never from how many people are asking.

-- What the router said, before the correction: the forecast corrects it with the factor of the moment
alter table private.ride_route_points add column router_minutes integer check (router_minutes between 1 and 240);

create table private.ride_live_routes (
  leg_id uuid primary key references public.ride_legs(id) on delete cascade,
  phase text not null check (phase in ('pickup', 'trip')),
  environment text not null,
  market text not null,
  started_at timestamptz not null,
  -- Where it goes. When it changes, the route and the sample start over.
  target jsonb not null,
  path jsonb,
  seconds integer,
  done_m double precision not null default 0,
  -- The first forecast, which becomes the sample: by the router's route, or by the straight line
  base_kind text check (base_kind in ('pickup', 'trip', 'line')),
  base_seconds double precision,
  shown_seconds double precision,
  -- One order to the router at a time, at most one each 30 seconds
  request uuid,
  request_from jsonb,
  requested_at timestamptz,
  failures smallint not null default 0
);
create table private.ride_eta_samples (
  leg_id uuid not null references public.ride_legs(id) on delete cascade,
  phase text not null check (phase in ('pickup', 'trip')),
  environment text not null,
  market text not null,
  kind text not null check (kind in ('pickup', 'trip', 'line')),
  slot smallint not null,
  estimated_seconds integer not null check (estimated_seconds > 0),
  shown_seconds integer not null,
  actual_seconds integer not null check (actual_seconds > 0),
  at timestamptz not null,
  primary key (leg_id, phase)
);
create index ride_eta_samples_at on private.ride_eta_samples (at);
create table private.ride_eta_calibration (
  environment text not null,
  market text not null,
  kind text not null,
  slot smallint not null,
  factor numeric(4,2) not null check (factor between 0.7 and 2.0),
  samples integer not null,
  updated_at timestamptz not null default now(),
  primary key (environment, market, kind, slot)
);
alter table private.ride_live_routes enable row level security;
alter table private.ride_eta_samples enable row level security;
alter table private.ride_eta_calibration enable row level security;
revoke all on private.ride_live_routes, private.ride_eta_samples, private.ride_eta_calibration from public, anon, authenticated, service_role;

-- ── The factor ──
-- Five bands of the day in the clock of the market (0-5, 6-9, 10-15, 16-19, 20-23), and the same five on weekends (+24)
create function private.ride_eta_slot(p_env text, p_market text, p_at timestamptz) returns smallint
language sql stable security definer set search_path = '' as $$
  select (case when h.hour < 6 then 0 when h.hour < 10 then 6 when h.hour < 16 then 10 when h.hour < 20 then 16 else 20 end
      + case when h.day >= 6 then 24 else 0 end)::smallint
    from (select extract(hour from t.local) as hour, extract(isodow from t.local) as day
      from (select p_at at time zone k.timezone as local from private.ride_markets k where k.environment = p_env and k.code = p_market) t) h
$$;
create function private.ride_eta_factor(p_env text, p_market text, p_kind text, p_at timestamptz, p_least integer default 1) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.factor from private.ride_eta_calibration c
    where c.environment = p_env and c.market = p_market and c.kind = p_kind
      and c.slot = private.ride_eta_slot(p_env, p_market, p_at) and c.samples >= p_least), 1)
$$;
-- The minutes a price is made of. One slow ride must not move a price: at least 20 finished trips in the band.
create function private.ride_priced_minutes(p_env text, p_area text, p_minutes integer) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare c private.ride_market_dispatch := private.ride_dispatch_config(p_env, p_area);
begin
  if c.mode is distinct from 'proximity' then return p_minutes; end if;
  return greatest(1, least(240, ceil(p_minutes * private.ride_eta_factor(p_env, c.market, 'trip', now(), 20))))::integer;
end $$;

-- ── The route being followed ──
-- What is left of it, in seconds of the router. Null when the car is off it (150 m, or the error of the GPS if larger).
create function private.ride_live_remaining(r private.ride_live_routes, p_position jsonb)
returns table (seconds double precision, done_m double precision)
language sql stable security definer set search_path = '' as $$
  select r.seconds * greatest(0, 1 - p.done_m / nullif(p.total_m, 0)), p.done_m
    from private.ride_route_progress(r.path, (p_position ->> 'lat')::float8, (p_position ->> 'lng')::float8, greatest(0, r.done_m - 50)) p
   where r.path is not null and p.offset_m <= greatest(150, coalesce((p_position ->> 'accuracy_m')::float8, 0))
$$;
create function private.ride_line_seconds(p_env text, p_area text, a jsonb, b jsonb) returns double precision
language plpgsql stable security definer set search_path = '' as $$
declare c private.ride_market_dispatch := private.ride_dispatch_config(p_env, p_area);
begin
  return private.ride_point_distance(a, b) * coalesce(c.detour_factor, 1.40) / (coalesce(c.fallback_kmh, 18) / 3.6);
end $$;

-- Same address and credential as the other scheduled functions of the rides. The order carries only two codes:
-- the function comes back for the points with them. Not configured: the straight line goes on.
create function private.request_ride_live_route(p_leg uuid, p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare endpoint text; credential text;
begin
  select coalesce(max(decrypted_secret) filter (where name = 'ride_live_route_url'),
      regexp_replace(max(decrypted_secret) filter (where name = 'ride_alerts_url'), '/ride-alerts$', '/ride-live-route'))
    into endpoint from vault.decrypted_secrets where name in ('ride_live_route_url', 'ride_alerts_url');
  select nullif(btrim(decrypted_secret), '') into credential from vault.decrypted_secrets
    where name in ('ride_cron_secret', 'cron_secret') and nullif(btrim(decrypted_secret), '') is not null
    order by (name = 'ride_cron_secret') desc limit 1;
  if endpoint like '%/ride-live-route' and credential is not null then
    perform net.http_post(url := endpoint, headers := jsonb_build_object('Authorization', 'Bearer ' || credential, 'Content-Type', 'application/json'),
      body := jsonb_build_object('leg', p_leg, 'request', p_request));
  end if;
end $$;

-- Each position of a driver on the way passes here. Nothing outside is called unless there is no route to follow.
create function private.ride_eta_track(l public.ride_legs, p_position jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  c private.ride_market_dispatch;
  r private.ride_live_routes;
  pt private.ride_route_points;
  v_phase text := case when l.status = 'boarded' then 'trip' when l.status in ('accepted', 'arriving') then 'pickup' end;
  v_target jsonb;
  v_at timestamptz := (p_position ->> 'at')::timestamptz;
  v_left record;
begin
  if l.driver_id is null or v_phase is null or v_at is null or p_position ->> 'lat' is null
    or not (l.status in ('arriving', 'boarded') or private.ride_share_from_accept(l))
    or (v_phase = 'pickup' and exists (select from private.ride_pickup_arrivals a where a.leg_id = l.id)) then return; end if;
  c := private.ride_dispatch_config(l.environment, l.origin);
  if c.mode is distinct from 'proximity' or c.market is null then return; end if;
  select * into pt from private.ride_route_points p where p.route_id = l.route_case_id and p.delete_by > now();
  v_target := case when v_phase = 'trip' then pt.destination else coalesce(pt.actual_pickup, pt.origin) end;
  if v_target is null then return; end if;
  -- On the trip, a new stop is a new route to the same place
  v_target := jsonb_build_object('lat', v_target -> 'lat', 'lng', v_target -> 'lng')
    || case when v_phase = 'trip' then jsonb_build_object('route', l.route_case_id) else '{}' end;

  select * into r from private.ride_live_routes where leg_id = l.id for update;
  if not found or r.phase <> v_phase then
    delete from private.ride_live_routes where leg_id = l.id;
    r := null;
    r.leg_id := l.id; r.phase := v_phase; r.environment := l.environment; r.market := c.market; r.started_at := v_at;
    r.target := v_target; r.done_m := 0; r.failures := 0;
    -- The trip already has its route: the one the price was made of
    if v_phase = 'trip' and jsonb_typeof(pt.geometry -> 'coordinates') = 'array' and pt.router_minutes is not null then
      r.path := pt.geometry -> 'coordinates';
      r.seconds := pt.router_minutes * 60;
      r.base_kind := 'trip';
      r.base_seconds := r.seconds;
    else
      r.base_kind := 'line';
      r.base_seconds := private.ride_line_seconds(l.environment, l.origin, p_position, v_target);
    end if;
    r.shown_seconds := r.base_seconds * private.ride_eta_factor(r.environment, r.market, r.base_kind, v_at);
    insert into private.ride_live_routes select r.* on conflict (leg_id) do nothing;
    if not found then return; end if;
  elsif r.target <> v_target then
    -- Another destination is another trip: the first forecast no longer says anything about it
    r.path := null; r.seconds := null; r.done_m := 0; r.base_kind := null; r.requested_at := null; r.failures := 0;
    -- A change agreed on the way comes with its own route (plan CP-12)
    if r.target ->> 'route' is distinct from v_target ->> 'route' and jsonb_typeof(pt.geometry -> 'coordinates') = 'array' and pt.router_minutes is not null then
      r.path := pt.geometry -> 'coordinates';
      r.seconds := pt.router_minutes * 60;
    end if;
    r.target := v_target;
    update private.ride_live_routes set target = r.target, path = r.path, seconds = r.seconds, done_m = 0, base_kind = null, base_seconds = null,
      request = null, request_from = null, requested_at = null, failures = 0 where leg_id = l.id;
  end if;

  select * into v_left from private.ride_live_remaining(r, p_position);
  if found then
    update private.ride_live_routes set done_m = greatest(done_m, v_left.done_m) where leg_id = l.id and done_m < v_left.done_m;
  elsif r.failures < 3 and (r.requested_at is null or r.requested_at <= now() - interval '30 seconds') then
    -- An order without an answer counts as a failure; the answer clears the count
    update private.ride_live_routes set request = gen_random_uuid(), requested_at = now(), failures = failures + 1,
      request_from = jsonb_build_object('lat', p_position -> 'lat', 'lng', p_position -> 'lng') where leg_id = l.id returning request into r.request;
    perform private.request_ride_live_route(l.id, r.request);
  end if;
end $$;

-- The two points of an order, once, for whoever has its code: only the function that asks the router
create function public.ride_live_route_claim(p_leg uuid, p_request uuid) returns jsonb
language sql security definer set search_path = '' as $$
  update private.ride_live_routes r set request_from = null
    from private.ride_live_routes o
   where r.leg_id = p_leg and o.leg_id = r.leg_id and r.request = p_request and r.request_from is not null and r.requested_at > now() - interval '30 seconds'
  returning jsonb_build_array(jsonb_build_array(o.request_from -> 'lng', o.request_from -> 'lat'), jsonb_build_array(r.target -> 'lng', r.target -> 'lat'))
$$;
create function public.ride_live_route_commit(p_leg uuid, p_request uuid, p_seconds integer, p_path jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_seconds is null or p_seconds not between 1 and 14400 or jsonb_typeof(p_path) is distinct from 'array'
    or jsonb_array_length(p_path) not between 2 and 1000 then raise exception 'invalid_route_measurement'; end if;
  update private.ride_live_routes r set path = p_path, seconds = p_seconds, done_m = 0, request = null, request_from = null, failures = 0,
      -- The first route, asked for as the phase began, is the forecast to be judged
      base_kind = case when f.first then r.phase else r.base_kind end,
      base_seconds = case when f.first then p_seconds else r.base_seconds end,
      shown_seconds = case when f.first then p_seconds * private.ride_eta_factor(r.environment, r.market, r.phase, r.started_at) else r.shown_seconds end
    from (select o.leg_id, coalesce(o.base_kind = 'line' and o.path is null and o.requested_at <= o.started_at + interval '15 seconds', false) as first
      from private.ride_live_routes o where o.leg_id = p_leg) f
   where r.leg_id = f.leg_id and r.request = p_request;
  return found;
end $$;

-- ── What happened ──
create function private.ride_eta_finish(p_leg uuid, p_phase text, p_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare r private.ride_live_routes; v_actual double precision;
begin
  delete from private.ride_live_routes where leg_id = p_leg and phase = p_phase returning * into r;
  if not found or r.base_kind is null then return; end if;
  v_actual := extract(epoch from p_at - r.started_at);
  -- Very short, or five times off: somebody forgot to tap, and nothing is learned from it
  if r.base_seconds < 60 or v_actual < 30 or v_actual / r.base_seconds not between 0.2 and 5 then return; end if;
  insert into private.ride_eta_samples (leg_id, phase, environment, market, kind, slot, estimated_seconds, shown_seconds, actual_seconds, at)
    values (p_leg, p_phase, r.environment, r.market, r.base_kind, private.ride_eta_slot(r.environment, r.market, r.started_at),
      round(r.base_seconds), round(r.shown_seconds), round(v_actual), p_at)
    on conflict do nothing;
end $$;

-- A forecast is an extra: a fault in it must not undo the tap of the driver
create function private.ride_eta_step() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.ride_legs;
begin
  if tg_table_name = 'ride_pickup_arrivals' then
    perform private.ride_eta_finish(new.leg_id, 'pickup', new.arrived_at);
    return null;
  end if;
  if new.from_status = new.to_status then return null; end if;
  if new.to_status = 'completed' then
    perform private.ride_eta_finish(new.leg_id, 'trip', new.at);
  elsif new.to_status in ('accepted', 'arriving', 'boarded') then
    if new.to_status = 'accepted' then delete from private.ride_live_routes where leg_id = new.leg_id; end if;
    select * into l from public.ride_legs where id = new.leg_id;
    l.status := new.to_status;
    perform private.ride_eta_track(l, jsonb_build_object('at', now(), 'lat', p.lat, 'lng', p.lng, 'accuracy_m', p.accuracy_m))
      from private.ride_driver_positions p where p.driver_id = l.driver_id and p.observed_at > now() - interval '60 seconds';
  else
    delete from private.ride_live_routes where leg_id = new.leg_id;
  end if;
  return null;
exception when others then
  raise warning 'ride_eta_step: %', sqlerrm;
  return null;
end $$;
create trigger ride_eta_step after insert on private.ride_events for each row execute function private.ride_eta_step();
create trigger ride_eta_arrival after insert on private.ride_pickup_arrivals for each row execute function private.ride_eta_step();

-- The median of actual / estimated in the last 28 days, pulled towards 1 while there are few rides (as if 5 more had been exact)
create function private.calibrate_ride_eta() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.ride_live_routes where started_at < now() - interval '1 day';
  delete from private.ride_eta_samples where at < now() - interval '90 days';
  delete from private.ride_eta_calibration;
  insert into private.ride_eta_calibration (environment, market, kind, slot, factor, samples)
    select s.environment, s.market, s.kind, s.slot, greatest(0.7, least(2.0,
        (count(*) * percentile_cont(0.5) within group (order by s.actual_seconds::float8 / s.estimated_seconds) + 5) / (count(*) + 5))), count(*)
      from private.ride_eta_samples s where s.at > now() - interval '28 days'
      group by s.environment, s.market, s.kind, s.slot;
end $$;
select cron.schedule('workeasy-ride-eta-calibration', '37 7 * * *', 'select private.calibrate_ride_eta()');

-- ── The forecast ──
create or replace function private.ride_arrival_forecast(l public.ride_legs, p_position jsonb) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare
  v_said private.ride_arrival_estimates;
  v_to jsonb;
  v_at timestamptz := (p_position ->> 'at')::timestamptz;
  v_seconds double precision;
  r private.ride_live_routes;
begin
  if l.status not in ('accepted', 'arriving', 'boarded')
    or (l.status = 'arriving' and exists (select from private.ride_pickup_arrivals a where a.leg_id = l.id)) then return null; end if;
  select * into v_said from private.ride_arrival_estimates e
    where e.leg_id = l.id and e.updated_at > now() - interval '10 minutes' and e.arrives_at >= now()
      -- A forecast to the pickup says nothing about the destination
      and e.updated_at >= coalesce((select max(v.at) from private.ride_events v where v.leg_id = l.id and v.to_status = 'boarded'), '-infinity');
  if v_said.updated_at > now() - interval '2 minutes' or p_position ->> 'lat' is null then return v_said.arrives_at; end if;
  select * into r from private.ride_live_routes
    where leg_id = l.id and phase = case when l.status = 'boarded' then 'trip' else 'pickup' end;
  if found then
    select m.seconds * private.ride_eta_factor(r.environment, r.market, r.phase, v_at) into v_seconds from private.ride_live_remaining(r, p_position) m;
  end if;
  if v_seconds is null then
    select case when l.status = 'boarded' then p.destination else coalesce(p.actual_pickup, p.origin) end into v_to
      from private.ride_route_points p where p.route_id = l.route_case_id and p.delete_by > now();
    if v_to is null then return v_said.arrives_at; end if;
    v_seconds := private.ride_line_seconds(l.environment, l.origin, p_position, v_to)
      * private.ride_eta_factor(l.environment, (private.ride_dispatch_config(l.environment, l.origin)).market, 'line', v_at);
  end if;
  return greatest(now(), v_at + make_interval(secs => v_seconds));
end $$;

CREATE OR REPLACE FUNCTION private.ride_position_hook(p_driver uuid, p_leg uuid, p_payload jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  l public.ride_legs;
  v_at timestamptz := (p_payload ->> 'at')::timestamptz;
begin
  select * into l from public.ride_legs where id = p_leg and driver_id = p_driver;
  if l.id is null then return; end if;
  -- Before the channel, which carries the forecast; and also with the channel off
  begin
    perform private.ride_eta_track(l, p_payload);
  exception when others then
    raise warning 'ride_eta_track: %', sqlerrm;
  end;
  if not private.live_updates_on() or not (l.status = 'boarded' or private.ride_share_from_accept(l)) then return; end if;
  insert into private.ride_live_marks as m (leg_id, observed_at) values (p_leg, v_at)
    on conflict (leg_id) do update set sent_at = now(), observed_at = excluded.observed_at
      where m.sent_at <= now() - interval '4 seconds' and m.observed_at < excluded.observed_at;
  if not found then return; end if;
  perform private.ride_live_publish(p_leg, 'position', jsonb_build_object('status', l.status, 'at', v_at,
    'lat', p_payload -> 'lat', 'lng', p_payload -> 'lng',
    'heading', case when (p_payload ->> 'heading')::float8 >= 0 and (p_payload ->> 'heading')::float8 < 360 then p_payload -> 'heading' end,
    'eta', (select e.arrives_at from private.ride_arrival_estimates e
      where e.leg_id = p_leg and e.updated_at > now() - interval '10 minutes' and e.arrives_at >= now()),
    'forecast', private.ride_arrival_forecast(l, p_payload)));
end $$;

-- ── The minutes of the price ──
CREATE OR REPLACE FUNCTION public.ride_measure_commit(p_route uuid, p_user uuid, p_version bigint, p_meters integer, p_minutes integer, p_geometry jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c private.ride_route_cases; current_input jsonb;
begin
 select * into c from private.ride_route_cases where id=p_route for update;
 if not found then raise exception 'route_unavailable'; end if;
 current_input:=public.ride_measure_input(p_route,p_user);
 if (current_input->>'verified')::boolean then return true; end if;
 if p_version is distinct from (current_input->>'version')::bigint then raise exception 'route_unavailable'; end if;
 if p_meters is null or p_meters not between 1 and 100000 or p_minutes is null or p_minutes not between 1 and 240
   or coalesce(p_geometry->>'type','')<>'LineString' or jsonb_typeof(p_geometry->'coordinates') is distinct from 'array'
   or jsonb_array_length(p_geometry->'coordinates') not between 2 and 12000 or pg_column_size(p_geometry)>1500000 then raise exception 'invalid_route_measurement'; end if;
 update private.ride_route_cases set status='verified',meters=p_meters,
   -- A ride of a booking is for another hour
   minutes=case when c.booking_id is null then private.ride_priced_minutes(c.environment,c.origin_area,p_minutes) else p_minutes end,source_ref='osrm/car/static',
   valid_until=now()+interval '30 minutes' where id=c.id;
 update private.ride_route_points set geometry=jsonb_build_object('type','LineString','coordinates',p_geometry->'coordinates'),
   router_minutes=p_minutes,delete_by=now()+interval '24 hours 30 minutes' where route_id=c.id;
 perform private.audit('ride.route_calculated','ride_route_cases',c.id::text,jsonb_build_object('environment',c.environment,'provider','osrm'));
 return true;
end $function$
;

CREATE OR REPLACE FUNCTION public.ride_estimate_options(p_user uuid, p_origin text, p_destination text, p_meters integer, p_minutes integer, p_lat double precision DEFAULT NULL::double precision, p_lng double precision DEFAULT NULL::double precision)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c private.ride_route_cases;
  k private.ride_markets;
begin
  if not private.ride_quote_open() or (p_user is null and not private.ride_guest_price_on()) then raise exception 'ride_feature_disabled'; end if;
  c.environment := private.ride_env();
  if p_meters is null or p_meters not between 1 and 100000 or p_minutes is null or p_minutes not between 1 and 240 then
    raise exception 'invalid_route_measurement';
  end if;
  if not coalesce(private.ride_area_allowed(c.environment, p_origin, 'quote') and private.ride_area_allowed(c.environment, p_destination, 'quote'), false) then
    raise exception 'route_unavailable';
  end if;
  -- Only in memory. A visitor has no id: the nil one is nobody's, and it keeps the arrival in the answer.
  c.passenger_id := coalesce(p_user, '00000000-0000-0000-0000-000000000000');
  c.origin_area := p_origin;
  c.destination_area := p_destination;
  c.meters := p_meters;
  c.minutes := private.ride_priced_minutes(c.environment, p_origin, p_minutes);
  k := private.ride_market_for(c.environment, p_origin, p_destination);
  perform set_config('workeasy.ride_pickup',
    case when p_lat is null or p_lng is null then '' else jsonb_build_object('lat', p_lat, 'lng', p_lng)::text end, true);
  return jsonb_build_object('market', k.code, 'currency', k.currency,
    'options', (select coalesce(jsonb_agg(jsonb_build_object('code', o -> 'code', 'label', o -> 'label', 'fare_cents', o -> 'fare_cents',
        'available', o -> 'available', 'approach_minutes', o -> 'approach_minutes', 'duration_minutes', o -> 'duration_minutes') order by i), '[]')
      from jsonb_array_elements(private.ride_class_list(c, c.passenger_id, now(), null)) with ordinality e (o, i)));
end $function$
;

revoke all on function private.ride_eta_slot(text, text, timestamptz), private.ride_eta_factor(text, text, text, timestamptz, integer),
  private.ride_priced_minutes(text, text, integer), private.ride_live_remaining(private.ride_live_routes, jsonb), private.ride_line_seconds(text, text, jsonb, jsonb),
  private.request_ride_live_route(uuid, uuid), private.ride_eta_track(public.ride_legs, jsonb), private.ride_eta_finish(uuid, text, timestamptz),
  private.ride_eta_step(), private.calibrate_ride_eta(), public.ride_live_route_claim(uuid, uuid), public.ride_live_route_commit(uuid, uuid, integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_live_route_claim(uuid, uuid), public.ride_live_route_commit(uuid, uuid, integer, jsonb) to service_role;
