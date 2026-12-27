-- Owner's request of 26/12/2026 (DD246): the service covers the whole city of São Paulo and the other 38 cities of its
-- metropolitan region, and nothing depends on the bairro any more. Who works and who asks still say where they are: the
-- place is told to the other side and orders who is shown first, and it never leaves anybody out. Replaces DD243.
--
-- The 38 cities come with the catalog (data/neighborhoods.json), one row each in public.neighborhoods.

-- 1) How near a provider is to a place, without any distance: 0 the same place, 1 the same zone of the same city, 2 anywhere else
create function private.place_order(p_provider uuid, p_place uuid)
returns integer language sql stable security definer set search_path to '' as $$
  select case when home.id = asked.id then 0
              when home.city = asked.city and home.zone = asked.zone then 1
              else 2 end
    from (select p_place as id) want
    left join public.neighborhoods asked on asked.id = want.id
    left join public.providers pr on pr.id = p_provider
    left join public.neighborhoods home on home.id = pr.base_neighborhood_id;
$$;
revoke all on function private.place_order(uuid, uuid) from public, anon, authenticated;

-- 2) Who serves a place: everybody who said where they are. The single rule used by the requests, the proposals, the
-- search and the bookings, so this is the only place that changes. provider_neighborhoods counts only as having said it.
create or replace function private.provider_serves(p_provider uuid, p_neighborhood uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.neighborhoods n where n.id = p_neighborhood)
     and (exists (select 1 from public.providers p where p.id = p_provider and p.base_neighborhood_id is not null)
          or exists (select 1 from public.provider_neighborhoods pn where pn.provider_id = p_provider));
$$;

-- Who registered on the old screen has the bairros and no place of their own: the first one marked becomes it
update public.providers p
   set base_neighborhood_id = (select pn.neighborhood_id from public.provider_neighborhoods pn
                                where pn.provider_id = p.id order by pn.created_at, pn.neighborhood_id limit 1)
 where p.base_neighborhood_id is null
   and exists (select 1 from public.provider_neighborhoods pn where pn.provider_id = p.id);

