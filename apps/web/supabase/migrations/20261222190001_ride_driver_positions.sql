-- Plan DM-01: the last position of each driver who is online, and the dispatch mode of each market.
-- Nothing reads them yet. Without a row in private.ride_market_dispatch a market keeps the dispatch by areas.
--
-- No PostGIS (plan, decision 7). Every distance used by the dispatch is computed by the three functions of this file
-- (ride_point_area, ride_nearby_drivers, ride_route_progress), so that changing to PostGIS changes one file.
-- When to change is written in docs/operacao/31-despacho-por-posicao-e-escala.md.

-- ── The hot position: one row per driver, rewritten at each heartbeat ──
-- Only the primary key is indexed, on purpose: with some hundreds of rows a scan costs less than keeping an index of
-- coordinates that change every few seconds, and each update stays inside its page.
create table private.ride_driver_positions (
  driver_id uuid primary key references public.ride_drivers (id) on delete cascade,
  environment text not null,
  market text not null,
  area text not null,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m double precision not null check (accuracy_m between 0 and 200),
  heading double precision check (heading >= 0 and heading < 360),
  speed_mps double precision check (speed_mps between 0 and 100),
  -- When the device measured it, and when the server last heard from the device
  observed_at timestamptz not null,
  seen_at timestamptz not null default now(),
  foreign key (environment, market) references private.ride_markets (environment, code)
) with (fillfactor = 70);
alter table private.ride_driver_positions enable row level security;
revoke all on private.ride_driver_positions from public, anon, authenticated, service_role;

