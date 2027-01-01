-- DD257 and DD258: the held payment stays off, and receiving accounts open only when the owner says so.
begin;
select plan(15);
select tests.setup_fixture();
create function pg_temp.stored(p text) returns jsonb language sql stable as $$ select value from public.platform_settings where key = p $$;

select is(pg_temp.stored('receiving_accounts_enabled'), 'false'::jsonb, 'nobody opens a receiving account until the owner turns it on');
select is(pg_temp.stored('escrow_enabled'), 'false'::jsonb, 'the held payment is off');
select ok(not exists (select from unnest(array['anon', 'authenticated', 'service_role']) r
           where has_function_privilege(r, 'private.settings_not_authorized()', 'execute')), 'the list is closed to the API roles');

select tests.authenticate_anon();
select is((select value from public.platform_settings where key = 'receiving_accounts_enabled'), 'false'::jsonb, 'the app reads the switch');

select tests.authenticate_as('provider_a');
select throws_ok($$select public.admin_set_setting('receiving_accounts_enabled', 'true')$$, 'P0001', 'not_allowed', 'who works does not turn it on');
select throws_ok($$update public.platform_settings set value = 'true' where key = 'receiving_accounts_enabled'$$, '42501', null, 'nor writes it directly');

select tests.authenticate_as('admin');
select throws_ok($$select public.admin_set_setting('receiving_accounts_enabled', '"sim"')$$, '23514', 'invalid_setting', 'only yes or no');
select lives_ok($$select public.admin_set_setting('receiving_accounts_enabled', 'true')$$, 'the administrator opens it');
select throws_ok($$select public.admin_set_setting('escrow_enabled', 'true')$$, 'P0001', 'setting_not_authorized', 'the held payment is refused');
select lives_ok($$select public.admin_set_setting('escrow_enabled', 'false')$$, 'turning it off always passes');
select throws_ok($$select public.admin_set_setting('commission_bps', 'true')$$, '23514', 'invalid_setting', 'the checks of the other settings are the same');
select lives_ok($$select public.admin_set_setting('proposal_limit', '4')$$, 'and the others are still saved');
select tests.clear_authentication();
select is(pg_temp.stored('receiving_accounts_enabled'), 'true'::jsonb, 'the choice is stored');
select is(pg_temp.stored('escrow_enabled'), 'false'::jsonb, 'the refused one is not');
select is((select count(*) from public.audit_log where action = 'setting.changed' and entity_id = 'receiving_accounts_enabled'
            and actor_id = tests.uid('admin') and data ->> 'to' = 'true'), 1::bigint, 'and the audit says who opened it');

select * from finish();
rollback;
