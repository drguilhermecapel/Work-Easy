begin;
select no_plan();
select tests.setup_fixture();

select ok(not has_function_privilege('anon', 'public.ai_pilot_available(text)', 'execute'), 'anonymous cannot query the cohort');
select ok(not has_function_privilege('anon', 'public.record_ai_pilot_event(uuid,text)', 'execute'), 'anonymous cannot record pilot events');
select ok(not has_function_privilege('service_role', 'public.ai_pilot_available(text)', 'execute'), 'cohort visibility requires a user session');
select ok(not has_function_privilege('service_role', 'public.record_ai_pilot_event(uuid,text)', 'execute'), 'pilot events require a user session');
select ok(not has_function_privilege('authenticated', 'public.begin_ai_pilot_call(uuid,text,uuid,integer,text,text)', 'execute'), 'only server admits attempts');
select ok(not has_function_privilege('authenticated', 'public.finish_ai_pilot_call(uuid,text,integer,integer,integer,integer)', 'execute'), 'only server finalizes attempts');
select ok(not has_table_privilege('authenticated', 'private.ai_pilot_calls', 'select'), 'raw attempt records are not exposed');

insert into public.platform_settings(key,value) values
 ('request_assist_enabled','true'), ('quote_assist_enabled','true'), ('ai_pilot_daily_usd_micros','22000')
 on conflict (key) do update set value = excluded.value;
insert into private.ai_pilot_accounts values
 (tests.uid('client_a'),'request_assist',now()+interval '1 day'),
 (tests.uid('client_b'),'request_assist',now()-interval '1 day'),
 (tests.uid('client_b'),'quote_assist',now()+interval '1 day');

select tests.authenticate_as('client_a');
select ok(public.ai_pilot_available('request_assist'), 'the admitted account sees its own assistant');
select ok(not public.ai_pilot_available('quote_assist'), 'cohort is independent by feature');
select tests.clear_authentication();
select tests.authenticate_as('client_b');
select ok(not public.ai_pilot_available('request_assist'), 'expired cohort entry is denied');
select tests.clear_authentication();

create temp table pilot_ids as
select public.begin_ai_pilot_call(tests.uid('client_a'),'request_assist',gen_random_uuid(),10,'test','test') as first;
select ok(first is not null, 'first attempt reserves budget') from pilot_ids;
select is(public.begin_ai_pilot_call(tests.uid('client_a'),'request_assist',gen_random_uuid(),1,'test','test'), null::uuid, 'account limit is applied');
select ok(public.begin_ai_pilot_call(tests.uid('client_b'),'quote_assist',gen_random_uuid(),10,'test','test') is not null, 'second feature shares the daily budget');
select is(public.begin_ai_pilot_call(tests.uid('client_a'),'request_assist',gen_random_uuid(),10,'test','test'), null::uuid, 'budget blocks the next attempt');

select public.finish_ai_pilot_call(first,'ok',48,10,10,6) from pilot_ids;
select set_config('test.pilot_call',(select first::text from pilot_ids),true);
select tests.authenticate_as('client_b');
select public.record_ai_pilot_event(current_setting('test.pilot_call')::uuid,'edited');
select tests.clear_authentication();
select ok(not edited, 'another account cannot record an edit') from private.ai_pilot_calls where id=(select first from pilot_ids);
select tests.authenticate_as('client_a');
select public.record_ai_pilot_event(current_setting('test.pilot_call')::uuid,'edited');
select public.record_ai_pilot_event(current_setting('test.pilot_call')::uuid,'shown');
select tests.clear_authentication();
select ok(shown and applied and edited and not rejected, 'same-account edits are idempotent') from private.ai_pilot_calls where id=(select first from pilot_ids);

update public.platform_settings set value='false' where key='request_assist_enabled';
select tests.authenticate_as('client_a');
select ok(not public.ai_pilot_available('request_assist'), 'server switch closes the feature');
select tests.clear_authentication();
update private.ai_pilot_calls set started_at=now()-interval '2 days' where id=(select first from pilot_ids);
select public.run_retention_purge();
select ok(not exists(select 1 from private.ai_pilot_calls where id=(select first from pilot_ids)), 'daily retention removes old metadata');

select * from finish();
rollback;
