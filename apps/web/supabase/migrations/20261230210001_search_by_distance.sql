-- Owner's request of 30/12/2026 (DD252): who looks for a professional chooses where.
--
--   any     "Tanto faz": anybody of the region (the default, and what DD246 decided). A place only orders the list.
--   place   "Um bairro": who works in that place: it is their own, or one they marked.
--   radius  "Perto de um bairro": up to so many km from it, and who the choice above would show.
--
-- The choice belongs to the search list. Requests, proposals and bookings go on as DD246 left them: the place told by
-- the client orders who is called first and never leaves anybody out (private.provider_serves is not touched).
--
-- Distances are between the centres of two places of public.neighborhoods, in a straight line. Nobody's address or
-- position is read, and no extension is needed: 134 places are few for a formula. A place without coordinates still
-- works: "near" then means the same place or the same zone of the same city.

-- 1 ---------------------------------------------------------------------------
-- The values come with the catalog (data/neighborhood-coordinates.json, supabase/catalog.sql)
alter table public.neighborhoods
  add column if not exists latitude numeric(8, 5),
  add column if not exists longitude numeric(8, 5);
alter table public.neighborhoods
  add constraint neighborhoods_coordinates check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null and latitude between -90 and 90 and longitude between -180 and 180));
comment on column public.neighborhoods.latitude is 'Centre of the place, in degrees; null when not known. Only for the search by distance (DD252).';
comment on column public.neighborhoods.longitude is 'Centre of the place, in degrees; null when not known. Only for the search by distance (DD252).';

