-- Blocks and reports are always made by a signed-in person: every one of these routines reads
-- auth.uid(), directly or through private.add_block and public.report_content, and the app calls
-- them only with the user's session (services/safety.ts). No Edge Function calls them, so the
-- service role does not need to execute them (GUI-114 audit, catalog read of 11/12/2026).
revoke execute on function
  public.block_provider(uuid),
  public.block_request_author(uuid),
  public.unblock_user(uuid),
  public.my_blocks(),
  public.report_content(text, uuid, text, text),
  public.report_review(uuid, timestamptz, text, text)
from service_role;
