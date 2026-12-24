begin;
select plan(27);
-- Plan FD-14 (DD227): the AI assistants open by a percentage of the accounts, under the daily ceiling.
select has_function('tests', 'setup_fixture', 'helpers are loaded');
select tests.setup_fixture();

select is((select count(*)::int from public.platform_settings where internal and (key, value) in
  (('request_assist_enabled', 'false'::jsonb), ('quote_assist_enabled', 'false'), ('ai_pilot_daily_usd_micros', '0'), ('ai_pilot_percent', '0'))),
  4, 'everything starts closed');
select ok(not has_function_privilege('anon', 'public.admin_ai_usage()', 'execute'), 'visitors do not read the spending');

-- Admission
select is(private.ai_pilot_bucket(tests.uid('client_a')), private.ai_pilot_bucket(tests.uid('client_a')), 'an account always falls in the same place');
select ok((select min(private.ai_pilot_bucket(u)) >= 0 and max(private.ai_pilot_bucket(u)) <= 99
  from (select md5(g::text)::uuid as u from generate_series(1, 2000) g) s), 'the place goes from 0 to 99');
select ok((select count(*) filter (where private.ai_pilot_bucket(u) < 25) between 420 and 580
  from (select md5(g::text)::uuid as u from generate_series(1, 2000) g) s), '25% admits about a quarter');
update public.platform_settings set value = 'true' where key in ('request_assist_enabled', 'quote_assist_enabled');
update public.platform_settings set value = '1000000' where key = 'ai_pilot_daily_usd_micros';
select ok(not private.ai_pilot_enabled(tests.uid('client_a'), 'request_assist'), '0% admits nobody outside the test group');
insert into private.ai_pilot_accounts values (tests.uid('client_a'), 'request_assist', now() + interval '1 day');
select ok(private.ai_pilot_enabled(tests.uid('client_a'), 'request_assist'), 'the test group keeps its access at 0%');
delete from private.ai_pilot_accounts;
update public.platform_settings set value = to_jsonb(private.ai_pilot_bucket(tests.uid('client_a'))) where key = 'ai_pilot_percent';
select ok(not private.ai_pilot_enabled(tests.uid('client_a'), 'request_assist'), 'an account on the line stays out');
update public.platform_settings set value = to_jsonb(private.ai_pilot_bucket(tests.uid('client_a')) + 1) where key = 'ai_pilot_percent';
select ok(private.ai_pilot_enabled(tests.uid('client_a'), 'request_assist'), 'one point more lets it in');
update public.platform_settings set value = '100' where key = 'ai_pilot_percent';
select ok(private.ai_pilot_enabled(tests.uid('client_b'), 'quote_assist'), '100% admits every account');
select ok(not private.ai_pilot_enabled(null, 'request_assist'), 'a visitor is never admitted');
select ok(not private.ai_pilot_enabled(tests.uid('client_b'), 'other'), 'an unknown assistant is never open');
select tests.authenticate_as('client_b');
select ok(public.ai_pilot_available('request_assist'), 'the screen of an admitted account knows it');
select tests.clear_authentication();

-- Ceiling
update public.platform_settings set value = '22000' where key = 'ai_pilot_daily_usd_micros';
select ok(public.begin_ai_pilot_call(tests.uid('client_a'), 'request_assist', gen_random_uuid(), 10, 't', 't') is not null, 'the first call fits');
select ok(public.begin_ai_pilot_call(tests.uid('client_b'), 'request_assist', gen_random_uuid(), 10, 't', 't') is not null, 'and the second');
select is(public.begin_ai_pilot_call(tests.uid('provider_a'), 'quote_assist', gen_random_uuid(), 10, 't', 't'), null::uuid, 'the ceiling stops the third, of any account');
update public.platform_settings set value = '1000000' where key = 'ai_pilot_daily_usd_micros';
update public.platform_settings set value = 'false' where key = 'request_assist_enabled';
select is(public.begin_ai_pilot_call(tests.uid('client_b'), 'request_assist', gen_random_uuid(), 10, 't', 't'), null::uuid, 'turning it off stops the next call at once');

-- Administration
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ai_usage()$$, 'P0001', null, 'only administrators read the spending');
select tests.clear_authentication();
select tests.authenticate_as('admin');
select is(public.admin_ai_usage(), '{"calls": 2, "spent_usd_micros": 22000, "limit_usd_micros": 1000000}'::jsonb, 'the spending of 24 hours, as the ceiling counts it');
select lives_ok($$select public.admin_set_setting('ai_pilot_percent', '25')$$, 'the percentage changes on the screen');
select throws_ok($$select public.admin_set_setting('ai_pilot_percent', '101')$$, '23514', 'invalid_setting', 'up to 100');
select throws_ok($$select public.admin_set_setting('ai_pilot_daily_usd_micros', '2000001')$$, '23514', 'invalid_setting', 'the ceiling has a ceiling');
select throws_ok($$select public.admin_set_setting('request_assist_enabled', '"true"')$$, '23514', 'invalid_setting', 'a switch is true or false');
select lives_ok($$select public.admin_set_setting('request_assist_enabled', 'true')$$, 'and turns on here');
select tests.clear_authentication();
select is((select count(*)::int from public.audit_log where action = 'setting.changed' and entity_id in ('ai_pilot_percent', 'request_assist_enabled')), 2, 'each change is in the audit');
select is(private.ai_pilot_percent(), 25, 'and the new value is in force');
select * from finish();
rollback;
