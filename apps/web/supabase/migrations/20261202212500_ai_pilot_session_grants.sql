-- The browser reads its own admission and records events for its own attempts.
-- Keep privileged service execution on the separate reservation and completion RPCs.
revoke execute on function public.ai_pilot_available(text),
  public.record_ai_pilot_event(uuid, text)
from service_role;
