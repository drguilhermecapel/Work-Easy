-- These endpoints derive the rider, driver or operator from the authenticated session.
-- The navigation Edge Function forwards that session to driver_navigation.
revoke execute on function
  public.ride_apply_driver(text),
  public.ride_review_driver(uuid,boolean,date),
  public.ride_set_online(boolean),
  public.ride_quote(uuid,uuid,timestamptz,jsonb),
  public.ride_consent(uuid,boolean),
  public.ride_accept_offer(uuid,uuid),
  public.ride_decline_offer(uuid,uuid),
  public.ride_transition(uuid,text,uuid),
  public.ride_resolve(uuid,text,uuid),
  public.ride_register_interest(uuid),
  public.driver_opportunities(),
  public.driver_decide_offer(uuid,uuid,timestamptz,boolean),
  public.ride_leg_points(uuid),
  public.ride_navigation_data(uuid),
  public.driver_navigation(uuid),
  public.driver_reach_waypoint(uuid,integer)
from service_role;
