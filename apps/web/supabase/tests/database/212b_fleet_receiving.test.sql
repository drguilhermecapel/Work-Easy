-- PAR-508 receiving: synthetic contracts and wallets in a rolled-back database.
-- Exercise the real approval, commitment, send, receipt and refund RPCs. No PSP network.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
select tests.create_user('fleet_finance_b');
insert into public.admins(user_id) values(tests.uid('fleet_finance_b'));
create temp table refs(k text primary key,id uuid not null);
grant select,insert on refs to authenticated,service_role;
create function pg_temp.ref(k text) returns uuid language sql stable as $$select r.id from refs r where r.k=$1$$;
create function pg_temp.key(k text) returns uuid language sql immutable as $$select md5('212b:'||k)::uuid$$;
create function pg_temp.target() returns jsonb language sql stable as $$select jsonb_build_object('account_id',pg_temp.ref('live_fleet'))$$;
create function pg_temp.terms(w text,c text default 'CTR-212B-001') returns jsonb language sql immutable as $$
 select jsonb_build_object('wallet_id',pg_temp.key(w),'contract_ref',c,'ownership_ref','TIT-212B-001','psp_ref','PSP-212B-001','fiscal_ref','FIS-212B-001')
$$;
grant execute on function pg_temp.ref(text),pg_temp.key(text),pg_temp.target(),pg_temp.terms(text,text) to authenticated,service_role;

select is((select count(*) from private.ride_fleet_receiving_authorizations),0::bigint,'no fleet authorization is seeded');
select is((select enabled from private.ride_live_finance_release),false,'the finance release remains off');
select is((select position from private.ride_activation_domains where domain='fleet_receiving'),90,'receiving uses the four-eyes dispatcher');
select is((select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='private'
 and c.relname in ('ride_fleet_receiving_authorizations','ride_leg_receiving') and c.relrowsecurity),2::bigint,'both new tables enable RLS');
select ok(not has_table_privilege('authenticated','private.ride_fleet_receiving_authorizations','insert')
 and not has_table_privilege('service_role','private.ride_leg_receiving','update'),'API roles cannot write receiving snapshots');
select ok(not has_function_privilege('service_role','private.ride_activation_apply_fleet_receiving(jsonb)','execute')
 and not has_function_privilege('authenticated','private.ride_fleet_receiving_permission(private.ride_leg_receiving)','execute'),'private approval and binding helpers are not RPCs');

select tests.authenticate_as('provider_a');
insert into refs values('fleet',public.ride_create_fleet('Frota 212B',pg_temp.key('fleet')));
select tests.authenticate_as('provider_b');
insert into refs values('live_fleet',public.ride_create_fleet('Frota live 212B',pg_temp.key('live_fleet')));
select tests.authenticate_as('admin');
select public.admin_verify_ride_account(pg_temp.ref('fleet'),'CTR-212B-SIM',now()+interval '90 days');
select public.admin_verify_ride_account(pg_temp.ref('live_fleet'),'CTR-212B-LIVE',now()+interval '90 days');
select tests.clear_authentication();
update private.ride_accounts set environment='live' where id=pg_temp.ref('live_fleet');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('stranger'),'fleet_receiving',pg_temp.target(),pg_temp.terms('fleet-live'),'EV-212B-001',now()+interval '60 days')$$,
 'P0001','not_allowed','a passenger cannot approve a fleet destination');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('secret'),'fleet_receiving',pg_temp.target(),pg_temp.terms('fleet-live')||'{"api_key":"secret"}','EV-212B-001',now()+interval '60 days')$$,
 'P0001','invalid_input','receiving accepts only opaque references and a public wallet identifier');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('fiction'),'fleet_receiving',pg_temp.target(),pg_temp.terms('fleet-live','ficticio'),'EV-212B-001',now()+interval '60 days')$$,
 'P0001','ride_activation_evidence_required','fictional proof cannot authorize live receiving');
