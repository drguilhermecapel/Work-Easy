-- These commands use the administrator's authenticated session in the app.
revoke execute on function
  public.admin_review_document(uuid, boolean, text),
  public.admin_set_registry_status(uuid, text, public.registry_status, text),
  public.admin_set_provider_status(uuid, public.provider_status, text),
  public.admin_set_occupation_approval(uuid, text, boolean, text),
  public.admin_set_setting(text, jsonb),
  public.admin_resolve_dispute(uuid, public.booking_status, text)
from service_role;
