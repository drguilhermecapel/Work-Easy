-- Care line and shift teams: rules that already held for the rest of the platform hold here too.
--
-- 1. A block between a family and a caregiver (DD63) also holds for shift offers: it refuses a new offer and the acceptance of
--    an old one, and the offer leaves the caregiver's list. A shift already assigned goes on, because a block does not undo
--    what exists, without the first name of the person cared for, which the family can write again at any time. When the
--    assigned caregiver gives a shift up, it goes back only to who can still take it. A closed account offers no shift.
-- 2. The notes of a shift are the instructions for that shift. They stay as they were once it is over, and they do not change
--    while there is a block between the two sides. The daily report and the check-in are other records and go on as before.
-- 3. Every shift has a start date and an end date, at most 60 days apart.
-- 4. The person cared for is 18 or older (DD19, DD45). The declaration has the date of the server and is not erased or changed
--    afterwards, and a year of birth that can only belong to a minor is refused.
-- 5. An open shift offer ends when the caregiver loses the approval of the care occupation, or takes it off the profile, as it
--    already did when the whole account lost the approval.
-- 6. Shift teams: a clock mark sent back by the management stays on record, and who started a shift can register its end.
-- 7. Shift teams: when the person who manages the team deletes the account, who still had a shift in it is told.
-- 8. Shift teams: when the management removes somebody, the invitation codes of that team not used yet stop being valid.
--
-- Nothing that people registered is deleted, and no function changes its parameters or the columns it returns.

