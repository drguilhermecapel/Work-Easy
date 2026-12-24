-- Who wants to drive while the rides are closed (plan QT-13), instead of a screen that says the module is off.
--
-- 1. One row per person: the city and whether there is a car. The contact is the one of the account. Repeating changes
--    the row. It goes away when the person leaves, when the account is deleted, or after 12 months.
-- 2. Administrators read people per city, never who.
-- 3. The switch driver_waitlist_enabled starts off: collecting needs the notice and the end date the register of
--    processing (OP-30) asks for before the first registration.

insert into public.platform_settings (key, value, internal) values ('driver_waitlist_enabled', 'false'::jsonb, true)
on conflict (key) do nothing;
alter table public.platform_settings add constraint driver_waitlist_flag_boolean
  check (key <> 'driver_waitlist_enabled' or jsonb_typeof(value) = 'boolean');

create table private.driver_waitlist (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  uf text not null check (uf ~ '^[A-Z]{2}$'),
  city_slug text not null check (city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(city_slug) <= 60),
  city_name text not null check (length(city_name) between 2 and 60),
  has_vehicle boolean not null,
  created_at timestamptz not null default now()
);
alter table private.driver_waitlist enable row level security;
revoke all on private.driver_waitlist from public, anon, authenticated, service_role;
create index driver_waitlist_city on private.driver_waitlist (uf, city_slug);

create function public.join_driver_waitlist(p_uf text, p_city text, p_has_vehicle boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_uf text := upper(btrim(coalesce(p_uf, '')));
  v_name text := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  v_slug text := private.city_slug(v_name);
begin
  if v_uid is null or not private.setting_bool('driver_waitlist_enabled', false)
     or not exists (select from public.profiles p where p.id = v_uid and p.deleted_at is null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_has_vehicle is null or length(v_name) not between 2 and 60 or v_slug = '' or length(v_slug) > 60
     or v_uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                     'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  insert into private.driver_waitlist (user_id, uf, city_slug, city_name, has_vehicle)
    values (v_uid, v_uf, v_slug, v_name, p_has_vehicle)
    on conflict (user_id) do update set uf = excluded.uf, city_slug = excluded.city_slug, city_name = excluded.city_name,
      has_vehicle = excluded.has_vehicle, created_at = now();
end $$;

-- Whether the list is open, and the caller's own row
create function public.my_driver_waitlist() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('open', private.setting_bool('driver_waitlist_enabled', false),
    'entry', (select jsonb_build_object('uf', w.uf, 'city', w.city_name, 'has_vehicle', w.has_vehicle, 'created_at', w.created_at)
                from private.driver_waitlist w where w.user_id = (select auth.uid())))
$$;

create function public.leave_driver_waitlist() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  delete from private.driver_waitlist w where w.user_id = auth.uid();
end $$;

-- Profiles are soft-deleted, so the cascade alone is not enough
create function private.driver_waitlist_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.driver_waitlist w where w.user_id = new.id;
  return null;
end $$;
create trigger driver_waitlist_forget after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.driver_waitlist_forget();

create function private.expire_driver_waitlist() returns void language sql security definer set search_path = '' as $$
  delete from private.driver_waitlist where created_at < now() - interval '12 months'
$$;
select cron.schedule('workeasy-driver-waitlist', '27 4 * * *', 'select private.expire_driver_waitlist()');

-- Same function as 20261221220001, plus the list of drivers
create or replace function public.my_waitlists_export() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'work', public.my_worker_waitlist(),
    'driving', public.my_driver_waitlist() -> 'entry',
    'cities', coalesce((select jsonb_agg(jsonb_build_object('uf', c.uf, 'city_slug', c.city_slug, 'created_at', c.created_at)
                                         order by c.created_at, c.uf, c.city_slug)
                          from private.city_waitlist c where c.user_id = (select auth.uid())), '[]'::jsonb))
$$;

create function public.admin_driver_waitlist_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('uf', g.uf, 'city_name', g.city_name, 'waiting', g.waiting, 'with_vehicle', g.with_vehicle)
      order by g.waiting desc, g.city_name, g.uf)
    from (select w.uf, min(w.city_name) as city_name, count(*)::integer as waiting, (count(*) filter (where w.has_vehicle))::integer as with_vehicle
      from private.driver_waitlist w group by w.uf, w.city_slug) g), '[]'::jsonb);
end $$;

revoke all on function private.driver_waitlist_forget(), private.expire_driver_waitlist(), public.join_driver_waitlist(text, text, boolean),
  public.my_driver_waitlist(), public.leave_driver_waitlist(), public.admin_driver_waitlist_summary() from public, anon, authenticated, service_role;
grant execute on function public.join_driver_waitlist(text, text, boolean), public.my_driver_waitlist(), public.leave_driver_waitlist(),
  public.admin_driver_waitlist_summary() to authenticated;
