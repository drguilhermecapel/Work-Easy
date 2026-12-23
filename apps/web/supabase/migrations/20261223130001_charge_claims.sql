-- One attempt at a time to create the charge of a booking or a quote (DD222).
--
-- Asaas takes no idempotency key. When it does not answer a creation, the charge may exist there without a row in
-- public.payments. The Edge Function claims the reference before it asks for anything, looks for such a leftover,
-- and gives the claim back when it knows what happened. When it does not know, the claim stays, and the next
-- attempt waits until the claim is older than any call that could still be running.

create table private.charge_claims (
  reference text primary key check (reference ~ '^(booking|quote):[0-9a-f-]{36}$'),
  token uuid not null default gen_random_uuid(),
  claimed_at timestamptz not null default clock_timestamp()
);
alter table private.charge_claims enable row level security;
revoke all on private.charge_claims from public, anon, authenticated, service_role;

comment on table private.charge_claims is 'Who is creating the charge of a booking or quote now. No personal data; a row lives for minutes.';

-- The token of the attempt, or null while another one holds the reference.
create function public.claim_charge(p_reference text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token uuid;
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- An outcome that stayed unknown leaves its row behind when nobody tries again
  delete from private.charge_claims c
   where c.claimed_at < clock_timestamp() - interval '1 day' and c.reference <> p_reference;
  insert into private.charge_claims as c (reference) values (p_reference)
  on conflict (reference) do update
     set token = gen_random_uuid(), claimed_at = clock_timestamp()
   where c.claimed_at < clock_timestamp() - interval '3 minutes'
  returning c.token into v_token;
  return v_token;
end;
$$;

-- Only the attempt that holds the reference gives it back.
create function public.release_charge(p_reference text, p_token uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  delete from private.charge_claims c where c.reference = p_reference and c.token = p_token;
end;
$$;

revoke all on function public.claim_charge(text) from public, anon, authenticated;
revoke all on function public.release_charge(text, uuid) from public, anon, authenticated;
grant execute on function public.claim_charge(text) to service_role;
grant execute on function public.release_charge(text, uuid) to service_role;
