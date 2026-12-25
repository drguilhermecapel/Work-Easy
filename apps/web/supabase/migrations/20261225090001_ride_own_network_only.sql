-- Owner's decision of 24/12/2026 (DD235): the only ride service here is the WorkEasy network.
--
-- 1. The list of other ride apps goes off in both environments: the module switch and each app. The switch for
--    visitors leaves the settings (absent, it reads as off). The site no longer has a screen that shows the list or that turns it on. The tables and functions
--    of 20261212090000 stay, off, because the choices already recorded keep their 30-day removal, their place in
--    the copy of the person's data and their audit trail.
-- 2. ride_network_open(): whether the WorkEasy network takes ride requests now. Anybody may ask, so that the ride
--    screen says at once that there are no drivers yet, before a visitor fills in an address for nothing.

update private.ride_external_apps set enabled = false, updated_at = now() where enabled;
update private.ride_network set external_apps_enabled = false where external_apps_enabled;
delete from public.platform_settings where key = 'ride_guest_external_enabled';
select private.audit('ride.external_apps_retired', 'ride_network', private.ride_env(), jsonb_build_object('decision', 'DD235'));

create function public.ride_network_open() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_quote_open()
$$;
revoke all on function public.ride_network_open() from public, anon, authenticated, service_role;
grant execute on function public.ride_network_open() to anon, authenticated;