insert into refs select 'proposal',(public.admin_ride_activation_propose(pg_temp.key('proposal'),'fleet_receiving',pg_temp.target(),pg_temp.terms('fleet-live'),'EV-212B-001',now()+interval '60 days')->>'id')::uuid;
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('self'),pg_temp.ref('proposal'),true,null)$$,
 'P0001','ride_activation_own_proposal','the proposer cannot approve the receiving arrangement');
select tests.clear_authentication();
select is((select count(*) from private.ride_fleet_receiving_authorizations),0::bigint,'a pending proposal changes no destination');
insert into private.ride_account_members(account_id,member_id,role) values(pg_temp.ref('live_fleet'),tests.uid('fleet_finance_b'),'manager');
select tests.authenticate_as('fleet_finance_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('member'),pg_temp.ref('proposal'),true,null)$$,
 'P0001','not_allowed','a fleet member cannot approve its own receiving');
select tests.clear_authentication();
delete from private.ride_account_members where account_id=pg_temp.ref('live_fleet') and member_id=tests.uid('fleet_finance_b');
select tests.authenticate_as('fleet_finance_b');
select is(public.admin_ride_activation_decide(pg_temp.key('approve'),pg_temp.ref('proposal'),true,null)->>'status','approved','a second independent administrator approves exact evidence and validity');
select tests.clear_authentication();
insert into refs select 'live_auth',id from private.ride_fleet_receiving_authorizations where proposal_id=pg_temp.ref('proposal');
select is((select wallet_id from private.ride_fleet_receiving_authorizations where id=pg_temp.ref('live_auth')),pg_temp.key('fleet-live'),'the approved wallet is recorded with proposal provenance');
select throws_ok($$update private.ride_fleet_receiving_authorizations set wallet_id=pg_temp.key('intruder') where id=pg_temp.ref('live_auth')$$,
 'P0001','ride_operation_conflict','an authorization cannot silently change its wallet');
select throws_ok($$update private.ride_fleet_receiving_authorizations set valid_until=now()+interval '70 days' where id=pg_temp.ref('live_auth')$$,
 'P0001','ride_operation_conflict','an authorization cannot be extended in place');

-- A real simulation cession and assignment trigger, not a manually frozen destination.
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
 values(tests.uid('provider_c'),'simulation','sedan','approved',current_date+90,tests.uid('admin'),true),
 (tests.uid('provider_d'),'live','sedan','approved',current_date+90,tests.uid('admin'),true);
insert into private.ride_vehicle_capacity(driver_id,vehicle,document_ref,seats,tools,accessible,valid_until)
 values(tests.uid('provider_c'),'sedan','FLEET-212B',4,false,false,now()+interval '90 days');
insert into private.ride_account_members(account_id,member_id,role) values(pg_temp.ref('fleet'),tests.uid('provider_c'),'fleet_driver');
select tests.authenticate_as('provider_a');
insert into refs values('vehicle',public.ride_fleet_save_vehicle(pg_temp.ref('fleet'),'FLEET-212B','sedan','DOC-212B','INS-212B','REV-212B',current_date+90,current_date+90,current_date+90));
insert into refs values('cession',public.ride_fleet_assign(pg_temp.ref('vehicle'),tests.uid('provider_c'),'CESSAO-212B','fleet',now()-interval '1 hour',now()+interval '80 days',pg_temp.key('cession')));
select tests.authenticate_as('admin');
select public.admin_review_fleet_assignment(pg_temp.ref('cession'),true,'REV-212B');
select tests.clear_authentication();
create function pg_temp.make_leg(n int,e text default 'simulation',d uuid default null) returns uuid language plpgsql as $$
declare leg uuid;
begin
 with q as (
  insert into private.ride_quotes(environment,actor_id,request_key,passenger_id,request_legs,legs,required_users,tariff_id,expires_at,status,total_cents)
  select e,tests.uid('client_a'),gen_random_uuid(),tests.uid('client_a'),'[]','[]',array[tests.uid('client_a')],id,now()+interval '10 min','requested',3309
  from private.ride_tariffs where environment=e limit 1 returning id,tariff_id
 ), r as (
  insert into public.rides(quote_id,environment,passenger_id) select id,e,tests.uid('client_a') from q returning id,quote_id
 ) insert into public.ride_legs(ride_id,seq,origin,destination,pickup_at,duration_minutes,slot,fare_cents,fee_cents,extras_cents,driver_cents,
  payer_id,driver_id,tariff_id,status,environment)
 select r.id,1,'Saúde','Jabaquara',now()+make_interval(hours=>n),18,tstzrange(now()+make_interval(hours=>n),now()+make_interval(hours=>n,mins=>18)),
  3309,300,300,3009,tests.uid('client_a'),d,q.tariff_id,case when d is null then 'requested' else 'accepted' end,e
 from q join r on q.id=r.quote_id returning id into leg;
 return leg;
