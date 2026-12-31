-- 31/12/2026: the answer to a booking, its notes and the contact between its two sides follow the same rules in every
-- call. Nothing is decided again here: a block does not undo what already exists (DD63), a request waits 48 hours for its
-- answer, and a client books no service that left the catalog (DD252).
--
--   request    accepted while it is one: inside the 48 hours, before its time, by both sides still there and not blocked.
--              Declining and cancelling stay possible in every case.
--   notes      written while the job is alive. Afterwards they are part of its record.
--   address    after a block the job goes on with the address it already has.
--   new ones   asked by a client only for a service in the catalog, and never on a day off of the professional. Each one
--              with a beginning and an end.
--   contact    after a block, only for as long as something is going on between the two. Without a block nothing changes.
--
-- Every error below is one the app already explains.

-- 1 ---------------------------------------------------------------------------
create or replace function public.transition_booking(p_booking uuid, p_to public.booking_status, p_reason text default null)
returns public.booking_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings;
  v_service boolean := private.is_service_role();
  v_admin boolean := public.is_admin();
  v_is_provider boolean;
  v_is_client boolean;
  v_ok boolean;
begin
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason too long';
  end if;

  select * into v_booking from public.bookings where id = p_booking for update;
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- A job of the own agenda has no client, and a deleted account leaves its side empty: an empty side is nobody
  v_is_provider := coalesce(v_uid = v_booking.provider_id, false);
  v_is_client := coalesce(v_uid = v_booking.client_id, false);
  if not (v_service or v_admin or v_is_provider or v_is_client) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_to is null or p_to = v_booking.status then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- A provider accepts only while approved for the occupation of the booking.
  if p_to = 'accepted' and v_is_provider
     and not private.offers_occupation(v_booking.provider_id, v_booking.occupation_slug) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- Accepting shows the name, the phone and the address of the client, so the request has to be one that still waits for
  -- an answer: no block made since then (DD63), the dates of private.expire_booking_requests (the scheduler passes only
  -- every 15 minutes) and a client who did not delete the account.
  if p_to = 'accepted' and v_is_provider and v_booking.status = 'requested' then
    if v_booking.origin = 'platform' and private.blocked_between(v_booking.provider_id, v_booking.client_id) then
      raise exception 'not_allowed' using errcode = 'P0001';
    end if;
    if v_booking.created_at < now() - interval '48 hours' or lower(v_booking.period) <= now()
       or (v_booking.origin = 'platform'
           and not exists (select 1 from public.profiles p where p.id = v_booking.client_id and p.deleted_at is null)) then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
  end if;

  v_ok := (v_is_provider and private.booking_transition_allowed('provider', v_booking.status, p_to))
       or (v_is_client and private.booking_transition_allowed('client', v_booking.status, p_to)
           -- With the payment kept, a problem can be told for as long as the money is here (DD240)
           and (p_to <> 'disputed' or now() <= upper(v_booking.period) + interval '7 days'
                or exists (select 1 from private.kept_payments() k where k.booking_id = v_booking.id)))
       or (v_service and private.booking_transition_allowed('service', v_booking.status, p_to));

  if not v_ok and v_admin then
    if nullif(trim(p_reason), '') is null then
      raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason required';
    end if;
    v_ok := true;
  end if;
  if not v_ok then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  -- Accepting takes the provider's agenda: the same row lock as the accept paths and book_direct, held
  -- until the end of the call, then a care shift the provider holds for this period takes the slot.
  if p_to = 'accepted' then
    perform 1 from public.providers p where p.id = v_booking.provider_id for no key update;
    if exists (
         select 1 from public.shifts s
          where s.provider_id = v_booking.provider_id
            and s.status in ('assigned', 'checked_in')
            and s.period && v_booking.period
       ) then
      raise exception 'slot_unavailable' using errcode = 'P0001';
    end if;
  end if;

  perform set_config('workeasy.transition_reason', coalesce(p_reason, ''), true);
  begin
    update public.bookings
       set status = p_to,
           canceled_reason = case when p_to = 'canceled' then coalesce(p_reason, canceled_reason) else canceled_reason end
     where id = v_booking.id;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  perform set_config('workeasy.transition_reason', '', true);
  return p_to;
end;
$$;