-- Straight line between two places, in km with one decimal; null when one of them has no coordinates. The formula is the
-- one the rides already use (private.ride_point_distance, Haversine): the database has a single one (plan DM-01)
create function private.place_distance_km(p_from uuid, p_to uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round((private.ride_point_distance(jsonb_build_object('lat', a.latitude, 'lng', a.longitude),
                                            jsonb_build_object('lat', b.latitude, 'lng', b.longitude)) / 1000)::numeric, 1)
    from public.neighborhoods a, public.neighborhoods b
   where a.id = p_from and b.id = p_to
     and a.latitude is not null and b.latitude is not null;
$$;
revoke all on function private.place_distance_km(uuid, uuid) from public, anon, authenticated, service_role;

-- 2 ---------------------------------------------------------------------------
-- New columns in the answer need a new function. The four old parameters keep their names, places and defaults, so a
-- call written before this migration gives the same people as before.
drop function public.search_providers(text, uuid, integer, integer);
create function public.search_providers(
  p_occupation text,
  p_neighborhood uuid default null,
  p_limit integer default 20,
  p_offset integer default 0,
  p_scope text default 'any',
  p_radius_km integer default null
)
returns table (
  provider_id uuid, display_name text, slug text, bio text, avatar_path text, rating_avg numeric, rating_count integer,
  price_min_cents integer, price_max_cents integer, unit public.price_unit, registry_status public.registry_status,
  -- The service searched is their main one
  is_primary boolean,
  -- Their main service and the others, only what the public page shows (approved and in the catalog), without the one searched
  main_occupation text, other_occupations text[],
  place_name text, distance_km numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_ranking boolean;
  v_me uuid := (select auth.uid());
begin
  if p_scope is null or p_scope not in ('any', 'place', 'radius')
     or (p_scope <> 'any' and p_neighborhood is null)
     or (p_scope = 'radius' and (p_radius_km is null or p_radius_km not between 1 and 200)) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  -- A service that left the catalog finds nobody
  select p.rating_ranking into v_ranking
    from public.occupation_policies p
    join public.occupations o on o.slug = p.occupation_slug and o.is_active
   where p.occupation_slug = p_occupation;
  if not found then
    return;
  end if;

  return query
  with offering as (
    -- One row per professional: (provider_id, occupation_slug) is the primary key
    select pr.id, pr.display_name, pr.slug, pr.bio, pr.avatar_path, po.registry_status, po.is_primary, home.name as place_name,
           private.place_distance_km(pr.base_neighborhood_id, p_neighborhood) as distance_km,
           pr.base_neighborhood_id = p_neighborhood
             or exists (select 1 from public.provider_neighborhoods pn
                         where pn.provider_id = pr.id and pn.neighborhood_id = p_neighborhood) as in_place,
           case when p_neighborhood is not null then private.place_order(pr.id, p_neighborhood) end as nearness
      from public.providers pr
      join public.provider_occupations po on po.provider_id = pr.id and po.occupation_slug = p_occupation
                                          and po.approved and po.registry_status <> 'rejected'
      join public.profiles pf on pf.id = pr.id and pf.deleted_at is null
      left join public.neighborhoods home on home.id = pr.base_neighborhood_id
     where pr.status = 'approved'
       and (p_neighborhood is null or private.provider_serves(pr.id, p_neighborhood))
       and not private.blocked_between(pr.id, v_me)
  ),
  candidates as (
    select o.* from offering o
     where p_scope = 'any'
        or o.in_place
        or (p_scope = 'radius'
            and case when o.distance_km is not null then o.distance_km <= p_radius_km else o.nearness <= 1 end)
  ),
  ratings as (
    select r.provider_id, round(avg(r.rating), 2) as avg_rating, count(*)::int as n
      from public.reviews r
      join public.bookings b on b.id = r.booking_id and b.occupation_slug = p_occupation
     where r.published and r.provider_id in (select id from candidates)
     group by r.provider_id
  )
  select c.id,
         c.display_name,
         c.slug,
         c.bio,
         c.avatar_path,
         case when v_ranking then ra.avg_rating end,
         case when v_ranking then coalesce(ra.n, 0) end,
         price.min_cents,
         price.max_cents,
         price.unit,
         c.registry_status,
         c.is_primary,
         more.main_slug,
         coalesce(more.other_slugs, '{}'),
         c.place_name,
         c.distance_km
    from candidates c
    left join ratings ra on ra.provider_id = c.id
    left join lateral (
      select s.price_min_cents as min_cents, coalesce(s.price_max_cents, s.price_min_cents) as max_cents, s.unit
        from public.services s
       where s.provider_id = c.id and s.occupation_slug = p_occupation and s.active
       order by s.price_min_cents
       limit 1
    ) price on true
    left join lateral (
      select max(po.occupation_slug) filter (where po.is_primary) as main_slug,
             array_agg(po.occupation_slug order by o.name) filter (where not po.is_primary and po.occupation_slug <> p_occupation) as other_slugs
        from public.provider_occupations po
        join public.occupations o on o.slug = po.occupation_slug and o.is_active
       where po.provider_id = c.id and po.approved and po.registry_status <> 'rejected'
    ) more on true
   order by
     -- The place asked for comes first; around it, the zone (or, by distance, everybody inside the circle)
     case when p_scope = 'radius' then case when c.nearness = 0 then 0 else 1 end else c.nearness end,
     -- Who has this as the main service comes before who also does it
     c.is_primary desc,
     case when p_scope = 'radius' then c.distance_km end nulls last,
     -- With a ranking, providers with 3 or more reviews come first, best average first
     case when v_ranking and coalesce(ra.n, 0) >= 3 then 0 else 1 end,
     case when v_ranking and coalesce(ra.n, 0) >= 3 then ra.avg_rating end desc nulls last,
     -- Everyone else (and ties) rotates by day: stable within a day, so pages do not repeat
     md5(c.id::text || private.sp_date(now())::text),
     c.id
   limit greatest(1, least(coalesce(p_limit, 20), 100))
  offset greatest(0, coalesce(p_offset, 0));
end;
$function$;
revoke all on function public.search_providers(text, uuid, integer, integer, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.search_providers(text, uuid, integer, integer, text, integer) to anon, authenticated, service_role;
