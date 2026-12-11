-- The rest of the GUI-114 catalog read of 11/12/2026: routines that read the person from the session
-- (auth.uid(), directly or through private.require_ride_feature) and that only the app calls, with the
-- user's session (services/driverJourney.ts, requests.ts, discovery.ts, proAgenda.ts, quotes.ts,
-- proMarketplace.ts, providers.ts, account.ts and serviceCommission.ts). No Edge Function calls them,
-- so the service role does not need to execute them.
--
-- Kept for the service role on purpose: service_commission_options and service_pro_sales_allowed
-- (charges-create, subscriptions-manage), transition_booking (asaas-webhook) and compute_platform_fee,
-- whose body has a service-role branch.
revoke execute on function
  -- Driver journey
  public.driver_save_preferences(text, timestamptz, integer),
  public.driver_airport_queue(uuid, boolean, double precision, double precision, double precision),
  public.driver_preferences(),
  public.driver_release_reservation(uuid, uuid, boolean),
  -- Requests, proposals and bookings
  public.accept_proposal(uuid, tstzrange),
  public.book_direct(uuid, uuid, tstzrange, text),
  public.create_own_booking(uuid, text, tstzrange, integer, text),
  public.mark_quote_completed(uuid, boolean),
  public.open_requests_for_me(),
  -- Provider sign-up and account
  public.become_provider(text, text, text, text, text),
  public.submit_provider_for_review(),
  public.withdraw_background_check(text),
  public.accept_service_commission(text, text),
  public.care_access()
from service_role;
