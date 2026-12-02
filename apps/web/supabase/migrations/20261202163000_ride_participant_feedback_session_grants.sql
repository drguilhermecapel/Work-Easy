-- The caller's session identifies the party reporting an ETA, rating a ride or seeking help.
revoke execute on function
  public.ride_report_eta(uuid,integer),
  public.ride_rate(uuid,integer),
  public.ride_open_help(uuid,text)
from service_role;
