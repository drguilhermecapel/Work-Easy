-- Owner's request of 30/12/2026 (DD252): one professional, one main service and as many others as they do.
--
-- public.provider_occupations already is the table of many to many: one row per professional and service (primary key),
-- is_primary, one main service each (unique index provider_occupations_one_primary) and its own approval and registry.
-- What was missing: a way to choose more than one service, in the registration and later.
--
-- 1. Backfill: who has services and none marked as the main one gets one. Everybody else already has it.
-- 2. public.save_my_occupations(...): the main service and the others, saved together or not at all.
-- 3. A service taken off the profile takes back the proposals and the booking requests still without an answer.
-- 4. public.start_provider(...) receives the other services too. A call with the six old parameters goes on working.

-- 1 ---------------------------------------------------------------------------
-- Offered services first, then the oldest. Running it again finds nothing to change.
update public.provider_occupations po
   set is_primary = true
  from (select distinct on (x.provider_id) x.provider_id, x.occupation_slug
          from public.provider_occupations x
          join public.occupations o on o.slug = x.occupation_slug
         where not exists (select 1 from public.provider_occupations y where y.provider_id = x.provider_id and y.is_primary)
         order by x.provider_id, o.is_active desc, x.approved desc, x.created_at, x.occupation_slug) chosen
 where po.provider_id = chosen.provider_id and po.occupation_slug = chosen.occupation_slug;

-- 2 ---------------------------------------------------------------------------
-- The list as it is saved: each service once, without the main one. At most 10 services for one person.
create function private.other_services(p_primary text, p_others text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_others text[];
begin
  select coalesce(array_agg(distinct o.slug order by o.slug), '{}') into v_others
    from unnest(p_others) as o(slug) where o.slug is not null and o.slug is distinct from p_primary;
  if cardinality(v_others) > 9 then
    raise exception 'too_many_services' using errcode = 'P0001';
  end if;
  return v_others;
end;
$$;
revoke all on function private.other_services(text, text[]) from public, anon, service_role;
grant execute on function private.other_services(text, text[]) to authenticated;

-- Runs as the caller: the row level rules and the triggers of provider_occupations stay the ones that decide (own rows,
-- a new service never approved, no change while the registration is in review, the registry number where it is asked).
-- p_registries: {"<slug>": {"number": "...", "uf": "SP"}}, only for the services that need one.
create function public.save_my_occupations(p_primary text, p_others text[] default '{}', p_registries jsonb default '{}')
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status public.provider_status;
  v_others text[] := private.other_services(p_primary, p_others);
begin
  -- Two saves at once would each see the main service of before
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('save_my_occupations:' || v_uid::text, 0));
  select p.status into v_status from public.providers p where p.id = v_uid;
  if v_status is null or v_status not in ('draft', 'approved') then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if (select count(*) from public.occupations o where o.slug = p_primary or o.slug = any (v_others)) <> cardinality(v_others) + 1
     or jsonb_typeof(coalesce(p_registries, '{}')) <> 'object' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  update public.provider_occupations po set is_primary = false
   where po.provider_id = v_uid and po.is_primary and po.occupation_slug <> p_primary;

  insert into public.provider_occupations (provider_id, occupation_slug, is_primary, registry_number, registry_uf)
  select v_uid, s.slug, s.slug = p_primary,
         p_registries -> s.slug ->> 'number', upper(nullif(btrim(p_registries -> s.slug ->> 'uf'), ''))
    from unnest(v_others || p_primary) as s(slug)
   where not exists (select 1 from public.provider_occupations po where po.provider_id = v_uid and po.occupation_slug = s.slug);

  update public.provider_occupations po set is_primary = true
   where po.provider_id = v_uid and po.occupation_slug = p_primary and not po.is_primary;

  -- Its prices go with it (foreign key of public.services); what is already agreed stays
  delete from public.provider_occupations po
   where po.provider_id = v_uid and not po.is_primary and po.occupation_slug <> all (v_others);
end;
$$;
revoke all on function public.save_my_occupations(text, text[], jsonb) from public, anon, authenticated, service_role;
grant execute on function public.save_my_occupations(text, text[], jsonb) to authenticated;

-- 3 ---------------------------------------------------------------------------
-- The same end as a service that lost its approval (20261109000005). When the whole registration goes, the professional
-- is no longer there and nothing is done here.
create function private.on_occupation_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.providers p where p.id = old.provider_id) then
    perform private.withdraw_unapproved_offers(old.provider_id, old.occupation_slug);
  end if;
  return null;
end;
$$;
revoke all on function private.on_occupation_removed() from public, anon, authenticated, service_role;
create trigger provider_occupations_91_removed
  after delete on public.provider_occupations
  for each row execute function private.on_occupation_removed();

-- 4 ---------------------------------------------------------------------------
drop function public.start_provider(text, text, uuid, text, text, text);
create function public.start_provider(
  p_display_name text,
  p_occupation text,
  p_neighborhood uuid,
  p_coverage text,
  p_registry_number text default null,
  p_registry_uf text default null,
  p_others text[] default null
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
  v_others text[] := private.other_services(p_occupation, p_others);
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

  -- The other services of the same person. One that needs a registry number is added later, in the registration
  insert into public.provider_occupations (provider_id, occupation_slug, is_primary)
  select v_uid, o.slug, false from unnest(v_others) as o(slug);

  insert into public.provider_neighborhoods (provider_id, neighborhood_id)
  select v_uid, n.id from public.neighborhoods n
   where n.id = v_place.id
      or (n.city = v_place.city and (p_coverage = 'cidade' or (p_coverage = 'zona' and n.zone = v_place.zone)));

  update public.profiles set role = 'provider' where id = v_uid;
  perform private.audit('provider.created', 'provider', v_uid::text,
                        jsonb_build_object('occupation', p_occupation, 'coverage', p_coverage, 'others', to_jsonb(v_others)));
  return jsonb_build_object('provider_id', v_uid, 'slug', v_slug, 'created', true);
end $$;

revoke all on function public.start_provider(text, text, uuid, text, text, text, text[]) from public, anon, authenticated, service_role;
grant execute on function public.start_provider(text, text, uuid, text, text, text, text[]) to authenticated;
