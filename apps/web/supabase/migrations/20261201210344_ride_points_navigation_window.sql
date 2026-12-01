-- Apply the same departure window to the position and route projections used
-- by the driver's navigation. Passenger and service-client visibility follows
-- the existing rules for those roles.
create function private.ride_driver_navigation_scheduled(p_status text, p_pickup_at timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select p_status = 'accepted' and p_pickup_at > now() + interval '30 minutes';
$$;
revoke all on function private.ride_driver_navigation_scheduled(text, timestamptz)
  from public, anon, authenticated, service_role;

create or replace function private.ride_unamended_points(p_leg uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  l public.ride_legs;
  r public.rides;
  is_client boolean;
  is_driver boolean;
  driver_scheduled boolean;
  a jsonb;
  b jsonb;
begin
  if u is null or not exists(select from public.profiles where id = u and deleted_at is null) then
    raise exception 'not_allowed';
  end if;
  select * into l from public.ride_legs where id = p_leg and environment = private.ride_env();
  if not found then raise exception 'not_allowed'; end if;
  select * into strict r from public.rides where id = l.ride_id;
  is_client := exists(select from public.bookings where id = r.booking_id and client_id = u);
  is_driver := u is not distinct from l.driver_id and l.status in ('accepted', 'arriving', 'boarded');
  if not (u = r.passenger_id or is_driver or is_client) then raise exception 'not_allowed'; end if;

  driver_scheduled := is_driver and private.ride_driver_navigation_scheduled(l.status, l.pickup_at);
  if driver_scheduled and u <> r.passenger_id and not is_client then
    return '{"origin":null,"destination":null}'::jsonb;
  end if;

  if l.route_case_id is not null then
    select origin, destination into a, b from private.ride_route_points
     where route_id = l.route_case_id and delete_by > now();
  else
    select origin, destination into a, b from private.ride_meeting_snapshots
     where quote_id = l.source_quote_id and seq = l.quote_seq;
  end if;
  if is_client and u <> r.passenger_id and (u is distinct from l.driver_id or driver_scheduled) then
    if l.service_endpoint is distinct from 'origin' then a := null; end if;
    if l.service_endpoint is distinct from 'destination' then b := null; end if;
  end if;
  if a is not null or b is not null then
    perform private.audit('ride.points_access', 'ride_legs', l.id::text, jsonb_build_object('environment', r.environment));
  end if;
  return jsonb_build_object('origin', a, 'destination', b);
end;
$$;

create or replace function public.ride_navigation_data(p_leg uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  route uuid;
  leg_status text;
  pickup timestamptz;
  is_passenger boolean;
begin
  if not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
  select l.route_case_id, l.status, l.pickup_at, r.passenger_id = u
    into route, leg_status, pickup, is_passenger
    from public.ride_legs l join public.rides r on r.id = l.ride_id
    where l.id = p_leg and l.environment = private.ride_env()
      and (r.passenger_id = u or (l.driver_id = u and l.status in ('accepted', 'arriving', 'boarded')));
  if not found then raise exception 'not_allowed'; end if;
  if not is_passenger and private.ride_driver_navigation_scheduled(leg_status, pickup) then return null; end if;
  return private.ride_path_info(route);
end;
$$;

create or replace function public.driver_navigation(p_leg uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.ride_legs;
  u uuid := auth.uid();
  detail jsonb;
  points jsonb;
  n private.ride_navigation_progress;
  dest jsonb;
begin
  select * into l from public.ride_legs where id = p_leg and driver_id = u
    and environment = private.ride_env() and status in ('accepted', 'arriving', 'boarded');
  if not found or not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
  if private.ride_driver_navigation_scheduled(l.status, l.pickup_at) then
    return jsonb_build_object('phase', 'scheduled');
  end if;
  points := public.ride_leg_points(l.id);
  detail := public.ride_navigation_data(l.id);
  select * into n from private.ride_navigation_progress where leg_id = l.id;
  dest := case when l.status = 'boarded' then coalesce((detail->'stops')->coalesce(n.stop_index, 0), points->'destination')
    else points->'origin' end;
  return jsonb_build_object('phase', l.status, 'target', dest, 'origin', points->'origin', 'destination', points->'destination',
    'stops', coalesce(detail->'stops', '[]'::jsonb), 'index', coalesce(n.stop_index, 0), 'instruction', detail->'instruction',
    'geometry', case when l.status = 'boarded' then detail->'geometry' end,
    'external_allowed', coalesce((select external_navigation from private.ride_dispatch_rules where environment = l.environment), false),
    'simulation', l.environment = 'simulation',
    'pickup_deviation_seconds', extract(epoch from n.actual_pickup - n.expected_pickup)::integer);
end;
$$;
