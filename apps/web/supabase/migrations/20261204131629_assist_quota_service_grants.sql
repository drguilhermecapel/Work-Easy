-- The Edge Functions call the quota RPCs. The SECURITY DEFINER routines
-- perform quota accounting and retention without direct access for the API role.
revoke all on table public.assist_usage, public.assist_usage_events from service_role;
revoke all on sequence public.assist_usage_events_id_seq from service_role;
