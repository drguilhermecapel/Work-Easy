begin;
select plan(12);
-- Plan SC-13 (DD228): the assistant of the request open to every signed-in account, under the daily ceiling.
select has_function('tests', 'setup_fixture', 'helpers are loaded');
select tests.setup_fixture();
select is((select value from public.platform_settings where key = 'request_assist_open'), 'false'::jsonb, 'starts off');
update public.platform_settings set value = 'true' where key in ('request_assist_enabled', 'quote_assist_enabled');
update public.platform_settings set value = '22000' where key = 'ai_pilot_daily_usd_micros';
insert into private.ai_pilot_accounts values (tests.uid('client_a'), 'request_assist', now() + interval '1 day');

select ok(private.ai_pilot_enabled(tests.uid('client_a'), 'request_assist'), 'while off, the test group passes');
select ok(not private.ai_pilot_enabled(tests.uid('client_b'), 'request_assist'), 'and nobody else');
update public.platform_settings set value = 'true' where key = 'request_assist_open';
select ok(private.ai_pilot_enabled(tests.uid('client_b'), 'request_assist'), 'while on, every account passes');
select ok(not private.ai_pilot_enabled(tests.uid('client_b'), 'quote_assist'), 'only for the request');
select ok(not private.ai_pilot_enabled(null, 'request_assist'), 'never a visitor');
select ok(public.begin_ai_pilot_call(tests.uid('client_b'), 'request_assist', gen_random_uuid(), 10, 't', 't') is not null
  and public.begin_ai_pilot_call(tests.uid('client_a'), 'request_assist', gen_random_uuid(), 10, 't', 't') is not null, 'calls fit under the ceiling');
select is(public.begin_ai_pilot_call(tests.uid('client_b'), 'request_assist', gen_random_uuid(), 10, 't', 't'), null::uuid, 'and stop at it');
update public.platform_settings set value = 'false' where key = 'request_assist_enabled';
select ok(not private.ai_pilot_enabled(tests.uid('client_b'), 'request_assist'), 'the main switch closes it for everyone');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_set_setting('request_assist_open', '1')$$, '23514', 'invalid_setting', 'it is true or false');
select lives_ok($$select public.admin_set_setting('request_assist_open', 'true')$$, 'and changes on the screen');
select tests.clear_authentication();
select * from finish();
rollback;
