-- GUI-118: error reports from the app and the site check run from Supabase.
begin;
select plan(14);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();

-- Error reports ---------------------------------------------------------------
set local role anon;
select lives_ok($$select public.report_client_error('2026.12.13-abc', '/conta?token=segredo#x', 'TypeError',
  'falhou para maria@exemplo.com com CPF 123.456.789-09', 'at f (app.js:1:2)')$$,
  'a visitor can report an error');
reset role;

select results_eq(
  $$select release, path, name, message from private.client_errors order by id desc limit 1$$,
  $$values ('2026.12.13-abc'::text, '/conta'::text, 'TypeError'::text, 'falhou para [email] com CPF [número]'::text)$$,
  'the report keeps only the path and masks e-mail addresses and long numbers');

select ok(not exists (
  select 1 from unnest(array['anon', 'authenticated', 'service_role']) as api(role_name)
   where has_table_privilege(role_name, 'private.client_errors', 'select')
      or has_table_privilege(role_name, 'private.site_probes', 'select')
      or has_table_privilege(role_name, 'private.ops_alerts', 'select')
      or has_function_privilege(role_name, 'private.ops_watch(text)', 'execute')
      or has_function_privilege(role_name, 'private.alert_admins(text, text)', 'execute')
), 'the API roles cannot read the reports, the checks or the alerts, nor run the watch');

insert into private.client_errors (message) select 'carga' from generate_series(1, 300);
select public.report_client_error('r', '/', 'Error', 'acima do teto', '');
select is((select count(*)::int from private.client_errors where message = 'acima do teto'), 0,
          'past 300 reports in an hour the rest are dropped');
delete from private.client_errors;

-- Site checks ----------------------------------------------------------------
insert into private.site_probes (requested_at, request_id, ok, checked_at)
values (now() - interval '10 minutes', null, false, now() - interval '5 minutes'),
       (now() - interval '5 minutes', null, false, now());
select private.ops_watch(null);
select ok(exists (select from private.ops_alerts where kind = 'site_down' and closed_at is null),
          'two failed checks in a row open the site alert');
select is((select count(*)::int from public.notifications
            where template = 'alerta_operacional' and channel = 'email'
              and user_id = tests.uid('admin') and params->>'assunto' = 'Site do WorkEasy fora do ar'), 1,
          'the administrator is e-mailed');
select is((select count(*)::int from public.notifications
            where template = 'alerta_operacional' and user_id <> tests.uid('admin')), 0,
          'nobody else is e-mailed');

select private.ops_watch(null);
select is((select count(*)::int from public.notifications
            where template = 'alerta_operacional' and params->>'assunto' = 'Site do WorkEasy fora do ar'), 1,
          'an alert already open is not sent again');

-- The answer to a pending check comes from pg_net; an older answer with the same id does not count.
insert into private.site_probes (requested_at, request_id) values (now() - interval '1 minute', -22201);
insert into net._http_response (id, status_code, timed_out, error_msg, created)
values (-22201, 200, false, null, now() - interval '2 minutes');
select private.ops_watch(null);
select is((select checked_at from private.site_probes where request_id = -22201), null,
          'a stale pg_net answer with a reused id is ignored');
update net._http_response set created = now() where id = -22201;
select private.ops_watch(null);
select is((select ok from private.site_probes where request_id = -22201), true,
          'a 200 answer counts as a good check');
select ok(exists (select from private.ops_alerts where kind = 'site_down' and closed_at is not null)
          and exists (select from public.notifications
                       where template = 'alerta_operacional' and params->>'assunto' = 'Site do WorkEasy voltou a responder'),
          'a good check closes the alert and tells the administrator');

-- Error spike ----------------------------------------------------------------
insert into private.client_errors (message) select 'erro' from generate_series(1, 20);
select private.ops_watch(null);
select private.ops_watch(null);
select is((select count(*)::int from public.notifications
            where template = 'alerta_operacional' and params->>'assunto' = 'Muitos erros no app WorkEasy'), 1,
          '20 errors in an hour send one alert, and not again within 6 hours');

select ok(exists (select from cron.job where jobname = 'workeasy-ops-watch' and schedule = '*/5 * * * *'),
          'the watch runs every 5 minutes');

select * from finish();
rollback;