end $$;
insert into refs select 'leg'||n,pg_temp.make_leg(n) from generate_series(1,4) n;
select throws_ok($$update public.ride_legs set driver_id=tests.uid('provider_c'),status='accepted' where id=pg_temp.ref('leg1')$$,
 'P0001','ride_fleet_review_required','a fleet cession cannot be assigned without receiving authorization');
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
 values(pg_temp.key('auth-a'),'simulation',pg_temp.ref('fleet'),pg_temp.key('wallet-a'),'CONTRACT-A','TEST-OWN','TEST-PSP','TEST-FISCAL','TEST-212B',now()+interval '90 days');
update public.ride_legs set driver_id=tests.uid('provider_c'),status='accepted' where id=pg_temp.ref('leg1');
select is((select wallet_id from private.ride_leg_receiving where leg_id=pg_temp.ref('leg1')),pg_temp.key('wallet-a'),'assignment freezes the authorized fleet wallet');
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
 values(pg_temp.key('auth-b'),'simulation',pg_temp.ref('fleet'),pg_temp.key('wallet-b'),'CONTRACT-B','TEST-OWN','TEST-PSP','TEST-FISCAL','TEST-212B',now()+interval '90 days');
update public.ride_legs set driver_id=tests.uid('provider_c'),status='accepted' where id=pg_temp.ref('leg2');
select is((select wallet_id from private.ride_leg_receiving where leg_id=pg_temp.ref('leg2')),pg_temp.key('wallet-b'),'a new commitment uses the new version');
select is((select wallet_id from private.ride_leg_receiving where leg_id=pg_temp.ref('leg1')),pg_temp.key('wallet-a'),'rotation cannot redirect an existing obligation');
update private.ride_fleet_receiving_authorizations set valid_until=now()-interval '1 second' where id=pg_temp.key('auth-b');
select is(private.ride_fleet_receiving_available(pg_temp.ref('fleet'),'simulation',now()),null::uuid,'an expired latest version cannot silently fall back to an old wallet');

insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity)
 select 'simulation','Saúde','Jabaquara',m,'TEST-212B',tstzrange(now()-interval '1 day',now()+interval '1 day') from unnest(array['pix','cash','tips','withdrawal'])m;
select tests.authenticate_as('client_a');
insert into refs values('order',public.ride_open_payment_order(pg_temp.ref('leg1'),'pix'));
select throws_ok($$select public.ride_open_payment_order(pg_temp.ref('leg2'),'cash')$$,'P0001','ride_fleet_receiving_required','a PSP approval does not authorize a driver to collect fleet cash');
insert into refs values('legacy_order',public.ride_open_payment_order(pg_temp.ref('leg4'),'pix'));
select tests.clear_authentication();
-- Model an existing unassigned order marked by the additive migration.
update private.ride_order_plans set receiving_legacy=true where leg_id=pg_temp.ref('leg4');
update public.ride_legs set driver_id=tests.uid('provider_c'),status='accepted' where id=pg_temp.ref('leg4');
select ok((select beneficiary='driver' and legacy from private.ride_leg_receiving where leg_id=pg_temp.ref('leg4')),'an obligation predating this migration preserves its driver destination');
update public.ride_legs set status='completed' where id in(pg_temp.ref('leg1'),pg_temp.ref('leg2'),pg_temp.ref('leg4'));
update private.ride_sandbox_psp set enabled=true;
insert into private.ride_sandbox_customers values(tests.uid('client_a'),'cus_212b');
insert into private.ride_order_test_wallets values(tests.uid('provider_c'),pg_temp.key('driver-wallet'),pg_temp.key('platform-wallet'),'TEST-212B',now()+interval '1 day');
update private.ride_fleet_receiving_authorizations set valid_until=now()-interval '1 second' where id=pg_temp.key('auth-a');
select tests.authenticate_service();
select throws_ok($$select public.ride_prepare_order_payment(pg_temp.ref('order'),tests.uid('client_a'),'simulation')$$,
 'P0001','ride_feature_disabled','expiry blocks a first send instead of substituting the latest wallet');
