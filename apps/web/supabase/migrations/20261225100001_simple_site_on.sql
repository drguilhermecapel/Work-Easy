-- Owner's decision of 25/12/2026 (DD237): the simple screens are the site, for everybody.
--
-- Until now the four journeys of ui_journeys were off, so even a device with the test link (?ui=nova) drew the old
-- screens. This turns the four on and takes out of the menu the parts that are not for who arrives to ask for a service or
-- to work (surface_*). Nothing is deleted: every address keeps working by its link, and the administrator can go back in
-- /admin/ligado, journey by journey.
--
-- Each row that really changes is written to the audit log with the same action as the administrator's own screen, so
-- "O que está ligado" shows when it changed.

with wanted (key, value) as (
  values ('ui_journeys', '{"cliente":"on","trabalho":"on","corrida":"on","motorista":"on"}'::jsonb),
         ('surface_staffing', 'false'::jsonb),
         ('surface_ride_extras', 'false'::jsonb),
         ('surface_ensaio', 'false'::jsonb),
         ('surface_prototypes', 'false'::jsonb)
), before as (
  select w.key, w.value as wanted, s.value as had
    from wanted w left join public.platform_settings s on s.key = w.key
   where s.value is distinct from w.value
), saved as (
  insert into public.platform_settings (key, value)
  select key, wanted from before
  on conflict (key) do update set value = excluded.value
  returning key
)
select private.audit('setting.changed', 'platform_setting', b.key,
                     jsonb_build_object('from', b.had, 'to', b.wanted, 'decision', 'DD237'))
  from before b join saved using (key);
