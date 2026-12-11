-- The care line routines are used by a signed-in family or caregiver: each one checks the person
-- through auth.uid() or the session helpers (public.is_admin, private.owns_household), and the app
-- calls them only with the user's session (services/care.ts). No Edge Function calls them (account
-- deletion uses cancel_shifts_for_user_deletion, which keeps its service grant), so the service role
-- does not need to execute them (GUI-114 audit, catalog read of 11/12/2026).
revoke execute on function
  public.offer_shift(uuid, uuid[]),
  public.accept_shift_offer(uuid),
  public.cancel_shift(uuid, text),
  public.caregiver_shifts(),
  public.check_in(uuid, text, numeric, numeric),
  public.submit_daily_report(uuid, text, text, text, text)
from service_role;