select throws_ok($$select public.ride_sandbox_prepare_charge(pg_temp.ref('leg2'),tests.uid('client_a'))$$,
 'P0001','ride_fleet_receiving_required','the old simulation checkout without split cannot bypass fleet receiving');
select tests.clear_authentication();
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
 values(pg_temp.key('wrong-contract'),'simulation',pg_temp.ref('fleet'),pg_temp.key('wallet-a'),'CONTRACT-OTHER','TEST-OWN','TEST-PSP','TEST-FISCAL','TEST-212B',now()+interval '90 days');
select is((select private.ride_fleet_receiving_permission(r) from private.ride_leg_receiving r where leg_id=pg_temp.ref('leg1')),null::uuid,'same wallet with a different contract cannot authorize the old debt');
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
 values(pg_temp.key('renew-a'),'simulation',pg_temp.ref('fleet'),pg_temp.key('wallet-a'),'CONTRACT-A','TEST-OWN','TEST-PSP','TEST-FISCAL','TEST-212B',now()+interval '90 days');
select tests.authenticate_service();
select is(public.ride_prepare_order_payment(pg_temp.ref('order'),tests.uid('client_a'),'simulation')->>'wallet',pg_temp.key('wallet-a')::text,'renewal may authorize only the same frozen wallet and contract');
select is(public.ride_prepare_order_payment(pg_temp.ref('legacy_order'),tests.uid('client_a'),'simulation')->>'wallet',pg_temp.key('driver-wallet')::text,'historical cession marked fleet still keeps its original driver split');
select tests.clear_authentication();
update private.ride_fleet_receiving_authorizations set revoked_at=now(),revoke_reason='TEST stop' where id=pg_temp.key('renew-a');
select tests.authenticate_service();
select is(public.ride_claim_order_send(pg_temp.ref('order'),'simulation'),false,'revocation between prepare and POST blocks issuance');
select is(public.ride_prepare_order_payment(pg_temp.ref('order'),tests.uid('client_a'),'simulation')->>'wallet',pg_temp.key('wallet-a')::text,'retry keeps the original intent even after authorization stops');
select tests.clear_authentication();
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
 values(pg_temp.key('renew-a2'),'simulation',pg_temp.ref('fleet'),pg_temp.key('wallet-a'),'CONTRACT-A','TEST-OWN','TEST-PSP','TEST-FISCAL','TEST-212B',now()+interval '90 days');
select tests.authenticate_service();
select is(public.ride_claim_order_send(pg_temp.ref('order'),'simulation'),true,'fresh permission allows one send to the frozen destination');
select is(public.ride_claim_order_send(pg_temp.ref('order'),'simulation'),false,'lost acknowledgement cannot acquire a second send');
select tests.clear_authentication();
select results_eq($$select fleet_authorization_id,send_authorization_id,beneficiary from private.ride_order_psp where order_id=pg_temp.ref('order')$$,
 $$select pg_temp.key('auth-a'),pg_temp.key('renew-a2'),'fleet'::text$$,'intent preserves original commitment and records the permission used for first send');
select throws_ok($$update private.ride_order_psp set wallet=pg_temp.key('wallet-b') where order_id=pg_temp.ref('order')$$,'P0001','ride_operation_conflict','a provider intent destination is immutable');
select throws_ok($$update private.ride_leg_receiving set wallet_id=pg_temp.key('wallet-b') where leg_id=pg_temp.ref('leg1')$$,'P0001','ride_operation_conflict','the underlying commitment is immutable too');
select tests.authenticate_as('provider_a');
select public.ride_fleet_end_assignment(pg_temp.ref('cession'),pg_temp.key('end'));
select tests.clear_authentication();
select is((select assignment_id from private.ride_leg_receiving where leg_id=pg_temp.ref('leg1')),pg_temp.ref('cession'),'ending the cession cannot rewrite a committed beneficiary');

