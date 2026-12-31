-- Quotes, requests, "chamar agora" and free hours: a yes is to what the person was reading, and a care schedule is read
-- only by who is part of it.
--
-- 1. The date of a quote is the server's, as in requests and proposals (DD231): the limit of 30 quotes a day counts by it.
-- 2. An item of a quote is a description, a quantity with up to 3 decimals and a unit price, and nothing else: what the
--    form writes, and what the page of the client shows and multiplies.
-- 3. The client accepts the quote that is on their screen. When the scope, the validity or the notes changed, and not
--    only the total, the page has to be read again. The record of the answer says which text was answered.
-- 4. The notices of a request go out in one fixed order of people, so two requests of the same moment do not stop each
--    other. The second wave of a call goes only to who could still be called.
-- 5. A call its professional can no longer accept (a block, a suspension, a pause) leaves their screen.
-- 6. A request keeps its id. It keeps its text while a call at a closed price is out and after somebody took the job: the
--    professional says yes to the job as it was written. Closing an account cancels its open requests, as it already did
--    with the jobs and the care shifts, and an account that was closed neither opens nor rewrites one.
-- 7. The price range of a call is the same with or without care shifts, which only their own houses read (DD50). The
--    call itself still leaves out who is on one.
-- 8. A house reads the care hours of a professional while it has a current shift with them, and no longer (DD50).
--
-- The site published before this migration goes on working: it accepts a quote with the total and no version.

-- First of all, for part 6, and again there for who closes the account meanwhile: with the live screens on, each request
-- that is canceled looks for the professionals of its service, and here no other table waits for that.
update public.requests r set status = 'canceled'
  from public.profiles p where p.id = r.client_id and p.deleted_at is not null and r.status = 'open';

-- 1 ---------------------------------------------------------------------------
create trigger quotes_00_created_at before insert or update on public.quotes
  for each row execute function private.guard_request_created_at();

-- 2 ---------------------------------------------------------------------------
create or replace function private.compute_quote_total()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_item jsonb;
  v_total numeric := 0;
  -- This trigger runs on every change of a quote. The answer of the client, the validity that passed, the work marked as
  -- done and the account that is erased do not write the items, and a quote saved before this rule goes through them all
  v_written boolean := tg_op = 'INSERT' or new.items is distinct from old.items;
begin
  if jsonb_typeof(new.items) <> 'array' or jsonb_array_length(new.items) > 200 then
    raise exception 'quote_items_invalid' using errcode = 'P0001', detail = 'items must be an array of at most 200';
  end if;
  for v_item in select value from jsonb_array_elements(new.items) loop
    -- is distinct from: a missing key (jsonb_typeof null) is invalid too
    if jsonb_typeof(v_item) is distinct from 'object'
       or jsonb_typeof(v_item -> 'description') is distinct from 'string'
       or char_length(v_item ->> 'description') > 500
       or jsonb_typeof(v_item -> 'quantity') is distinct from 'number'
       or jsonb_typeof(v_item -> 'unit_price_cents') is distinct from 'number'
       or (v_item ->> 'quantity')::numeric <= 0
       or (v_item ->> 'unit_price_cents')::numeric < 0
       or (v_item ->> 'unit_price_cents')::numeric <> trunc((v_item ->> 'unit_price_cents')::numeric) then
      raise exception 'quote_items_invalid' using errcode = 'P0001', detail = v_item::text;
    end if;
    if v_written
       and (v_item - array['description', 'quantity', 'unit_price_cents'] <> '{}'::jsonb
            or (v_item ->> 'quantity')::numeric <> round((v_item ->> 'quantity')::numeric, 3)) then
      raise exception 'quote_items_invalid' using errcode = 'P0001',
        detail = 'an item is a description, a quantity with up to 3 decimals and a unit price, and nothing else';
    end if;
    v_total := v_total + round((v_item ->> 'quantity')::numeric * (v_item ->> 'unit_price_cents')::numeric);
  end loop;
  new.total_cents := v_total::int;
  return new;
