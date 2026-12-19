-- Retire sales and monthly quotas for every provider, including mixed accounts.
-- This does not turn on either money flag, sign agreements, cancel real Asaas
-- renewals, change past prices or remove the records required to reconcile them.
update public.platform_settings set value = '0'
 where key in ('free_proposals_per_month', 'pro_trial_days', 'commission_cap_cents');
update public.platform_settings set value = '1000' where key = 'commission_bps';

-- service_pro_sales_allowed() and the existing subscription write guard both
-- read this function. A stale client cannot add another remote subscription.
create or replace function private.can_sell_service_pro(p_provider uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select false
$$;

-- An occupation edit no longer moves anyone from one plan to another.
-- accept_service_commission still checks for real outstanding renewals.
drop trigger provider_occupations_95_validate_renewal on public.provider_occupations;
drop function private.guard_mixed_account_renewal();

-- A proposal needs an open request, an approved provider with the occupation approved (and
-- its registry not rejected) who serves the neighborhood, and a free slot under proposal_limit. The request row is
-- locked so concurrent proposals cannot pass the limit together.
create or replace function private.check_proposal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.requests;
  v_active int;
begin
  -- Only a new proposal, or one becoming active again, takes a slot.
  if tg_op = 'UPDATE'
     and not (new.status in ('sent', 'accepted') and old.status not in ('sent', 'accepted')) then
    return new;
  end if;

  select * into v_request from public.requests where id = new.request_id for update;

  if v_request.status is distinct from 'open' or v_request.expires_at <= now() then
    raise exception 'request_not_open' using errcode = 'P0001';
  end if;

  if v_request.client_id = new.provider_id
     or not private.offers_occupation(new.provider_id, v_request.occupation_slug)
     or not private.provider_serves(new.provider_id, v_request.neighborhood_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  select count(*) into v_active
    from public.proposals p
   where p.request_id = new.request_id and p.status in ('sent', 'accepted') and p.id <> new.id;

  if v_active >= private.setting_int('proposal_limit', 3) then
    raise exception 'proposal_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Preview and acceptance must agree even after a pause or expiry. Recheck
-- the specific signed release. No agreement means zero, never the legacy 12%.
create function private.service_fee_cents(b public.bookings)
returns integer language sql stable security definer set search_path = '' as $$
  select case when b.origin = 'platform'
               and b.service_fee_offered
               and not b.service_fee_covered_by_pro
               and b.service_fee_agreed_at is not null
               and private.service_commission_available(b.occupation_slug, b.service_fee_policy_version, statement_timestamp())
               and not exists (
                 select 1 from public.subscriptions s where s.provider_id = b.provider_id
                   and (s.current_period_end > statement_timestamp()
                        or (s.asaas_subscription_id is not null and s.status <> 'canceled'))
               )
              then b.price_cents / 10 else 0 end
$$;
revoke all on function private.service_fee_cents(public.bookings) from public, anon, authenticated;

-- Freeze terms at offer time. On a direct request this is the insert, on
-- a proposal it is the original offer even if acceptance happens later.
create or replace function private.set_booking_fee() returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_offered_at timestamptz := statement_timestamp();
begin
  if tg_op='INSERT' then
    new.service_fee_policy_version := null;
    new.service_fee_agreed_at := null;
    new.service_fee_covered_by_pro := false;
    new.service_fee_offered := false;
    if new.origin='platform' then
      if new.proposal_id is not null then
        select p.service_fee_policy_version,p.service_fee_offered,p.created_at into new.service_fee_policy_version,new.service_fee_offered,v_offered_at
        from public.proposals p join public.requests r on r.id=p.request_id
        where p.id=new.proposal_id and p.provider_id=new.provider_id and r.occupation_slug=new.occupation_slug;
      else
        new.service_fee_policy_version := private.agreed_service_commission(new.provider_id,new.occupation_slug,statement_timestamp());
        new.service_fee_offered := private.service_commission_available(new.occupation_slug,new.service_fee_policy_version,statement_timestamp());
      end if;
    end if;
    if new.service_fee_policy_version is not null then
      select a.accepted_at,(a.applies_from>a.accepted_at and a.applies_from>v_offered_at)
        into strict new.service_fee_agreed_at,new.service_fee_covered_by_pro
        from private.service_commission_agreements a where a.provider_id=new.provider_id
          and a.occupation_slug=new.occupation_slug and a.version=new.service_fee_policy_version;
    end if;
    new.platform_fee_cents:=0;
  end if;
  if new.status='accepted' and (tg_op='INSERT' or old.status is distinct from 'accepted') then
    new.platform_fee_cents := private.service_fee_cents(new);
  end if;
  return new;
end $$;

create or replace function public.compute_platform_fee(p_booking uuid) returns int
language plpgsql stable security definer set search_path='' as $$
declare b public.bookings;
begin
  select * into b from public.bookings where id=p_booking;
  if not found or not (private.is_service_role() or public.is_admin() or
    coalesce(auth.uid() in (b.provider_id,b.client_id),false)) then
    raise exception 'not_allowed' using errcode='P0001';
  end if;
  if b.status<>'requested' then return b.platform_fee_cents; end if;
  return private.service_fee_cents(b);
end $$;

drop function private.platform_fee(uuid,uuid,uuid,uuid,text,public.booking_origin,int);

-- Keep the contract and the original payment immutable. The root webhook
-- fetches the current charge from Asaas before writing payments.raw. Its
-- completed refunds are cumulative, not deltas from an untrusted event.
create table private.service_payment_refunds (
  payment_id uuid primary key references public.payments(id) on delete cascade,
  refunded_cents integer not null check (refunded_cents > 0),
  fee_refunded_cents integer not null check (fee_refunded_cents between 0 and refunded_cents),
  provider_refunded_cents integer not null check (provider_refunded_cents = refunded_cents - fee_refunded_cents),
  recorded_at timestamptz not null default statement_timestamp()
);
alter table private.service_payment_refunds enable row level security;
revoke all on private.service_payment_refunds from public, anon, authenticated, service_role;

create function private.record_service_refund()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_total numeric := 0;
  v_returned numeric := 0;
  v_fee integer;
  v_refund jsonb;
  v_piece jsonb;
  v_split_id text := new.raw #>> '{split,0,id}';
  v_review boolean := false;
  v_data jsonb;
begin
  -- A legacy percentage or an own-client charge has a different contract.
  if not exists (
    select 1 from public.bookings b
     where b.id = new.booking_id and b.origin = 'platform'
       and b.service_fee_policy_version is not null and b.service_fee_offered
       and not b.service_fee_covered_by_pro and b.price_cents = new.amount_cents
       and b.platform_fee_cents = new.platform_fee_cents
       and new.platform_fee_cents = new.amount_cents / 10
  ) then return null; end if;

  if new.raw->>'id' is distinct from new.asaas_payment_id
     or new.raw->>'externalReference' is distinct from ('booking:' || new.booking_id::text)
     or new.raw->>'deleted' = 'true'
     or new.raw->'value' is distinct from to_jsonb(new.amount_cents::numeric / 100)
     or coalesce(new.raw->>'status','') not in ('CONFIRMED','RECEIVED','REFUNDED')
     or (new.raw->'refunds' is not null and jsonb_typeof(new.raw->'refunds') not in ('array','null')) then
    perform private.audit('payment.service_split_review','payments',new.id::text,
                          '{"reason":"unverified_refund"}'::jsonb);
    return null;
  end if;

  for v_refund in select value from jsonb_array_elements(nullif(new.raw->'refunds','null'::jsonb))
                 where value->>'status' = 'DONE' loop
    if jsonb_typeof(v_refund->'value') is distinct from 'number'
       or (v_refund->>'value')::numeric <= 0
       or trunc((v_refund->>'value')::numeric, 2) <> (v_refund->>'value')::numeric then
      perform private.audit('payment.service_split_review','payments',new.id::text,
                            '{"reason":"invalid_refund_amount"}'::jsonb);
      return null;
    end if;
    v_total := v_total + (v_refund->>'value')::numeric * 100;
    if jsonb_typeof(v_refund->'refundedSplits') is distinct from 'array' then
      v_review := true;
      continue;
    end if;
    for v_piece in select value from jsonb_array_elements(v_refund->'refundedSplits') loop
      if nullif(v_split_id,'') is null or v_piece->>'id' is distinct from v_split_id
         or v_piece->'done' is distinct from 'true'::jsonb
         or jsonb_typeof(v_piece->'value') is distinct from 'number'
         or (v_piece->>'value')::numeric < 0
         or trunc((v_piece->>'value')::numeric, 2) <> (v_piece->>'value')::numeric then
        v_review := true;
      else
        v_returned := v_returned + (v_piece->>'value')::numeric * 100;
      end if;
    end loop;
  end loop;
  if new.raw->>'status' = 'REFUNDED' then
    v_review := v_review or v_total <> new.amount_cents;
    v_total := new.amount_cents;
  end if;
  if v_total = 0 then return null; end if;
  if v_total > new.amount_cents then
    perform private.audit('payment.service_split_review','payments',new.id::text,
                          '{"reason":"excess_refund"}'::jsonb);
    return null;
  end if;

  -- Truncate once on the remaining gross. This also handles a one-cent
  -- adjustment across a rounding boundary and a later full reversal.
  v_fee := new.platform_fee_cents - (new.amount_cents - v_total::integer) / 10;
  insert into private.service_payment_refunds as prior
    (payment_id, refunded_cents, fee_refunded_cents, provider_refunded_cents)
    values (new.id, v_total, v_fee, v_total - v_fee)
    on conflict (payment_id) do update set
      refunded_cents = excluded.refunded_cents,
      fee_refunded_cents = excluded.fee_refunded_cents,
      provider_refunded_cents = excluded.provider_refunded_cents,
      recorded_at = excluded.recorded_at
    where excluded.refunded_cents > prior.refunded_cents;
  if not found then return null; end if;

  v_data := jsonb_build_object('refunded_cents',v_total,'fee_refunded_cents',v_fee,
                               'provider_refunded_cents',v_total - v_fee);
  perform private.audit('payment.service_refund','payments',new.id::text,v_data);
  if v_review or v_returned <> v_total - v_fee then
    perform private.audit('payment.service_split_review','payments',new.id::text,
                          v_data || jsonb_build_object('reason','refund_split_mismatch','observed_provider_cents',v_returned));
  end if;
  return null;
end $$;
revoke all on function private.record_service_refund() from public, anon, authenticated;
create trigger payments_service_refund after update of raw on public.payments for each row
  when (new.booking_id is not null and
        (new.raw->>'status' = 'REFUNDED' or new.raw->'refunds'->0 is not null))
  execute function private.record_service_refund();
