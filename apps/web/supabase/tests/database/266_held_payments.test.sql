-- DD240: the client's payment is kept and leaves only after the client says the job was done.
begin;
select plan(101);
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;
create function pg_temp.pay(p_name text, p_booking text, p_amount int, p_fee int, p_status public.payment_status default 'received') returns void language sql as $$
  with new as (insert into public.payments (booking_id, provider_id, payer_id, amount_cents, platform_fee_cents, status, escrow, asaas_payment_id, method)
    select b.id, b.provider_id, b.client_id, p_amount, p_fee, p_status, true, 'pay_' || p_name, 'pix' from public.bookings b where b.id = pg_temp.id(p_booking) returning id)
  insert into ids select p_name, id from new $$;

-- The switch
select is((select value from public.platform_settings where key = 'escrow_enabled'), 'false'::jsonb, 'it starts off');
select tests.authenticate_service();
select is(public.held_charge_terms(tests.uid('provider_a')), '{"hold": false, "key": false}'::jsonb, 'off: a charge follows the old way');
select throws_ok($$select public.payout_save_key(tests.uid('provider_a'), 'cpf', '52998224725', '***.982.247-**')$$, 'P0001', 'not_allowed', 'and no key is asked');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_set_setting('escrow_enabled', 'true')$$, 'P0001', 'setting_not_authorized', 'nobody turns it on (DD257)');
-- The rules of money already kept go on being tested, with the switch moved by hand
select tests.clear_authentication();
update public.platform_settings set value = 'true' where key = 'escrow_enabled';

-- Who may do what
select tests.authenticate_as('provider_a');
select throws_ok($$select public.held_payout_queue()$$, '42501', null, 'the app does not read the queue');
select throws_ok($$select public.held_payout_open(gen_random_uuid(), 100, 0)$$, '42501', null, 'nor opens a transfer');
select throws_ok($$select public.held_charge_terms(tests.uid('provider_a'))$$, '42501', null, 'nor asks for the terms of somebody');
select throws_ok($$select public.held_money_of_user(tests.uid('provider_a'))$$, '42501', null, 'nor counts the money of somebody');
select throws_ok($$select * from private.kept_payments()$$, '42501', null, 'nor lists what is kept');
select is(public.my_receiving_key(), '{"kept": true, "saved_at": null}'::jsonb, 'who works sees that a key is missing');

select tests.authenticate_service();
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'cpf', '52998224725', '***.982.247-**')$$, 'on: the key is kept without a receiving account');
select is(public.held_charge_terms(tests.uid('provider_a')), '{"hold": true, "key": true}'::jsonb, 'and the client can pay');
select throws_ok($$select public.payout_start(tests.uid('provider_a'), gen_random_uuid(), 10000)$$, 'P0001', 'not_allowed', 'but nobody takes a balance out by hand');
select tests.authenticate_as('provider_a');
select ok(public.my_receiving_key() ->> 'saved_at' is not null, 'who works sees the day of the key');
-- Field by field: digits looked for in the whole text would also be found, now and then, in the time it was saved
select is(public.my_receiving_key() - 'saved_at', '{"kept": true}'::jsonb, 'and nothing else: not the key');
select tests.clear_authentication();

-- One job, from the payment to the transfer
insert into ids select 'job', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(30, 2, '10:00')), 'paid', 20000);
select pg_temp.pay('p1', 'job', 20000, 0);
select is(private.payout_held(tests.uid('provider_a')), 0, 'it is not in the account of who works');
select is(public.payout_context(tests.uid('provider_a')) #- '{automatic,last}' -> 'automatic', '{"on": true, "released_cents": 0, "waiting_cents": 20000}'::jsonb, 'who works sees what waits');
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'paid is not enough');
update public.bookings set status = 'in_progress' where id = pg_temp.id('job');
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'started is not enough');
select tests.authenticate_as('provider_a');
select lives_ok($$select public.transition_booking(pg_temp.id('job'), 'completed')$$, 'who works says it is done');
select throws_ok($$select public.transition_booking(pg_temp.id('job'), 'released')$$, 'P0001', 'invalid_transition', 'and cannot answer for the client');
select tests.clear_authentication();
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'done is not enough');
select is((select count(*)::int from public.notifications where template = 'confirmar_servico' and user_id = tests.uid('client_a')), 1, 'the client is asked once');
select is((select private.notification_route(template, params) from public.notifications where template = 'confirmar_servico' and user_id = tests.uid('client_a')),
          '/atendimentos/' || pg_temp.id('job'), 'and the notice opens the job');
