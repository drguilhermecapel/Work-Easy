-- PAR-508 legacy live Pix, in its own transaction: pin the deployment before
-- creating any driver, route or quote. All references and provider facts are synthetic.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('fleet_finance_b');
insert into public.admins(user_id) values(tests.uid('fleet_finance_b'));
create temp table refs(k text primary key,id uuid not null);
grant select,insert on refs to authenticated,service_role;
create function pg_temp.ref(k text) returns uuid language sql stable as $$select r.id from refs r where r.k=$1$$;
create function pg_temp.key(k text) returns uuid language sql immutable as $$select md5('212b2:'||k)::uuid$$;
create function pg_temp.target() returns jsonb language sql stable as $$select jsonb_build_object('account_id',pg_temp.ref('live_fleet'))$$;
create function pg_temp.terms() returns jsonb language sql immutable as $$
 select jsonb_build_object('wallet_id',pg_temp.key('fleet-live'),'contract_ref','CTR-212B2-001',
 'ownership_ref','TIT-212B2-001','psp_ref','PSP-212B2-001','fiscal_ref','FIS-212B2-001')
$$;
grant execute on function pg_temp.ref(text),pg_temp.key(text),pg_temp.target(),pg_temp.terms() to authenticated,service_role;
-- Account onboarding does not pin the deployment. The same four-eyes path as
-- the console approves the live receiver before this fixture starts transport.
update private.ride_network set module_enabled=true where environment='simulation';
select tests.authenticate_as('provider_b');
insert into refs values('live_fleet',public.ride_create_fleet('Frota live 212B2',pg_temp.key('live_fleet')));
select tests.authenticate_as('admin');
select public.admin_verify_ride_account(pg_temp.ref('live_fleet'),'CTR-212B2-LIVE',now()+interval '90 days');
select tests.clear_authentication();
update private.ride_accounts set environment='live' where id=pg_temp.ref('live_fleet');
select tests.authenticate_as('admin');
insert into refs select 'proposal',(public.admin_ride_activation_propose(pg_temp.key('proposal'),'fleet_receiving',pg_temp.target(),pg_temp.terms(),'EV-212B2-001',now()+interval '60 days')->>'id')::uuid;
select tests.authenticate_as('fleet_finance_b');
select is(public.admin_ride_activation_decide(pg_temp.key('approve'),pg_temp.ref('proposal'),true,null)->>'status','approved','two independent administrators approve the original live fleet wallet');
select tests.clear_authentication();
insert into refs select 'live_auth',id from private.ride_fleet_receiving_authorizations where proposal_id=pg_temp.ref('proposal');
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
  payer_id,driver_id,tariff_id,status,environment,source_quote_id,quote_seq)
 select r.id,1,'Saúde','Jabaquara',now()+make_interval(hours=>n),18,tstzrange(now()+make_interval(hours=>n),now()+make_interval(hours=>n,mins=>18)),
  3309,300,300,3009,tests.uid('client_a'),d,q.tariff_id,case when d is null then 'requested' else 'accepted' end,e,q.id,1
 from q join r on q.id=r.quote_id returning id into leg;
 return leg;
end $$;
-- Legacy live Pix: the frozen fleet wallet is shared by prepare, retry and reversal.
update private.ride_deployment set environment='live' where singleton;
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
 values(tests.uid('provider_d'),'live','sedan','approved',current_date+90,tests.uid('admin'),true);
-- The financial fixture retains the same live receipt and staffed pilot guards
-- as 152_ride_live_checkout. Their validity covers this leg's full eight-hour lead time.
insert into private.ride_receipt_policy values('live','TEST-212B2-RECEIPT',7,true,now()+interval '1 day');
update private.ride_signal_settings set location_enabled=true;
insert into private.ride_driver_credentials(driver_id,vehicle_identifier,vehicle_category,driver_document_ref,vehicle_document_ref,insurance_ref,
 driver_until,vehicle_until,insurance_until,inspected_by,public_driver_name,public_driver_number,vehicle_plate,vehicle_model)
 values(tests.uid('provider_d'),'LIVE-212B','sedan','TEST-212B2-DOC','TEST-212B2-VEH','TEST-212B2-INS',current_date+90,current_date+90,current_date+90,
 tests.uid('admin'),'Fixture 212B2','TEST-212B2','XXX0A00','Fixture');
with pilot as (
 insert into private.ride_pilot(period,approved_ref,budget_cents)
 values(tstzrange(now()-interval '1 hour',now()+interval '24 hours'),'TEST-212B2-PILOT',3309) returning id,period
), coverage as (
 insert into private.ride_coverage(pilot,period,lead_id,backup_id)
 select id,period,tests.uid('admin'),tests.uid('fleet_finance_b') from pilot returning id
)
insert into private.ride_support_channels(coverage_id,channel,address,team,verified_ref)
 select id,'email','plantao@example.test','Equipe de ensaio','TEST-212B2-CHANNEL' from coverage;
update private.ride_network set module_enabled=true,monetization_enabled=true where environment='live';
update private.ride_live_finance_release set enabled=true,until_at=now()+interval '1 day',evidence_ref='TEST-212B';
insert into private.ride_tariffs(environment,valid_from,base_cents,km_cents,minute_cents,minimum_cents,commission_bps)
 values('live','2000-01-01Z',450,180,35,1200,1000);
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 select area,'TEST','TEST','TEST',now()+interval '1 day',true,true,true from unnest(array['Saúde','Jabaquara'])area;
insert into private.ride_live_psp_corridors values('Saúde','Jabaquara','TEST-212B',pg_temp.key('live-platform'),now()+interval '1 day');
insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity)
 values('live','Saúde','Jabaquara','pix','TEST-212B',tstzrange(now(),now()+interval '1 day'));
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

select * from finish();
rollback;
