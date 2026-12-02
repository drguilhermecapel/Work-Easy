-- The app reads, proposes and decides amendments as the signed-in participant.
revoke execute on function
  public.ride_amendment_state(uuid),
  public.ride_propose_amendment(uuid,uuid,uuid,timestamptz),
  public.ride_decide_amendment(uuid,boolean)
from service_role;
