-- Blocking, listing, unblocking and account cleanup use SECURITY DEFINER routines.
revoke all on table public.user_blocks from service_role;
