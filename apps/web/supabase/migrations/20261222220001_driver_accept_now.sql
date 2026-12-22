-- Plan DM-04: the driver's own screen, one action per state.
--   * driver_accept_now: accepting an offer of a ride for now already puts the driver on the way, in one transaction.
--   * driver_stop_leg: a driver who cancels or stops a ride says why, and both are stored together or not at all.
--   * driver_navigation also says whether the driver already arrived and whether the car is near the point.

-- ── Accept and go ──
create function public.driver_accept_now(p_leg uuid, p_key uuid, p_expires timestamptz) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  -- The second step has a key of its own, always the same for the same tap
  v_go uuid := md5(p_key::text || ':arriving')::uuid;
  v_answer jsonb := public.driver_decide_offer(p_leg, p_key, p_expires, true);
begin
  if (v_answer ->> 'replayed')::boolean then
    return case when exists (select from private.ride_events where actor_id = me and operation_key = v_go)
      then private.ride_command(p_leg, 'arriving', v_go) else v_answer end;
  end if;
  -- A ride with a time set waits for it, and so does one accepted while another is under way
  if exists (select from public.ride_legs l join public.rides r on r.id = l.ride_id
      where l.id = p_leg and (r.scheduled_at is not null or l.pickup_at > now() + interval '30 minutes'))
    or exists (select from public.ride_legs o where o.driver_id = me and o.id <> p_leg and o.status in ('arriving', 'boarded', 'unknown'))
  then return v_answer; end if;
  return private.ride_command(p_leg, 'arriving', v_go);
end $$;

-- ── Why the driver stopped ──
-- Without the person: the leg already says who the driver was.
create table private.ride_driver_stops (
  leg_id uuid primary key references public.ride_legs (id) on delete cascade,
  action text not null check (action in ('cancelled', 'unknown')),
  reason text not null check (reason in ('passenger_absent', 'passenger_asked', 'car', 'accident', 'safety', 'other')),
  created_at timestamptz not null default now()
);
alter table private.ride_driver_stops enable row level security;
revoke all on private.ride_driver_stops from public, anon, authenticated, service_role;

create function public.driver_stop_leg(p_leg uuid, p_key uuid, p_to text, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_answer jsonb;
begin
  if p_to is null or p_to not in ('cancelled', 'unknown') then raise exception 'invalid_ride_transition'; end if;
  if p_reason is null or p_reason not in ('passenger_absent', 'passenger_asked', 'car', 'accident', 'safety', 'other') then
    raise exception 'invalid_input'; end if;
  if not exists (select from public.ride_legs where id = p_leg and driver_id = auth.uid()) then raise exception 'not_allowed'; end if;
  v_answer := private.ride_command(p_leg, p_to, p_key);
  insert into private.ride_driver_stops (leg_id, action, reason) values (p_leg, v_answer ->> 'status', p_reason)
    on conflict (leg_id) do nothing;
  return v_answer;
end $$;

-- ── What the driver's screen reads during a ride ──
create or replace function public.driver_navigation(p_leg uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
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
    'pickup_deviation_seconds', extract(epoch from n.actual_pickup - n.expected_pickup)::integer,
    'arrived', exists (select from private.ride_pickup_arrivals a where a.leg_id = l.id),
    -- Null when the phone has no recent, precise position: the screen then trusts the driver
    'near', (select private.ride_point_distance(jsonb_build_object('lat', p.lat, 'lng', p.lng), dest) <= 150
      from private.ride_driver_positions p
      where p.driver_id = u and p.environment = l.environment and p.accuracy_m <= 100 and p.seen_at > now() - interval '45 seconds'));
end $$;

revoke all on function public.driver_accept_now(uuid, uuid, timestamptz), public.driver_stop_leg(uuid, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.driver_accept_now(uuid, uuid, timestamptz), public.driver_stop_leg(uuid, uuid, text, text) to authenticated;