-- 1 ---------------------------------------------------------------------------
-- Offers, acceptance and the caregiver's list
create or replace function public.offer_shift(p_shift uuid, p_providers uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift public.shifts;
  v_owner uuid;
  v_providers uuid[];
  v_missing int;
  v_sent int;
  v_today int;
  v_count int;
begin
  select * into v_shift from public.shifts where id = p_shift for update;
  if not found or not (public.is_admin() or private.owns_household(v_shift.household_id)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_shift.status not in ('open', 'offered') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  -- The family row is locked before anything is counted. The daily limit is per family, across all
  -- of its shifts, so two offers made at the same time must not both see the same remaining slots.
  perform 1 from public.households h where h.id = v_shift.household_id for update;

  select h.owner_id into v_owner from public.households h where h.id = v_shift.household_id;
  select coalesce(array_agg(distinct u.id), '{}') into v_providers
    from unnest(coalesce(p_providers, '{}')) u(id) where u.id is not null;

  -- A family whose account was closed offers nothing. A block between the family and the caregiver, in either direction,
  -- refuses the offer like a missing approval (DD63).
  if not exists (select 1 from public.profiles p where p.id = v_owner and p.deleted_at is null)
     or exists (select 1 from unnest(v_providers) u(id)
                 where u.id = v_owner or not private.is_care_provider(u.id) or private.blocked_between(u.id, v_owner)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- A caregiver who declined this shift is not offered it again.
  if exists (select 1 from public.shift_offers o
              where o.shift_id = v_shift.id and o.status = 'declined' and o.provider_id = any (v_providers)) then
    raise exception 'offer_declined' using errcode = 'P0001';
  end if;

  -- v_missing: caregivers with no row yet (new to the shift). v_sent: those plus expired rows, which
  -- the offer sends again and which therefore count as offers of the day. An open offer sends nothing.
  select count(*) filter (where o.provider_id is null),
         count(*) filter (where o.provider_id is null or o.status = 'expired')
    into v_missing, v_sent
    from unnest(v_providers) u(id)
    left join public.shift_offers o on o.shift_id = v_shift.id and o.provider_id = u.id;

  if (select count(*) from public.shift_offers o where o.shift_id = v_shift.id) + v_missing > 10 then
    raise exception 'offer_limit' using errcode = 'P0001';
  end if;
  if not public.is_admin() then
    select count(*) into v_today
      from public.shift_offers o
      join public.shifts s on s.id = o.shift_id
      join public.households h on h.id = s.household_id
     where h.owner_id = v_owner and o.offered_at > now() - interval '1 day';
    if v_today + v_sent > 30 then
      raise exception 'offer_limit' using errcode = 'P0001';
    end if;
  end if;

  insert into public.shift_offers (shift_id, provider_id)
  select v_shift.id, u.id from unnest(v_providers) u(id)
  on conflict (shift_id, provider_id) do update set status = 'offered', offered_at = now()
   where public.shift_offers.status = 'expired';

  select count(*) into v_count from public.shift_offers where shift_id = v_shift.id and status = 'offered';
  if v_count > 0 then
    update public.shifts set status = 'offered' where id = v_shift.id;
  end if;
  perform private.audit('shift.offered', 'shift', v_shift.id::text, jsonb_build_object('providers', v_providers));
  return v_count;
end;
$$;

create or replace function public.accept_shift_offer(p_shift uuid)
returns public.shift_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_shift public.shifts;
begin
  select * into v_shift from public.shifts where id = p_shift for update;
  if not found or not exists (select 1 from public.shift_offers o
                               where o.shift_id = p_shift and o.provider_id = v_uid and o.status = 'offered') then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- A caregiver takes a shift only while approved with an approved care occupation, and never across a block (DD63).
  if not private.is_care_provider(v_uid)
     or private.blocked_between(v_uid, (select h.owner_id from public.households h where h.id = v_shift.household_id)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_shift.status <> 'offered' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  -- Held until the end of the call, for the agenda check below and the assignment.
  perform 1 from public.providers p where p.id = v_uid for no key update;

  -- A booking of the caregiver in a status that occupies the agenda takes the shift when the periods overlap.
  if exists (
       select 1 from public.bookings b
        where b.provider_id = v_uid
          and b.status in ('requested', 'accepted', 'paid', 'in_progress')
          and b.period && v_shift.period
     ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  begin
    update public.shifts set provider_id = v_uid, status = 'assigned' where id = p_shift;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  update public.shift_offers set status = case when provider_id = v_uid then 'accepted' else 'expired' end
   where shift_id = p_shift and status = 'offered';
  perform private.audit('shift.accepted', 'shift', p_shift::text, '{}'::jsonb);
  return 'assigned';
end;
$$;

create or replace function public.cancel_shift(p_shift uuid, p_reason text default null)
returns public.shift_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_shift public.shifts;
  v_status public.shift_status;
begin
  if char_length(coalesce(p_reason, '')) > 500 then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason too long';
  end if;

  select * into v_shift from public.shifts where id = p_shift for update;
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if v_shift.provider_id = v_uid then
    if v_shift.status <> 'assigned' then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
    -- Who gave the shift up is not offered it again. The other caregivers invited are, when they can still take it: approved,
    -- with an approved care occupation, and without a block between them and the family (DD63).
    update public.shift_offers o set status = case when o.provider_id = v_uid then 'declined' else 'offered' end
     where o.shift_id = p_shift
       and (o.provider_id = v_uid
            or (o.status in ('offered', 'expired')
                and private.is_care_provider(o.provider_id)
                and not private.blocked_between(o.provider_id,
                                                (select h.owner_id from public.households h where h.id = v_shift.household_id))));
    update public.shifts set provider_id = null, status = 'open' where id = p_shift;
    v_status := 'open';
    if exists (select 1 from public.shift_offers o where o.shift_id = p_shift and o.status = 'offered') then
      update public.shifts set status = 'offered' where id = p_shift;
      v_status := 'offered';
    end if;
  elsif private.owns_household(v_shift.household_id) or public.is_admin() then
    if v_shift.status not in ('open', 'offered', 'assigned') then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
    update public.shifts set status = 'canceled' where id = p_shift;
    update public.shift_offers set status = 'expired' where shift_id = p_shift and status = 'offered';
    v_status := 'canceled';
  else
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  -- The reason is not written to the audit log (it stays out of the immutable record).
  perform private.audit('shift.canceled', 'shift', p_shift::text,
                        jsonb_build_object('by_caregiver', v_shift.provider_id = v_uid, 'status', v_status));
  return v_status;
end;
$$;

create or replace function public.caregiver_shifts()
returns table (
  shift_id uuid, period tstzrange, status public.shift_status, offer_status text, caregiver_payout_cents integer, notes text,
  neighborhood_name text, recipient_first_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
         s.period,
         s.status,
         o.status,
         s.caregiver_payout_cents,
         case when s.status = 'canceled' then null
              when s.provider_id = (select auth.uid()) then s.notes
         end,
         case when s.status = 'canceled' then null else n.name end,
         case when s.status = 'canceled' or private.blocked_between((select auth.uid()), h.owner_id) then null else cr.first_name end
    from public.shifts s
    join public.households h on h.id = s.household_id
    left join public.neighborhoods n on n.id = h.neighborhood_id
    left join public.care_recipients cr on cr.id = s.care_recipient_id and cr.household_id = s.household_id
    left join public.shift_offers o on o.shift_id = s.id and o.provider_id = (select auth.uid())
   where s.provider_id = (select auth.uid())
      -- An open offer is not listed across a block (DD63); a shift already assigned is. "is not distinct from": without an
      -- offer to this person the status is null, and "=" would ask about a block for every offered shift of the platform
      or (o.status is not distinct from 'offered' and s.status = 'offered'
          and not private.blocked_between((select auth.uid()), h.owner_id))
   order by lower(s.period);
$$;

-- 2 ---------------------------------------------------------------------------
-- The notes of a shift
-- The rule has a function of its own: private.guard_shift runs with the rights of the person who writes, and no API role may
-- call private.blocked_between. The server still clears the notes in any state (public.anonymize_user).
create function private.guard_shift_notes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role()
     and (old.status in ('completed', 'canceled', 'no_show')
          or upper(old.period) <= now()
          or private.blocked_between(old.provider_id,
                                     (select h.owner_id from public.households h where h.id = old.household_id))) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_shift_notes() from public, anon, authenticated, service_role;
create trigger shifts_12_notes
  before update of notes on public.shifts
  for each row when (new.notes is distinct from old.notes)
  execute function private.guard_shift_notes();

-- 3 ---------------------------------------------------------------------------
-- A shift has two dates, at most 60 days apart
create or replace function private.guard_shift_period()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not isfinite(lower(new.period)) or not isfinite(upper(new.period))
     or upper(new.period) > lower(new.period) + interval '60 days' then
    raise exception 'shift_too_long' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- shifts_05_period_limit runs it when a period is written. An old shift without dates is not given to a caregiver either: it
-- would take all their days. It can still be canceled, or have its notes cleared, and one already assigned goes on. A trigger
-- and not a check of the table, which would also be applied to every row of a copy of the database (docs/operacao/29)
create trigger shifts_06_period_taken
  before update of status on public.shifts
  for each row when (new.status = 'assigned' and old.status is distinct from new.status)
  execute function private.guard_shift_period();

-- 4 ---------------------------------------------------------------------------
-- The declaration of adulthood of the person cared for
create or replace function private.require_adult_declaration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.adult_declared_at is null then
      raise exception 'adult_declaration_required' using errcode = 'P0001';
    end if;
    -- The date is the one of the server, not of the device
    new.adult_declared_at := now();
  elsif old.adult_declared_at is not null then
    new.adult_declared_at := old.adult_declared_at;
  elsif new.adult_declared_at is not null then
    -- Who was registered before the declaration existed can still receive it. Until then the other fields can be corrected
    new.adult_declared_at := now();
  end if;

  -- Only the year is known, so only a year that cannot be of an adult is refused. One saved before does not stop the
  -- correction of the other fields
  if new.birth_year > extract(year from private.sp_date(now())) - 18
     and (tg_op = 'INSERT' or new.birth_year is distinct from old.birth_year) then
    raise exception 'adult_declaration_required' using errcode = 'P0001', detail = 'birth_year';
  end if;
  return new;
end;
$$;
create or replace trigger care_recipients_05_adult_declaration
  before insert or update on public.care_recipients
  for each row execute function private.require_adult_declaration();
comment on column public.care_recipients.adult_declared_at is
  'When the adult declaration was made (18 or older), by the clock of the server. Required on insert; not erased or changed later.';

-- 5 ---------------------------------------------------------------------------
-- Shift offers when a care occupation loses the approval, or leaves the profile. With no approved care occupation left the open
-- offers expire, as in private.on_provider_unapproved. Who has another approved one keeps them.
create function private.expire_care_offers(p_provider uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if private.is_care_provider(p_provider) then
    return;
  end if;
  -- The shifts are locked first, as in public.accept_shift_offer: one that is being accepted at the same time stays assigned.
  perform 1 from public.shifts s
    where s.status = 'offered'
      and exists (select 1 from public.shift_offers o
                   where o.shift_id = s.id and o.provider_id = p_provider and o.status = 'offered')
    order by s.id
      for update of s;
  -- Two statements on purpose: the second must see the offers the first one expired.
  update public.shift_offers set status = 'expired' where provider_id = p_provider and status = 'offered';
  update public.shifts s set status = 'open'
   where s.status = 'offered'
     and lower(s.period) > now()
     and exists (select 1 from public.shift_offers o
                  where o.shift_id = s.id and o.provider_id = p_provider and o.status = 'expired')
     and not exists (select 1 from public.shift_offers o where o.shift_id = s.id and o.status = 'offered');
end;
$$;
revoke all on function private.expire_care_offers(uuid) from public, anon, authenticated, service_role;

-- The deletion of an account takes the same shifts, and only the order in which it locks them changes here (20261118600012 has
-- them by date): the same order in both, so that the two at the same time wait for each other instead of one of them failing.
create or replace function public.cancel_shifts_for_user_deletion(p_user uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shift uuid;
  v_party uuid;
  v_count int := 0;
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  for v_shift in
    select s.id
      from public.shifts s
      join public.households h on h.id = s.household_id
     where ((s.status in ('open', 'offered') and lower(s.period) > now()
             and (s.provider_id = p_user or h.owner_id = p_user))
            or (s.status = 'assigned' and upper(s.period) > now()
             and (s.provider_id = p_user or h.owner_id = p_user))
            or (s.status = 'checked_in' and s.provider_id = p_user and upper(s.period) > now())
            or (s.status = 'checked_in' and h.owner_id = p_user and upper(s.period) > now()))
     order by s.id
       for update of s
  loop
    -- The people left with the shift are told before their offers expire: the family, the assigned caregiver,
    -- and the caregivers still holding an offer. The deleted account is never one of them.
    for v_party in
      select distinct x.id
        from (
          select h.owner_id as id
            from public.shifts s
            join public.households h on h.id = s.household_id
           where s.id = v_shift
          union all
          select s.provider_id from public.shifts s where s.id = v_shift
          union all
          select o.provider_id from public.shift_offers o where o.shift_id = v_shift and o.status = 'offered'
        ) x
       where x.id is not null and x.id <> p_user
    loop
      perform private.notify(v_party, 'shift_canceled_by_deletion', jsonb_build_object('shift_id', v_shift));
    end loop;

    update public.shifts set status = 'canceled' where id = v_shift;
    update public.shift_offers set status = 'expired' where shift_id = v_shift and status = 'offered';
    perform private.audit('shift.canceled', 'shift', v_shift::text,
                          jsonb_build_object('status', 'canceled', 'cause', 'account_deletion'));
    v_count := v_count + 1;
  end loop;

  -- Shifts offered to the deleted caregiver: the offer goes with the account, so the shift is released.
  for v_shift in
    select s.id
      from public.shifts s
     where s.status = 'offered'
       and exists (select 1 from public.shift_offers o
                    where o.shift_id = s.id and o.provider_id = p_user and o.status = 'offered')
     order by s.id
       for update of s
  loop
    update public.shift_offers set status = 'expired'
     where shift_id = v_shift and provider_id = p_user and status = 'offered';
    if not exists (select 1 from public.shift_offers o where o.shift_id = v_shift and o.status = 'offered') then
      update public.shifts set status = 'open' where id = v_shift;
      perform private.audit('shift.reopened', 'shift', v_shift::text,
                            jsonb_build_object('status', 'open', 'cause', 'account_deletion'));
    end if;
  end loop;

  return v_count;
end;
$$;

create or replace function private.on_occupation_unapproved()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.withdraw_unapproved_offers(new.provider_id, new.occupation_slug);
  perform private.expire_care_offers(new.provider_id);
  return new;
end;
$$;

create or replace function private.on_occupation_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.providers p where p.id = old.provider_id) then
    perform private.withdraw_unapproved_offers(old.provider_id, old.occupation_slug);
    perform private.expire_care_offers(old.provider_id);
  end if;
  return null;
end;
$$;

-- 6 ---------------------------------------------------------------------------
-- Shift teams: clock marks
create or replace function public.team_attendance_action(p_action text, p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  u uuid:=private.team_shift_user(); s private.team_shifts; t private.shift_teams; c private.team_closures;
  stamp timestamptz:=statement_timestamp(); principal public.profiles;
  k text:=p_data->>'kind'; m text:=p_data->>'method'; reason text:=nullif(trim(p_data->>'reason'),'');
  observed timestamptz:=stamp; anchor_at timestamptz; latitude_in double precision; longitude_in double precision;
  target uuid; payload jsonb:='{}'::jsonb; returned jsonb:='{}'::jsonb; pin uuid; expiration timestamptz; booking uuid;
begin
  select * into s from private.team_shifts where id=(p_data->>'shift_id')::uuid for update;
  if not found or s.provider_id is null or s.status in ('open','canceled') then raise exception 'not_allowed'; end if;
  select * into strict t from private.shift_teams where id=s.team_id;
  if u is distinct from s.provider_id and u is distinct from t.manager_id then raise exception 'not_allowed'; end if;
  select * into c from private.team_closures where shift_id=s.id;
  if p_action='proof' then
    select jsonb_build_object('type',f.media_type,'base64',encode(f.content,'base64')) into payload
      from private.team_clock_files f where f.shift_id=s.id and f.kind=k;
    if not found then raise exception 'not_allowed'; end if;
    perform private.audit('team.proof_read','team_shift',s.id::text,jsonb_build_object('kind',k));
    return payload;
  end if;
  if p_action='mark' then
    -- The approval is asked for the entry. Who already started the shift registers its end even if the approval was withdrawn
    -- meanwhile: work already agreed follows the normal rules (clause 17.6 of the terms of the professional)
    if u<>s.provider_id or (k is distinct from 'out' and not private.offers_occupation(u,s.occupation_slug))
      then raise exception 'not_allowed'; end if;
  elsif u is distinct from t.manager_id then raise exception 'not_allowed'; end if;

  if p_action in ('mark','code') then
    if k is null or k not in ('in','out') or s.status<>(case k when 'in' then 'confirmed' else 'checked_in' end)
       or c.shift_id is not null or exists(select from private.team_time_clocks a where a.shift_id=s.id and a.kind=k)
       then raise exception 'invalid_transition'; end if;
    anchor_at:=case k when 'in' then lower(s.period) else upper(s.period) end;
    if p_action='code' then
      if stamp not between anchor_at-interval '2 hours' and anchor_at+interval '2 hours' then raise exception 'checkin_window'; end if;
      pin:=gen_random_uuid();
      expiration:=stamp+interval '60 seconds';
      insert into private.team_clock_codes values(s.id,k,pin,expiration)
        on conflict(shift_id) do update set kind=k,code=pin,expires_at=expiration;
      return jsonb_build_object('code',pin,'expires_at',expiration);
    end if;
    if m='manual' then
      observed:=(p_data->>'worked_at')::timestamptz;
      if reason is null or length(reason)>500 or observed is null or observed>stamp then raise exception 'invalid_justification'; end if;
    elsif m='gps' then
      latitude_in:=(p_data->>'lat')::double precision;
      longitude_in:=(p_data->>'lng')::double precision;
      if not private.has_location_consent(u) or t.latitude is null or t.longitude is null
        or latitude_in is null or longitude_in is null or latitude_in not between -90 and 90
        or longitude_in not between -180 and 180 or t.radius_m is null then raise exception 'gps_unavailable'; end if;
      -- Only the method is saved. No location history is collected.
      if private.ride_point_distance(jsonb_build_object('lat',latitude_in,'lng',longitude_in),
          jsonb_build_object('lat',t.latitude,'lng',t.longitude))>t.radius_m then raise exception 'outside_radius'; end if;
    elsif m='qr' then
      if not exists(select from private.team_clock_codes q where q.shift_id=s.id and q.kind=k
        and q.code::text=p_data->>'code' and q.expires_at>stamp) then raise exception 'expired_qr'; end if;
    else raise exception 'not_allowed';
    end if;
    if observed not between anchor_at-interval '2 hours' and anchor_at+interval '2 hours' then raise exception 'checkin_window'; end if;
    if k='out' and not exists(select from private.team_time_clocks a where a.shift_id=s.id and a.kind='in' and a.worked_at<observed)
      then raise exception 'invalid_justification'; end if;
    insert into private.team_time_clocks(shift_id,kind,method,worked_at,reason)
      values(s.id,k,m,observed,case when m='manual' then reason end);
    if m='manual' and p_data->'file' is not null then perform private.team_attach_proof(s.id,k,p_data->'file'); end if;
    delete from private.team_clock_codes where shift_id=s.id;
    if k='in' then update private.team_shifts set status='checked_in' where id=s.id; end if;
    target:=t.manager_id;
    perform private.team_shift_alert(s.team_id,target,case k when 'in' then 'Entrada registrada no plantão.' else 'Saída registrada. Confira os horários do plantão.' end);
  elsif p_action='no_show' then
    if s.status not in ('assigned','confirmed') or stamp<upper(s.period) then raise exception 'invalid_transition'; end if;
    update private.team_shifts set status='no_show' where id=s.id;
    delete from private.team_clock_codes where shift_id=s.id;
    perform private.team_shift_alert(s.team_id,s.provider_id,'O gestor marcou ausência no plantão.');
  elsif p_action='return' then
    if s.status<>'checked_in' or c.shift_id is not null or k is null or k not in ('in','out')
      or not exists(select from private.team_time_clocks a where a.shift_id=s.id and a.kind=k)
      then raise exception 'invalid_transition'; end if;
    if reason is null or length(reason)>350 then raise exception 'invalid_justification'; end if;
    -- The marks sent back stay on record in the audit: which one, how and when it was made. The reason typed is not copied
    with gone as (
      delete from private.team_time_clocks a where a.shift_id=s.id and (k='in' or a.kind='out')
      returning a.kind,a.method,a.worked_at
    ) select jsonb_build_object('marks',jsonb_agg(to_jsonb(gone) order by gone.kind)) into returned from gone;
    delete from private.team_clock_codes where shift_id=s.id;
    if k='in' then update private.team_shifts set status='confirmed' where id=s.id; end if;
    perform private.team_shift_alert(s.team_id,s.provider_id,'Revise o ponto do plantão. '||reason);
  elsif p_action='validate' then
    if s.status<>'checked_in' or c.shift_id is not null
       or (select count(*) from private.team_time_clocks a where a.shift_id=s.id)<>2 then raise exception 'invalid_transition'; end if;
    insert into private.team_closures(shift_id) values(s.id);
    update private.team_shifts set status='completed' where id=s.id;
    perform private.team_shift_alert(s.team_id,s.provider_id,'O gestor validou os horários do plantão.');
  elsif p_action='close' then
    if s.status<>'completed' or c.shift_id is null then raise exception 'invalid_transition'; end if;
    if c.closed_at is not null then return jsonb_build_object('booking_id',c.booking_id); end if;
    if s.intermediated and s.rate_cents>0 then
      select * into strict principal from public.profiles where id=u and deleted_at is null;
      perform 1 from public.providers where id=s.provider_id for no key update;
      booking:=gen_random_uuid();
      update private.team_closures set closed_at=stamp,booking_id=booking where shift_id=s.id;
      insert into public.bookings(id,client_id,provider_client_id,provider_id,occupation_slug,period,price_cents,status,origin,notes)
        values(booking,u,private.ensure_provider_client(s.provider_id,principal),s.provider_id,s.occupation_slug,
          s.period,s.rate_cents,'accepted','platform','Plantão validado pelo gestor.');
    else
      update private.team_closures set closed_at=stamp where shift_id=s.id;
    end if;
    payload:=jsonb_build_object('booking_id',booking);
    perform private.team_shift_alert(s.team_id,s.provider_id,'Fechamento do plantão disponível em Plantões.');
  else raise exception 'not_allowed';
  end if;
  perform private.audit('team.'||p_action,'team_shift',s.id::text,jsonb_build_object('kind',left(k,3),'booking',booking)||returned);
  return payload;
end $$;

-- 7 ---------------------------------------------------------------------------
-- Shift teams: the account of the person who manages goes away
create or replace function private.erase_shift_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- The team goes with the account of who manages it: who still had a shift ahead or in progress is told, with the message that
  -- the care line already sends. Always in the order of the people, because each notice updates the daily count of its recipient
  perform private.notify(s.provider_id,'shift_canceled_by_deletion',jsonb_build_object('shift_id',s.id))
    from private.team_shifts s join private.shift_teams t on t.id=s.team_id
    where t.manager_id=new.id and s.provider_id<>new.id and upper(s.period)>now()
      and s.status in ('assigned','confirmed','checked_in')
    order by s.provider_id,lower(s.period),s.id;
  delete from private.shift_teams where manager_id=new.id;
  delete from private.shift_changes where requester_id=new.id or target_id=new.id;
  delete from private.shift_applications where provider_id=new.id;
  delete from private.shift_messages where user_id=new.id;
  delete from private.shift_members where user_id=new.id;
  perform private.team_shift_alert(s.team_id,t.manager_id,'Plantão cancelado por exclusão da conta do profissional.')
    from private.team_shifts s join private.shift_teams t on t.id=s.team_id
    where s.provider_id=new.id and s.status in ('assigned','confirmed','checked_in');
  update private.team_shifts set status='canceled' where provider_id=new.id
    and status in ('assigned','confirmed','checked_in');
  return new;
end $$;

-- 8 ---------------------------------------------------------------------------
-- Shift teams: somebody leaves or is removed
create or replace function private.drop_shift_member(p_team private.shift_teams, p_user uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_user is null or p_user=p_team.manager_id or auth.uid() not in (p_user,p_team.manager_id)
      or not exists(select 1 from private.shift_members where team_id=p_team.id and user_id=p_user) then
    raise exception 'not_allowed';
  end if;
  if exists(select 1 from private.team_shifts where provider_id=p_user and team_id=p_team.id
                and status in ('assigned','confirmed','checked_in')) then raise exception 'active_team_shift'; end if;
  update private.shift_changes set status='canceled' where team_id=p_team.id and p_user in (requester_id,target_id)
    and status in ('pending','accepted');
  delete from private.shift_applications a using private.team_shifts s
    where s.id=a.shift_id and s.team_id=p_team.id and a.provider_id=p_user and s.status='open';
  -- When the management removes somebody, the codes of this team not used yet stop being valid: the management generates another
  -- one for who is still to come. Who leaves on their own does not touch the invitations of the others
  if auth.uid()=p_team.manager_id then delete from private.shift_invites where team_id=p_team.id; end if;
  delete from private.shift_members where team_id=p_team.id and user_id=p_user;
end $$;
