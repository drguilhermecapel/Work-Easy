-- DD259: the daily removal of withdrawn background checks is scheduled by the migration.
begin;
select plan(9);
select tests.setup_fixture();
create function pg_temp.sent(p_host text) returns bigint language sql as $$
  select count(*) from net.http_request_queue where url = 'https://' || p_host || '.invalid/functions/v1/background-check-purge' $$;

select results_eq($$select schedule::text, command::text from cron.job where jobname = 'workeasy-background-check-purge'$$,
  $$values ('20 3 * * *', 'select private.dispatch_background_check_purge()')$$, 'one job, once a day, at the hour the document says');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r
           where has_function_privilege(r, 'private.dispatch_background_check_purge()', 'execute')), 'no API role calls it');

delete from vault.secrets where name in ('notify_dispatch_url', 'background_check_purge_url', 'cron_secret');
create temp table before as select count(*) as n from net.http_request_queue;
select lives_ok($$select private.dispatch_background_check_purge()$$, 'without the address nothing breaks');
select vault.create_secret('https://purge.invalid/functions/v1/notify-dispatch', 'notify_dispatch_url');
select lives_ok($$select private.dispatch_background_check_purge()$$, 'nor without the credential');
select is((select count(*) from net.http_request_queue), (select n from before), 'and nothing is sent');

select vault.create_secret('local-purge-fixture', 'cron_secret');
select private.dispatch_background_check_purge();
select is(pg_temp.sent('purge'), 1::bigint, 'the address comes from the one of the notices');
select is((select headers ->> 'x-cron-secret' from net.http_request_queue where url like 'https://purge.invalid/%'), 'local-purge-fixture', 'with the credential the function reads');

select vault.create_secret('https://por-escrito.invalid/functions/v1/background-check-purge', 'background_check_purge_url');
select private.dispatch_background_check_purge();
select is(pg_temp.sent('por-escrito'), 1::bigint, 'an address stored by hand wins');
select is(pg_temp.sent('purge'), 1::bigint, 'and there is no second call to the other');

select * from finish();
rollback;
