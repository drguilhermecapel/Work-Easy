-- The direct checkout issues only Pix. Require the same corridor-specific
-- release as payment orders before offering or sending a new charge.
-- Reconciliation of existing charges does not depend on an active release.
create or replace function private.ride_live_psp_permitted(l public.ride_legs) returns boolean
language sql stable security definer set search_path='' as $$
 select private.ride_env()='live' and l.environment='live' and l.status='completed'
   and private.ride_active_user(l.payer_id) and private.ride_active_user(l.driver_id)
   and private.ride_method(l,'pix') is not null
   and exists(select from private.ride_live_receiving_binding(l))
$$;
