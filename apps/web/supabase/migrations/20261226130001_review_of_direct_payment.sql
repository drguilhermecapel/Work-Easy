-- DD245 (26/12/2026): a service paid straight to the professional can be reviewed. The client pays her directly (DD244),
-- so there is no payment in the app to prove the job; the proof is the client's own "Sim, foi feito" on the booking.
--
-- What opens the review, besides the payment in the app of before:
--   * the booking is 'released' and the client of the booking is who released it (booking_events, which no API role writes);
--   * no payment of the booking is held or was refunded: with money in the app, the rule of the app payment is the only one.
-- A booking closed by the administrator, or marked as done only by the professional, is still not reviewable without a payment.
-- Everything else stays: only the client, only origin platform, one per booking, published only where the occupation allows.

create or replace function private.check_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_ranking boolean;
begin
  select * into v_booking from public.bookings where id = new.booking_id;

  if tg_op = 'INSERT' then
    if not found
       or v_booking.client_id is null
       or v_booking.origin <> 'platform'
       or v_booking.client_id is not distinct from v_booking.provider_id
       -- with the insert policy (client_id = auth.uid()) only the booking's client passes
       or new.client_id is distinct from v_booking.client_id
       or v_booking.status not in ('completed', 'released')
       or not (
         exists (select 1 from public.payments p
                  where p.booking_id = v_booking.id and p.status in ('received', 'confirmed', 'released'))
         or (v_booking.status = 'released'
             and exists (select 1 from public.booking_events e
                          where e.booking_id = v_booking.id and e.to_status = 'released' and e.actor_id = v_booking.client_id)
             and not exists (select 1 from public.payments p
                              where p.booking_id = v_booking.id and p.status in ('held', 'refunded')))
       ) then
      raise exception 'review_not_allowed' using errcode = 'P0001';
    end if;
    new.provider_id := v_booking.provider_id;
  -- The parties never change; they only become null when an account is deleted.
  elsif new.booking_id is distinct from old.booking_id
        or (new.client_id is distinct from old.client_id and new.client_id is not null)
        or (new.provider_id is distinct from old.provider_id and new.provider_id is not null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  select op.rating_ranking into v_ranking
    from public.occupation_policies op where op.occupation_slug = v_booking.occupation_slug;
  if not coalesce(v_ranking, false) then
    new.published := false;
  end if;
  return new;
end;
$$;
