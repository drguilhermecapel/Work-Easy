-- Plan QT-12 (DD226): who works takes the balance of the receiving account to an own Pix key.
--
-- 1. Everything is written by the Edge Function provider-payout. The owner reads the list of requests, and only the
--    mask of the key; the whole key stays in private.
-- 2. One open request per person, and the same request id never opens two. When the provider of payments does not
--    answer, the request stays open until the function finds out what happened.
-- 3. The part of jobs paid in the app and not finished yet stays in the account: it is what pays a refund.
-- 4. provider_payout_enabled starts off.

insert into public.platform_settings (key, value) values ('provider_payout_enabled', 'false'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint provider_payout_flag_boolean
  check (key <> 'provider_payout_enabled' or jsonb_typeof(value) = 'boolean');

create table private.provider_payout_keys (
  provider_id uuid primary key references public.providers (id) on delete cascade,
  key_type text not null check (key_type in ('cpf', 'cnpj', 'email', 'phone', 'random')),
  key_value text not null check (char_length(key_value) between 5 and 254),
  key_mask text not null check (char_length(key_mask) between 3 and 254 and key_mask <> key_value),
  usable_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.provider_payout_keys enable row level security;
revoke all on private.provider_payout_keys from public, anon, authenticated, service_role;
comment on table private.provider_payout_keys is 'Pix key of who works, whole. Read only by the server when the money leaves; erased with the account.';

create table public.provider_payouts (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers (id) on delete cascade,
  request_id uuid not null,
  amount_cents integer not null check (amount_cents > 0),
  fee_cents integer check (fee_cents >= 0 and fee_cents <= amount_cents),
  key_type text not null check (key_type in ('cpf', 'cnpj', 'email', 'phone', 'random')),
  key_mask text not null,
  provider_ref text unique,
  status text not null default 'requested' check (status in ('requested', 'sent', 'paid', 'failed')),
  failure_reason text check (failure_reason in ('key', 'refused', 'returned', 'not_sent')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint provider_payouts_request_once unique (provider_id, request_id),
  constraint provider_payouts_ends check ((status in ('paid', 'failed')) = (finished_at is not null)),
  constraint provider_payouts_reason check ((status = 'failed') = (failure_reason is not null))
);
create unique index provider_payouts_one_open_uidx on public.provider_payouts (provider_id) where status in ('requested', 'sent');
create index provider_payouts_provider_idx on public.provider_payouts (provider_id, created_at desc);
alter table public.provider_payouts enable row level security;
revoke all on public.provider_payouts from public, anon, authenticated, service_role;
grant select on public.provider_payouts to authenticated, service_role;
create policy provider_payouts_select on public.provider_payouts for select to authenticated
  using (provider_id = (select auth.uid()) or (select public.is_admin()));

-- The day a paid charge is expected in the account, as the provider of payments says it.
alter table public.payments add column expected_credit_on date;
grant select (expected_credit_on) on public.payments to authenticated;

create function private.stamp_expected_credit()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_day text := new.raw ->> 'estimatedCreditDate';
begin
  if v_day ~ '^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$' and pg_catalog.pg_input_is_valid(v_day, 'date') then
    new.expected_credit_on := v_day::date;
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_expected_credit() from public, anon, authenticated;
create trigger payments_85_expected_credit before insert or update of raw on public.payments
  for each row execute function private.stamp_expected_credit();

create function private.payout_json(p public.provider_payouts)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'amount_cents', p.amount_cents, 'fee_cents', p.fee_cents, 'key_type', p.key_type,
    'key_mask', p.key_mask, 'provider_ref', p.provider_ref, 'status', p.status, 'failure_reason', p.failure_reason,
    'created_at', p.created_at, 'finished_at', p.finished_at)
$$;
revoke all on function private.payout_json(public.provider_payouts) from public, anon, authenticated;

-- What was paid in the app for a job that is not finished, or that was canceled and not given back yet.
create function private.payout_held(p_provider uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount_cents - p.platform_fee_cents), 0)::integer
    from public.payments p join public.bookings b on b.id = p.booking_id
   where p.provider_id = p_provider and p.status in ('received', 'held', 'released')
     and b.origin = 'platform' and b.status not in ('completed', 'released')
$$;
revoke all on function private.payout_held(uuid) from public, anon, authenticated;

create function public.payout_context(p_provider uuid)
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
              where o.provider_id = p_provider order by o.created_at desc, o.id limit 1));
end;
$$;

-- A new key waits one day when money already went to another one: it gives the owner time to notice.
create function public.payout_save_key(p_provider uuid, p_type text, p_key text, p_mask text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() or not private.setting_bool('provider_payout_enabled', false) then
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

-- Opens a request for everything that is free. `send` is true only for who opened it: nobody else may move money for it.
create function public.payout_start(p_provider uuid, p_request uuid, p_balance_cents integer)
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
   where o.provider_id = p_provider and (o.request_id = p_request or o.status in ('requested', 'sent'))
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

-- What the provider of payments answered. A finished request never changes again.
create function public.payout_record(p_payout uuid, p_status text, p_ref text, p_fee_cents integer, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.provider_payouts;
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select * into v_row from public.provider_payouts o where o.id = p_payout for update;
  if not found or p_status not in ('sent', 'paid', 'failed') or (v_row.provider_ref is not null and p_ref is distinct from v_row.provider_ref) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_row.status in ('requested', 'sent') then
    update public.provider_payouts o
       set status = p_status, provider_ref = p_ref, fee_cents = coalesce(p_fee_cents, o.fee_cents), failure_reason = p_reason,
           finished_at = case when p_status = 'sent' then null else now() end
     where o.id = p_payout
    returning * into v_row;
    if p_status <> 'sent' then
      perform private.audit('payout.' || p_status, 'provider_payout', p_payout::text, jsonb_strip_nulls(jsonb_build_object('reason', p_reason)));
    end if;
  end if;
  return private.payout_json(v_row);
end;
$$;

revoke all on function public.payout_context(uuid) from public, anon, authenticated;
revoke all on function public.payout_save_key(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.payout_start(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.payout_record(uuid, text, text, integer, text) from public, anon, authenticated;
grant execute on function public.payout_context(uuid) to service_role;
grant execute on function public.payout_save_key(uuid, text, text, text) to service_role;
grant execute on function public.payout_start(uuid, uuid, integer) to service_role;
grant execute on function public.payout_record(uuid, text, text, integer, text) to service_role;

-- The key goes with the account; the requests stay like the payments, without the mask.
create function private.forget_payout_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.provider_payout_keys k where k.provider_id = new.id;
  update public.provider_payouts o set key_mask = 'removida' where o.provider_id = new.id;
  return new;
end;
$$;
revoke all on function private.forget_payout_key() from public, anon, authenticated;
create trigger profiles_forget_payout_key after update of deleted_at on public.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null) execute function private.forget_payout_key();