create function pg_temp.fact(o uuid,amount int,split int,refunded int default 0,returned int default 0) returns jsonb language sql immutable as $$
 select jsonb_build_object('status','paid','payment','pay_212b_'||replace(o::text,'-',''),'customer','cus_212b','amount',amount,'splitCents',split,'pspFee',0,
 'paidToDriver',split,'returnedByDriver',returned,'refunded',refunded,'invoice',null)
$$;
grant execute on function pg_temp.fact(uuid,int,int,int,int) to authenticated,service_role;
select tests.authenticate_service();
select is(public.ride_observe_order_payment(pg_temp.ref('order'),'simulation',pg_temp.fact(pg_temp.ref('order'),3309,3009)),'paid','canonical collection and the exact fleet split settle the original account');
select is(public.ride_observe_order_payment(pg_temp.ref('order'),'simulation',pg_temp.fact(pg_temp.ref('order'),3309,3009)),'paid','duplicate provider observation does not pay twice');
select tests.authenticate_as('client_a');
select is(public.ride_order_receipt(pg_temp.ref('order'))->>'beneficiary','fleet','payer receipt names the actual fare beneficiary');
insert into refs values('tip',public.ride_add_order_component(pg_temp.ref('leg1'),'tip',99,'pix',pg_temp.key('tip')));
select tests.authenticate_service();
select is(public.ride_prepare_order_payment(pg_temp.ref('tip'),tests.uid('client_a'),'simulation')->>'wallet',pg_temp.key('driver-wallet')::text,'PAR-404 tip stays in the individual driver wallet');
select is(public.ride_claim_order_send(pg_temp.ref('tip'),'simulation'),true,'tip uses its own single send permission');
select is(public.ride_observe_order_payment(pg_temp.ref('tip'),'simulation',pg_temp.fact(pg_temp.ref('tip'),99,99)),'paid','the voluntary tip settles separately without another commission');
select tests.clear_authentication();
select results_eq($$select sum(income),sum(paid),sum(fee) from private.ride_driver_book_entries where leg_id=pg_temp.ref('leg1')$$,
 $$select 99::numeric,99::numeric,0::numeric$$,'driver statement includes only personal tips, not fleet revenue or fleet commission');
insert into private.ride_withdrawal_terms(driver_id,environment,wallet,bank_ref,evidence_ref,fee_cents,limit_cents,valid_until,pix_key_type,bank_pix_key,settlement_time)
 values(tests.uid('provider_c'),'simulation',pg_temp.key('driver-wallet'),'TEST BANK','TEST',0,10000,now()+interval '1 day','EVP','example.test','Ensaio');
select is(private.ride_wallet_available(tests.uid('provider_c'),'simulation'),99::bigint,'fleet split does not create a driver withdrawal balance');
select is((select count(*) from private.ride_financial_events where leg_id=pg_temp.ref('leg1') and kind='capture'),2::bigint,'one capture per fare and tip despite replay');
select tests.authenticate_as('provider_a');
select is((select sum((v->>'psp_paid_cents')::int) from jsonb_array_elements(public.ride_fleet_overview(pg_temp.ref('fleet'),null)->'legs') v),3009::bigint,'fleet overview reports confirmed fleet PSP credits without the driver tip');
select tests.authenticate_as('provider_b');
select throws_ok($$select public.ride_fleet_overview(pg_temp.ref('fleet'),null)$$,'P0001','ride_account_role_required','another fleet cannot read receiving amounts');