select is((public.held_payout_open(pg_temp.id('p1'), 19801, 0) ->> 'send')::boolean, false, 'opening it by hand does nothing');
select is((select count(*)::int from public.provider_payouts), 0, 'and writes nothing');

-- Not late before the release date
select is(private.kept_payments_late(now() + interval '4 days'), 0::bigint, 'four days without an answer is fine');
select ok((select w.release_at = upper(b.period) + interval '7 days' and (n.params ->> 'release_at')::timestamptz = w.release_at
             from private.kept_release_dates w join public.bookings b on b.id = w.booking_id
             join public.notifications n on n.template = 'confirmar_servico' and n.params ->> 'booking_id' = b.id::text
            where b.id = pg_temp.id('job')), 'the client was told the date: 7 days after the job');
select tests.authenticate_as('admin');
select is(public.admin_today() -> 'held', '{"cents": 20000, "late": 0, "stuck": 0, "to_refund": 0}'::jsonb, 'the owner sees whose money it is');
select tests.clear_authentication();
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'but the money stays');
select is(public.held_money_of_user(tests.uid('client_a')), 1, 'the client cannot leave with it open');

select tests.authenticate_as('client_a');
select lives_ok($$select public.transition_booking(pg_temp.id('job'), 'released')$$, 'the client says yes');
select tests.clear_authentication();
select is(public.held_payout_queue() -> 'due', jsonb_build_array(jsonb_build_object('payment_id', pg_temp.id('p1'), 'charge', 'pay_p1', 'amount_cents', 20000)), 'and only then it is ready');
select is(public.held_money_of_user(tests.uid('client_a')), 0, 'the client is free');
select is(public.held_money_of_user(tests.uid('provider_a')), 1, 'who works still has money to come');

-- The call that wakes the server up: the address of notify-dispatch with another name, only when there is work
select vault.create_secret('https://held-payouts.invalid/functions/v1/notify-dispatch', 'notify_dispatch_url');
select vault.create_secret('local-notify-fixture', 'cron_secret');
select private.dispatch_held_payouts();
select is((select count(*) from net.http_request_queue where url = 'https://held-payouts.invalid/functions/v1/held-payouts'), 1::bigint, 'the job calls the function');

-- The bank did not confirm the payment
create temp table t0 as select public.held_payout_open(pg_temp.id('p1'), null, null) as j;
select is((select j ->> 'failure_reason' from t0), 'charge', 'without the word of the bank nothing leaves');
select is((select (j ->> 'send')::boolean from t0), false, 'nobody sends it');
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'and it waits');
update public.provider_payouts set finished_at = now() - interval '61 minutes';
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 1, 'one hour later it is tried again');

create temp table t1 as select public.held_payout_open(pg_temp.id('p1'), 19801, 0) as j;
select is((select (j ->> 'amount_cents')::int from t1), 19801, 'without commission what the bank left goes whole');
select is((select j ->> 'key' from t1), '52998224725', 'the server gets the key once');
select ok((select (j ->> 'send')::boolean from t1), 'who opened it sends it');
select is(public.held_payout_open(pg_temp.id('p1'), 19801, 0), '{"send": false}'::jsonb, 'a second opening sends nothing');
select throws_ok($$insert into public.provider_payouts (provider_id, request_id, payment_id, amount_cents, key_type, key_mask)
  values (tests.uid('provider_a'), gen_random_uuid(), pg_temp.id('p1'), 100, 'cpf', 'x')$$, '23505', null, 'the table itself refuses a second transfer');
select is(jsonb_array_length(public.held_payout_queue() -> 'open'), 1, 'it is followed until the end');
select is((select status::text from public.payments where id = pg_temp.id('p1')), 'received', 'the payment waits for the money to arrive');
select is(public.payout_context(tests.uid('provider_a')) -> 'last', 'null'::jsonb, 'it does not mix with the requests made by hand');
select is(private.kept_payments_stuck(now()), 0::bigint, 'nothing is late');
select is(private.kept_payments_stuck(now() + interval '25 hours'), 1::bigint, 'a day later it is');
select is(public.payout_record((select (j ->> 'id')::uuid from t1), 'paid', 'tr-1', 500, null) ->> 'status', 'paid', 'it arrived');
select is((select status::text from public.payments where id = pg_temp.id('p1')), 'released', 'and the payment says so');
select is(public.held_payout_queue(), '{"due": [], "open": []}'::jsonb, 'there is nothing left to do');
select is(public.held_money_of_user(tests.uid('provider_a')), 0, 'nor money to come');
select private.dispatch_held_payouts();
select is((select count(*) from net.http_request_queue where url like 'https://held-payouts.invalid/%'), 1::bigint, 'and nobody is called without work');

