-- Receiving accounts, payouts, routines of the session and the entry by phone.
--
-- 1. private.drop_payment_secret: when the link of a receiving account is removed, audit_log keeps whose account it was.
--    asaas-onboard and docs/RUNBOOKS.md read it before an account is linked again (DD80).
-- 2. public.held_payout_open: the receiving key is read once, under a lock, so the key that was checked is the one that
--    gets the money (DD240).
-- 3. Routines that answer about the person of the session are executed by the session only. The service role keeps the
--    ones an Edge Function calls (docs/arquitetura/auditoria-de-permissoes-20261129.md).
-- 4. auth.users: the app opens an account only by one-time code (DD143). From the first confirmation of a phone number,
--    the code sent to that number is the only key of the account.

-- 1 ---------------------------------------------------------------------------
-- The trigger of 20261109300005 is the same: after delete, for each row. The record has the identifier of the account and
-- nothing else: no key, no document, no name.
create or replace function private.drop_payment_secret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.api_key_secret_id is not null then
    delete from vault.secrets where id = old.api_key_secret_id;
  end if;
  -- A registration that stopped before the account existed has no identifier and leaves no record
  if old.asaas_account_id is not null then
    perform private.audit('payment_account.unlinked', 'provider_payment_accounts', old.provider_id::text,
                          jsonb_build_object('asaas_account_id', old.asaas_account_id));
  end if;
  return old;
end;
$$;

-- 2 ---------------------------------------------------------------------------
create or replace function public.held_payout_open(p_payment uuid, p_net_cents integer, p_refunded_cents integer)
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
  -- And the key: a change waits for this payout, so the key below is the same one that passed the waiting day. This read
  -- does not wait: the removal of an account holds the key before the bookings. A key that is changing now, or was saved
  -- after this line, is for the next call, one minute later
  select * into v_key from private.provider_payout_keys k where k.provider_id = v_booking.provider_id for share skip locked;
  select d.* into v_payment from private.kept_payments_due() d where d.id = p_payment;
  if v_booking.id is null or v_payment.id is null or v_key.provider_id is null then
    return jsonb_build_object('send', false);
  end if;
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

-- 3 ---------------------------------------------------------------------------
-- A new function of public is open to the service role by default, and these were left that way. The app calls them with
-- the session of the person; no Edge Function, scheduled job, script or integration test calls them with the service role.
revoke execute on function
  public.admin_seed_ride_position(uuid, double precision, double precision),
  public.admin_set_market_dispatch(text, text, integer, integer, integer),
  public.booking_address(uuid),
  public.my_devices(),
  public.my_private_records(),
  public.my_receiving_key(),
  public.notification_opened(uuid),
  public.register_device(text, text, jsonb, boolean),
  public.renotify_request(uuid),
  public.request_live_status(uuid),
  public.request_responders(uuid),
  public.set_booking_address(uuid, text, text, text, text),
  public.set_weekly_hours(smallint[], time without time zone, time without time zone)
from service_role;

-- 4 ---------------------------------------------------------------------------
-- Who writes in auth.users is the auth server, and a trigger does not ask it for EXECUTE. A phone that was already
-- confirmed, and an account that only has an e-mail, do not change.
create function private.drop_password_on_phone_confirmation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.encrypted_password := null;
  return new;
end;
$$;
revoke all on function private.drop_password_on_phone_confirmation() from public, anon, authenticated, service_role;
create trigger drop_password_on_phone_confirmation
  before update of phone_confirmed_at on auth.users
  for each row when (old.phone_confirmed_at is null and new.phone_confirmed_at is not null)
  execute function private.drop_password_on_phone_confirmation();
