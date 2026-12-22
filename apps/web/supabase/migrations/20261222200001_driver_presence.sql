-- Plan DM-02: "Ficar online". One touch in the app puts the driver online with a shift and the position of the device,
-- and a heartbeat keeps both alive until the driver stops, the shift ends or the device goes silent.
--
--   * private.ride_driver_presence is who went online through the app. A driver who went online by the older button
--     (public.ride_set_online) has no row here, sends no heartbeat and is never taken off by the sweep.
--   * the consent is one per version of the text, asked before the first position leaves the device, and can be withdrawn.
--   * a heartbeat proves that the app is alive; the position is only stored when the measurement is recent and precise,
--     because the search of nearby drivers (private.ride_nearby_drivers) looks at the last contact alone.
--   * public.ride_set_online, public.ride_can_transmit and public.ride_progress stay as they are. Who sees the car is
--     still decided there (plan DM-06).

-- ── Consent and presence ──
create table private.ride_location_consents (
  driver_id uuid not null references public.ride_drivers (id) on delete cascade,
  version text not null check (length(version) between 1 and 20),
  platform text not null check (platform in ('android', 'ios')),
  accepted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  primary key (driver_id, version)
);
create table private.ride_driver_presence (
  driver_id uuid primary key references public.ride_drivers (id) on delete cascade,
  platform text not null check (platform in ('android', 'ios')),
  -- The shift created by the button, which ends with the presence. Null when the driver had declared one.
  shift_id uuid,
  started_at timestamptz not null default now(),
  heartbeat_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text check (end_reason in ('driver', 'silence', 'shift', 'other')),
  check ((ended_at is null) = (end_reason is null))
) with (fillfactor = 70);
alter table private.ride_location_consents enable row level security;
alter table private.ride_driver_presence enable row level security;
revoke all on private.ride_location_consents, private.ride_driver_presence from public, anon, authenticated, service_role;

-- The version of the text in copy/corrida/online.ts. A new text takes a new version here, and everyone is asked again.
create function private.ride_location_consent_version() returns text
language sql immutable set search_path = '' as $$ select '2026-12-22'::text $$;
create function private.ride_location_consented(p_driver uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from private.ride_location_consents c
    where c.driver_id = p_driver and c.version = private.ride_location_consent_version() and c.withdrawn_at is null)
$$;

-- Going offline by any path ends the presence and gives back what is left of the shift the button created, unless a ride
-- is still tied to it. The name sorts before ride_driver_position_offline on purpose: the heartbeat takes the same two
-- rows in this order, so neither waits for the other in a circle.
create function private.end_driver_presence() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_shift uuid;
begin
  update private.ride_driver_presence set ended_at = now(),
      end_reason = coalesce(nullif(current_setting('workeasy.presence_end', true), ''), 'other')
    where driver_id = new.id and ended_at is null returning shift_id into v_shift;
  if v_shift is not null and not exists (
    select from private.ride_driver_shifts s join public.ride_legs l on l.driver_id = s.driver_id
      where s.id = v_shift and l.status in ('accepted', 'arriving', 'boarded', 'unknown')
        and coalesce(l.driver_slot, l.slot) operator(pg_catalog.&&) s.period) then
    delete from private.ride_driver_shifts where id = v_shift and lower(period) >= now();
    update private.ride_driver_shifts set period = tstzrange(lower(period), now(), '[)') where id = v_shift and upper(period) > now();
  end if;
  return null;
end $$;
create trigger ride_driver_ended_presence after update of online on public.ride_drivers
  for each row when (old.online and not new.online) execute function private.end_driver_presence();

-- A deleted account keeps neither (profiles are soft-deleted, so the cascade alone is not enough).
create function private.ride_presence_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.ride_driver_presence where driver_id = new.id;
  delete from private.ride_location_consents where driver_id = new.id;
  return new;
end $$;
create trigger ride_presence_forget after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null) execute function private.ride_presence_forget();

-- ── The position of one contact ──
-- Empty until the live car (plan DM-06) and the automatic estimate (plan DM-08).
create function private.ride_position_hook(p_driver uuid, p_leg uuid, p_payload jsonb) returns void
language sql security definer set search_path = '' as $$ select $$;

