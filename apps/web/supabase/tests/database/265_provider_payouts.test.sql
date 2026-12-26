-- Plan QT-12 (DD226): the balance taken to an own Pix key.
begin;
select plan(39);
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, service_role;
insert into public.provider_payment_accounts (provider_id, status) values (tests.uid('provider_a'), 'active');
insert into ids values ('r1', gen_random_uuid()), ('r2', gen_random_uuid()), ('r3', gen_random_uuid()), ('r4', gen_random_uuid());

select is((select value from public.platform_settings where key = 'provider_payout_enabled'), 'false'::jsonb, 'it starts off');

-- Who may do what
select tests.authenticate_as('provider_a');
select throws_ok($$select public.payout_context(tests.uid('provider_a'))$$, '42501', null, 'the app does not call the server functions');
select throws_ok($$select * from private.provider_payout_keys$$, '42501', null, 'nor reads the whole key');
select throws_ok($$insert into public.provider_payouts (provider_id, request_id, amount_cents, key_type, key_mask) values (tests.uid('provider_a'), gen_random_uuid(), 100, 'cpf', 'x')$$,
                 '42501', null, 'nor writes a request');
select tests.authenticate_service();
select throws_ok($$select * from private.provider_payout_keys$$, '42501', null, 'the service role reads the key only through payout_start');
select throws_ok($$select public.payout_save_key(tests.uid('provider_a'), 'cpf', '52998224725', '***.982.247-**')$$, 'P0001', 'not_allowed', 'no key is kept with the switch off');
select throws_ok(format('select public.payout_start(tests.uid(''provider_a''), %L, 10000)', (select id from ids where name = 'r1')), 'P0001', 'not_allowed', 'and nothing leaves');
select tests.clear_authentication();
update public.platform_settings set value = 'true' where key = 'provider_payout_enabled';

select tests.authenticate_service();
select is(public.payout_context(tests.uid('provider_a')) - 'enabled',
          '{"account": true, "held_cents": 0, "key": null, "last": null, "automatic": null}'::jsonb, 'nothing yet');
select throws_ok(format('select public.payout_start(tests.uid(''provider_a''), %L, 10000)', (select id from ids where name = 'r1')), 'P0001', 'payout_key_missing', 'the key comes first');
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'cpf', '52998224725', '***.982.247-**')$$, 'the key is kept');
select ok(public.payout_context(tests.uid('provider_a'))::text not like '%52998224725%', 'the context gives only the mask');
select throws_ok(format('select public.payout_start(tests.uid(''provider_a''), %L, 99)', (select id from ids where name = 'r1')), 'P0001', 'payout_nothing', 'cents do not leave');
select throws_ok(format('select public.payout_start(tests.uid(''provider_b''), %L, 9000)', (select id from ids where name = 'r1')), 'P0001', 'not_allowed', 'nor from who has no account');

-- What is held: paid in the app and not finished
select tests.clear_authentication();
insert into ids select 'job', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(30, 2, '10:00')), 'paid', 8000);
insert into public.payments (booking_id, provider_id, payer_id, amount_cents, platform_fee_cents, status, raw)
select id, tests.uid('provider_a'), tests.uid('client_a'), 8000, 800, 'received', '{"estimatedCreditDate": "2030-02-28"}' from ids where name = 'job';
select is((select expected_credit_on from public.payments where booking_id = (select id from ids where name = 'job')), '2030-02-28'::date, 'the day of the credit is kept');
update public.payments set raw = '{"estimatedCreditDate": "2030-02-31"}' where booking_id = (select id from ids where name = 'job');
select is((select expected_credit_on from public.payments where booking_id = (select id from ids where name = 'job')), '2030-02-28'::date, 'a day that does not exist changes nothing');
select is(private.payout_held(tests.uid('provider_a')), 7200, 'the part of an unfinished job is held');