-- Going offline, by any path (the driver's button, a restriction, an erased account), erases the position at once.
create function private.forget_driver_position() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.ride_driver_positions where driver_id = new.id;
  return null;
end $$;
revoke all on function private.forget_driver_position() from public, anon, authenticated, service_role;
create trigger ride_driver_position_offline after update of online on public.ride_drivers
  for each row when (old.online and not new.online) execute function private.forget_driver_position();

-- And a device that went silent leaves nothing behind after one hour.
select cron.schedule('workeasy-driver-position-retention', '*/5 * * * *',
  $job$delete from private.ride_driver_positions where seen_at <= now() - interval '1 hour'$job$);

-- ── The dispatch mode of a market ──
create table private.ride_market_dispatch (
  environment text not null,
  market text not null,
  mode text not null default 'areas' check (mode in ('areas', 'proximity')),
  -- One offer at a time, 20 seconds each, to at most 6 drivers in a row (8 only when refusals are quick), within 4 km;
  -- without a heartbeat for 45 seconds there is no offer, and the search ends at 120 seconds (plan, decision 7)
  wave_size smallint not null default 1 check (wave_size between 1 and 3),
  offer_seconds smallint not null default 20 check (offer_seconds between 15 and 20),
  max_candidates smallint not null default 6 check (max_candidates between 1 and 8),
  radius_m integer not null default 4000 check (radius_m between 500 and 15000),
  fresh_seconds smallint not null default 45 check (fresh_seconds between 15 and 120),
  search_seconds smallint not null default 120 check (search_seconds between 30 and 600),
  -- From a straight line to minutes, while there is no router time. Starting guesses, to be measured in the rehearsal
  detour_factor numeric(3, 2) not null default 1.40 check (detour_factor between 1 and 3),
  fallback_kmh smallint not null default 18 check (fallback_kmh between 5 and 60),
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (environment, market),
  foreign key (environment, market) references private.ride_markets (environment, code)
);
alter table private.ride_market_dispatch enable row level security;
revoke all on private.ride_market_dispatch from public, anon, authenticated, service_role;

-- What applies to a leg that starts in this area. Always one row: an area of no market, or a market without
-- configuration, keeps the dispatch by areas.
create function private.ride_dispatch_config(p_env text, p_area text) returns private.ride_market_dispatch
language plpgsql stable security definer set search_path = '' as $$
declare v private.ride_market_dispatch;
begin
  select d.* into v from private.ride_market_areas a
    join private.ride_market_dispatch d on d.environment = a.environment and d.market = a.market
    where a.environment = p_env and a.area = p_area;
  if not found then
    v.environment := p_env;
    v.market := (select a.market from private.ride_market_areas a where a.environment = p_env and a.area = p_area);
    v.mode := 'areas';
  end if;
  return v;
end $$;

-- ── The three functions of distance ──
-- The area that contains a point, by the same rule (and the same tie-break) as the direct request.
create function private.ride_point_area(p_env text, p_lat double precision, p_lng double precision) returns text
language sql stable security definer set search_path = '' as $$
  select a.area from private.ride_route_areas a
    where a.environment = p_env and p_lat between -90 and 90 and p_lng between -180 and 180
      and point(p_lng, p_lat) operator(pg_catalog.<@) a.boundary
    order by a.area limit 1
$$;

-- The nearest drivers who can be called now: online, approved, heard from recently and not on a ride.
-- Whether one of them may take a given leg stays with private.ride_offer_eligible. With p_driver, only that one.
create function private.ride_nearby_drivers(p_env text, p_market text, p_lat double precision, p_lng double precision,
  p_radius_m integer, p_limit integer, p_fresh_seconds integer, p_driver uuid default null)
returns table (driver_id uuid, meters integer, seen_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.driver_id, round(n.m)::integer, n.seen_at
  from (
    select p.driver_id, p.seen_at,
      private.ride_point_distance(jsonb_build_object('lat', p.lat, 'lng', p.lng), jsonb_build_object('lat', p_lat, 'lng', p_lng)) as m
    from private.ride_driver_positions p
    join public.ride_drivers d on d.id = p.driver_id and d.environment = p.environment and d.online and d.status = 'approved'
    where p.environment = p_env and p.market = p_market and (p_driver is null or p.driver_id = p_driver)
      and p.seen_at > now() - make_interval(secs => p_fresh_seconds)
      -- A box a little larger than the circle spares the exact distance to who is far
      and abs(p.lat - p_lat) <= p_radius_m / 111000.0
      and abs(p.lng - p_lng) <= p_radius_m / (111000.0 * greatest(cos(radians(p_lat)), 0.01))
      and not exists (
        select from public.ride_legs l where l.driver_id = p.driver_id and (
          l.status in ('arriving', 'boarded')
          or (l.status = 'accepted' and lower(coalesce(l.driver_slot, l.slot)) <= now())
          or (l.status = 'unknown' and coalesce(l.driver_slot, l.slot) operator(pg_catalog.@>) now())))
  ) n
  where n.m <= p_radius_m
  order by n.m, n.driver_id
  limit greatest(p_limit, 0)
$$;

-- Where a point is along a route: how far off it, how much is behind and how long the route is, in metres.
-- p_path is the list of [lng, lat] of private.ride_route_points.geometry. p_from_m is the progress already known:
-- a street travelled both ways does not send the car back to the first pass.
create function private.ride_route_progress(p_path jsonb, p_lat double precision, p_lng double precision,
  p_from_m double precision default 0)
returns table (offset_m double precision, done_m double precision, total_m double precision)
language sql immutable set search_path = '' as $$
  with node as (
    select j.n, ((j.v ->> 0)::float8 - p_lng) * 111195 * cos(radians(p_lat)) as x, ((j.v ->> 1)::float8 - p_lat) * 111195 as y
    from jsonb_array_elements(p_path) with ordinality j(v, n)
  ), seg as (
    select n, x, y, lead(x) over w - x as dx, lead(y) over w - y as dy from node window w as (order by n)
  ), len as (
    select *, sqrt(dx * dx + dy * dy) as m from seg where dx is not null
  ), placed as (
    select *, sum(m) over (order by n) - m as before_m, sum(m) over () as whole_m,
      coalesce(greatest(0, least(1, -(x * dx + y * dy) / nullif(m * m, 0))), 0) as t
    from len
  )
  select sqrt(power(x + t * dx, 2) + power(y + t * dy, 2)), least(whole_m, greatest(before_m + t * m, coalesce(p_from_m, 0))), whole_m
  from placed
  where before_m + m >= least(coalesce(p_from_m, 0), whole_m) - 1
  -- To the metre, so that of two passes on the same street the first one ahead wins
  order by round(sqrt(power(x + t * dx, 2) + power(y + t * dy, 2))), n
  limit 1
$$;
revoke all on function private.ride_dispatch_config(text, text), private.ride_point_area(text, double precision, double precision),
  private.ride_nearby_drivers(text, text, double precision, double precision, integer, integer, integer, uuid),
  private.ride_route_progress(jsonb, double precision, double precision, double precision)
  from public, anon, authenticated, service_role;

-- ── Administration ──
-- In the live network one administrator may only go back to the dispatch by areas. Turning proximity on there takes two
-- people (DD132) and comes with the dispatch that uses it (plan DM-03).
create function public.admin_set_market_dispatch(p_market text, p_mode text, p_offer_seconds integer default 20,
  p_max_candidates integer default 6, p_radius_m integer default 4000) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_env text := private.ride_env();
  v_before private.ride_market_dispatch;
  v_after private.ride_market_dispatch;
begin
  perform private.require_admin();
  if p_mode is null or p_mode not in ('areas', 'proximity')
     or not exists (select from private.ride_markets where environment = v_env and code = p_market) then
    raise exception 'invalid_input';
  end if;
  if v_env <> 'simulation' and p_mode <> 'areas' then raise exception 'not_allowed'; end if;
  select * into v_before from private.ride_market_dispatch where environment = v_env and market = p_market for update;
  if v_env <> 'simulation' then
    -- Only the way back; the other numbers stay as they were approved
    update private.ride_market_dispatch set mode = 'areas', updated_by = auth.uid(), updated_at = now()
      where environment = v_env and market = p_market returning * into v_after;
    if not found then return jsonb_build_object('market', p_market, 'mode', 'areas'); end if;
  else
    insert into private.ride_market_dispatch as d (environment, market, mode, offer_seconds, max_candidates, radius_m, updated_by)
      values (v_env, p_market, p_mode, p_offer_seconds, p_max_candidates, p_radius_m, auth.uid())
      on conflict (environment, market) do update set mode = excluded.mode, offer_seconds = excluded.offer_seconds,
        max_candidates = excluded.max_candidates, radius_m = excluded.radius_m, updated_by = excluded.updated_by, updated_at = now()
      returning * into v_after;
  end if;
  perform private.audit('ride.market_dispatch_set', 'ride_market_dispatch', v_env || '/' || p_market,
    jsonb_build_object('before', to_jsonb(v_before), 'after', to_jsonb(v_after)));
  return to_jsonb(v_after) - 'updated_by';
end $$;

-- A made-up position, for the rehearsal of the dispatch without devices. Refused in the live network.
create function public.admin_seed_ride_position(p_driver uuid, p_lat double precision, p_lng double precision) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_area text;
  v_market text;
begin
  perform private.require_admin();
  if private.ride_env() <> 'simulation' then raise exception 'not_allowed'; end if;
  -- Held until the end, so that going offline at the same time cannot leave a position behind
  perform from public.ride_drivers where id = p_driver and environment = 'simulation' and online and status = 'approved' for share;
  if not found then raise exception 'invalid_input'; end if;
  v_area := private.ride_point_area('simulation', p_lat, p_lng);
  v_market := (select a.market from private.ride_market_areas a where a.environment = 'simulation' and a.area = v_area);
  if v_market is null then raise exception 'invalid_input'; end if;
  insert into private.ride_driver_positions as p (driver_id, environment, market, area, lat, lng, accuracy_m, observed_at)
    values (p_driver, 'simulation', v_market, v_area, p_lat, p_lng, 10, now())
    on conflict (driver_id) do update set environment = excluded.environment, market = excluded.market, area = excluded.area,
      lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m, heading = null, speed_mps = null,
      observed_at = excluded.observed_at, seen_at = now();
  return jsonb_build_object('area', v_area, 'market', v_market);
end $$;
revoke all on function public.admin_set_market_dispatch(text, text, integer, integer, integer),
  public.admin_seed_ride_position(uuid, double precision, double precision) from public, anon;
grant execute on function public.admin_set_market_dispatch(text, text, integer, integer, integer),
  public.admin_seed_ride_position(uuid, double precision, double precision) to authenticated;