-- Says what became of the measurement: stored, none, imprecise, stale (a phone with the wrong clock too) or outside.
create function private.store_driver_position(p_driver uuid, p_at timestamptz, p_lat double precision, p_lng double precision,
  p_accuracy double precision, p_heading double precision, p_speed double precision) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_env text := private.ride_env();
  v_area text;
  v_market text;
begin
  if p_lat is null or p_lng is null or p_at is null then return 'none'; end if;
  if p_accuracy is null or not p_accuracy between 0 and 200 then return 'imprecise'; end if;
  if p_at < now() - interval '30 seconds' or p_at > now() + interval '15 seconds' then return 'stale'; end if;
  v_area := private.ride_point_area(v_env, p_lat, p_lng);
  v_market := (private.ride_dispatch_config(v_env, v_area)).market;
  if v_market is null then
    -- Out of the served area there is nobody to call: the last position inside it must not keep the driver there
    delete from private.ride_driver_positions where driver_id = p_driver;
    return 'outside';
  end if;
  insert into private.ride_driver_positions as p (driver_id, environment, market, area, lat, lng, accuracy_m, heading, speed_mps, observed_at)
    values (p_driver, v_env, v_market, v_area, p_lat, p_lng, p_accuracy,
      case when p_heading >= 0 and p_heading < 360 then p_heading end, case when p_speed between 0 and 100 then p_speed end, p_at)
    on conflict (driver_id) do update set environment = excluded.environment, market = excluded.market, area = excluded.area,
      lat = excluded.lat, lng = excluded.lng, accuracy_m = excluded.accuracy_m, heading = excluded.heading,
      speed_mps = excluded.speed_mps, observed_at = excluded.observed_at, seen_at = now()
    where p.observed_at <= excluded.observed_at;
  return 'stored';
end $$;

-- ── The app of the driver ──
-- Whether the button exists for this person, before anything is asked of the device.
create function public.driver_presence() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'available', coalesce(private.ride_env() = 'live' and (select location_enabled from private.ride_signal_settings)
      and d.status = 'approved' and private.ride_driver_valid(d.id, private.sp_date(now())), false),
    'consented', private.ride_location_consented(d.id),
    'online', coalesce(d.online and p.ended_at is null and p.driver_id is not null, false),
    'shift_until', (select upper(s.period) from private.ride_driver_shifts s
      where s.driver_id = d.id and s.period operator(pg_catalog.@>) now()))
  from (select auth.uid() as uid) me
    join public.ride_drivers d on d.id = me.uid
    left join private.ride_driver_presence p on p.driver_id = d.id
$$;

