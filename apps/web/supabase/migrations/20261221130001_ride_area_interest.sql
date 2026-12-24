-- Plan CP-03: where the WorkEasy has no drivers yet, the ride screen ends in something useful.
--
-- 1. "Avise-me quando chegar": a signed-in person leaves a point rounded to 2 decimal places (about 1 km).
--    One row per person and cell; repeating does not duplicate. Nothing else is kept: no address, no time
--    of day, no device. Each person reads and removes only their own cells; administrators read counts
--    per cell, never who. The rows go away when the account is deleted.
-- 2. Other ride apps for a visitor, without an account (plan, decision 18): an anonymous read of the same
--    list as ride_external_direct_options, only while the direct entry is on AND the internal switch
--    ride_guest_external_enabled is on. The switch starts off and goes to production only with the
--    lawyer's written answer. Nothing is recorded for a visitor: no handoff row, no point.

-- ── Switch ──
insert into public.platform_settings (key, value, internal) values ('ride_guest_external_enabled', 'false'::jsonb, true)
on conflict (key) do nothing;
alter table public.platform_settings add constraint ride_guest_external_flag_boolean
  check (key <> 'ride_guest_external_enabled' or jsonb_typeof(value) = 'boolean');

-- ── Interest per cell ──
create table private.ride_area_interest (
  user_id uuid not null references public.profiles(id) on delete cascade,
  lat numeric(5,2) not null check (lat between -90 and 90),
  lng numeric(5,2) not null check (lng between -180 and 180),
  created_at timestamptz not null default now(),
  primary key (user_id, lat, lng)
);
alter table private.ride_area_interest enable row level security;
revoke all on private.ride_area_interest from public, anon, authenticated, service_role;
create index ride_area_interest_cell on private.ride_area_interest (lat, lng);

-- The point must be {lat, lng} with numbers in range; it is rounded here whatever the client sent.
create function public.ride_notify_me(p_point jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_lat numeric(5,2);
  v_lng numeric(5,2);
  v_rows integer;
begin
  if v_uid is null or not private.ride_active_user(v_uid) then raise exception 'not_allowed'; end if;
  if jsonb_typeof(p_point) is distinct from 'object'
     or jsonb_typeof(p_point -> 'lat') is distinct from 'number'
     or jsonb_typeof(p_point -> 'lng') is distinct from 'number'
     or (p_point ->> 'lat')::numeric not between -90 and 90
     or (p_point ->> 'lng')::numeric not between -180 and 180 then
    raise exception 'invalid_input';
  end if;
  v_lat := round((p_point ->> 'lat')::numeric, 2);
  v_lng := round((p_point ->> 'lng')::numeric, 2);
  -- A person follows at most 5 cells: enough for home, work and a few more, not a trail.
  if not exists (select from private.ride_area_interest i where i.user_id = v_uid and i.lat = v_lat and i.lng = v_lng)
     and (select count(*) from private.ride_area_interest i where i.user_id = v_uid) >= 5 then
    raise exception 'rate_limited';
  end if;
  insert into private.ride_area_interest (user_id, lat, lng) values (v_uid, v_lat, v_lng)
  on conflict (user_id, lat, lng) do nothing;
  get diagnostics v_rows = row_count;
  return jsonb_build_object('lat', v_lat, 'lng', v_lng, 'created', v_rows = 1);
end $$;

-- The caller's own cells, newest first.
create function public.ride_notify_me_status() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('lat', i.lat, 'lng', i.lng, 'created_at', i.created_at)
      order by i.created_at desc, i.lat, i.lng)
    from private.ride_area_interest i where i.user_id = v_uid), '[]'::jsonb);
end $$;

-- Removes every cell of the caller; answers how many went away.
create function public.ride_notify_me_cancel() returns integer language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_rows integer;
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  delete from private.ride_area_interest i where i.user_id = v_uid;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

-- Administrators: people per cell, for the gate that opens the next region. Never who.
create function public.admin_ride_area_interest() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('lat', c.lat, 'lng', c.lng, 'people', c.people)
      order by c.people desc, c.lat, c.lng)
    from (select i.lat, i.lng, count(*)::integer as people
            from private.ride_area_interest i join public.profiles p on p.id = i.user_id and p.deleted_at is null
           group by i.lat, i.lng) c), '[]'::jsonb);
end $$;

-- A deleted account leaves no cell behind (profiles are soft-deleted, so the cascade alone is not enough).
create function private.ride_area_interest_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.ride_area_interest i where i.user_id = new.id;
  return new;
end $$;
create trigger ride_area_interest_forget after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.ride_area_interest_forget();

-- ── Other apps for a visitor ──
create function private.ride_guest_external_on() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_external_direct_on() and private.setting_bool('ride_guest_external_enabled', false)
$$;

-- The same apps, in the same order, as ride_external_direct_options; an empty list while either switch is off.
create function public.ride_external_direct_public() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.ride_guest_external_on() then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('code', a.code, 'has_prefill', a.code <> 'indrive', 'estimate', null) order by a.position)
    from private.ride_external_apps a where a.environment = private.ride_env() and private.ride_external_app_listed(a)), '[]'::jsonb);
end $$;

-- ── Grants ──
revoke all on function private.ride_area_interest_forget(), private.ride_guest_external_on() from public, anon, authenticated, service_role;
revoke all on function public.ride_notify_me(jsonb), public.ride_notify_me_status(), public.ride_notify_me_cancel(),
  public.admin_ride_area_interest(), public.ride_external_direct_public() from public, anon, authenticated, service_role;
grant execute on function public.ride_notify_me(jsonb), public.ride_notify_me_status(), public.ride_notify_me_cancel(),
  public.admin_ride_area_interest() to authenticated;
grant execute on function public.ride_external_direct_public() to anon, authenticated;
