-- The account that receives for a professional keeps whose it was, the receiving key that is checked is the one that gets
-- the money, the routines of a session are executed by the session only, and the first confirmation of a phone number ends
-- a password kept from before. Fictitious data.
begin;
select plan(48);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$ select id from ids where name = p $$;

-- 1 ---------------------------------------------------------------------------
-- asaas-onboard with the service role: the claim, the key, the account. The second registration stopped before the account
insert into ids values ('left', tests.uid('provider_c')), ('stopped', tests.uid('provider_d')), ('other', tests.uid('provider_e'));
select tests.authenticate_service();
insert into public.provider_payment_accounts (provider_id, status) values (pg_temp.id('left'), 'creating'), (pg_temp.id('stopped'), 'creating');
select lives_ok($$select public.store_provider_payment_secret(pg_temp.id('left'), 'chave-ficticia-da-conta')$$, 'the key of the account is kept in the vault');
update public.provider_payment_accounts set asaas_account_id = 'acc_ficticia', asaas_wallet_id = 'wal_ficticia', status = 'active'
 where provider_id = pg_temp.id('left');
select tests.clear_authentication();
insert into ids select 'secret', api_key_secret_id from public.provider_payment_accounts where provider_id = pg_temp.id('left');

-- What account-delete does at the end, through the auth server
delete from auth.users where id in (pg_temp.id('left'), pg_temp.id('stopped'));
select is((select count(*)::int from public.provider_payment_accounts where provider_id in (select id from ids)), 0, 'the link goes with the login');
select is((select count(*)::int from vault.secrets where id = pg_temp.id('secret')), 0, 'and the key goes with the link');
select is((select jsonb_agg(jsonb_build_array(entity, entity_id, data - 'via')) from public.audit_log
            where action = 'payment_account.unlinked' and entity_id in (select id::text from ids)),
          jsonb_build_array(jsonb_build_array('provider_payment_accounts', pg_temp.id('left'), '{"asaas_account_id": "acc_ficticia"}'::jsonb)),
          'the record says whose account it was, and nothing else about the person');
select is((select count(*)::int from public.audit_log where action = 'payment_account.unlinked' and entity_id = pg_temp.id('stopped')::text), 0,
          'a registration that stopped before the account leaves no record');

-- The question asaas-onboard asks before it links an account that already exists
create function pg_temp.of_somebody_else(p_account text, p_person uuid) returns int language sql stable as $$
  select count(*)::int from public.audit_log
   where entity = 'provider_payment_accounts' and data ->> 'asaas_account_id' = p_account and entity_id <> p_person::text $$;
select tests.authenticate_service();
select is(pg_temp.of_somebody_else('acc_ficticia', pg_temp.id('other')), 1, 'for another person, the account was of somebody else');
select is(pg_temp.of_somebody_else('acc_ficticia', pg_temp.id('left')), 0, 'for the same person, it was not');
select is(pg_temp.of_somebody_else('acc_outra', pg_temp.id('other')), 0, 'an account nobody had is of nobody');
select tests.clear_authentication();

-- The support removes a link by hand: the same record
insert into public.provider_payment_accounts (provider_id, asaas_account_id, status) values (pg_temp.id('other'), 'acc_do_suporte', 'active');
delete from public.provider_payment_accounts where provider_id = pg_temp.id('other');
select is((select entity_id from public.audit_log where action = 'payment_account.unlinked' and data ->> 'asaas_account_id' = 'acc_do_suporte'),
          pg_temp.id('other')::text, 'a link removed by hand leaves the same record');