-- Stopping future sends never prevents a refund of an issued obligation.
select tests.clear_authentication();
update private.ride_fleet_receiving_authorizations set revoked_at=now(),revoke_reason='TEST stop after send' where id=pg_temp.key('renew-a2');
select tests.authenticate_as('client_a');
insert into refs values('refund',public.ride_request_order_review(pg_temp.ref('order'),3309,'Estorno integral documentado',pg_temp.key('refund')));
select tests.authenticate_as('admin');
select public.ride_decide_order_review(pg_temp.ref('refund'),true,'Aprovação do estorno');
select tests.authenticate_service();
select is(public.ride_prepare_order_refund(pg_temp.ref('refund'),tests.uid('admin'),'simulation',300,'REF-212B')->>'wallet',pg_temp.key('wallet-a')::text,'refund uses the original fleet wallet even after revocation');
select is(public.ride_claim_order_refund(pg_temp.ref('refund'),'simulation'),true,'one refund send');
select is(public.ride_claim_order_refund(pg_temp.ref('refund'),'simulation'),false,'no duplicated refund send');
select is(public.ride_observe_order_payment(pg_temp.ref('order'),'simulation',pg_temp.fact(pg_temp.ref('order'),3309,3009,3309,3009)),'paid','canonical full refund and original split return reconcile');
select is(public.ride_observe_order_payment(pg_temp.ref('order'),'simulation',pg_temp.fact(pg_temp.ref('order'),3309,3009,3309,3009)),'paid','refund replay is idempotent');
select tests.clear_authentication();
select is(private.ride_wallet_available(tests.uid('provider_c'),'simulation'),99::bigint,'fleet refund cannot debit the personal driver tip');
select is((select sum(cash_delta::bigint+receivable_delta+processing_expense_delta+benefit_delta-driver_delta-fee_delta) from private.ride_financial_events),0::numeric,'all financial movements retain balanced accounting');

-- Legacy live Pix: the frozen fleet wallet is shared by prepare, retry and reversal.
update private.ride_deployment set environment='live' where singleton;
update private.ride_network set module_enabled=true,monetization_enabled=true where environment='live';
update private.ride_live_finance_release set enabled=true,until_at=now()+interval '1 day',evidence_ref='TEST-212B';
insert into private.ride_tariffs(environment,valid_from,base_cents,km_cents,minute_cents,minimum_cents,commission_bps)
 values('live','2000-01-01Z',450,180,35,1200,1000);
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 select area,'TEST','TEST','TEST',now()+interval '1 day',true,true,true from unnest(array['Saúde','Jabaquara'])area;
insert into private.ride_live_psp_corridors values('Saúde','Jabaquara','TEST-212B',pg_temp.key('live-platform'),now()+interval '1 day');
insert into private.ride_live_psp_customers values(tests.uid('client_a'),'cus_212b_live','TEST-212B',now()+interval '1 day');
insert into private.ride_live_psp_wallets values(tests.uid('provider_d'),pg_temp.key('live-driver'),'TEST-212B',now()+interval '1 day');
select throws_ok($$update private.ride_live_psp_wallets set wallet_id=pg_temp.key('fleet-live') where driver_id=tests.uid('provider_d')$$,
 'P0001','ride_activation_wallet_conflict','later backend onboarding cannot turn a fleet wallet into an individual driver wallet');
select throws_ok($$update private.ride_live_psp_corridors set platform_wallet=pg_temp.key('fleet-live') where origin='Saúde' and destination='Jabaquara'$$,
 'P0001','ride_activation_wallet_conflict','later backend provisioning cannot charge from the receiving fleet wallet');
insert into refs values('live_leg',pg_temp.make_leg(8,'live',tests.uid('provider_d')));
insert into private.ride_fleet_vehicles(id,account_id,vehicle_identifier,category,document_ref,insurance_ref,inspection_ref,vehicle_until,insurance_until,inspection_until,saved_by)
 values(pg_temp.key('live-vehicle'),pg_temp.ref('live_fleet'),'LIVE-212B','sedan','TEST','TEST','TEST',current_date+90,current_date+90,current_date+90,tests.uid('provider_b'));
insert into private.ride_fleet_assignments(id,account_id,vehicle_id,driver_id,cession_ref,beneficiary,period,status,reviewed_by,review_ref,reviewed_at,created_by,request_hash)
 values(pg_temp.key('live-cession'),pg_temp.ref('live_fleet'),pg_temp.key('live-vehicle'),tests.uid('provider_d'),'TEST','fleet',tstzrange(now()-interval '1 day',now()+interval '30 days'),'approved',tests.uid('admin'),'TEST',now(),tests.uid('provider_b'),'\x01');
