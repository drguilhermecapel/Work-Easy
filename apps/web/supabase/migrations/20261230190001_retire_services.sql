-- Owner's request of 30/12/2026 (DD252): five services leave the catalog. Nothing is deleted: the row stays with
-- is_active = false, so the requests, bookings, reviews and profiles that already use the service keep its name and
-- go on to their end. What stops is what is new: nobody can ask for it, offer it or wait for it any more.
--
-- catalog/areas.json carries the same flag ("active": false) and supabase/catalog.sql writes it again on every
-- publication, so the catalog file stays the source. To bring a service back: take the flag out of the file and
-- run `npm run db:seed`.

alter table public.occupations add column if not exists is_active boolean not null default true;
comment on column public.occupations.is_active is
  'False: the service left the catalog (DD252). Out of lists, searches and forms; what already uses it stays.';

-- On a new database the catalog comes after the migrations and brings the flag itself
update public.occupations set is_active = false
 where is_active
   and slug in ('captacao-e-reuso-de-agua-da-chuva', 'caca-vazamento', 'azulejista', 'armador-de-ferro',
                'adaptacao-para-acessibilidade');

-- One rule for every way in, whoever writes the row
create function private.require_active_occupation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.occupations o where o.slug = new.occupation_slug and not o.is_active) then
    raise exception 'service_retired' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.require_active_occupation() from public, anon, authenticated, service_role;

create trigger requests_active_occupation
  before insert or update of occupation_slug on public.requests
  for each row execute function private.require_active_occupation();
create trigger provider_occupations_active_occupation
  before insert or update of occupation_slug on public.provider_occupations
  for each row execute function private.require_active_occupation();
create trigger waitlist_entries_active_occupation
  before insert or update of occupation_slug on public.waitlist_entries
  for each row execute function private.require_active_occupation();
create trigger worker_waitlist_active_occupation
  before insert or update of occupation_slug on private.worker_waitlist
  for each row execute function private.require_active_occupation();

-- The public page of a professional: a service that left the catalog, and its prices, are not offered there. The rest
-- is the function in force (20261223140001).
create or replace function public.get_provider_page(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_provider public.providers;
begin
  select * into v_provider from public.providers p where p.slug = p_slug and p.status = 'approved';
  if not found then
    return null;
  end if;

  return jsonb_build_object(
    'provider', jsonb_build_object(
      'id', v_provider.id,
      'display_name', v_provider.display_name,
      'slug', v_provider.slug,
      'bio', v_provider.bio,
      'avatar_path', v_provider.avatar_path,
      'plan', v_provider.plan,
      'base_neighborhood', (select jsonb_build_object('id', n.id, 'name', n.name, 'slug', n.slug)
                              from public.neighborhoods n where n.id = v_provider.base_neighborhood_id)
    ),
    'occupations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'slug', o.slug, 'name', o.name, 'is_primary', po.is_primary,
               'registry_name', p.registry_name, 'registry_number', po.registry_number,
               'registry_uf', po.registry_uf, 'registry_status', po.registry_status,
               'rating_ranking', p.rating_ranking)
             order by po.is_primary desc, o.name)
        from public.provider_occupations po
        join public.occupations o on o.slug = po.occupation_slug and o.is_active
        join public.occupation_policies p on p.occupation_slug = po.occupation_slug
       where po.provider_id = v_provider.id and po.approved and po.registry_status <> 'rejected'), '[]'::jsonb),
    'neighborhoods', coalesce((
      select jsonb_agg(jsonb_build_object('id', n.id, 'name', n.name, 'slug', n.slug, 'zone', n.zone) order by n.name)
        from public.provider_neighborhoods pn
        join public.neighborhoods n on n.id = pn.neighborhood_id
       where pn.provider_id = v_provider.id), '[]'::jsonb),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'occupation_slug', s.occupation_slug, 'title', s.title,
               'description', s.description, 'price_min_cents', s.price_min_cents,
               'price_max_cents', s.price_max_cents, 'unit', s.unit,
               'duration_minutes', s.duration_minutes,
               'instant_booking', s.instant_booking and private.setting_bool('instant_booking_enabled', false))
             order by s.price_min_cents)
        from public.services s
        join public.provider_occupations po on po.provider_id = s.provider_id and po.occupation_slug = s.occupation_slug
                                            and po.approved and po.registry_status <> 'rejected'
        join public.occupations o on o.slug = s.occupation_slug and o.is_active
       where s.provider_id = v_provider.id and s.active), '[]'::jsonb),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', a.weekday, 'start_time', a.start_time, 'end_time', a.end_time)
             order by a.weekday, a.start_time)
        from public.availability a
       where a.provider_id = v_provider.id), '[]'::jsonb),
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('rating', r.rating, 'comment', r.comment,
                                          'occupation_slug', r.occupation_slug, 'created_at', r.created_at)
             order by r.created_at desc)
        from (
          select rv.rating, rv.comment, b.occupation_slug, rv.created_at
            from public.reviews rv
            join public.bookings b on b.id = rv.booking_id
            join public.occupation_policies p on p.occupation_slug = b.occupation_slug and p.rating_ranking
           where rv.provider_id = v_provider.id and rv.published
           order by rv.created_at desc
           limit 50
        ) r), '[]'::jsonb)
  );
end;
$function$;