-- 2 ---------------------------------------------------------------------------
create function pg_temp.pay(p_name text, p_weeks int) returns void language plpgsql as $$
declare v_job uuid := tests.make_booking('provider_a', 'client_a', 't-reparo', tests.sp_period(tests.at(p_weeks, 2, '10:00')), 'paid', 20000);
begin
  insert into ids values (p_name || '_job', v_job);
  with new as (insert into public.payments (booking_id, provider_id, payer_id, amount_cents, platform_fee_cents, status, escrow, asaas_payment_id, method)
    values (v_job, tests.uid('provider_a'), tests.uid('client_a'), 20000, 0, 'received', true, 'pay_' || p_name, 'pix') returning id)
  insert into ids select p_name, id from new;
  -- Started by hand (the check-in is not what is tested here), then done and confirmed by the two people
  update public.bookings set status = 'in_progress' where id = v_job;
  perform tests.authenticate_as('provider_a');
  perform public.transition_booking(v_job, 'completed');
  perform tests.authenticate_as('client_a');
  perform public.transition_booking(v_job, 'released');
  perform tests.clear_authentication();
end $$;
create function pg_temp.key_held() returns boolean language sql volatile as $$
  select xmax::text <> '0' from private.provider_payout_keys where provider_id = tests.uid('provider_a') $$;

-- By hand: the screen no longer turns it on (DD257)
update public.platform_settings set value = 'true' where key = 'escrow_enabled';
select is((select value from public.platform_settings where key = 'escrow_enabled'), 'true'::jsonb, 'the payment of the client is kept until the job is confirmed');
select pg_temp.pay('first', 30);
select is(public.held_payout_open(pg_temp.id('first'), 19801, 0), '{"send": false}'::jsonb, 'without a key nothing leaves');
select tests.authenticate_service();
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'cpf', '52998224725', '***.982.247-**')$$, 'the professional saves the key');
select tests.clear_authentication();
select is(pg_temp.key_held(), false, 'nobody is holding the key');
create temp table opened as select public.held_payout_open(pg_temp.id('first'), 19801, 0) as answer;
select is((select answer ->> 'key' from opened), '52998224725', 'the money goes to the saved key');
select is(pg_temp.key_held(), true, 'and the key is held until the payout is written: a change waits for it');
select is((select count(*)::int from public.provider_payouts where payment_id = pg_temp.id('first') and key_mask = '***.982.247-**'), 1, 'the payout says which key it was');

-- A new key after money already left to another one waits a day (DD240), as before
select is(public.payout_record((select (answer ->> 'id')::uuid from opened), 'paid', 'tr-ficticia', 0, null) ->> 'status', 'paid', 'the money arrived');
select pg_temp.pay('second', 31);
select tests.authenticate_service();
select lives_ok($$select public.payout_save_key(tests.uid('provider_a'), 'email', 'recebe@example.com', 'r***@example.com')$$, 'the professional changes the key');
select tests.clear_authentication();
select is(public.held_payout_open(pg_temp.id('second'), 19801, 0), '{"send": false}'::jsonb, 'the new key waits its day');
select is((select count(*)::int from public.provider_payouts where payment_id = pg_temp.id('second')), 0, 'and nothing is written');
update private.provider_payout_keys set usable_at = now() where provider_id = tests.uid('provider_a');
select is(public.held_payout_open(pg_temp.id('second'), 19801, 0) ->> 'key', 'recebe@example.com', 'after the day, the money goes to the new key');
-- Two sessions at the same time do not fit in this file, so this keeps the definition itself, without its comments
select ok(regexp_replace(pg_get_functiondef('public.held_payout_open(uuid,integer,integer)'::regprocedure), '--[^\n]*', '', 'g')
          ~ 'into v_key from private\.provider_payout_keys [^;]* for share skip locked;\s*select d\.\* into v_payment from private\.kept_payments_due\(\)[^;]*;\s*if [^;]*v_key\.provider_id is null then',
          'the key is read before what is due, without waiting, and nothing leaves when somebody else is holding it');

-- 3 ---------------------------------------------------------------------------
select ok(has_function_privilege('authenticated', signature, 'execute')
          and not has_function_privilege('anon', signature, 'execute')
          and not has_function_privilege('service_role', signature, 'execute'),
          signature || ' is executed by the session of the person only')
  from (values ('public.admin_seed_ride_position(uuid,double precision,double precision)'),
               ('public.admin_set_market_dispatch(text,text,integer,integer,integer)'),
               ('public.booking_address(uuid)'),
               ('public.my_devices()'),
               ('public.my_private_records()'),
               ('public.my_receiving_key()'),
               ('public.notification_opened(uuid)'),
               ('public.register_device(text,text,jsonb,boolean)'),
               ('public.renotify_request(uuid)'),
               ('public.request_live_status(uuid)'),
               ('public.request_responders(uuid)'),
               ('public.set_booking_address(uuid,text,text,text,text)'),
               ('public.set_weekly_hours(smallint[],time without time zone,time without time zone)')) as f(signature);