-- 2 ---------------------------------------------------------------------------
-- The notes are for doing the job: both sides write them from the request until the work is done. After that they are what
-- the administration reads to settle a problem, so they stay as they were, and a block keeps them as they are too (DD63).
-- The own agenda is the notebook of the professional alone and has no such limit. The service still clears the notes of
-- whoever deletes the account.
create function private.guard_booking_notes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.origin = 'platform' and not private.is_service_role()
     and (old.status not in ('requested', 'accepted', 'paid', 'in_progress')
          or private.blocked_between(old.provider_id, old.client_id)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_booking_notes() from public, anon, authenticated, service_role;

create trigger bookings_12_notes before update of notes on public.bookings
  for each row when (new.notes is distinct from old.notes) execute function private.guard_booking_notes();

-- The address has free text too. After a block it can still be sent once, because the job goes on, and not written again.
create or replace function public.set_booking_address(p_booking uuid, p_street text, p_number text, p_complement text default null,
                                                      p_reference text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings;
  v_street text := nullif(btrim(coalesce(p_street, '')), '');
  v_number text := nullif(btrim(coalesce(p_number, '')), '');
  v_complement text := nullif(btrim(coalesce(p_complement, '')), '');
  v_reference text := nullif(btrim(coalesce(p_reference, '')), '');
begin
  select * into v_booking from public.bookings where id = p_booking for update;
  if not found or v_uid is null or v_booking.client_id is distinct from v_uid or v_booking.origin <> 'platform' then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_booking.status not in ('requested', 'accepted', 'paid') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if private.blocked_between(v_booking.provider_id, v_booking.client_id)
     and exists (select 1 from private.booking_addresses a where a.booking_id = p_booking) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_street is null or length(v_street) not between 3 and 160
     or v_number is null or length(v_number) > 12
     or (v_complement is not null and length(v_complement) > 80)
     or (v_reference is not null and length(v_reference) > 160) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  insert into private.booking_addresses (booking_id, street, number, complement, reference)
  values (p_booking, v_street, v_number, v_complement, v_reference)
  on conflict (booking_id) do update
    set street = excluded.street, number = excluded.number, complement = excluded.complement,
        reference = excluded.reference, updated_at = now();
end;
$$;
-- "editable" answers like the call above. After a block the professional reads the address for as long as the phone
-- (private.shares_contact): until 7 days after the agreed end.
create or replace function public.booking_address(p_booking uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('street', a.street, 'number', a.number, 'complement', a.complement,
                            'reference', a.reference, 'updated_at', a.updated_at,
                            'editable', b.status in ('requested', 'accepted', 'paid')
                                        and b.client_id = (select auth.uid())
                                        and not private.blocked_between(b.provider_id, b.client_id))
    from private.booking_addresses a
    join public.bookings b on b.id = a.booking_id
   where a.booking_id = p_booking
     and b.origin = 'platform'
     and (b.client_id = (select auth.uid())
          or (b.provider_id = (select auth.uid()) and b.status in ('accepted', 'paid', 'in_progress')
              and (now() <= upper(b.period) + interval '7 days' or not private.blocked_between(b.provider_id, b.client_id))));
$$;

-- 3 ---------------------------------------------------------------------------
-- A client books no service that left the catalog (DD252), also from a page that was open before it left. What was
-- already asked goes on with the name it had.
create or replace function public.book_direct(
  p_provider uuid,
  p_service uuid,
  p_period tstzrange,
  p_notes text default null,
  p_neighborhood uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
  -- count below sees the requests the others have committed. With "no key", because the answer of this same
  -- professional to another request holds the lock below and then writes a notice to the client.
  select * into v_client from public.profiles where id = v_uid and deleted_at is null for no key update;
  if not found or v_uid = p_provider or not public.is_provider_approved(p_provider) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- Held the same way for the provider: requests of other clients to this provider wait here too.
  perform 1 from public.providers p where p.id = p_provider for no key update;

  select * into v_service from public.services where id = p_service and provider_id = p_provider and active;
  if not found or not private.offers_occupation(p_provider, v_service.occupation_slug) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.occupations o where o.slug = v_service.occupation_slug and o.is_active) then
    raise exception 'service_retired' using errcode = 'P0001';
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
$$;

create or replace function public.book_instant(
  p_provider uuid,
  p_service uuid,
  p_period tstzrange,
  p_price_cents integer,
  p_neighborhood uuid,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
  select * into v_client from public.profiles where id = v_uid and deleted_at is null for no key update;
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
  if not exists (select 1 from public.occupations o where o.slug = v_service.occupation_slug and o.is_active) then
    raise exception 'service_retired' using errcode = 'P0001';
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
end $$;

-- 4 ---------------------------------------------------------------------------
-- A day off closes the agenda for the client who accepts a proposal too, as it does in book_direct and in the free hours
create or replace function public.accept_proposal(p_proposal uuid, p_period tstzrange)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_proposal public.proposals;
  v_request public.requests;
  v_client public.profiles;
  v_provider_client uuid;
  v_booking uuid;
begin
  -- The rows are locked in the order of the other calls (request, proposal, client, provider): two answers of the same
  -- person at the same moment wait for each other instead of stopping one another. The request with "no key", because
  -- closing the account of the professional holds the proposal and then checks that its request exists.
  select r.* into v_request from public.requests r join public.proposals p on p.request_id = r.id
    where p.id = p_proposal for no key update of r;
  if not found or v_request.client_id is distinct from v_uid then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The scheduler closes expired requests only every 15 minutes: check the date here too.
  if v_request.status <> 'open' or v_request.expires_at <= now() then
    raise exception 'request_not_open' using errcode = 'P0001';
  end if;
  select * into v_proposal from public.proposals where id = p_proposal for update;
  if v_proposal.status <> 'sent' or v_proposal.valid_until < now() then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- The provider must still be approved for this occupation (suspension, lost approval).
  if not private.offers_occupation(v_proposal.provider_id, v_request.occupation_slug) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The client picks the period: it must be a future slot of at most 24 hours within
  -- two years (a past or months-long period would block the provider's agenda and fill the
  -- labor-lock count).
  if p_period is null or isempty(p_period) or lower(p_period) is null or upper(p_period) is null
     or lower(p_period) <= now()
     or lower(p_period) > now() + interval '2 years'
     or upper(p_period) - lower(p_period) > interval '24 hours' then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  -- A closed account hires nobody.
  select * into v_client from public.profiles where id = v_uid and deleted_at is null for no key update;
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- Held until the end of the call, for the agenda check below and the booking insert.
  perform 1 from public.providers p where p.id = v_proposal.provider_id for no key update;

  -- A care shift the provider already holds for this period (assigned or checked in) takes the slot.
  if exists (
       select 1 from public.shifts s
        where s.provider_id = v_proposal.provider_id
          and s.status in ('assigned', 'checked_in')
          and s.period && p_period
     )
     -- And so does a day off
     or exists (select 1 from public.time_off t where t.provider_id = v_proposal.provider_id and t.period && p_period) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  update public.proposals set status = 'accepted' where id = v_proposal.id;
  update public.proposals set status = 'declined'
   where request_id = v_request.id and id <> v_proposal.id and status = 'sent';
  update public.requests set status = 'matched' where id = v_request.id;

  v_provider_client := private.ensure_provider_client(v_proposal.provider_id, v_client);

  begin
    insert into public.bookings (client_id, provider_client_id, provider_id, occupation_slug, request_id,
                                 proposal_id, period, price_cents, status, origin)
    values (v_uid, v_provider_client, v_proposal.provider_id, v_request.occupation_slug, v_request.id,
            v_proposal.id, p_period, v_proposal.price_cents, 'accepted', 'platform')
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;

  perform private.audit('proposal.accepted', 'proposal', v_proposal.id::text,
                        jsonb_build_object('booking_id', v_booking, 'request_id', v_request.id));
  return v_booking;
end;
$$;

-- 5 ---------------------------------------------------------------------------
-- A block refuses new bookings between two people (DD63). The booking that closes a team shift is not one: the shift was
-- worked and validated before, and it only records what is owed. A block of either side does not leave the work unpaid.
create or replace function private.refuse_blocked_booking()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origin = 'platform' and private.blocked_between(new.provider_id, new.client_id)
     -- public.team_attendance_action ('close') writes the id here before the booking
     and not exists (select 1 from private.team_closures c where c.booking_id = new.id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- 6 ---------------------------------------------------------------------------
-- The weekly limit counts the days of a period one by one. A period without its two dates has no days to count.
create or replace function private.local_days(p_period tstzrange)
returns setof date
language sql
stable
set search_path = ''
as $$
  select generate_series(
    private.sp_date(lower(p_period)),
    private.sp_date(upper(p_period) - interval '1 microsecond'),
    interval '1 day'
  )::date
   where isfinite(lower(p_period)) and isfinite(upper(p_period));
$$;

-- And a new job of the own agenda has a beginning and an end, at most 60 days apart, as a care shift. The screen writes one
-- day at a time.
create or replace function public.create_own_booking(
  p_provider_client uuid,
  p_occupation text,
  p_period tstzrange,
  p_price_cents integer,
  p_notes text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_client public.provider_clients;
  v_booking uuid;
begin
  select * into v_client from public.provider_clients
   where id = p_provider_client and provider_id = v_uid and origin = 'own';
  if not found or not private.offers_occupation(v_uid, p_occupation) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- Both ends have to be dates
  if p_period is null or isempty(p_period) or lower(p_period) is null or upper(p_period) is null
     or not isfinite(lower(p_period)) or not isfinite(upper(p_period))
     or upper(p_period) > lower(p_period) + interval '60 days' then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  -- Same lock as book_direct and the accept paths: serializes the agenda check with any other write to it.
  perform 1 from public.providers p where p.id = v_uid for no key update;

  -- A care shift the provider already holds for this period (assigned or checked in) takes the slot.
  if exists (
       select 1 from public.shifts s
        where s.provider_id = v_uid
          and s.status in ('assigned', 'checked_in')
          and s.period && p_period
     ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  begin
    insert into public.bookings (client_id, provider_client_id, provider_id, occupation_slug, period,
                                 price_cents, status, origin, notes)
    values (null, v_client.id, v_uid, p_occupation, p_period, p_price_cents, 'accepted', 'own', p_notes)
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  return v_booking;
end;
$$;

-- The same for whoever else writes the period of a booking. A trigger and not a check of the table, even "not valid": a check
-- is applied again to every change of an old row and to every row of a copy of the database (docs/operacao/29), so one old
-- booking without an end would stop its own payment and the return of the whole copy.
create function private.guard_booking_period()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not isfinite(lower(new.period)) or not isfinite(upper(new.period)) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_booking_period() from public, anon, authenticated, service_role;
create trigger bookings_05_period
  before insert or update of period on public.bookings
  for each row execute function private.guard_booking_period();

-- 7 ---------------------------------------------------------------------------
-- Who reads the name, the phone and the city of whom: the two sides of a job or of a care shift, as before. A block
-- between them closes that for what is over and leaves it open for what is going on (DD63): a job from the acceptance
-- until 7 days after its end (the time to tell a problem, as in transition_booking) or while a problem is being settled,
-- and a care shift until 7 days after its end. The end is the one agreed, whatever the status of the work. The booking
-- that closes a team shift is the record of work already done. An account that was closed reads nobody (DD69).
--
-- It runs for every profile of a list: the block is looked up only when nothing is going on, and straight in its table,
-- because private.blocked_between (the same condition) would be prepared again for each profile.
create or replace function private.shares_contact(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles me where me.id = (select auth.uid()) and me.deleted_at is null) and (exists (
    select 1 from public.bookings b
     where b.origin = 'platform'
       and ((b.client_id = (select auth.uid()) and b.provider_id = p_user
             and b.status not in ('requested', 'canceled'))
         or (b.provider_id = (select auth.uid()) and b.client_id = p_user
             and b.status not in ('requested', 'canceled')))
       and (((b.status = 'disputed'
              or (b.status in ('accepted', 'paid', 'in_progress', 'completed') and now() <= upper(b.period) + interval '7 days'))
             and not exists (select 1 from private.team_closures c where c.booking_id = b.id))
         or not exists (select 1 from public.user_blocks k
                         where (k.blocker_id = (select auth.uid()) and k.blocked_id = p_user)
                            or (k.blocker_id = p_user and k.blocked_id = (select auth.uid()))))
  )
  or exists (
    select 1 from public.shifts s
      join public.households h on h.id = s.household_id
     where s.status <> 'canceled'
       and ((h.owner_id = (select auth.uid()) and s.provider_id = p_user)
         or (s.provider_id = (select auth.uid()) and h.owner_id = p_user))
       and (now() <= upper(s.period) + interval '7 days'
         or not exists (select 1 from public.user_blocks k
                         where (k.blocker_id = (select auth.uid()) and k.blocked_id = p_user)
                            or (k.blocker_id = p_user and k.blocked_id = (select auth.uid()))))
  ));
$$;

-- 8 ---------------------------------------------------------------------------
-- The same for the copy of the contact in the list of clients of the professional: the booking that closes a team shift
-- after a block is the record of work already done, and writes there neither the name nor the phone.
create or replace function private.share_booking_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'accepted'
     and new.origin = 'platform'
     and new.client_id is not null
     and new.provider_client_id is not null
     and (tg_op = 'INSERT' or old.status is distinct from 'accepted')
     and not private.blocked_between(new.provider_id, new.client_id) then
    perform private.share_client_contact(new.provider_client_id, new.client_id);
  end if;
  return new;
end;
$$;
