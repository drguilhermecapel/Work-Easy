-- Manual route review and shift commands identify the participant from the session.
-- Automatic route measurement uses ride_measure_input and ride_measure_commit instead.
revoke execute on function
  public.ride_prepare_route(uuid,uuid,text,text,jsonb,jsonb,text),
  public.ride_complete_route(uuid,jsonb,jsonb),
  public.ride_claim_route(uuid),
  public.ride_verify_route(uuid,integer,integer,text),
  public.ride_route_cases(),
  public.ride_configure_shift(text,timestamptz,timestamptz),
  public.ride_remove_shift(uuid)
from service_role;