insert into private.ride_leg_receiving(leg_id,environment,driver_id,beneficiary,account_id,assignment_id,authorization_id,wallet_id)
 values(pg_temp.ref('live_leg'),'live',tests.uid('provider_d'),'fleet',pg_temp.ref('live_fleet'),pg_temp.key('live-cession'),pg_temp.ref('live_auth'),pg_temp.key('fleet-live'));
update public.ride_legs set status='completed' where id=pg_temp.ref('live_leg');
select tests.authenticate_service();
select is(public.ride_live_prepare_charge(pg_temp.ref('live_leg'),tests.uid('client_a'))->>'wallet',pg_temp.key('fleet-live')::text,'legacy live Pix binds the approved fleet recipient');
select is(public.ride_live_claim_send(pg_temp.ref('live_leg')),true,'legacy live acquires only one send');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_ride_activation_disable(pg_temp.key('stop-live'),'fleet_receiving',pg_temp.target()||jsonb_build_object('authorization_id',pg_temp.ref('live_auth')),'Parar novos recebimentos')$$,
 'one finance administrator can revoke the exact receiving authorization');
select tests.authenticate_service();
select is(public.ride_live_claim_send(pg_temp.ref('live_leg')),false,'an issued intent cannot send again after stop');
select is(public.ride_live_prepare_charge(pg_temp.ref('live_leg'),tests.uid('client_a'))->>'wallet',pg_temp.key('fleet-live')::text,'legacy retry preserves original wallet after stop');
select is(public.ride_live_observe_charge(pg_temp.ref('live_leg'),'pay_212b_live','cus_212b_live',3309,'paid',0,null,0,3009,3009,0,null)->>'state','paid','canonical legacy credit still reconciles after stop');
select is(public.ride_live_observe_charge(pg_temp.ref('live_leg'),'pay_212b_live','cus_212b_live',3309,'paid',3309,null,0,3009,0,3009,null)->>'state','refunded','legacy full refund reverses the frozen split after stop');
select tests.clear_authentication();
select is((select driver_balance_cents from private.ride_financial_balances where leg_id=pg_temp.ref('live_leg')),0::bigint,'legacy fleet payable closes exactly once');
select is((select sum(income) from private.ride_driver_book_entries where leg_id=pg_temp.ref('live_leg')),0::numeric,'legacy fleet earnings are absent from personal driver income');

-- Receiving configuration alone must not strand a fleet when its owner erases an unused account.
update private.ride_deployment set environment='simulation' where singleton;
select tests.create_user('fleet_unused');
select tests.authenticate_as('fleet_unused');
insert into refs values('unused_fleet',public.ride_create_fleet('Unused fleet',pg_temp.key('unused')));
select tests.clear_authentication();
insert into private.ride_fleet_receiving_authorizations(id,environment,account_id,wallet_id,contract_ref,ownership_ref,psp_ref,fiscal_ref,evidence_ref,valid_until)
 values(pg_temp.key('unused-auth'),'simulation',pg_temp.ref('unused_fleet'),pg_temp.key('unused-wallet'),'TEST','TEST-OWN','TEST-PSP','TEST-FISCAL','TEST',now()+interval '1 day');
select throws_ok($$delete from private.ride_fleet_receiving_authorizations where id=pg_temp.key('unused-auth')$$,
 'P0001','ride_operation_conflict','even unused receiving evidence cannot be silently deleted while its account exists');
select tests.authenticate_as('fleet_unused');
select lives_ok($$select public.anonymize_user(tests.uid('fleet_unused'))$$,'unused fleet owner can erase their account with receiving configuration present');
select tests.clear_authentication();
select ok(not exists(select from private.ride_accounts where id=pg_temp.ref('unused_fleet'))
 and not exists(select from private.ride_fleet_receiving_authorizations where id=pg_temp.key('unused-auth')),'unused account and receiving configuration are purged together');
select * from finish();
rollback;
