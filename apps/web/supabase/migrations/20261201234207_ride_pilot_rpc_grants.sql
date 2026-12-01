-- These RPCs are used by the admin console with an authenticated session.
-- Jobs and Edge Functions do not call them. Keep the internal admin check
-- and remove the inherited migration default for the service role.
revoke execute on function
  public.ride_enroll(uuid, text, text),
  public.ride_close_observation(uuid, boolean, integer, integer),
  public.ride_pilot_report()
from service_role;
