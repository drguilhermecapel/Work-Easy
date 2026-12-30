-- Owner's word of 30/12/2026 (DD250): the screens from before DD237 leave the code, and with them the switch that chose
-- between the two.
--
-- ui_journeys no longer has a reader. An app still open with the version from before finds no row and draws the simple
-- screens, its default. The change goes to the audit log like the others of the administrator's own screen.
with gone as (
  delete from public.platform_settings where key = 'ui_journeys' returning key, value
)
select private.audit('setting.changed', 'platform_setting', key,
                     jsonb_build_object('from', value, 'to', null, 'decision', 'DD250'))
  from gone;

alter table public.platform_settings drop constraint if exists ui_journeys_modes;
