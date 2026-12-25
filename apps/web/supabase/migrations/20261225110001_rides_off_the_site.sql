-- Owner's decision of 25/12/2026 (DD238): the rides leave the site while the service has no authorization and no drivers.
--
-- surface_rides says whether the site mentions rides at all. Off: no menu item, no "Dirigir", no answer of the search, and
-- the addresses of the rides open the Home. Nothing is deleted, and the administrator brings them back in /admin/ligado.
-- Taking rides is still another matter: it needs the release of the network, whatever this switch says.

with saved as (
  insert into public.platform_settings (key, value)
  values ('surface_rides', 'false'::jsonb)
  on conflict (key) do nothing
  returning key, value
)
select private.audit('setting.changed', 'platform_setting', key,
                     jsonb_build_object('from', null, 'to', value, 'decision', 'DD238'))
  from saved;