-- Another payment of the same job never sends again
select pg_temp.pay('p1b', 'job', 20000, 0);
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'one job, one transfer');
delete from public.payments where id = pg_temp.id('p1b');

-- A key the bank refuses waits for another one; the switch off does not trap the money
insert into ids select 'job2', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(31, 2, '10:00')), 'released', 10000);
select pg_temp.pay('p2', 'job2', 10000, 1000);
update public.platform_settings set value = 'false' where key = 'escrow_enabled';
create temp table t2 as select public.held_payout_open(pg_temp.id('p2'), 9801, 0) as j;
select is((select (j ->> 'amount_cents')::int from t2), 8820, 'with a commission the fee of the bank is shared');
select is(public.payout_record((select (j ->> 'id')::uuid from t2), 'failed', null, null, 'key') ->> 'failure_reason', 'key', 'the key was refused');
update public.provider_payouts set finished_at = now() - interval '3 days' where payment_id = pg_temp.id('p2');
update private.provider_payout_keys set updated_at = now() - interval '4 days';
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'the same key is not tried again');
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'email', 'outra@example.com', 'o***@example.com')$$, 'another key is accepted with the switch off');
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'and waits one day, because money already left to another one');
update private.provider_payout_keys set usable_at = now();
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 1, 'then it goes');

-- A dispute stops it, a card not credited waits, a suspended account waits
update public.bookings set status = 'disputed' where id = pg_temp.id('job2');
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'a dispute stops it');
update public.bookings set status = 'released' where id = pg_temp.id('job2');
update public.payments set status = 'confirmed' where id = pg_temp.id('p2');
select is(jsonb_array_length(public.held_payout_queue() -> 'due'), 0, 'a card waits for the credit');

-- The amount
select is(private.kept_share((select p from public.payments p where id = pg_temp.id('p2')), true, 9801, 0), 9000, 'the agreed amount is exact');
select is(private.kept_share((select p from public.payments p where id = pg_temp.id('p2')), true, 9801, 5005), 4496, 'and follows a partial refund, never above what is left');
select is(private.kept_share((select p from public.payments p where id = pg_temp.id('p2')), false, 9801, 9801), 0, 'nothing left, nothing sent');
select is(private.kept_share((select p from public.payments p where id = pg_temp.id('p2')), false, 10001, 0), 0, 'a number that makes no sense sends nothing');

-- An answer that does not come: warned, and released 7 days after the job or the mark, what comes last
insert into ids select 'job3', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(-20, 2, '10:00')), 'in_progress', 10000);
select pg_temp.pay('p3', 'job3', 10000, 0);
select is(private.kept_payments_late(), 1::bigint, 'a job never marked as done is seen by a person');
select tests.authenticate_as('provider_a');
select public.transition_booking(pg_temp.id('job3'), 'completed');
select tests.clear_authentication();
select is(private.kept_payments_late(), 0::bigint, 'marked late, the client has the whole week');
select is((select release_at from private.kept_release_dates where booking_id = pg_temp.id('job3')), now() + interval '7 days', 'from the mark');
create function pg_temp.asked() returns bigint language sql as $$
  select count(*) from public.notifications where template = 'confirmar_servico' and params ->> 'booking_id' = pg_temp.id('job3')::text $$;
select is(private.release_unanswered_jobs(now() + interval '4 days'), 0, 'on the fourth day nothing happens');
select is(pg_temp.asked(), 1::bigint, 'not even a warning');
select is(private.release_unanswered_jobs(now() + interval '5 days 1 hour'), 0, 'two days before it only warns');
select is(private.release_unanswered_jobs(now() + interval '6 days'), 0, 'once');
select is(pg_temp.asked(), 2::bigint, 'the client was warned again');
select is(private.release_unanswered_jobs(now() + interval '7 days'), 0, 'a warning that did not leave does not count');
create function pg_temp.warning(p_status public.notification_status, p_at interval) returns void language sql as $$
  update public.notifications set status = p_status, sent_at = case when p_status = 'sent' then now() + p_at end
   where id = (select warning_id from private.kept_release_dates where booking_id = pg_temp.id('job3')) $$;
