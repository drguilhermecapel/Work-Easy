begin;
select plan(18);
select tests.setup_fixture();

insert into private.ai_pilot_accounts(account_id, feature, expires_at)
values (tests.uid('client_a'), 'request_assist', now() + interval '1 day'),
       (tests.uid('client_b'), 'quote_assist', now() + interval '1 day');

select tests.authenticate_as('client_a');
select is(public.request_media_study(), '{"available":false,"choice":null}'::jsonb, 'the study starts closed');
select is(public.request_media_study('audio'), '{"available":false,"choice":null}'::jsonb, 'a closed study records nothing');
reset role;
update public.platform_settings set value = 'true' where key = 'request_media_study_enabled';

select tests.authenticate_as('client_a');
select is(public.request_media_study(), '{"available":true,"choice":null}'::jsonb, 'a cohort member can see the prompt');
select is((select count(*) from public.request_media_preferences), 0::bigint, 'opening the prompt records no response');
select is(public.request_media_study('audio'), '{"available":true,"choice":"audio"}'::jsonb, 'the account may record a preference');
select is(public.request_media_study('audio'), '{"available":true,"choice":"audio"}'::jsonb, 'retry keeps the existing preference');
select is(public.request_media_study('both'), '{"available":true,"choice":"both"}'::jsonb, 'a different answer replaces the response');
select is((select count(*) from public.request_media_preferences), 1::bigint, 'a participant contributes one response');
select throws_ok($$select public.request_media_study('texto livre')$$, 'P0001', 'invalid_input', 'the questionnaire stores no free text');
select throws_ok($$update public.request_media_preferences set choice='photo'$$, '42501',
  'permission denied for table request_media_preferences', 'direct updates cannot bypass the study');
select ok(not has_function_privilege('anon','public.request_media_study(text)','execute'), 'anonymous users have no RPC grant');

select tests.authenticate_as('client_b');
select is(public.request_media_study('photo'), '{"available":false,"choice":null}'::jsonb, 'a quote-only cohort member is ineligible');
select is((select count(*) from public.request_media_preferences), 0::bigint, 'another account cannot read the answer');

reset role;
update public.platform_settings set value = 'false' where key = 'request_media_study_enabled';
select tests.authenticate_as('client_a');
select is(public.request_media_study('text'), '{"available":false,"choice":"both"}'::jsonb, 'closing the study prevents edits');
select is(public.request_media_study('clear'), '{"available":false,"choice":null}'::jsonb, 'the member can withdraw after closure');

reset role;
insert into public.request_media_preferences(account_id, choice, recorded_at)
values (tests.uid('client_a'), 'audio', now() - interval '31 days');
select tests.authenticate_as('client_a');
select is((select count(*) from public.request_media_preferences), 0::bigint, 'an expired answer is no longer readable');

reset role;
select public.run_retention_purge();
select is((select count(*) from public.request_media_preferences), 0::bigint, 'the daily purge removes the expired answer');
insert into public.request_media_preferences(account_id, choice) values (tests.uid('client_a'), 'audio');
update public.profiles set deleted_at=now() where id=tests.uid('client_a');
select is((select count(*) from public.request_media_preferences), 0::bigint, 'account erasure removes the response');

select * from finish();
rollback;