-- 3) The search shows who is nearer first (the body is the one of the last migration, with one more line in the order)
create or replace FUNCTION public.search_providers(p_occupation text, p_neighborhood uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS TABLE(provider_id uuid, display_name text, slug text, bio text, avatar_path text, rating_avg numeric, rating_count integer, price_min_cents integer, price_max_cents integer, unit price_unit, registry_status registry_status)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_ranking boolean;
  v_me uuid := (select auth.uid());
begin
  select p.rating_ranking into v_ranking from public.occupation_policies p where p.occupation_slug = p_occupation;
  if not found then
    return;
  end if;

  return query
  with candidates as (
    select pr.id, pr.display_name, pr.slug, pr.bio, pr.avatar_path, po.registry_status
      from public.providers pr
      join public.provider_occupations po on po.provider_id = pr.id and po.occupation_slug = p_occupation
                                          and po.approved and po.registry_status <> 'rejected'
      join public.profiles pf on pf.id = pr.id and pf.deleted_at is null
     where pr.status = 'approved'
       and (p_neighborhood is null or private.provider_serves(pr.id, p_neighborhood))
       and not private.blocked_between(pr.id, v_me)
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
         c.registry_status
    from candidates c
    left join ratings ra on ra.provider_id = c.id
    left join lateral (
      select s.price_min_cents as min_cents, coalesce(s.price_max_cents, s.price_min_cents) as max_cents, s.unit
        from public.services s
       where s.provider_id = c.id and s.occupation_slug = p_occupation and s.active
       order by s.price_min_cents
       limit 1
    ) price on true
   order by
     case when p_neighborhood is not null then private.place_order(c.id, p_neighborhood) end,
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

-- 4) At most 30 people are told of a new request: the nearer ones first, and by chance among them
create or replace FUNCTION private.notify_new_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_provider uuid;
begin
  if new.status <> 'open' then
    return null;
  end if;
  -- The daily limit is checked by a statement trigger that runs after the rows, and refuses the whole
  -- insert: do not scan the providers for a request that is about to be refused
  if (select count(*) from public.requests r
       where r.client_id = new.client_id
         and private.sp_date(r.created_at) = private.sp_date(now())) > 20 then
    return null;
  end if;
  for v_provider in
    select c.id
      from private.request_candidates(new.id) as c(id)
     -- A cap of its own, so new requests cannot use up what the transactional messages need
     where private.new_request_notice_fits(c.id, new.client_id)
     order by private.place_order(c.id, new.neighborhood_id), random()
     limit 30
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', new.id));
  end loop;
  return null;
end;
$function$;

-- 5) "Chamar agora" (switched off today) calls the nearer ones first too, in both waves
CREATE OR REPLACE FUNCTION public.call_now(p_request uuid, p_max_price_cents integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_request public.requests;
  v_picked integer;
begin
  if not private.call_now_on() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select * into v_request from public.requests where id = p_request and client_id = v_uid for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_request.status <> 'open' or v_request.expires_at <= now() then
    raise exception 'request_not_open' using errcode = 'P0001';
  end if;
  -- One call per request; the same tap again answers how many were told
  if exists (select 1 from public.request_offers o where o.request_id = p_request) then
    return (select count(*)::int from public.request_offers o where o.request_id = p_request and o.sent_at is not null);
  end if;
  -- Two calls of the same person at the same instant are counted one after the other
  perform 1 from public.profiles where id = v_uid and deleted_at is null for no key update;
  if private.instant_commitments(v_uid) >= 3 then
    raise exception 'booking_limit' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.request_offers o join public.requests r on r.id = o.request_id
              where r.client_id = v_uid and o.status in ('waiting', 'offered') and o.expires_at > now())
     or (select count(distinct o.request_id) from public.request_offers o join public.requests r on r.id = o.request_id
          where r.client_id = v_uid and o.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.request_offers (request_id, provider_id, service_id, price_cents, duration_minutes, expires_at)
  select p_request, c.provider_id, c.service_id, c.price_cents, c.duration_minutes, now() + interval '5 minutes'
    from private.call_now_candidates(v_request.occupation_slug, v_request.neighborhood_id, v_uid) c
   where c.price_cents <= p_max_price_cents
     -- A provider with an unanswered call is not interrupted by another, nor called more than 20 times a day
     and not exists (select 1 from public.request_offers o
                      where o.provider_id = c.provider_id and o.status = 'offered' and o.expires_at > now())
     and (select count(*) from public.request_offers o
           where o.provider_id = c.provider_id and o.sent_at > now() - interval '1 day') < 20
   -- The nearer ones first, and by chance among them
   order by private.place_order(c.provider_id, v_request.neighborhood_id), random() limit 10;
  get diagnostics v_picked = row_count;
  if v_picked > 0 then
    perform private.audit('request.called', 'request', p_request::text, jsonb_build_object('picked', v_picked));
  end if;
  return private.send_request_offers(p_request, 5);
end $function$;

CREATE OR REPLACE FUNCTION private.send_request_offers(p_request uuid, p_limit integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_providers uuid[];
  v_provider uuid;
begin
  with chosen as (
    select o.id from public.request_offers o
     where o.request_id = p_request and o.status = 'waiting' and o.expires_at > now()
     order by private.place_order(o.provider_id, (select r.neighborhood_id from public.requests r where r.id = p_request)), o.id
     limit p_limit for update skip locked), sent as (
    update public.request_offers o set status = 'offered', sent_at = now()
      from chosen where o.id = chosen.id returning o.provider_id)
  select coalesce(array_agg(provider_id), '{}') into v_providers from sent;
  foreach v_provider in array v_providers loop
    -- One message per person: the general notice of the same request gives way to the call
    update public.notifications n set status = 'skipped', error = 'called now'
     where n.user_id = v_provider and n.template = 'pedido_novo' and n.status = 'queued'
       and n.params ->> 'request_id' = p_request::text;
    perform private.notify(v_provider, 'chamado_agora', jsonb_build_object('request_id', p_request));
  end loop;
  perform private.bump_inbox(v_providers, 'requests');
  return cardinality(v_providers);
end $function$;

-- 6) "Não é daqui?": a city of the catalog is served
create or replace FUNCTION private.city_key(p_uf text, p_city text, OUT key_uf text, OUT key_slug text, OUT served boolean)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uf text := upper(btrim(coalesce(p_uf, '')));
  v_name text := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  v_slug text := private.city_slug(v_name);
begin
  if v_uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                  'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')
     or length(v_name) not between 2 and 60 or v_slug = '' or length(v_slug) > 60 then
    raise exception 'invalid_input';
  end if;
  key_uf := v_uf;
  key_slug := v_slug;
  served := v_uf = 'SP' and (v_slug = 'sao-paulo'
    or exists (select 1 from public.neighborhoods n where private.city_slug(n.city) = v_slug));
