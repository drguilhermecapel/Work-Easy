-- Booking confirmed at once, for a closed price and a real free hour (plan SC-11).
--
-- 1. The provider turns it on per service, and only where the price is the total: one price, a duration, and a unit
--    that does not depend on how much is done (an hourly price only for a service of one hour).
-- 2. The switch instant_booking_enabled starts off: it waits for the lawyer's answer about automatic confirmation.
--    Public, because the app reads it to know whether to look for options.
-- 3. book_instant creates the booking already accepted, with the checks of book_direct plus: the hour is one that
--    available_slots offers, it starts in 2 hours or more, and the price is the one the person saw.
-- 4. An unpaid booking holds the provider's day, so each person has at most 3 open; one they cancelled in the last 24
--    hours still counts.

insert into public.platform_settings (key, value) values ('instant_booking_enabled', 'false'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint instant_booking_flag_boolean
  check (key <> 'instant_booking_enabled' or jsonb_typeof(value) = 'boolean');

alter table public.services add column instant_booking boolean not null default false;
alter table public.services add constraint services_instant_booking_closed_price check (
  not instant_booking or (
    duration_minutes is not null
    and price_min_cents > 0
    and coalesce(price_max_cents, price_min_cents) = price_min_cents
    and (unit in ('servico', 'visita', 'dia', 'sessao', 'aula', 'pacote', 'evento') or (unit = 'hora' and duration_minutes = 60))
  )
);

-- A provider who takes work from the platform now, in this occupation, and is not blocked with the caller
create function private.instant_provider_open(p_provider uuid, p_occupation text, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.offers_occupation(p_provider, p_occupation)
     and not private.blocked_between(p_provider, p_user)
     and exists (select 1 from public.providers pr join public.profiles pf on pf.id = pr.id and pf.deleted_at is null
                  where pr.id = p_provider and pr.accepts_platform_requests)
$$;

-- Up to 3 providers with a free hour that day: the cheapest instant service of each and 2 hours at most, the second
-- starting at least 2 hours after the first. Same public data and same order as search_providers.
create function public.instant_options(p_occupation text, p_neighborhood uuid, p_day date, p_period text default 'qualquer')
returns table (provider_id uuid, display_name text, slug text, avatar_path text, rating_avg numeric, rating_count integer,
               service_id uuid, title text, price_cents integer, duration_minutes integer, slots tstzrange[])
language plpgsql stable security definer set search_path = '' as $$
declare
  v_me uuid := (select auth.uid());
  v_zone text := private.market_timezone('sao-paulo');
  v_from time := case p_period when 'tarde' then '12:00' when 'noite' then '18:00' else '00:00' end;
  v_to time := case p_period when 'manha' then '12:00' when 'tarde' then '18:00' else '24:00' end;
  v_row record;
  v_free tstzrange[];
  v_found int := 0;
begin
  if not private.setting_bool('instant_booking_enabled', false) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  for v_row in
    select c.*, s.id as sid, s.title as stitle, s.price_min_cents, s.duration_minutes as minutes
      from public.search_providers(p_occupation, p_neighborhood, 100, 0) with ordinality
           as c(pid, name, page, bio, avatar, avg, n, pmin, pmax, punit, reg, pos)
      cross join lateral (
        select * from public.services sv
         where sv.provider_id = c.pid and sv.occupation_slug = p_occupation and sv.active and sv.instant_booking
         order by sv.price_min_cents, sv.id limit 1) s
     where p_neighborhood is not null and c.pid is distinct from v_me
       and private.instant_provider_open(c.pid, p_occupation, v_me)
     order by c.pos
  loop
    select array_agg(x.slot order by lower(x.slot)) into v_free
      from unnest(public.available_slots(v_row.pid, p_day, v_row.minutes)) as x(slot)
     where lower(x.slot) >= now() + interval '2 hours'
       and (lower(x.slot) at time zone v_zone)::time >= v_from
       and (lower(x.slot) at time zone v_zone)::time < v_to;
    continue when v_free is null;
    provider_id := v_row.pid; display_name := v_row.name; slug := v_row.page; avatar_path := v_row.avatar;
    rating_avg := v_row.avg; rating_count := v_row.n; service_id := v_row.sid; title := v_row.stitle;
    price_cents := v_row.price_min_cents; duration_minutes := v_row.minutes;
    slots := v_free[1:1] || coalesce((
      select array[y.slot] from unnest(v_free) as y(slot)
       where lower(y.slot) >= lower(v_free[1]) + interval '2 hours' order by lower(y.slot) limit 1), '{}');
    return next;
    v_found := v_found + 1;
    exit when v_found = 3;
  end loop;
end $$;

-- Bookings confirmed without a proposal that this person has open, or gave up in the last 24 hours
create function private.instant_commitments(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.bookings b
   where b.client_id = p_user and b.origin = 'platform' and b.proposal_id is null
     and (b.status = 'accepted' and lower(b.period) > now()
          or b.status = 'canceled' and exists (
               select 1 from public.booking_events e
                where e.booking_id = b.id and e.from_status = 'accepted' and e.to_status = 'canceled'
                  and e.actor_id = p_user and e.at > now() - interval '24 hours'))
$$;

create function public.book_instant(p_provider uuid, p_service uuid, p_period tstzrange, p_price_cents integer, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_service public.services;
  v_client public.profiles;
  v_booking uuid;
begin
  if not private.setting_bool('instant_booking_enabled', false) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The same two locks as book_direct, in the same order: the counts and the agenda below see committed bookings
  select * into v_client from public.profiles where id = v_uid and deleted_at is null for update;
  if not found or v_uid = p_provider then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.providers p where p.id = p_provider for no key update;

  -- The same tap again (no answer the first time) gives the booking it already made
  select b.id into v_booking from public.bookings b
   where b.client_id = v_uid and b.provider_id = p_provider and b.service_id = p_service and b.period = p_period
     and b.proposal_id is null and b.status in ('accepted', 'paid');
  if found then
    return v_booking;
  end if;

  select * into v_service from public.services where id = p_service and provider_id = p_provider and active and instant_booking;
  if not found or not private.instant_provider_open(p_provider, v_service.occupation_slug, v_uid) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_price_cents is distinct from v_service.price_min_cents then
    raise exception 'price_changed' using errcode = 'P0001';
  end if;

  if private.instant_commitments(v_uid) >= 3 then
    raise exception 'booking_limit' using errcode = 'P0001';
  end if;

  perform private.expire_booking_requests(p_provider);
  if p_period is null or isempty(p_period) or lower(p_period) is null or lower(p_period) < now() + interval '2 hours'
     or not coalesce(p_period = any (public.available_slots(p_provider, private.market_date(lower(p_period), 'sao-paulo'),
                                                            v_service.duration_minutes)), false)
     -- available_slots does not tell a client about a care shift held elsewhere: the slot is taken all the same
     or exists (select 1 from public.shifts s
                 where s.provider_id = p_provider and s.status in ('assigned', 'checked_in') and s.period && p_period) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  begin
    insert into public.bookings (client_id, provider_client_id, provider_id, occupation_slug, service_id,
                                 period, price_cents, status, origin, notes)
    values (v_uid, private.ensure_provider_client(p_provider, v_client), p_provider, v_service.occupation_slug,
            v_service.id, p_period, v_service.price_min_cents, 'accepted', 'platform', p_notes)
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  perform private.audit('booking.instant', 'booking', v_booking::text, jsonb_build_object('service_id', v_service.id));
  return v_booking;
end $$;

revoke all on function private.instant_commitments(uuid) from public, anon, authenticated, service_role;
revoke all on function private.instant_provider_open(uuid, text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.instant_options(text, uuid, date, text) from public, anon, authenticated, service_role;
revoke all on function public.book_instant(uuid, uuid, tstzrange, integer, text) from public, anon, authenticated, service_role;
-- A visitor sees the options before signing in, as with search_providers and available_slots
grant execute on function public.instant_options(text, uuid, date, text) to anon, authenticated;
grant execute on function public.book_instant(uuid, uuid, tstzrange, integer, text) to authenticated;

-- The public page says which services are confirmed at once (the rest of the function is the one in force)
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
        join public.occupations o on o.slug = po.occupation_slug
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
