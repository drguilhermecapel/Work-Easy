-- The app and ride-driver-file use the caller's authenticated session for these RPCs.
-- Trusted workers keep their separate functions for push delivery, storage and retention.
revoke execute on function
  public.ride_can_transmit(uuid),
  public.ride_send_position(uuid,timestamptz,double precision,double precision,double precision),
  public.ride_progress(uuid),
  public.ride_push_ready(),
  public.ride_device(text,text,boolean),
  public.ride_dossier(uuid),
  public.ride_begin_dossier(text,text,text,text,text),
  public.ride_dossier_upload_target(),
  public.ride_submit_dossier(uuid),
  public.ride_decide_dossier(uuid,boolean,date,date,date,text),
  public.ride_trip_driver_identity(uuid),
  public.ride_dossier_file_path(uuid,uuid)
from service_role;
