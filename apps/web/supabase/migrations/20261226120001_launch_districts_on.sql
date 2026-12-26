-- Owner's request of 26/12/2026 (DD243): save the 3 districts of the launch, so that the site opens with the services of
-- the launch and shows the others as "em breve" (DD241). The same as "Marcar só a célula de lançamento" in the
-- administrator's screen, with the same record in the audit log.
--
-- Only while the list is empty and the 3 districts exist: a list the administrator saved stays as it is, and a database
-- without the catalog changes nothing. The administrator changes or empties the list in Configurações, without publishing.

with saved as (
  update public.platform_settings
     set value = '["vila-mariana", "saude", "moema"]'::jsonb
   where key = 'pilot_neighborhoods' and value = '[]'::jsonb
     and (select count(*) from public.neighborhoods where slug in ('vila-mariana', 'saude', 'moema')) = 3
  returning key, value
)
select private.audit('setting.changed', 'platform_setting', key,
                     jsonb_build_object('from', '[]'::jsonb, 'to', value, 'decision', 'DD243'))
  from saved;
