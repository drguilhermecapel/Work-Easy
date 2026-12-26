-- DD240: the client's payment stays in the platform's account and goes to the Pix key of who worked only after the
-- client says the job was done.
--
-- 1. escrow_enabled can be turned on. It decides only new charges: money already kept is released by the same rules
--    with the switch off.
-- 2. The status of the payment stays the one of the bank (confirmed, received). What is kept is told by payments.escrow
--    and the booking; `released` now means that the money reached who worked.
-- 3. A kept payment is sent once: one row that did not fail per payment, opened under the lock of the booking, and only
--    who opened it moves money (Edge Function held-payouts, called every minute while there is something to do).
-- 4. Nothing is released without the client or, in a dispute, an administrator with a reason.

create or replace function private.settings_without_effect() returns text[] language sql immutable set search_path = '' as $$
  select array['commission_bps', 'commission_cap_cents', 'free_proposals_per_month', 'pro_price_cents', 'pro_trial_days']
$$;

-- 1. The transfers of kept payments, next to the ones people ask for ---------------
alter table public.provider_payouts add column payment_id uuid references public.payments (id);
comment on column public.provider_payouts.payment_id is 'Kept payment this transfer releases (DD240). Null: asked by the person, from the own account.';
create unique index provider_payouts_payment_once_uidx on public.provider_payouts (payment_id) where status <> 'failed';
create index provider_payouts_payment_idx on public.provider_payouts (payment_id) where payment_id is not null;
drop index public.provider_payouts_one_open_uidx;
create unique index provider_payouts_one_open_uidx on public.provider_payouts (provider_id)
  where payment_id is null and status in ('requested', 'sent');
create index provider_payouts_held_open_idx on public.provider_payouts (created_at) where payment_id is not null and status in ('requested', 'sent');
-- `charge`: the bank did not show the payment as received when the money was about to leave
alter table public.provider_payouts drop constraint provider_payouts_failure_reason_check;
alter table public.provider_payouts add constraint provider_payouts_failure_reason_check
  check (failure_reason in ('key', 'refused', 'returned', 'not_sent', 'charge'));
-- The fee of these transfers is paid by the platform's account, so it may be larger than a small amount
alter table public.provider_payouts drop constraint provider_payouts_check;
alter table public.provider_payouts add constraint provider_payouts_check
  check (fee_cents >= 0 and (payment_id is not null or fee_cents <= amount_cents));
create index payments_kept_idx on public.payments (booking_id) where escrow and status in ('confirmed', 'received');

-- What is kept was never in the account of who works
create or replace function private.payout_held(p_provider uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount_cents - p.platform_fee_cents), 0)::integer
    from public.payments p join public.bookings b on b.id = p.booking_id
   where p.provider_id = p_provider and p.status in ('received', 'held', 'released') and not p.escrow
     and b.origin = 'platform' and b.status <> 'released'
     and (b.status <> 'completed' or upper(b.period) > now())
$$;