select tests.authenticate_as('provider_a');
select lives_ok($$select public.set_weekly_hours('{1,2}', '08:00', '12:00')$$, 'the professional still saves the week');
select is((select count(*)::int from public.availability where provider_id = tests.uid('provider_a') and start_time = '08:00'), 2, 'and the week is saved');
select ok((select devices is not null from public.my_devices_export) and (select records is not null from public.my_private_records_export),
          'the copy of the own data still reads its two lists');
select tests.clear_authentication();

-- What account-export reads with the session of the person (supabase/functions/_shared/lgpd-export.ts)
insert into public.subscriptions (provider_id, plan, status) values (tests.uid('provider_a'), 'pro', 'active'), (tests.uid('provider_b'), 'pro', 'active');
select tests.authenticate_as('provider_a');
select is((select string_agg(to_status::text, ',') from public.subscription_status_history), 'active', 'the copy has the history of the own plan, and of nobody else');
select ok(public.report_content('provider', tests.uid('provider_b'), 'spam', 'Texto de ensaio') is not null, 'the professional reports somebody');
select is((select jsonb_agg(jsonb_build_array(target_type, target_id, reason, details, status, created_at is not null, resolved_at))
             from (select id, target_type, target_id, reason, details, status, created_at, resolved_at from public.content_reports
                    where reporter_id = tests.uid('provider_a')) r),
          jsonb_build_array(jsonb_build_array('provider', tests.uid('provider_b'), 'spam', 'Texto de ensaio', 'open', true, null)),
          'and the copy has what was reported and what came of it');
select tests.clear_authentication();

-- 4 ---------------------------------------------------------------------------
-- The auth server writes these columns: first the account, then the confirmation of the contact
create function pg_temp.kept_password(p text) returns text language sql stable as $$ select encrypted_password from auth.users where id = pg_temp.id(p) $$;
insert into ids values ('phone', gen_random_uuid()), ('mail', gen_random_uuid());
insert into auth.users (id, instance_id, aud, role, email, phone, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at) values
  (pg_temp.id('phone'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', null, '5511900000077', 'resumo-ficticio-1', '{}', '{}', now(), now()),
  (pg_temp.id('mail'), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'conta-ficticia@test.local', null, 'resumo-ficticio-2', '{}', '{}', now(), now());
select ok(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
          and not has_function_privilege('service_role', f, 'execute'), 'nobody calls the rule by hand')
  from to_regprocedure('private.drop_password_on_phone_confirmation()') f;
update auth.users set phone_confirmed_at = now() where id = pg_temp.id('phone');
select is(pg_temp.kept_password('phone'), null, 'the first confirmation of the number leaves the account without a password');
select ok((select phone_confirmed_at is not null and phone = '5511900000077' from auth.users where id = pg_temp.id('phone')), 'and the number is confirmed');
update auth.users set email_confirmed_at = now(), last_sign_in_at = now() where id = pg_temp.id('mail');
select is(pg_temp.kept_password('mail'), 'resumo-ficticio-2', 'an account confirmed by e-mail does not change');
update auth.users set phone_confirmed_at = null, last_sign_in_at = now() where id = pg_temp.id('mail');
select is(pg_temp.kept_password('mail'), 'resumo-ficticio-2', 'also when the server saves again that there is no confirmed number');
update auth.users set encrypted_password = 'resumo-ficticio-3' where id = pg_temp.id('phone');
update auth.users set phone_confirmed_at = now() + interval '1 minute', last_sign_in_at = now() where id = pg_temp.id('phone');
select is(pg_temp.kept_password('phone'), 'resumo-ficticio-3', 'nor does an account whose number was already confirmed');

select * from finish();
rollback;