end;
$$;

-- 3 ---------------------------------------------------------------------------
create or replace function public.get_quote_by_token(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
           'id', q.id,
           'title', q.title,
           'client_name', q.client_name,
           'items', q.items,
           'total_cents', q.total_cents,
           'valid_until', q.valid_until,
           'notes', q.notes,
           'status', case when q.status = 'sent' and q.valid_until < private.sp_date(now())
                          then 'expired'::public.quote_status else q.status end,
           'created_at', q.created_at,
           -- Names the text of this reading: the four things private.guard_quote keeps still in a quote that was sent (the
           -- total comes from the items). public.respond_quote computes it again and accepts only the same one
           'version', md5(jsonb_build_array(q.title, q.items, q.valid_until, q.notes)::text),
           'provider', jsonb_build_object('display_name', p.display_name, 'slug', p.slug,
                                          'avatar_path', p.avatar_path,
                                          'page_public', p.status = 'approved')
         )
    from public.quotes q
    join public.providers p on p.id = q.provider_id
   where q.public_token = p_token and q.status <> 'draft';
$$;

-- One more parameter is another function. The three old ones keep their names, places and defaults
drop function public.respond_quote(uuid, boolean, integer);
create function public.respond_quote(
  p_token uuid,
  p_accept boolean,
  p_expected_total_cents integer default null,
  p_version text default null
)
returns public.quote_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes;
  v_status public.quote_status := case when p_accept then 'accepted' else 'declined' end;
  v_version text;
begin
  select * into v_quote from public.quotes where public_token = p_token and status <> 'draft' for update;
  if not found or p_accept is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_quote.status = 'expired'
     or (v_quote.status = 'sent' and v_quote.valid_until < private.sp_date(now())) then
    raise exception 'quote_expired' using errcode = 'P0001';
  end if;
  if v_quote.status <> 'sent' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if auth.uid() is not null and auth.uid() = v_quote.provider_id then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- As in public.get_quote_by_token
  v_version := md5(jsonb_build_array(v_quote.title, v_quote.items, v_quote.valid_until, v_quote.notes)::text);
  if p_accept then
    if p_expected_total_cents is null then
      raise exception 'not_allowed' using errcode = 'P0001', detail = 'expected total required';
    end if;
    -- A page opened before this migration sends no version: it is still held to the total
    if p_expected_total_cents <> v_quote.total_cents or (p_version is not null and p_version <> v_version) then
      raise exception 'quote_total_changed' using errcode = 'P0001';
    end if;
  end if;

  update public.quotes set status = v_status where id = v_quote.id;
  perform private.audit('quote.' || v_status::text, 'quote', v_quote.id::text,
                        jsonb_build_object('total_cents', v_quote.total_cents, 'version', v_version));
  return v_status;
end;
$$;
revoke all on function public.respond_quote(uuid, boolean, integer, text) from public, anon, authenticated, service_role;
grant execute on function public.respond_quote(uuid, boolean, integer, text) to anon, authenticated, service_role;

-- 4 ---------------------------------------------------------------------------
-- private.notify counts the day of each person (private.notification_daily_counts) and holds that row until the request is
-- saved. Two requests that reach the same people take those rows in the same order, the one of the id: with the order of
-- the choice, by place and by chance, each could hold what the other waits for, and one of the two would be refused.
create or replace function private.notify_new_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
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
  -- Chosen by place and by chance, told in the order of the id
  for v_provider in
    select picked.id from (
      select c.id
        from private.request_candidates(new.id) as c(id)
       -- A cap of its own, so new requests cannot use up what the transactional messages need
       where private.new_request_notice_fits(c.id, new.client_id)
       order by private.place_order(c.id, new.neighborhood_id), random()
       limit 30) picked
     order by picked.id
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', new.id));
  end loop;
  return null;
end;
$$;

