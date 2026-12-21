-- Plan LO-04: daily check by e-mail, at most once a day, and the Monday summary even on a clean day.
begin;
select plan(11);
select tests.setup_fixture();

-- The dispatcher keys exist, so a clean database has no occurrence at all (S21 counts missing keys)
select vault.create_secret('https://example.test/notify', 'notify_dispatch_url')
 where not exists (select 1 from vault.secrets where name = 'notify_dispatch_url');
select vault.create_secret('segredo-de-teste', 'cron_secret')
 where not exists (select 1 from vault.secrets where name = 'cron_secret');

select ok(not exists (
  select 1 from unnest(array['anon', 'authenticated', 'service_role']) as api(role_name)
   where has_function_privilege(role_name, 'private.ops_daily_counts(timestamptz)', 'execute')
      or has_function_privilege(role_name, 'private.ops_daily_digest(timestamptz)', 'execute')
), 'the API roles cannot read the counts nor send the digest');

-- 2030-01-08 is a Tuesday, 2030-01-07 a Monday (São Paulo dates)
select is((select sum(occurrences)::int from private.ops_daily_counts('2030-01-08 13:00+00')), 0,
          'the fixture is a clean day');
select is(private.ops_daily_digest('2030-01-08 13:00+00'), 0, 'a clean Tuesday sends nothing');
select is((select count(*)::int from public.notifications where template = 'alerta_operacional'), 0,
          'and queues no e-mail');

select is(private.ops_daily_digest('2030-01-07 13:00+00'), 1, 'a clean Monday sends the weekly summary to the admin');
select ok((select params->>'detalhe' from public.notifications
            where template = 'alerta_operacional' and params->>'assunto' = 'Resumo semanal do WorkEasy')
          ~ 'Pontos de atenção hoje: nenhum', 'the summary says there is nothing to look at');

-- A professional whose expected answer date has passed (the insert writes it, QT-05)
select tests.create_user('fila_l01');
insert into public.providers (id, display_name, slug, status, base_neighborhood_id, created_at)
values (tests.uid('fila_l01'), 'Pessoa Na Fila', 't-fila-l01', 'pending_review', tests.neighborhood('t-bairro-1'),
        '2030-01-06 08:00+00');
select is((select occurrences::int from private.ops_daily_counts('2030-01-08 13:00+00') where id = 'L01'), 1,
          'the queue signal counts the profile');
select is(private.ops_daily_digest('2030-01-08 13:00+00'), 1, 'a day with an occurrence e-mails the admin');
select ok((select params->>'detalhe' from public.notifications
            where template = 'alerta_operacional' and params->>'assunto' ~ 'pontos de atenção' order by id desc limit 1)
          ~ 'L01 Cadastro com a previsão de resposta vencida: 1'
          and (select params::text from public.notifications where params->>'assunto' ~ 'pontos de atenção' order by id desc limit 1)
          !~ 'Pessoa Na Fila',
          'the e-mail has the count and no name');
select is(private.ops_daily_digest('2030-01-08 21:00+00'), 0, 'at most one daily e-mail per day');

select ok(exists (select from cron.job where jobname = 'workeasy-ops-daily' and schedule = '17 10 * * *'),
          'the digest runs every day at 07:17 in São Paulo');

select * from finish();
rollback;