select tests.authenticate_service();
select throws_ok(format('select public.payout_start(tests.uid(''provider_a''), %L, 7200)', (select id from ids where name = 'r1')), 'P0001', 'payout_nothing', 'with only that, there is nothing to take');
create temp table first as select public.payout_start(tests.uid('provider_a'), (select id from ids where name = 'r1'), 10000) as j;
select is((select (j ->> 'amount_cents')::int from first), 2800, 'what is free leaves');
select is((select j ->> 'key' from first), '52998224725', 'the server gets the key once');
select ok((select (j ->> 'send')::boolean from first), 'who opened it sends it');
select is(public.payout_start(tests.uid('provider_a'), (select id from ids where name = 'r1'), 10000) - 'created_at',
          (select (j || '{"send": false}') - 'key' - 'created_at' from first), 'the same request does not send again');
select is(public.payout_start(tests.uid('provider_a'), (select id from ids where name = 'r2'), 10000) ->> 'id', (select j ->> 'id' from first), 'nor does another one while it is open');

select is(public.payout_record((select (j ->> 'id')::uuid from first), 'sent', 'tr-1', 0, null) ->> 'status', 'sent', 'it was accepted');
select throws_ok($$select public.payout_record((select (j ->> 'id')::uuid from first), 'paid', 'tr-2', 0, null)$$, 'P0001', 'invalid_transition', 'another transfer does not finish it');
select is(public.payout_record((select (j ->> 'id')::uuid from first), 'paid', 'tr-1', 100, null) ->> 'status', 'paid', 'it arrived');
select is(public.payout_record((select (j ->> 'id')::uuid from first), 'failed', 'tr-1', null, 'returned') ->> 'status', 'paid', 'and a late answer does not undo it');

-- Changing the key after money went to another one
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'cpf', '52998224725', '***.982.247-**')$$, 'the same key again');
select ok((public.payout_context(tests.uid('provider_a')) #>> '{key,usable_at}')::timestamptz <= now(), 'has no wait');
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'email', 'outra@example.com', 'o***@example.com')$$, 'another key');
select throws_ok(format('select public.payout_start(tests.uid(''provider_a''), %L, 20000)', (select id from ids where name = 'r2')), 'P0001', 'payout_key_wait', 'waits one day');
select tests.clear_authentication();
update private.provider_payout_keys set usable_at = now() where provider_id = tests.uid('provider_a');
update public.payments set status = 'refunded' where booking_id = (select id from ids where name = 'job');
select tests.authenticate_service();
create temp table second as select public.payout_start(tests.uid('provider_a'), (select id from ids where name = 'r2'), 20000) as j;
select is((select (j ->> 'amount_cents')::int from second), 20000, 'given back to the client, it is no longer held');
select is(public.payout_record((select (j ->> 'id')::uuid from second), 'failed', null, null, 'key') ->> 'failure_reason', 'key', 'a refusal says why');
select is((public.payout_start(tests.uid('provider_a'), (select id from ids where name = 'r3'), 20000) ->> 'send')::boolean, true, 'and another request may follow');

-- Reading
select tests.authenticate_as('provider_a');
select is((select count(*)::int from public.provider_payouts), 3, 'the owner reads the own requests');
select tests.authenticate_as('provider_b');
select is((select count(*)::int from public.provider_payouts), 0, 'nobody else does');
select tests.authenticate_as('client_a');
select is((select count(*)::int from public.provider_payouts), 0, 'nor the client');

-- Suspended, and gone
select tests.clear_authentication();
update public.providers set status = 'suspended' where id = tests.uid('provider_a');
select tests.authenticate_service();
select throws_ok(format('select public.payout_start(tests.uid(''provider_a''), %L, 20000)', (select id from ids where name = 'r4')), 'P0001', 'not_allowed', 'a suspended account takes nothing out');
select tests.clear_authentication();
update public.profiles set deleted_at = now() where id = tests.uid('provider_a');
select is((select count(*)::int from private.provider_payout_keys where provider_id = tests.uid('provider_a')), 0, 'the key goes with the account');
select is((select string_agg(distinct key_mask, ',') from public.provider_payouts where provider_id = tests.uid('provider_a')), 'removida', 'and so does its mask');

select * from finish();
rollback;