end $function$;

-- 7) The gates measure the whole region as one place (id null) while no district is saved
create or replace function private.gate_districts()
returns table(id uuid, slug text, name text) language sql stable security definer set search_path to '' as $$
  with saved as (
    select n.id, n.slug, n.name from public.neighborhoods n
     where n.slug in (select jsonb_array_elements_text(coalesce(
             (select s.value from public.platform_settings s where s.key = 'pilot_neighborhoods'), '[]'::jsonb))))
  select * from saved
  union all
  select null::uuid, 'grande-sao-paulo', 'São Paulo e região' where not exists (select from saved);
$$;

create or replace FUNCTION public.admin_liquidity_gates(p_today date DEFAULT NULL::date, p_occupations text[] DEFAULT NULL::text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := coalesce(p_today, private.sp_date(now()));
  v_week date := date_trunc('week', coalesce(p_today, private.sp_date(now())))::date; -- Monday of this week
  v_occupations constant text[] := coalesce(p_occupations, array['diarista', 'passadeira']);
  v_cell jsonb;
  v_districts jsonb;
  v_city jsonb;
  v_country jsonb;
begin
  perform private.require_admin();

  -- ── Cell: one row per occupation and district ──
  select coalesce(jsonb_agg(row order by row ->> 'occupation', row ->> 'district'), '[]') into v_cell from (
    select jsonb_build_object(
      'occupation', o.slug, 'district', d.slug, 'district_name', d.name,
      'approved', (select count(distinct p.id) from public.providers p
                     join public.provider_occupations po on po.provider_id = p.id and po.occupation_slug = o.slug and po.approved
                    where p.status = 'approved'
                      and (d.id is null or p.base_neighborhood_id = d.id or exists (select from public.provider_neighborhoods pn
                             where pn.provider_id = p.id and pn.neighborhood_id = d.id))),
      'requests_14d', (select count(*) from private.gate_requests(v_today) g where g.occupation = o.slug and (d.id is null or g.district = d.id) and g.day > v_today - 14),
      'in_2h_14d', (select count(*) from private.gate_requests(v_today) g where g.occupation = o.slug and (d.id is null or g.district = d.id) and g.day > v_today - 14 and g.in_2h),
      'paid_30d', (select count(*) from private.gate_paid(v_today) g where g.occupation = o.slug and (d.id is null or g.district = d.id) and g.day > v_today - 30),
      'policy', exists (select from public.occupation_policies op where op.occupation_slug = o.slug)) as row
      from unnest(v_occupations) o(slug) cross join private.gate_districts() d) cells;

  -- ── District: the last 2 complete ISO weeks, 8 valid requests and 70% in 2 h each; 5 approved ──
  select coalesce(jsonb_agg(row order by row ->> 'district'), '[]') into v_districts from (
    select jsonb_build_object(
      'district', d.slug, 'district_name', d.name,
      'weeks', (select jsonb_agg(jsonb_build_object('week', w.start,
                  'requests', (select count(*) from private.gate_requests(v_today) g where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations)
                                and g.day >= w.start and g.day < w.start + 7),
                  'in_2h', (select count(*) from private.gate_requests(v_today) g where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations)
                             and g.day >= w.start and g.day < w.start + 7 and g.in_2h)) order by w.start desc)
                  from (select v_week - 7 * k as start from generate_series(1, 2) k) w),
      'approved', (select count(distinct p.id) from public.providers p
                     join public.provider_occupations po on po.provider_id = p.id and po.occupation_slug = any (v_occupations) and po.approved
                    where p.status = 'approved'
                      and (d.id is null or p.base_neighborhood_id = d.id or exists (select from public.provider_neighborhoods pn
                             where pn.provider_id = p.id and pn.neighborhood_id = d.id))),
      'green_weeks_8', (select count(*) from (select v_week - 7 * k as start from generate_series(1, 8) k) w
                         where (select count(*) from private.gate_requests(v_today) g where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations)
                                 and g.day >= w.start and g.day < w.start + 7) >= 8
                           and (select count(*) filter (where g.in_2h) * 10 >= count(*) * 7 from private.gate_requests(v_today) g
                                 where (d.id is null or g.district = d.id) and g.occupation = any (v_occupations) and g.day >= w.start and g.day < w.start + 7))
    ) as row from private.gate_districts() d) ds;

  -- Each district item is green when both weeks pass and 5 approved serve it. The owner's hours are by hand.
  select coalesce(jsonb_agg(x || jsonb_build_object('ok',
           (select bool_and((wk ->> 'requests')::int >= 8 and (wk ->> 'in_2h')::int * 10 >= (wk ->> 'requests')::int * 7)
              from jsonb_array_elements(x -> 'weeks') wk) and (x ->> 'approved')::int >= 5)), '[]')
    into v_districts from jsonb_array_elements(v_districts) x;

  -- ── City and country ──
  v_city := jsonb_build_object(
    'districts_green_8w', (select count(*) from jsonb_array_elements(v_districts) x where (x ->> 'green_weeks_8')::int >= 8),
    'paid_total', (select count(*) from private.gate_paid(v_today)),
    'paid_30d', (select count(*) from private.gate_paid(v_today) g where g.day > v_today - 30),
    -- Repurchase: clients whose second paid service came within 30 days of the first, among clients whose first
    -- paid service is at least 30 days old.
    'repurchase', (select jsonb_build_object('clients', count(*), 'again', count(*) filter (where second <= first + 30))
                     from (select g.client, min(g.day) as first,
                                  (array_agg(g.day order by g.day))[2] as second
                             from private.gate_paid(v_today) g where g.client is not null group by g.client) c
                    where c.first <= v_today - 30),
    'disputed', (select count(*) filter (where g.disputed) from private.gate_paid(v_today) g),
    'commission_on', coalesce((select (s.value #>> '{}')::boolean from public.platform_settings s where s.key = 'commission_enabled'), false));
  v_country := jsonb_build_object('paid_30d', v_city -> 'paid_30d');

  return jsonb_build_object('today', v_today, 'occupations', to_jsonb(v_occupations),
    'cell', v_cell, 'districts', v_districts, 'city', v_city, 'country', v_country);
end $function$;

-- 8) The settings: no list of districts, and the two services of the launch named by themselves (DD241 stays: the others
-- are "em breve"). Only where the catalog exists; a list of services the administrator saved stays as it is.
with wanted(key, value) as (
  values ('pilot_neighborhoods', '[]'::jsonb), ('featured_occupations', '["diarista", "passadeira"]'::jsonb)),
changed as (
  select s.key, s.value as old, w.value as new
    from public.platform_settings s join wanted w on w.key = s.key
   where (s.key = 'pilot_neighborhoods' and s.value <> '[]'::jsonb)
      or (s.key = 'featured_occupations' and s.value = '[]'::jsonb
          and (select count(*) from public.occupations o where o.slug in ('diarista', 'passadeira')) = 2)),
saved as (
  update public.platform_settings s set value = c.new from changed c where c.key = s.key returning s.key)
select private.audit('setting.changed', 'platform_setting', c.key,
                     jsonb_build_object('from', c.old, 'to', c.new, 'decision', 'DD246'))
  from changed c join saved using (key);