create or replace function public.renotify_request(p_request uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.requests := private.own_request(p_request);
  v_provider uuid;
  v_told int := 0;
begin
  if v_request.status <> 'open' or v_request.expires_at <= now() then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- The first day belongs to the first wave; after that, at most one wave a day
  if now() < greatest(v_request.created_at, coalesce(v_request.last_renotify_at, v_request.created_at)) + interval '1 day' then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Locks the row, so two taps at once make one wave
  update public.requests set last_renotify_at = now()
   where id = v_request.id and last_renotify_at is not distinct from v_request.last_renotify_at;
  if not found then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  -- Chosen by chance, told in the order of the id, as in private.notify_new_request
  for v_provider in
    select picked.id from (
      select c.id
        from private.request_candidates(v_request.id) as c(id)
       where not exists (select 1 from public.notifications n
                          where n.user_id = c.id and n.template = 'pedido_novo'
                            and n.params ->> 'request_id' = v_request.id::text)
         and private.new_request_notice_fits(c.id, v_request.client_id)
       order by random()
       limit 30) picked
     order by picked.id
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', v_request.id));
    v_told := v_told + 1;
  end loop;
  return v_told;
end;
$$;

-- Tells the providers of one wave. Marking and telling are one step, so nobody is told twice.
create or replace function private.send_request_offers(p_request uuid, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_providers uuid[];
  v_provider uuid;
begin
  -- A minute may have passed since the call: who was blocked, was suspended or stopped taking requests meanwhile is not
  -- told, and their offer ends here
  update public.request_offers o set status = 'expired'
    from public.requests r
   where r.id = p_request and o.request_id = r.id and o.status = 'waiting'
     and not private.instant_provider_open(o.provider_id, r.occupation_slug, r.client_id);
  with chosen as (
    select o.id from public.request_offers o
     where o.request_id = p_request and o.status = 'waiting' and o.expires_at > now()
     order by private.place_order(o.provider_id, (select r.neighborhood_id from public.requests r where r.id = p_request)), o.id
     limit p_limit for update skip locked), sent as (
    update public.request_offers o set status = 'offered', sent_at = now()
      from chosen where o.id = chosen.id returning o.provider_id)
  -- Chosen by place, told in the order of the id, as in private.notify_new_request
  select coalesce(array_agg(provider_id order by provider_id), '{}') into v_providers from sent;
  foreach v_provider in array v_providers loop
    -- One message per person: the general notice of the same request gives way to the call
    update public.notifications n set status = 'skipped', error = 'called now'
     where n.user_id = v_provider and n.template = 'pedido_novo' and n.status = 'queued'
       and n.params ->> 'request_id' = p_request::text;
    perform private.notify(v_provider, 'chamado_agora', jsonb_build_object('request_id', p_request));
  end loop;
  perform private.bump_inbox(v_providers, 'requests');
  return cardinality(v_providers);
end $$;

-- 5 ---------------------------------------------------------------------------
-- The provider's live calls: what, where and how much. Neither the client's name nor contact. Who may still take the job is
-- the same here as in public.accept_request_offer.
create or replace function public.my_request_offers()
returns table (id uuid, request_id uuid, occupation_slug text, neighborhood_name text, description text,
               price_cents integer, fee_cents integer, duration_minutes integer, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.request_id, r.occupation_slug, n.name, r.description, o.price_cents,
         private.offer_fee_cents(o.provider_id, r.occupation_slug, o.price_cents), o.duration_minutes, o.expires_at
    from public.request_offers o
    join public.requests r on r.id = o.request_id and r.status = 'open'
    join public.neighborhoods n on n.id = r.neighborhood_id
   where o.provider_id = (select auth.uid()) and o.status = 'offered' and o.expires_at > now()
     and private.call_now_on()
     and private.instant_provider_open(o.provider_id, r.occupation_slug, r.client_id)
   order by o.expires_at, o.id
$$;

-- 6 ---------------------------------------------------------------------------
-- Whether a call at a closed price is out: somebody was offered this job and can still say yes, or is about to be told.
-- The same reading of "live" as public.request_live_status, so the text is free again when the screen says the call ended.
-- request_offers is not readable by the client, and private.guard_request runs as who changes the request, who has to be
-- able to call it (as private.can_send_quotes in private.guard_quote).
create function private.request_called(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.request_offers o
                  where o.request_id = p_request and o.status in ('waiting', 'offered') and o.expires_at > now())
$$;
revoke all on function private.request_called(uuid) from public, anon, authenticated, service_role;
grant execute on function private.request_called(uuid) to authenticated, service_role;

create or replace function private.guard_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.is_client_context() then
    return new;
  end if;

  -- An account that was closed, and whose sign-in could not be removed yet, asks for nothing
  if exists (select 1 from public.profiles p where p.id = auth.uid() and p.deleted_at is not null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' then
    new.status := 'open';
    new.expires_at := least(coalesce(new.expires_at, now() + interval '7 days'), now() + interval '30 days');
    new.last_renotify_at := null;
    return new;
  end if;

  -- The id is how notices, reports and links name the request
  if new.id is distinct from old.id
     or new.client_id is distinct from old.client_id
     or new.occupation_slug is distinct from old.occupation_slug
     or new.neighborhood_id is distinct from old.neighborhood_id
     or new.expires_at is distinct from old.expires_at
     or new.last_renotify_at is distinct from old.last_renotify_at then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- The professional prices the job, or says yes to a closed price, as it was written
  if new.description is distinct from old.description
     and (old.status = 'matched'
          or exists (select 1 from public.proposals p where p.request_id = old.id and p.status in ('sent', 'accepted'))
          or private.request_called(old.id)) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if (new.wanted_day is distinct from old.wanted_day or new.wanted_period is distinct from old.wanted_period)
     and old.status <> 'open' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if new.status is distinct from old.status
     and not (old.status = 'open' and new.status = 'canceled') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create function private.cancel_open_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.requests set status = 'canceled' where client_id = new.id and status = 'open';
  return null;
end;
$$;
revoke all on function private.cancel_open_requests() from public, anon, authenticated, service_role;
create trigger profiles_cancel_requests after update of deleted_at on public.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null) execute function private.cancel_open_requests();
-- The accounts already closed, while their sign-in is still there
update public.requests r set status = 'canceled'
  from public.profiles p where p.id = r.client_id and p.deleted_at is not null and r.status = 'open';

-- 7 ---------------------------------------------------------------------------
-- The cheapest closed-price service of each provider who can be called now. A visitor has no p_client. With
-- p_care_shifts, who is on a care shift is left out: that is for the call itself, never for what is shown before it.
drop function private.call_now_candidates(text, uuid, uuid);
create function private.call_now_candidates(p_occupation text, p_neighborhood uuid, p_client uuid, p_care_shifts boolean)
returns table (provider_id uuid, service_id uuid, price_cents integer, duration_minutes integer)
language sql stable security definer set search_path = '' as $$
  select pr.id, s.id, s.price_min_cents, s.duration_minutes
    from public.providers pr
    cross join lateral (
      select * from public.services sv
       where sv.provider_id = pr.id and sv.occupation_slug = p_occupation and sv.active and sv.instant_booking
       order by sv.price_min_cents, sv.id limit 1) s
   where pr.id is distinct from p_client
     and private.instant_provider_open(pr.id, p_occupation, p_client)
     and private.provider_serves(pr.id, p_neighborhood)
     and exists (
       select 1
         from (select distinct private.market_date(at, 'sao-paulo') as day
                 from unnest(array[now(), now() + interval '2 hours']) as at) d
         cross join lateral unnest(public.available_slots(pr.id, d.day, s.duration_minutes)) as x(slot)
        where lower(x.slot) <= now() + interval '2 hours'
          and (not p_care_shifts
               or not exists (select 1 from public.shifts h
                               where h.provider_id = pr.id and h.status in ('assigned', 'checked_in') and h.period && x.slot)))
$$;
revoke all on function private.call_now_candidates(text, uuid, uuid, boolean) from public, anon, authenticated, service_role;

-- What the client sees before calling: the price range, or nothing when nobody can be called. Never how many. As in
-- public.available_slots, a care shift is not told to who has no part in it: the call finds out on its own (DD29, DD50).
create or replace function public.call_now_range(p_occupation text, p_neighborhood uuid)
returns table (price_min_cents integer, price_max_cents integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.call_now_on() then
    return;
  end if;
  return query
    select min(c.price_cents), max(c.price_cents)
      from private.call_now_candidates(p_occupation, p_neighborhood, (select auth.uid()), false) c
    having count(*) > 0;
end $$;

create or replace function public.call_now(p_request uuid, p_max_price_cents integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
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
  -- One call per request; the same tap again answers how many were told, and none once the
  -- call is over: a tap hours later must not read that somebody is being called
  if exists (select 1 from public.request_offers o where o.request_id = p_request) then
    return (select count(*)::int from public.request_offers o
             where o.request_id = p_request and o.sent_at is not null
               and exists (select from public.request_offers l
                            where l.request_id = p_request and l.status in ('waiting', 'offered') and l.expires_at > now()));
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
    -- Here a care shift counts: who is on one could not come
    from private.call_now_candidates(v_request.occupation_slug, v_request.neighborhood_id, v_uid, true) c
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
end $$;

-- 8 ---------------------------------------------------------------------------
create or replace function public.available_slots(p_provider uuid, p_day date, p_duration_minutes int)
returns tstzrange[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_zone text := private.market_timezone('sao-paulo');
  v_today date := (now() at time zone v_zone)::date;
  v_length interval := make_interval(mins => p_duration_minutes);
begin
  if p_duration_minutes is null or p_duration_minutes not between 5 and 1440
     or not public.is_provider_approved(p_provider)
     or p_day is null
     or p_day < v_today
     or p_day > v_today + 365 then
    return '{}';
  end if;

  return coalesce((
    select array_agg(slot order by lower(slot))
      from (
        select distinct tstzrange(s, s + v_length) as slot
          from public.availability a
          cross join lateral generate_series(
            (p_day + a.start_time) at time zone v_zone,
            ((p_day + a.end_time) at time zone v_zone) - v_length,
            interval '30 minutes') s
         where a.provider_id = p_provider
           and a.weekday = extract(dow from p_day)
      ) slots
     where lower(slot) > now()
       and not exists (select 1 from public.time_off t
                        where t.provider_id = p_provider and t.period && slots.slot)
       and not exists (select 1 from public.bookings b
                        where b.provider_id = p_provider and b.period && slots.slot
                          and b.status in ('requested', 'accepted', 'paid', 'in_progress'))
       and not exists (select 1 from private.team_shifts ts
                        where ts.provider_id=p_provider and ts.period && slots.slot
                          and ts.status in ('assigned','confirmed','checked_in'))
       -- care shifts: only the provider and the accounts with a household that has a current shift with this provider
       -- (taken and not over) are checked against them; one that was done, canceled or is past no longer counts.
       -- The leading "is not null" keeps the comparison from giving null for an
       -- anonymous visitor (auth.uid() is null there), which would hide the hour instead of showing it free.
       and not ((select auth.uid()) is not null
                and ((select auth.uid()) = p_provider
                     or exists (select 1 from public.shifts s
                                  join public.households h on h.id = s.household_id
                                 where s.provider_id = p_provider and h.owner_id = (select auth.uid())
                                   and s.status in ('assigned', 'checked_in') and upper(s.period) > now()))
                and exists (select 1 from public.shifts sh -- created in 09_care
                             where sh.provider_id = p_provider and sh.period && slots.slot
                               and sh.status in ('assigned', 'checked_in')))
  ), '{}');
end;
$$;
