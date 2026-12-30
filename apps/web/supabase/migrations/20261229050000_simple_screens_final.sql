-- What the simple screens still lacked in the database (DD248).
--
-- 1. A booking asked straight to a professional tells the bairro, when the client says it, so the professional knows how
--    far it is before accepting. The street and the number still come only after the yes (booking_address).
-- 2. Correcting a quote the client already has is one step: a page closed in the middle never leaves the client's link dead.
-- 3. A new client of the professional has an id chosen on the device, so a try whose answer was lost is not a second client.
-- 4. Nobody starts a registration without accepting the terms and the privacy policy and declaring the age. The review
--    already refused it (DD239); now the registration itself does.
-- 5. "Chamar agora" tapped again hours later says that nobody is being called, in place of how many were told back then.

-- 1 ---------------------------------------------------------------------------
alter table public.bookings add column neighborhood_id uuid references public.neighborhoods (id) on delete set null;
comment on column public.bookings.neighborhood_id is 'Bairro told by the client when booking, read by both parties before the accept. Never an address.';

drop function public.book_direct(uuid, uuid, tstzrange, text);
create function public.book_direct(p_provider uuid, p_service uuid, p_period tstzrange, p_notes text default null, p_neighborhood uuid default null)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_zone text := private.market_timezone('sao-paulo');
  v_uid uuid := auth.uid();
  v_service public.services;
  v_client public.profiles;
  v_start timestamp;
  v_end timestamp;
  v_booking uuid;
begin
  -- Held until the end of the call: concurrent requests of the same client wait here, so each
  -- count below sees the requests the others have committed.
  select * into v_client from public.profiles where id = v_uid and deleted_at is null for update;
  if not found or v_uid = p_provider or not public.is_provider_approved(p_provider) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- Held the same way for the provider: requests of other clients to this provider wait here too.
  perform 1 from public.providers p where p.id = p_provider for no key update;

  select * into v_service from public.services where id = p_service and provider_id = p_provider and active;
  if not found or not private.offers_occupation(p_provider, v_service.occupation_slug) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if p_neighborhood is not null and not exists (select from public.neighborhoods n where n.id = p_neighborhood) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  perform private.expire_booking_requests(p_provider);

  -- Open requests hold the provider's agenda and count for the labor lock: cap them per client and per provider.
  -- A request cancelled in the last 24 hours counts toward the client's cap with this provider too.
  if (select count(*) from public.bookings b
       where b.client_id = v_uid and b.status = 'requested') >= 10
     or (select count(*) from public.bookings b
          where b.client_id = v_uid and b.provider_id = p_provider
            and (b.status = 'requested'
                 or (b.status = 'canceled' and exists (
                       select 1 from public.booking_events e
                        where e.booking_id = b.id
                          and e.from_status = 'requested'
                          and e.to_status = 'canceled'
                          and e.at > now() - interval '24 hours')))) >= 3
     or (select count(*) from public.bookings b
          where b.provider_id = p_provider and b.status = 'requested') >= 20 then
    raise exception 'booking_limit' using errcode = 'P0001';
  end if;

  if p_period is null or isempty(p_period) or lower(p_period) is null or upper(p_period) is null
     or lower(p_period) <= now() or upper(p_period) > now() + interval '365 days' then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  v_start := lower(p_period) at time zone v_zone;
  v_end := upper(p_period) at time zone v_zone;
  if v_start::date <> v_end::date
     or not exists (
       select 1 from public.availability a
        where a.provider_id = p_provider
          and a.weekday = extract(dow from v_start)
          and a.start_time <= v_start::time
          and v_end::time <= a.end_time
     )
     or exists (select 1 from public.time_off t where t.provider_id = p_provider and t.period && p_period) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  -- A care shift the provider already holds for this period (assigned or checked in) takes the slot.
  if exists (
       select 1 from public.shifts s
        where s.provider_id = p_provider
          and s.status in ('assigned', 'checked_in')
          and s.period && p_period
     ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  begin
    insert into public.bookings (client_id, provider_client_id, provider_id, occupation_slug, service_id,
                                 period, price_cents, status, origin, notes, neighborhood_id)
    values (v_uid, private.ensure_provider_client(p_provider, v_client), p_provider, v_service.occupation_slug,
            v_service.id, p_period, v_service.price_min_cents, 'requested', 'platform', p_notes, p_neighborhood)
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  return v_booking;
end;
$function$;
revoke all on function public.book_direct(uuid, uuid, tstzrange, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.book_direct(uuid, uuid, tstzrange, text, uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.book_instant(p_provider uuid, p_service uuid, p_period tstzrange, p_price_cents integer, p_neighborhood uuid, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not found or not private.instant_provider_open(p_provider, v_service.occupation_slug, v_uid)
     or p_neighborhood is null or not coalesce(private.provider_serves(p_provider, p_neighborhood), false) then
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
                                 period, price_cents, status, origin, notes, neighborhood_id)
    values (v_uid, private.ensure_provider_client(p_provider, v_client), p_provider, v_service.occupation_slug,
            v_service.id, p_period, v_service.price_min_cents, 'accepted', 'platform', p_notes, p_neighborhood)
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  perform private.audit('booking.instant', 'booking', v_booking::text, jsonb_build_object('service_id', v_service.id));
  return v_booking;
end $function$;

-- The bairro goes with the address when the client's account is deleted
CREATE OR REPLACE FUNCTION private.booking_addresses_forget()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  delete from private.booking_addresses a
   using public.bookings b
   where b.id = a.booking_id and b.client_id = new.id;
  update public.bookings b set neighborhood_id = null where b.client_id = new.id and b.neighborhood_id is not null;
  return new;
end $function$;

-- 2 ---------------------------------------------------------------------------
-- As the caller: the table's policies and private.guard_quote decide. The offer of a sent quote only changes as a draft,
-- so it is one for a moment that nobody else sees; when the sending is refused, everything stays as it was.
create function public.resend_quote(p_quote uuid, p_title text, p_items jsonb, p_provider_client uuid default null, p_client_name text default null,
                                    p_client_phone text default null, p_valid_until date default null, p_notes text default null)
returns public.quotes
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_quote public.quotes;
begin
  update public.quotes q
     set status = 'draft', title = p_title, items = p_items, provider_client_id = p_provider_client, client_name = p_client_name,
         client_phone = p_client_phone, valid_until = p_valid_until, notes = p_notes
   where q.id = p_quote and q.provider_id = (select auth.uid());
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  update public.quotes q set status = 'sent' where q.id = p_quote returning * into v_quote;
  return v_quote;
end;
$$;
revoke all on function public.resend_quote(uuid, text, jsonb, uuid, text, text, date, text) from public, anon, authenticated, service_role;
grant execute on function public.resend_quote(uuid, text, jsonb, uuid, text, text, date, text) to authenticated;

-- 3 ---------------------------------------------------------------------------
grant insert (id) on public.provider_clients to authenticated;

-- 4 ---------------------------------------------------------------------------
-- On the table, so that every way of starting one is covered. What the server itself writes has no session.
create function private.registration_needs_consents() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.id = (select auth.uid()) and not private.required_consents_given(new.id) then
    raise exception 'terms_required' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function private.registration_needs_consents() from public, anon, authenticated;
create trigger providers_05_consents before insert on public.providers
  for each row execute function private.registration_needs_consents();

-- 5 ---------------------------------------------------------------------------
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