select pg_temp.warning('sent', '5 days 1 hour');
-- Each complaint stops it
savepoint before_release;
select tests.authenticate_as('client_a');
select lives_ok($$select public.transition_booking(pg_temp.id('job3'), 'disputed', 'Faltou terminar')$$, 'the client can still tell a problem, weeks after the date of the job');
select tests.clear_authentication();
select is(private.release_unanswered_jobs(now() + interval '9 days'), 0, 'a dispute stops it');
rollback to savepoint before_release;
insert into public.content_reports (reporter_id, target_type, target_id, target_user_id, reason)
values (tests.uid('client_a'), 'provider', tests.uid('provider_a'), tests.uid('provider_a'), 'fraude');
select is(private.release_unanswered_jobs(now() + interval '9 days'), 0, 'an open report stops it');
select is(private.kept_payments_late(now() + interval '9 days'), 1::bigint, 'and a person sees it');
update public.content_reports set status = 'dismissed';
update public.providers set status = 'suspended' where id = tests.uid('provider_a');
select is(private.release_unanswered_jobs(now() + interval '9 days'), 0, 'a suspended account stops it');
rollback to savepoint before_release;
-- A scheduler that was stopped never releases without a warning first
update private.kept_release_dates set warning_id = null where booking_id = pg_temp.id('job3');
select is(private.release_unanswered_jobs(now() + interval '30 days'), 0, 'late, it warns first');
select pg_temp.warning('sent', '30 days');
select is(private.release_unanswered_jobs(now() + interval '30 days 23 hours'), 0, 'gives one day');
select is(private.release_unanswered_jobs(now() + interval '31 days'), 1, 'and then releases');
rollback to savepoint before_release;
-- The daily cap swallows a warning: the money stays, a person sees it, and it tries again
update private.kept_release_dates set warning_id = null where booking_id = pg_temp.id('job3');
insert into public.platform_settings (key, value) values ('notification_daily_cap', '0') on conflict (key) do update set value = excluded.value;
select is(private.release_unanswered_jobs(now() + interval '30 days'), 0, 'no warning could be written');
select is(private.release_unanswered_jobs(now() + interval '40 days'), 0, 'so the money never leaves by itself');
select is(pg_temp.asked(), 2::bigint, 'nobody was told');
select is(private.kept_payments_late(now() + interval '40 days'), 1::bigint, 'and a person sees it');
update public.platform_settings set value = '50' where key = 'notification_daily_cap';
select is(private.release_unanswered_jobs(now() + interval '41 days'), 0, 'it tries again');
select is(pg_temp.asked(), 3::bigint, 'and now the client is told');
rollback to savepoint before_release;
select pg_temp.warning('failed', '0');
select is(private.release_unanswered_jobs(now() + interval '7 days'), 0, 'a warning that failed releases nothing');
select is(pg_temp.asked(), 3::bigint, 'and another one is written');
rollback to savepoint before_release;
select is(private.release_unanswered_jobs(now() + interval '7 days'), 1, 'after 7 days without a complaint it is released');
select is((select status::text from public.bookings where id = pg_temp.id('job3')), 'released', 'the job is closed');
select is((select reason || coalesce(actor_id::text, '') from public.booking_events where booking_id = pg_temp.id('job3') and to_status = 'released'), 'Sem reclamação em 7 dias', 'and the history says why');
select is(private.release_unanswered_jobs(now() + interval '8 days'), 0, 'only once');
select is(public.held_payout_queue() -> 'due' -> 0 ->> 'charge', 'pay_p3', 'and the Pix is ready to leave');
-- Without kept money nothing changes
insert into ids select 'job4', tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(-19, 2, '10:00')), 'completed', 10000);
select is(private.release_unanswered_jobs(now() + interval '60 days'), 0, 'a job paid the old way waits as before');
select tests.authenticate_as('client_a');
select throws_ok($$select public.transition_booking(pg_temp.id('job4'), 'disputed', 'Tarde')$$, 'P0001', 'invalid_transition', 'and keeps the deadline it had');
select throws_ok($$select private.release_unanswered_jobs()$$, '42501', null, 'nobody calls it from the app');
select tests.clear_authentication();

select * from finish();
rollback;
