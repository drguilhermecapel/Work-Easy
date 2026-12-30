-- Whether the waiting list of who wants to drive takes names (O35), so that the screen can tell a visitor before asking
-- for an account. Only yes or no: who waits stays private, and joining still needs an account.
create function public.driver_waitlist_open() returns boolean language sql stable security definer set search_path = '' as $$
  select private.setting_bool('driver_waitlist_enabled', false)
$$;
revoke all on function public.driver_waitlist_open() from public, anon, authenticated, service_role;
grant execute on function public.driver_waitlist_open() to anon, authenticated;