-- 2. What is kept ---------------------------------------------------------------
-- Every payment kept for a job that was not given back: `waiting` for the client (or for a dispute), or `released`.
create function private.kept_payments()
returns table (payment_id uuid, booking_id uuid, provider_id uuid, client_id uuid, amount_cents integer, share_cents integer,
               status public.payment_status, booking_status public.booking_status, situation text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, b.id, b.provider_id, b.client_id, p.amount_cents, p.amount_cents - p.platform_fee_cents, p.status, b.status,
         case b.status when 'released' then 'released' when 'canceled' then 'to_refund' else 'waiting' end
    from public.payments p join public.bookings b on b.id = p.booking_id
   where p.escrow and p.status in ('confirmed', 'received') and b.origin = 'platform'
$$;

-- The part of who worked. `p_net_cents` is what the bank left of the charge, `p_refunded_cents` what already went back.
-- Same rules as the split at the bank (_shared/split.ts): with the 10% agreement the promise is an exact amount;
-- otherwise the bank's fee is shared, and without commission it comes out of the part of who worked (D5).
create function private.kept_share(p public.payments, p_fixed boolean, p_net_cents integer, p_refunded_cents integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case
    when p_net_cents is null or p_refunded_cents is null or p_refunded_cents < 0 or p.amount_cents <= 0
         or p_net_cents > p.amount_cents or p_net_cents <= p_refunded_cents then 0
    when p_fixed then least((p.amount_cents - p_refunded_cents) - (p.amount_cents - p_refunded_cents) / 10, p_net_cents - p_refunded_cents)
    else (((p_net_cents - p_refunded_cents)::bigint * (p.amount_cents - p.platform_fee_cents)) / p.amount_cents)::integer
  end
$$;

-- Ready to leave: received by the bank, the client said yes, there is a key, and nothing was sent for that job.
-- After a failure it waits 1 h, 2 h, 4 h... up to 32 h; a key the bank refused waits for another key.
create function private.kept_payments_due()
returns setof public.payments
language sql
stable
security definer
set search_path = ''
as $$
  select p.*
    from private.kept_payments() k
    join public.payments p on p.id = k.payment_id
    join public.providers pr on pr.id = k.provider_id and pr.status <> 'suspended'
    join private.provider_payout_keys key on key.provider_id = k.provider_id and key.usable_at <= now()
    cross join lateral (select count(*) as n, max(o.finished_at) as at,
                               (array_agg(o.failure_reason order by o.finished_at desc))[1] as reason
                          from public.provider_payouts o where o.payment_id = p.id and o.status = 'failed') f
   where k.situation = 'released' and k.status = 'received'
     and p.asaas_payment_id is not null and not p.service_split_review_required
     and not exists (select 1 from public.provider_payouts o join public.payments q on q.id = o.payment_id
                      where q.booking_id = k.booking_id and o.status <> 'failed')
     and (f.n = 0 or key.updated_at > f.at
          or (f.reason <> 'key' and f.at < now() - interval '1 hour' * power(2, least(f.n - 1, 5))))
$$;

-- Released more than a day ago and still here, or a transfer without an end: a person has to look.
create function private.kept_payments_stuck(p_now timestamptz default now())
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
    from private.kept_payments() k
   where k.situation = 'released' and k.status = 'received'
     and coalesce((select max(e.at) from public.booking_events e where e.booking_id = k.booking_id and e.to_status = 'released'),
                  '-infinity') < p_now - interval '1 day'
$$;

-- When a job marked as done is released without the client's answer: 7 days after it ended or was marked as done, what
-- comes last. Written at that moment. `warning_id` is the last warning: null when none could be written.
create table private.kept_release_dates (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  release_at timestamptz not null,
  warning_id uuid references public.notifications (id) on delete set null
);
revoke all on private.kept_release_dates from public, anon, authenticated, service_role;

-- Money that should have left or gone back by now: who worked never marked the job as done, or something stopped the
-- release (a report, a suspended account). A dispute has its own signal.
create function private.kept_payments_late(p_now timestamptz default now())
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
    from private.kept_payments() k
    join public.bookings b on b.id = k.booking_id
    left join private.kept_release_dates w on w.booking_id = k.booking_id
   where k.situation = 'waiting' and k.booking_status <> 'disputed'
     and coalesce(w.release_at, upper(b.period) + interval '7 days') < p_now - interval '1 day'
$$;

revoke all on function private.kept_payments(), private.kept_share(public.payments, boolean, integer, integer),
  private.kept_payments_due(), private.kept_payments_stuck(timestamptz), private.kept_payments_late(timestamptz)
  from public, anon, authenticated, service_role;

-- 3. The server side of the release ------------------------------------------------
-- What payments-create needs to know before a charge.
create function public.held_charge_terms(p_provider uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return jsonb_build_object('hold', private.setting_bool('escrow_enabled', false),
                            'key', exists (select 1 from private.provider_payout_keys k where k.provider_id = p_provider));
end;
$$;

-- The transfers without an end and the payments ready to leave.
create function public.held_payout_queue()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'open', coalesce((select jsonb_agg(private.payout_json(o) order by o.created_at)
                        from (select * from public.provider_payouts x where x.payment_id is not null and x.status in ('requested', 'sent')
                               order by x.created_at limit 50) o), '[]'::jsonb),
    'due', coalesce((select jsonb_agg(jsonb_build_object('payment_id', d.id, 'charge', d.asaas_payment_id, 'amount_cents', d.amount_cents))
                       from (select * from private.kept_payments_due() p order by p.received_at nulls first, p.id limit 20) d), '[]'::jsonb));
end;
$$;

-- Opens the transfer of one kept payment. `send` is true only for who opened it. With `p_net_cents` null the bank did
-- not confirm the payment: the attempt is written as failed, nothing leaves, and the next one waits.
create function public.held_payout_open(p_payment uuid, p_net_cents integer, p_refunded_cents integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_payment public.payments;
  v_key private.provider_payout_keys;
  v_row public.provider_payouts;
  v_amount integer;
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The booking is the lock: a dispute, a cancellation and another opening wait here, and are seen below
  select b.* into v_booking from public.bookings b join public.payments p on p.booking_id = b.id where p.id = p_payment for update of b;
  select d.* into v_payment from private.kept_payments_due() d where d.id = p_payment;
  if v_booking.id is null or v_payment.id is null then
    return jsonb_build_object('send', false);
  end if;
  select * into v_key from private.provider_payout_keys k where k.provider_id = v_booking.provider_id;
  v_amount := private.kept_share(v_payment,
    v_booking.service_fee_policy_version is not null and v_booking.service_fee_offered and not v_booking.service_fee_covered_by_pro
      and v_payment.platform_fee_cents = v_payment.amount_cents / 10,
    p_net_cents, p_refunded_cents);
  if v_amount <= 0 then
    insert into public.provider_payouts (provider_id, request_id, payment_id, amount_cents, key_type, key_mask, status, failure_reason, finished_at)
    values (v_booking.provider_id, gen_random_uuid(), p_payment, greatest(v_payment.amount_cents - v_payment.platform_fee_cents, 1),
            v_key.key_type, v_key.key_mask, 'failed', 'charge', now())
    returning * into v_row;
    perform private.audit('payout.failed', 'provider_payout', v_row.id::text, jsonb_build_object('reason', 'charge', 'payment_id', p_payment));
    return private.payout_json(v_row) || jsonb_build_object('send', false);
  end if;
  insert into public.provider_payouts (provider_id, request_id, payment_id, amount_cents, key_type, key_mask)
  values (v_booking.provider_id, gen_random_uuid(), p_payment, v_amount, v_key.key_type, v_key.key_mask)
  on conflict do nothing
  returning * into v_row;
  if v_row.id is null then
    return jsonb_build_object('send', false);
  end if;
  perform private.audit('payout.requested', 'provider_payout', v_row.id::text, jsonb_build_object('amount_cents', v_amount, 'payment_id', p_payment));
  return private.payout_json(v_row) || jsonb_build_object('send', true, 'key', v_key.key_value);
end;
$$;

-- The payment follows the transfer: `released` only when the money arrived.
create function private.kept_payment_arrived()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments p set status = 'released' where p.id = new.payment_id and p.status = 'received';
  return null;
end;
$$;
create trigger provider_payouts_kept_arrived after update of status on public.provider_payouts
  for each row when (new.payment_id is not null and new.status = 'paid' and old.status <> 'paid')
  execute function private.kept_payment_arrived();

-- The same address and credential of notify-dispatch: turning this on asks for no new secret.
create function private.dispatch_held_payouts()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from public.provider_payouts o where o.payment_id is not null and o.status in ('requested', 'sent'))
     and not exists (select 1 from private.kept_payments_due()) then
    return;
  end if;
  select regexp_replace(ds.decrypted_secret, '/notify-dispatch/?$', '/held-payouts') into v_url
    from vault.decrypted_secrets ds where ds.name = 'notify_dispatch_url';
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'cron_secret';
  if v_url is null or v_url not like '%/held-payouts' or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;
select cron.schedule('workeasy-held-payouts', '* * * * *', 'select private.dispatch_held_payouts()');

revoke all on function private.kept_payment_arrived(), private.dispatch_held_payouts() from public, anon, authenticated, service_role;
revoke all on function public.held_charge_terms(uuid), public.held_payout_queue(), public.held_payout_open(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.held_charge_terms(uuid), public.held_payout_queue(), public.held_payout_open(uuid, integer, integer) to service_role;

-- 4. The Pix key of who works ------------------------------------------------------
-- With payments kept, the key is all it takes to receive: it is accepted while the switch is on or money is still kept.
create function private.keeps_payments(p_provider uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.setting_bool('escrow_enabled', false)
      or exists (select 1 from private.kept_payments() k where k.provider_id = p_provider and k.situation <> 'to_refund')
$$;
revoke all on function private.keeps_payments(uuid) from public, anon, authenticated, service_role;

create or replace function public.payout_context(p_provider uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'enabled', private.setting_bool('provider_payout_enabled', false),
    'account', exists (select 1 from public.provider_payment_accounts a where a.provider_id = p_provider and a.status = 'active'),
    'held_cents', private.payout_held(p_provider),
    'key', (select jsonb_build_object('type', k.key_type, 'mask', k.key_mask, 'usable_at', k.usable_at)
              from private.provider_payout_keys k where k.provider_id = p_provider),
    'last', (select private.payout_json(o) from public.provider_payouts o
              where o.provider_id = p_provider and o.payment_id is null order by o.created_at desc, o.id limit 1),
    'automatic', case when private.keeps_payments(p_provider) then jsonb_build_object(
      'on', private.setting_bool('escrow_enabled', false),
      'waiting_cents', (select coalesce(sum(k.share_cents), 0) from private.kept_payments() k where k.provider_id = p_provider and k.situation = 'waiting'),
      'released_cents', (select coalesce(sum(k.share_cents), 0) from private.kept_payments() k where k.provider_id = p_provider and k.situation = 'released'),
      'last', (select private.payout_json(o) from public.provider_payouts o
                where o.provider_id = p_provider and o.payment_id is not null order by o.created_at desc, o.id limit 1)) end);
end;
$$;

create or replace function public.payout_save_key(p_provider uuid, p_type text, p_key text, p_mask text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() or not (private.setting_bool('provider_payout_enabled', false) or private.keeps_payments(p_provider)) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  insert into private.provider_payout_keys as k (provider_id, key_type, key_value, key_mask)
  values (p_provider, p_type, p_key, p_mask)
  on conflict (provider_id) do update
     set key_type = excluded.key_type, key_value = excluded.key_value, key_mask = excluded.key_mask, updated_at = now(),
         usable_at = case when exists (select 1 from public.provider_payouts o where o.provider_id = p_provider and o.status = 'paid')
                          then now() + interval '1 day' else now() end
   where (k.key_type, k.key_value) is distinct from (excluded.key_type, excluded.key_value);
  if found then
    perform private.audit('payout.key_saved', 'provider', p_provider::text, jsonb_build_object('type', p_type));
  end if;
end;
$$;

create or replace function public.payout_start(p_provider uuid, p_request uuid, p_balance_cents integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.provider_payouts;
  v_key private.provider_payout_keys;
  v_amount integer;
begin
  if not private.is_service_role() or not private.setting_bool('provider_payout_enabled', false) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The account row is the lock: two taps go one after the other
  perform 1 from public.provider_payment_accounts a where a.provider_id = p_provider and a.status = 'active' for update;
  if not found or not exists (select 1 from public.providers p where p.id = p_provider and p.status = 'approved') then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select * into v_row from public.provider_payouts o
   where o.provider_id = p_provider and o.payment_id is null and (o.request_id = p_request or o.status in ('requested', 'sent'))
   order by (o.request_id = p_request) desc limit 1;
  if found then
    return private.payout_json(v_row) || jsonb_build_object('send', false);
  end if;
  select * into v_key from private.provider_payout_keys k where k.provider_id = p_provider;
  if not found then
    raise exception 'payout_key_missing' using errcode = 'P0001';
  end if;
  if v_key.usable_at > now() then
    raise exception 'payout_key_wait' using errcode = 'P0001';
  end if;
  v_amount := p_balance_cents - private.payout_held(p_provider);
  if v_amount is null or v_amount < 100 then
    raise exception 'payout_nothing' using errcode = 'P0001';
  end if;
  insert into public.provider_payouts (provider_id, request_id, amount_cents, key_type, key_mask)
  values (p_provider, p_request, v_amount, v_key.key_type, v_key.key_mask)
  returning * into v_row;
  perform private.audit('payout.requested', 'provider_payout', v_row.id::text, jsonb_build_object('amount_cents', v_amount));
  return private.payout_json(v_row) || jsonb_build_object('send', true, 'key', v_key.key_value);
end;
$$;

-- Whether the client can already pay this person: with payments kept it is the key, without it the receiving account.
create function public.my_receiving_key()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'kept', private.setting_bool('escrow_enabled', false),
    'saved_at', (select k.updated_at from private.provider_payout_keys k where k.provider_id = (select auth.uid())))
$$;
revoke all on function public.my_receiving_key() from public, anon, authenticated;
grant execute on function public.my_receiving_key() to authenticated;

-- The last step of the registration ("where to receive") is met by the key too.
create or replace function public.provider_verification_plan(p_provider uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_provider uuid := coalesce(p_provider, auth.uid());
  v_progressive boolean := private.setting_bool('progressive_verification_enabled', false);
  v_steps jsonb := '[]'::jsonb;
  v_row record;
  v_parts jsonb;
  v_whole jsonb;
begin
  if auth.uid() is null then raise exception 'not_allowed' using errcode = 'P0001'; end if;
  if v_provider <> auth.uid() then perform private.require_admin(); end if;
  if not exists (select from public.providers p where p.id = v_provider) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  for v_row in
    select required.step,
           case when v_progressive then private.verification_stage(required.step) else 'entrada' end as stage,
           jsonb_agg(required.occupation_slug order by required.is_primary desc, required.occupation_slug) as occupations
      from (select unnest(p.verification) as step, po.occupation_slug, po.is_primary
              from public.provider_occupations po
              join public.occupation_policies p on p.occupation_slug = po.occupation_slug
             where po.provider_id = v_provider) required
     group by required.step
     order by array_position(array['entrada', 'aprovacao', 'repasse'],
                             case when v_progressive then private.verification_stage(required.step) else 'entrada' end),
              required.step
  loop
    v_parts := '[]'::jsonb;
    if v_row.stage = 'repasse' then
      -- An active receiving account (payments-create asks for its wallet before any charge)
      v_whole := jsonb_build_object('rejection_reason', null, 'state',
        case when exists (select from public.provider_payment_accounts a
                           where a.provider_id = v_provider and a.status = 'active' and a.asaas_wallet_id is not null)
                     or (private.setting_bool('escrow_enabled', false)
                         and exists (select from private.provider_payout_keys k where k.provider_id = v_provider)) then 'accepted' else 'missing' end);
    elsif v_row.step = 'documento_selfie' then
      v_parts := jsonb_build_array(
        jsonb_build_object('part', 'documento') || private.verification_document_state(v_provider, v_row.step, 'documento'),
        jsonb_build_object('part', 'selfie') || private.verification_document_state(v_provider, v_row.step, 'selfie'));
      -- Something refused comes first, then something not sent; accepted only when both parts are
      select e.value - 'part' into v_whole from jsonb_array_elements(v_parts) e
       order by array_position(array['rejected', 'missing', 'submitted', 'accepted'], e.value ->> 'state') limit 1;
    else
      v_whole := private.verification_document_state(v_provider, v_row.step, null);
    end if;
    v_steps := v_steps || (jsonb_build_object('step', v_row.step, 'stage', v_row.stage,
                                              'occupations', v_row.occupations, 'parts', v_parts) || v_whole);
  end loop;
  return jsonb_build_object('progressive', v_progressive, 'steps', v_steps);
end $$;

-- A refund of a kept payment touches no split.
create or replace function private.record_service_refund()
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
    -- A kept payment has no split: nothing of who works left the account (DD240)
    continue when new.escrow;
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
  if not new.escrow and (v_review or v_returned <> v_total - v_fee) then
    perform private.audit('payment.service_split_review','payments',new.id::text,
                          v_data || jsonb_build_object('reason','refund_split_mismatch','observed_provider_cents',v_returned));
  end if;
  return null;
end $$;

-- 5. The client is asked to answer ---------------------------------------------------
alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado', 'ocupacao_liberada',
  'corrida_aceita', 'corrida_chegou', 'corrida_concluida',
  'motorista_aprovado', 'motorista_pendencia', 'atendimento_cancelado', 'chamado_agora', 'confirmar_servico'));

create or replace function private.notification_route(p_template text, p_params jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_template in ('proposta_recebida', 'pedido_expirado')
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pedidos/' || lower(p_params ->> 'request_id')
    when p_template in ('atendimento_confirmado', 'lembrete_atendimento', 'agendamento_solicitado', 'pagamento_recebido',
                        'atendimento_cancelado', 'confirmar_servico')
         and lower(p_params ->> 'booking_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/atendimentos/' || lower(p_params ->> 'booking_id')
    when p_template = 'pedido_novo'
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pro/pedidos?pedido=' || lower(p_params ->> 'request_id')
    when p_template in ('pedido_novo', 'ocupacao_liberada', 'chamado_agora') then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template in ('motorista_aprovado', 'motorista_pendencia') then '/motorista'
    when p_template in ('atualizacao_corrida', 'corrida_aceita', 'corrida_chegou', 'corrida_concluida') then '/corridas'
  end;
$$;

create function private.ask_client_to_confirm()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_release timestamptz;
begin
  if exists (select 1 from private.kept_payments() k where k.booking_id = new.id) then
    insert into private.kept_release_dates as w (booking_id, release_at)
    values (new.id, greatest(upper(new.period), now()) + interval '7 days')
    on conflict (booking_id) do update set release_at = excluded.release_at, warning_id = null
    returning w.release_at into v_release;
    perform private.notify(new.client_id, 'confirmar_servico', jsonb_build_object('booking_id', new.id, 'release_at', v_release));
  end if;
  return null;
end;
$$;
revoke all on function private.ask_client_to_confirm() from public, anon, authenticated, service_role;
create trigger bookings_90_ask_client after update of status on public.bookings
  for each row when (new.status = 'completed' and old.status is distinct from 'completed' and new.client_id is not null)
  execute function private.ask_client_to_confirm();

-- No answer is a yes after 7 days without a complaint, with a second warning 2 days before. The money leaves only when
-- that warning was sent, at least 1 day ago: private.notify may write nothing (daily cap, no channel) and a sending may
-- fail. Nothing written: it tries again each hour. Failed: each day. Until then the money stays and L08 tells a person.
-- A dispute, an open report against who worked, a suspended account or a payment under review leave it to a person.
create function private.release_unanswered_jobs(p_now timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_before uuid[];
  v_done integer := 0;
begin
  for r in
    select b.id, b.client_id, w.release_at from private.kept_release_dates w
      join public.bookings b on b.id = w.booking_id
      left join public.notifications n on n.id = w.warning_id
     where w.release_at <= p_now + interval '2 days' and b.status = 'completed' and b.client_id is not null
       and (n.id is null or (n.status in ('failed', 'skipped') and n.created_at <= p_now - interval '1 day'))
       and exists (select 1 from private.kept_payments() k where k.booking_id = b.id)
  loop
    v_before := array(select n.id from public.notifications n where n.user_id = r.client_id and n.template = 'confirmar_servico');
    perform private.notify(r.client_id, 'confirmar_servico',
      jsonb_build_object('booking_id', r.id, 'release_at', greatest(r.release_at, p_now + interval '1 day')));
    update private.kept_release_dates w
       set warning_id = (select n.id from public.notifications n
                          where n.user_id = r.client_id and n.template = 'confirmar_servico' and n.id <> all (v_before) limit 1)
     where w.booking_id = r.id;
  end loop;

  for r in
    select b.id from private.kept_release_dates w
      join public.bookings b on b.id = w.booking_id
      join public.providers pr on pr.id = b.provider_id and pr.status <> 'suspended'
      join public.notifications n on n.id = w.warning_id and n.status = 'sent' and n.sent_at <= p_now - interval '1 day'
     where w.release_at <= p_now and b.status = 'completed'
       and exists (select 1 from private.kept_payments() k where k.booking_id = b.id)
       and not exists (select 1 from public.payments p where p.booking_id = b.id and p.service_split_review_required)
       and not exists (select 1 from public.content_reports c
                        where c.status = 'open' and c.reporter_id = b.client_id and c.target_user_id = b.provider_id)
       for update of b skip locked
  loop
    -- One that goes wrong never stops the others; it shows up in kept_payments_late
    begin
      perform set_config('workeasy.transition_reason', 'Sem reclamação em 7 dias', true);
      update public.bookings set status = 'released' where id = r.id;
      v_done := v_done + 1;
    exception when others then
      raise warning 'release_unanswered_jobs: % (%)', sqlerrm, sqlstate;
    end;
    perform set_config('workeasy.transition_reason', '', true);
  end loop;
  return v_done;
end;
$$;
revoke all on function private.release_unanswered_jobs(timestamptz) from public, anon, authenticated, service_role;
select cron.schedule('workeasy-release-unanswered', '11 * * * *', 'select private.release_unanswered_jobs()');

create or replace function public.transition_booking(p_booking uuid, p_to booking_status, p_reason text DEFAULT NULL::text)
 RETURNS booking_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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

  v_is_provider := v_uid is not null and v_uid = v_booking.provider_id;
  v_is_client := v_uid is not null and v_uid = v_booking.client_id;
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

-- 6. An account with kept money does not go away -------------------------------------
create function public.held_money_of_user(p_user uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return (select count(*)::integer from private.kept_payments() k 
           where (k.provider_id = p_user and k.situation <> 'to_refund') or (k.client_id = p_user and k.situation <> 'released'));
end;
$$;
revoke all on function public.held_money_of_user(uuid) from public, anon, authenticated;
grant execute on function public.held_money_of_user(uuid) to service_role;

-- 7. What the owner sees ---------------------------------------------------------------
create or replace function public.admin_today() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_waiting constant interval := interval '2 hours';
  v_requests jsonb;
  v_top jsonb;
begin
  perform private.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'occupation', r.occupation_slug, 'occupation_name', o.name,
           'neighborhood', n.name, 'created_at', r.created_at, 'urgent', r.urgent) order by r.urgent desc, r.created_at), '[]')
    into v_requests
    from (select r.* from public.requests r
           where r.status = 'open' and r.expires_at > now() and r.created_at < now() - v_waiting
             and not exists (select from public.proposals p where p.request_id = r.id and p.status <> 'withdrawn')
           order by r.urgent desc, r.created_at limit 20) r
    join public.occupations o on o.slug = r.occupation_slug
    join public.neighborhoods n on n.id = r.neighborhood_id;

  select jsonb_build_object('neighborhood', n.name, 'entries', count(*))
    into v_top
    from public.waitlist_entries w join public.neighborhoods n on n.id = w.neighborhood_id
   group by n.name order by count(*) desc, n.name limit 1;

  return jsonb_build_object(
    'counts', jsonb_build_object(
      'providers_to_review', (select count(*) from public.admin_provider_queue_v2 q
                                where q.status = 'pending_review' and q.situation <> 'waiting'),
      'occupations_to_approve', (select count(*) from public.admin_provider_queue_v2 q
                                  where q.status = 'approved' and q.situation <> 'waiting'),
      'requests_without_proposal', (select count(*) from public.requests r
                                     where r.status = 'open' and r.expires_at > now() and r.created_at < now() - v_waiting
                                       and not exists (select from public.proposals p where p.request_id = r.id and p.status <> 'withdrawn')),
      'payments_to_review', (select count(*) from public.admin_payments_attention),
      'open_disputes', (select count(*) from public.bookings b where b.status = 'disputed'),
      'open_reports', (select count(*) from public.content_reports c where c.status = 'open'),
      'waitlist', (select count(*) from public.waitlist_entries),
      'ride_proposals', (select count(*) from private.ride_activation_proposals a where a.status = 'pending' and a.expires_at > now())),
    -- What is in the platform's account and belongs to someone else
    'held', jsonb_build_object(
      'cents', (select coalesce(sum(case when k.situation = 'to_refund' then k.amount_cents else k.share_cents end), 0)
                  from private.kept_payments() k where k.status = 'received'),
      'to_refund', (select count(*) from private.kept_payments() k where k.situation = 'to_refund'),
      'stuck', private.kept_payments_stuck(),
      'late', private.kept_payments_late()),
    'waitlist_top', v_top,
    'requests', v_requests,
    'rides_on', exists (select from private.ride_network n where n.environment = private.ride_env()
                          and (n.module_enabled or n.external_apps_enabled)));
end $$;

create or replace function private.ops_daily_counts(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(id text, label text, occurrences bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select * from (values
    ('S01', 'Eventos de pagamento não concluídos há mais de 10 min',
      (select count(*) from public.payment_events
        where processed_at is null and created_at < p_now - interval '10 minutes')),
    ('S03', 'Falhas e não verificados do webhook (2 dias)',
      (select count(*) from public.audit_log
        where action in ('payment_event.failed', 'payment_event.unverified') and at > p_now - interval '2 days')),
    ('S06', 'Pago com atendimento que não avançou',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status in ('received', 'confirmed') and b.status in ('requested', 'accepted', 'canceled'))),
    ('S07', 'Cobrança pendente vencida com atendimento aceito',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status = 'pending' and b.status = 'accepted' and p.due_date < private.sp_date(p_now))),
    ('S10', 'Conta de recebimento presa',
      (select count(*) from public.provider_payment_accounts a
        where a.status in ('creating', 'key_not_stored', 'key_not_returned')
           or (a.status = 'active' and a.api_key_secret_id is null))),
    ('S16', 'Avisos que falharam nas últimas 24 horas',
      (select count(*) from public.notifications where status = 'failed' and created_at > p_now - interval '24 hours')),
    ('S17', 'Avisos presos em envio',
      (select count(*) from public.notifications
        where status = 'sending' and (claimed_at is null or claimed_at < p_now - interval '10 minutes'))),
    ('S18', 'Avisos na fila vencidos há mais de 5 min',
      (select count(*) from public.notifications where status = 'queued' and scheduled_for < p_now - interval '5 minutes')),
    ('S20', 'Fila vencida e nenhuma chamada do despachante em 10 min',
      (select case when exists (select 1 from public.notifications
                                 where status = 'queued' and scheduled_for < p_now - interval '5 minutes')
                    and not exists (select 1 from private.notify_dispatch_http_responses()
                                     where created > p_now - interval '10 minutes')
                   then 1 else 0 end::bigint)),
    ('S20b', 'Respostas do despachante com erro (24 h)',
      (select count(*) from private.notify_dispatch_http_responses()
        where created > p_now - interval '24 hours'
          and (status_code is distinct from 200 or timed_out or transport_error))),
    ('S21', 'Chaves do despachante ausentes no cofre (de 2)',
      (select 2 - count(*) from vault.secrets where name in ('notify_dispatch_url', 'cron_secret'))),
    -- Launch signals. L01: the date shown to the person has passed. While the review waits for the person there is
    -- no date and it does not count; without a date and with nothing to wait for (a switch or a policy changed), it does.
    ('L01', 'Cadastro com a previsão de resposta vencida',
      (select count(*) from public.providers where status = 'pending_review'
          and (review_due_at < private.sp_date(p_now) or (review_due_at is null and not private.review_waits_for_provider(id))))),
    ('L02', 'Pedido aberto sem proposta há mais de 2 h',
      (select count(*) from public.requests r
        where r.status = 'open' and r.created_at < p_now - interval '2 hours'
          and not exists (select 1 from public.proposals pr where pr.request_id = r.id))),
    ('L03', 'Disputa aberta há mais de 24 h',
      (select count(*) from public.bookings b
        where b.status = 'disputed'
          and coalesce((select max(e.at) from public.booking_events e
                         where e.booking_id = b.id and e.to_status = 'disputed'), b.created_at) < p_now - interval '24 hours')),
    -- The ceilings are the free daily plans of the providers, checked on 2026-12-23. A router of ours has no ceiling
    ('L04', 'Serviço de mapas perto do limite grátis ou falhando (hoje e ontem)',
      (select count(*) from private.ride_provider_usage u
        left join (values ('openrouteservice', 'route', 2000), ('openrouteservice', 'matrix', 500), ('geoapify', 'geocode', 3000)) as plan(provider, kind, ceiling)
          using (provider, kind)
        where u.day >= private.sp_date(p_now) - 1
          and (u.calls >= plan.ceiling * 0.7 or (u.failures >= 10 and u.failures * 5 >= u.calls)))),
    ('L05', 'Cadastro de motorista com a previsão de resposta vencida',
      (select count(*) from private.ride_dossiers d
        where d.status = 'submitted' and d.expires_at > p_now and d.due_on < private.sp_date(p_now))),
    ('L06', 'Corridas perto do limite da estrutura contratada',
      (select count(*) from private.ride_scale_signals(p_now) s where s.used >= s.ceiling * 0.7)),
    ('L07', 'Valor confirmado pelo cliente e não enviado há mais de 1 dia', private.kept_payments_stuck(p_now)),
    ('L08', 'Valor retido de serviço sem fim, mais de 8 dias depois da data', private.kept_payments_late(p_now))
  ) as signals(id, label, occurrences);
$$;
