-- These operations require an active administrator identified by auth.uid().
revoke execute on function
  public.admin_close_service_commission(text, text, timestamptz),
  public.admin_funnel_daily(date, date),
  public.admin_get_payment_raw(uuid),
  public.admin_list_reports(text, integer, integer),
  public.admin_log_document_view(text),
  public.admin_publish_service_commission(text, text, text, timestamptz),
  public.admin_resolve_report(uuid, text, text),
  public.admin_review_payment(uuid, text),
  public.admin_waitlist_summary()
from service_role;
