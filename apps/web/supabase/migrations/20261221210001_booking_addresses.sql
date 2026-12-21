-- Plan SC-08: the address of a booking is asked once, right after the client accepts a proposal, and the
-- provider reads it only while the job is on.
--
-- 1. private.booking_addresses: one row per booking (street, number, complement, reference, optional point).
--    Nobody reads the table directly; two functions decide who sees what.
-- 2. set_booking_address(...): only the client of a platform booking writes it, and only before the job
--    starts (requested, accepted or paid). Once in progress, finished or canceled it no longer changes.
-- 3. booking_address(booking): the client of the booking always reads it; the provider reads it only while
--    the booking is accepted, paid or in progress (never while it is only requested, never after it is
--    canceled or finished). Anyone else gets nothing, the same answer as "no address yet".
-- 4. A deleted client account leaves no address behind (profiles are soft-deleted, so a trigger does it).

-- 1 ---------------------------------------------------------------------------
create table private.booking_addresses (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  street text not null check (length(street) between 3 and 160),
  number text not null check (length(number) between 1 and 12),
  complement text check (complement is null or length(complement) between 1 and 80),
  reference text check (reference is null or length(reference) between 1 and 160),
  lat double precision check (lat is null or lat between -90 and 90),
  lng double precision check (lng is null or lng between -180 and 180),
  check ((lat is null) = (lng is null)),
  updated_at timestamptz not null default now()
);
alter table private.booking_addresses enable row level security;
revoke all on private.booking_addresses from public, anon, authenticated, service_role;

-- 2 ---------------------------------------------------------------------------
create function public.set_booking_address(p_booking uuid, p_street text, p_number text, p_complement text default null,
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

-- 3 ---------------------------------------------------------------------------
create function public.booking_address(p_booking uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('street', a.street, 'number', a.number, 'complement', a.complement,
                            'reference', a.reference, 'updated_at', a.updated_at,
                            'editable', b.status in ('requested', 'accepted', 'paid')
                                        and b.client_id = (select auth.uid()))
    from private.booking_addresses a
    join public.bookings b on b.id = a.booking_id
   where a.booking_id = p_booking
     and b.origin = 'platform'
     and (b.client_id = (select auth.uid())
          or (b.provider_id = (select auth.uid()) and b.status in ('accepted', 'paid', 'in_progress')));
$$;

revoke all on function public.set_booking_address(uuid, text, text, text, text) from public, anon;
revoke all on function public.booking_address(uuid) from public, anon;
grant execute on function public.set_booking_address(uuid, text, text, text, text) to authenticated;
grant execute on function public.booking_address(uuid) to authenticated;

-- 4 ---------------------------------------------------------------------------
create function private.booking_addresses_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.booking_addresses a
   using public.bookings b
   where b.id = a.booking_id and b.client_id = new.id;
  return new;
end $$;
create trigger booking_addresses_forget after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.booking_addresses_forget();
revoke all on function private.booking_addresses_forget() from public, anon, authenticated, service_role;
