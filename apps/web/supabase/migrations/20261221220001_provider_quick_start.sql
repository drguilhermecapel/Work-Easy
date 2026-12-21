-- Plan QT-02: the registration of someone who wants to work, in one screen.
--
-- 1. start_provider(...): creates the draft registration with the page address made here from the name (nobody types
--    it), the home district and the districts of the chosen reach. Calling it again answers the registration that
--    exists and changes nothing. become_provider() stays as it is for the old screen.
-- 2. join_worker_waitlist(...): outside the launch cell there are no requests yet, so the screen asks for no document
--    and keeps one row per person with occupation, district and reach (name and phone live in the profile). It is a
--    table of its own, not waitlist_entries: that one counts clients waiting, and the gates read it as demand.
-- 3. my_waitlists_export(): the caller's rows in the private waiting lists (work and city), for the data export.
-- 4. admin_worker_waitlist_summary(): administrators read how many wait per occupation and district, never who.

create table private.worker_waitlist (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  occupation_slug text not null references public.occupations (slug) on update cascade on delete cascade,
  neighborhood_id uuid not null references public.neighborhoods (id) on delete cascade,
  coverage text not null check (coverage in ('bairro', 'zona', 'cidade')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.worker_waitlist enable row level security;
revoke all on private.worker_waitlist from public, anon, authenticated, service_role;
create index worker_waitlist_place on private.worker_waitlist (occupation_slug, neighborhood_id);
create index worker_waitlist_neighborhood on private.worker_waitlist (neighborhood_id);

-- 1 ---------------------------------------------------------------------------
create function public.start_provider(
  p_display_name text,
  p_occupation text,
  p_neighborhood uuid,
  p_coverage text,
  p_registry_number text default null,
  p_registry_uf text default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_name text := regexp_replace(btrim(coalesce(p_display_name, '')), '\s+', ' ', 'g');
  v_uf text := upper(nullif(btrim(p_registry_uf), ''));
  v_place public.neighborhoods%rowtype;
  v_base text;
  v_slug text;
  v_rows integer;
begin
  if v_uid is null or not exists (select from public.profiles p where p.id = v_uid and p.deleted_at is null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select p.slug into v_slug from public.providers p where p.id = v_uid;
  if v_slug is not null then
    return jsonb_build_object('provider_id', v_uid, 'slug', v_slug, 'created', false);
  end if;

  select * into v_place from public.neighborhoods n where n.id = p_neighborhood;
  if v_place.id is null or char_length(v_name) not between 2 and 120
     or p_coverage is null or p_coverage not in ('bairro', 'zona', 'cidade')
     or (v_uf is not null and v_uf !~ '^[A-Z]{2}$')
     or not exists (select from public.occupations o where o.slug = p_occupation) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  -- "Ana Souza" -> ana-souza, then ana-souza-2... A concurrent call for the same address or person inserts nothing
  -- and the loop looks again.
  v_base := coalesce(nullif(btrim(left(private.city_slug(v_name), 70), '-'), ''), 'profissional');
  for i in 1..60 loop
    v_slug := case when i = 1 then v_base
                   when i <= 50 then v_base || '-' || i
                   else v_base || '-' || substr(md5(v_uid::text || i::text), 1, 8) end;
    insert into public.providers (id, display_name, slug, base_neighborhood_id)
    values (v_uid, v_name, v_slug, v_place.id)
    on conflict do nothing;
    get diagnostics v_rows = row_count;
    exit when v_rows = 1;
    if exists (select from public.providers p where p.id = v_uid) then
      return jsonb_build_object('provider_id', v_uid,
        'slug', (select p.slug from public.providers p where p.id = v_uid), 'created', false);
    end if;
  end loop;
  if v_rows <> 1 then
    raise exception 'slug_taken' using errcode = 'P0001';
  end if;

  -- private.apply_registry_rule still asks for the registry number where the occupation needs one
  insert into public.provider_occupations (provider_id, occupation_slug, is_primary, registry_number, registry_uf)
  values (v_uid, p_occupation, true, p_registry_number, v_uf);

  insert into public.provider_neighborhoods (provider_id, neighborhood_id)
  select v_uid, n.id from public.neighborhoods n
   where n.id = v_place.id
      or (n.city = v_place.city and (p_coverage = 'cidade' or (p_coverage = 'zona' and n.zone = v_place.zone)));

  update public.profiles set role = 'provider' where id = v_uid;
  perform private.audit('provider.created', 'provider', v_uid::text,
                        jsonb_build_object('occupation', p_occupation, 'coverage', p_coverage));
  return jsonb_build_object('provider_id', v_uid, 'slug', v_slug, 'created', true);
end $$;

-- 2 ---------------------------------------------------------------------------
create function public.join_worker_waitlist(p_occupation text, p_neighborhood uuid, p_coverage text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  -- Someone already registered has nothing to wait for here
  if v_uid is null or not exists (select from public.profiles p where p.id = v_uid and p.deleted_at is null)
     or exists (select from public.providers p where p.id = v_uid) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_coverage is null or p_coverage not in ('bairro', 'zona', 'cidade')
     or not exists (select from public.occupations o where o.slug = p_occupation)
     or not exists (select from public.neighborhoods n where n.id = p_neighborhood) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  insert into private.worker_waitlist as w (user_id, occupation_slug, neighborhood_id, coverage)
  values (v_uid, p_occupation, p_neighborhood, p_coverage)
  on conflict (user_id) do update
    set occupation_slug = excluded.occupation_slug, neighborhood_id = excluded.neighborhood_id,
        coverage = excluded.coverage, updated_at = now();
end $$;

-- The caller's own row, or null.
create function public.my_worker_waitlist() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('occupation_slug', w.occupation_slug, 'neighborhood_id', w.neighborhood_id,
                            'coverage', w.coverage, 'created_at', w.created_at)
    from private.worker_waitlist w where w.user_id = (select auth.uid())
$$;

create function public.leave_worker_waitlist() returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_rows integer;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  delete from private.worker_waitlist w where w.user_id = auth.uid();
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end $$;

-- A deleted account leaves no row behind (profiles are soft-deleted, so the cascade alone is not enough). The old
-- screen registers through become_provider(), so the row also goes when a registration appears by any path.
create function private.worker_waitlist_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.worker_waitlist w where w.user_id = new.id;
  return null;
end $$;
create trigger worker_waitlist_forget after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.worker_waitlist_forget();
create trigger worker_waitlist_registered after insert on public.providers
  for each row execute function private.worker_waitlist_forget();

-- 3 ---------------------------------------------------------------------------
create function public.my_waitlists_export() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'work', public.my_worker_waitlist(),
    'cities', coalesce((select jsonb_agg(jsonb_build_object('uf', c.uf, 'city_slug', c.city_slug, 'created_at', c.created_at)
                                         order by c.created_at, c.uf, c.city_slug)
                          from private.city_waitlist c where c.user_id = (select auth.uid())), '[]'::jsonb))
$$;

-- 4 ---------------------------------------------------------------------------
create function public.admin_worker_waitlist_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('occupation_slug', g.occupation_slug, 'neighborhood_name', g.name, 'waiting', g.waiting)
                     order by g.waiting desc, g.name, g.occupation_slug)
      from (select w.occupation_slug, n.name, count(*)::integer as waiting
              from private.worker_waitlist w
              join public.neighborhoods n on n.id = w.neighborhood_id
             group by w.occupation_slug, n.id, n.name) g), '[]'::jsonb);
end $$;

-- ── Grants ──
revoke all on function private.worker_waitlist_forget() from public, anon, authenticated, service_role;
revoke all on function public.start_provider(text, text, uuid, text, text, text),
  public.join_worker_waitlist(text, uuid, text), public.my_worker_waitlist(), public.my_waitlists_export(), public.leave_worker_waitlist(),
  public.admin_worker_waitlist_summary() from public, anon, authenticated, service_role;
grant execute on function public.start_provider(text, text, uuid, text, text, text),
  public.join_worker_waitlist(text, uuid, text), public.my_worker_waitlist(), public.my_waitlists_export(), public.leave_worker_waitlist(),
  public.admin_worker_waitlist_summary() to authenticated;