create function public.driver_go_online(p_lat double precision, p_lng double precision, p_accuracy double precision,
  p_platform text, p_consent boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := private.require_ride_feature('dispatch');
  v_env text := private.ride_env();
  v_area text;
  v_shift uuid;
  v_until timestamptz;
  v_position text;
begin
  if p_platform is null or p_platform not in ('android', 'ios') then raise exception 'invalid_input'; end if;
  -- The simulation refuses the GPS of a real device, as in public.ride_can_transmit
  if v_env <> 'live' or not coalesce((select location_enabled from private.ride_signal_settings), false) then
    raise exception 'location_disabled'; end if;
  perform from public.ride_drivers where id = v_uid and environment = v_env for update;
  if not found or not private.ride_driver_valid(v_uid, private.sp_date(now())) then raise exception 'driver_ineligible'; end if;
  if p_lat is null or p_lng is null or p_accuracy is null or not p_accuracy between 0 and 200 then raise exception 'location_imprecise'; end if;

  v_area := private.ride_point_area(v_env, p_lat, p_lng);
  if v_area is null or not private.ride_area_allowed(v_env, v_area, 'dispatch') then raise exception 'area_not_served'; end if;
  -- By areas, the dispatch needs a declared way to reach the passenger. By proximity, the position is enough.
  if (private.ride_dispatch_config(v_env, v_area)).mode = 'areas' and not exists (select from private.ride_approach_routes
    where environment = v_env and origin_area = v_area and valid_until > now()) then raise exception 'area_not_served'; end if;

  if p_consent then
    insert into private.ride_location_consents as c (driver_id, version, platform)
      values (v_uid, private.ride_location_consent_version(), p_platform)
      on conflict (driver_id, version) do update set platform = excluded.platform, accepted_at = now(), withdrawn_at = null
      where c.withdrawn_at is not null;
  elsif not private.ride_location_consented(v_uid) then
    raise exception 'location_consent_required';
  end if;

  select upper(period) into v_until from private.ride_driver_shifts where driver_id = v_uid and period operator(pg_catalog.@>) now();
  if v_until is null then
    -- Up to 12 hours, or until the next shift the driver declared
    v_until := least(now() + interval '12 hours', (select min(lower(period)) from private.ride_driver_shifts
      where driver_id = v_uid and lower(period) > now()));
    insert into private.ride_driver_shifts (driver_id, area, period) values (v_uid, v_area, tstzrange(now(), v_until, '[)'))
      returning id into v_shift;
  end if;
  perform public.ride_set_online(true);
  insert into private.ride_driver_presence as p (driver_id, platform, shift_id) values (v_uid, p_platform, v_shift)
    on conflict (driver_id) do update set platform = excluded.platform, heartbeat_at = now(), ended_at = null, end_reason = null,
      -- Touching the button again while online keeps the shift it had created
      shift_id = coalesce(excluded.shift_id, case when p.ended_at is null then p.shift_id end),
      started_at = case when p.ended_at is null then p.started_at else now() end;
  v_position := private.store_driver_position(v_uid, now(), p_lat, p_lng, p_accuracy, null, null);
  return jsonb_build_object('online', true, 'area', v_area, 'shift_until', v_until, 'position', v_position, 'next_seconds', 12);
end $$;

-- Works with the rides switched off too: nobody may be stuck online.
create function public.driver_go_offline(p_withdraw_consent boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  perform set_config('workeasy.presence_end', 'driver', true);
  update public.ride_drivers set online = false, updated_at = now() where id = v_uid and online;
  perform set_config('workeasy.presence_end', '', true);
  if p_withdraw_consent then
    update private.ride_location_consents set withdrawn_at = now() where driver_id = v_uid and withdrawn_at is null;
  end if;
  return jsonb_build_object('online', false);
end $$;

-- What the app sends while online: every 12 seconds when free, every 5 on a ride. Without a measurement (a garage, a
-- tunnel) it still says that the app is alive.
create function public.driver_heartbeat(p_at timestamptz default null, p_lat double precision default null,
  p_lng double precision default null, p_accuracy double precision default null, p_heading double precision default null,
  p_speed double precision default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_platform text;
  v_reason text;
  v_position text := 'discarded';
  v_leg public.ride_legs;
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  update private.ride_driver_presence set heartbeat_at = now()
    where driver_id = v_uid and ended_at is null and heartbeat_at <= now() - interval '3 seconds'
    returning platform into v_platform;
  if not found then
    select end_reason into v_reason from private.ride_driver_presence where driver_id = v_uid;
    if not found or v_reason is not null then
      return jsonb_build_object('online', false, 'reason', coalesce(v_reason, 'other')); end if;
  end if;
  select l.* into v_leg from public.ride_legs l where l.driver_id = v_uid and l.status in ('arriving', 'boarded')
    order by l.status = 'boarded' desc, l.pickup_at limit 1;

  if v_platform is not null then
    v_position := case when coalesce((select location_enabled from private.ride_signal_settings), false)
      then private.store_driver_position(v_uid, p_at, p_lat, p_lng, p_accuracy, p_heading, p_speed) else 'none' end;
    -- The sample of the ride, under the rule that already decides when a ride may be followed
    if v_leg.id is not null and p_lat is not null and p_lng is not null and p_accuracy between 0 and 200
       and p_at between now() - interval '30 seconds' and now() + interval '15 seconds' and public.ride_can_transmit(v_leg.id) then
      insert into private.ride_observations (leg_id, observed_at, latitude, longitude, accuracy_m, onboard)
        select v_leg.id, p_at, p_lat, p_lng, p_accuracy, v_leg.status = 'boarded'
        where not exists (select from private.ride_observations o where o.leg_id = v_leg.id and o.observed_at > p_at - interval '15 seconds')
        on conflict do nothing;
      perform private.ride_position_hook(v_uid, v_leg.id, jsonb_build_object('at', p_at, 'lat', p_lat, 'lng', p_lng,
        'accuracy_m', p_accuracy, 'heading', p_heading, 'speed_mps', p_speed));
    end if;
    -- The notice of a new offer is registered for 8 hours, and a shift lasts up to 12
    update private.ride_devices set expires_at = now() + interval '8 hours'
      where driver_id = v_uid and transport = v_platform and expires_at between now() and now() + interval '4 hours';
  end if;
  return jsonb_build_object('online', true, 'next_seconds', case when v_leg.id is null then 12 else 5 end, 'position', v_position,
    'offer', (select jsonb_build_object('leg', o.leg_id, 'expires_at', o.expires_at) from private.ride_driver_offers o
      where o.driver_id = v_uid and o.state = 'offered' and o.expires_at > now() order by o.expires_at limit 1),
    'leg', case when v_leg.id is not null then jsonb_build_object('id', v_leg.id, 'status', v_leg.status) end);
end $$;

-- ── Who went silent ──
-- 45 seconds without a heartbeat already means no offer; at 180 the driver goes offline, by the same update that wakes
-- the dispatch. Nobody is taken off during a ride.
create function private.ride_presence_sweep() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v record;
  v_count integer := 0;
begin
  for v in
    select p.driver_id, case when p.heartbeat_at < now() - interval '180 seconds' then 'silence' else 'shift' end as reason
    from private.ride_driver_presence p join public.ride_drivers d on d.id = p.driver_id and d.online
    where p.ended_at is null
      and (p.heartbeat_at < now() - interval '180 seconds'
        or not exists (select from private.ride_driver_shifts s where s.driver_id = p.driver_id and s.period operator(pg_catalog.@>) now()))
      and not exists (select from public.ride_legs l where l.driver_id = p.driver_id and (l.status in ('arriving', 'boarded')
        or (l.status = 'accepted' and lower(coalesce(l.driver_slot, l.slot)) <= now())))
    for update of p, d skip locked
  loop
    perform set_config('workeasy.presence_end', v.reason, true);
    update public.ride_drivers set online = false, updated_at = now() where id = v.driver_id;
    v_count := v_count + 1;
  end loop;
  perform set_config('workeasy.presence_end', '', true);
  return v_count;
end $$;
select cron.schedule('workeasy-driver-presence', '30 seconds', 'select private.ride_presence_sweep()');

-- ── The copy of one's own data ──
alter function public.ride_export_my_data() rename to ride_export_before_presence;
alter function public.ride_export_before_presence() set schema private;
create function public.ride_export_my_data() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_data jsonb := private.ride_export_before_presence(); v_uid uuid := auth.uid();
begin
  return v_data || jsonb_build_object(
    'driver_last_position', (select to_jsonb(p) - 'driver_id' from private.ride_driver_positions p where p.driver_id = v_uid),
    'driver_presence', (select to_jsonb(p) - 'driver_id' - 'shift_id' from private.ride_driver_presence p where p.driver_id = v_uid),
    'location_consents', coalesce((select jsonb_agg(to_jsonb(c) - 'driver_id' order by c.accepted_at)
      from private.ride_location_consents c where c.driver_id = v_uid), '[]'::jsonb));
end $$;
-- PostgreSQL views bind by function OID: rebind the account export to the new function.
create or replace view public.my_ride_data_export with (security_invoker = true) as
  select auth.uid() as id, public.ride_export_my_data() as mobility where auth.uid() is not null;

-- ── Grants ──
revoke all on function private.ride_location_consent_version(), private.ride_location_consented(uuid), private.end_driver_presence(),
  private.ride_presence_forget(), private.ride_position_hook(uuid, uuid, jsonb), private.ride_presence_sweep(),
  private.store_driver_position(uuid, timestamptz, double precision, double precision, double precision, double precision, double precision),
  private.ride_export_before_presence() from public, anon, authenticated, service_role;
revoke all on function public.driver_presence(), public.driver_go_offline(boolean), public.ride_export_my_data(),
  public.driver_go_online(double precision, double precision, double precision, text, boolean),
  public.driver_heartbeat(timestamptz, double precision, double precision, double precision, double precision, double precision)
  from public, anon, service_role;
grant execute on function public.driver_presence(), public.driver_go_offline(boolean), public.ride_export_my_data(),
  public.driver_go_online(double precision, double precision, double precision, text, boolean),
  public.driver_heartbeat(timestamptz, double precision, double precision, double precision, double precision, double precision)
  to authenticated;
