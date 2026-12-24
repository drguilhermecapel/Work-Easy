begin;
select plan(21);
-- Plan SC-14 (DD229): words of searches with no result, without who searched; new steps of the client's journeys.
select has_function('tests', 'setup_fixture', 'helpers are loaded');
select tests.setup_fixture();
select is((select value from public.platform_settings where key = 'search_miss_log_enabled'), 'false'::jsonb, 'starts off');
select tests.authenticate_anon();
select lives_ok($$select public.log_search_miss('domador de unicórnio')$$, 'a call while off is accepted');
select tests.clear_authentication();
select is((select count(*)::int from private.search_misses), 0, 'and stores nothing');
select throws_ok($$update public.platform_settings set value = '1' where key = 'search_miss_log_enabled'$$, '23514', null, 'the switch is true or false');
update public.platform_settings set value = 'true' where key = 'search_miss_log_enabled';

select tests.authenticate_anon();
select public.log_search_miss('  Domador   de UNICÓRNIO 11987654321 ');
select public.log_search_miss('domador de unicórnio');
select public.log_search_miss('domador de unicórnio');
select public.log_search_miss('pessoa@example.com');
select public.log_search_miss('12345');
select public.log_search_miss(repeat('x', 501));
select public.log_search_miss(null);
select throws_ok($$select * from private.search_misses$$, '42501', null, 'nobody reads the table');
select throws_ok($$select public.admin_search_misses(current_date - 1, current_date + 1)$$, '42501', null, 'nor the reading of the administration');
select tests.clear_authentication();
select is((select array_agg(term) from private.search_misses), array['domador de unicórnio'], 'same words, one line: no digits, e-mail or pasted text');
select is((select total from private.search_misses), 3, 'counted');
select is((select string_agg(attname, ',' order by attnum) from pg_attribute
  where attrelid = 'private.search_misses'::regclass and attnum > 0 and not attisdropped), 'day,term,total', 'there is no place for who searched');
select tests.authenticate_as('client_a');
select public.log_search_miss('ab' || repeat(' palavra', 20));
select throws_ok($$select public.admin_search_misses(current_date - 1, current_date + 1)$$, 'P0001', null, 'an account that is not of the administration cannot read');
select tests.clear_authentication();
select is((select max(length(term)) from private.search_misses) <= 60, true, 'cut at 60 characters');

select tests.authenticate_as('admin');
select is(public.admin_search_misses(current_date - 1, current_date + 1),
  '{"terms": [{"term": "domador de unicórnio", "total": 3}], "rare": 1}'::jsonb, 'a rare term is counted, not shown');
select throws_ok($$select public.admin_search_misses(current_date, current_date - 1)$$, '22023', 'invalid_input', 'the period is checked');
select lives_ok($$select public.admin_set_setting('search_miss_log_enabled', 'true')$$, 'the switch changes on the screen');
select tests.clear_authentication();

update private.search_misses set total = 5000 where term = 'domador de unicórnio';
select tests.authenticate_anon();
select public.log_search_miss('outra coisa');
select tests.clear_authentication();
select ok(not exists (select from private.search_misses where term = 'outra coisa'), 'the day has a ceiling');
insert into private.search_misses values (current_date - 100, 'antigo', 1);
select private.purge_search_misses();
select ok(not exists (select from private.search_misses where term = 'antigo'), 'older than 90 days is deleted');
select ok(exists (select from cron.job where jobname = 'search-misses-retention'), 'every day');

select ok(private.journey_step_allowed('pedido', 'quando') and private.journey_step_allowed('pedido', 'sem_resultado')
  and private.journey_step_allowed('contratar', 'pago') and private.journey_step_allowed('contratar', 'avaliado'), 'the new steps are allowed');
select ok(private.journey_step_allowed('corrida', 'motorista') and private.journey_step_allowed('resposta', 'pedido_visto'), 'and the ones before stay');
select ok(not private.journey_step_allowed('contratar', 'enviado'), 'a step belongs to its journey');
select * from finish();
rollback;
