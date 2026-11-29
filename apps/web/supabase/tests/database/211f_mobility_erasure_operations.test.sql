-- Operational follow-up for a deleted account's unsettled obligations; no identity or
-- route is added to the general queue and no manual support outcome can settle money.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('backup_211f');
select tests.create_user('offduty_211f');
insert into public.admins(user_id) values(tests.uid('backup_211f')),(tests.uid('offduty_211f'));
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
update private.ride_av_zones set open_from=null,open_until=null where environment='simulation';
create temp table t(k text primary key,id uuid not null);
grant all on t to authenticated,anon,service_role;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('211f:'||p)::uuid$$;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.queue() returns jsonb language sql stable as $$
 select coalesce(jsonb_agg(v),'[]') from jsonb_array_elements(public.admin_ride_support_queue()) v where v->>'kind'='ride_modality_deletion_review'$$;
create function pg_temp.item(p text) returns jsonb language sql stable as $$
 select v from jsonb_array_elements(pg_temp.queue()) v where v#>>'{erasure,modality}'=p$$;
grant execute on function pg_temp.key(text),pg_temp.id(text),pg_temp.queue(),pg_temp.item(text) to authenticated,anon,service_role;
insert into private.ride_pilot(id,period,approved_ref,budget_cents)
 values(pg_temp.key('pilot'),tstzrange(now()-interval '3 hours',now()+interval '1 day'),'TEST-211F',1000000);
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id)
 values(pg_temp.key('coverage'),pg_temp.key('pilot'),tstzrange(now()-interval '2 hours',now()+interval '2 hours'),tests.uid('admin'),tests.uid('backup_211f'));
insert into private.ride_support_channels values(pg_temp.key('coverage'),'email','plantao@example.test','Equipe fictícia','TEST-211F');
select tests.authenticate_as('admin');
select public.admin_save_ride_rental_offer(pg_temp.key('offer'),md5('ride_rental:partner:ensaio')::uuid,'sedan','Saúde','Jabaquara',
 now()+interval '1 hour',now()+interval '1 day',2,30000,100000,'full_to_full','Cobertura fictícia',10,true);
select tests.authenticate_as('client_a');
insert into t values('transit',(public.ride_transit_request(pg_temp.key('transit'),'bike',md5('o17-e6c:operadora')::uuid,'Saúde')->>'id')::uuid);
insert into t values('rental',(public.ride_book_rental(pg_temp.key('offer'),5,pg_temp.key('rental'))->>'id')::uuid);
insert into t values('av',(public.ride_av_request('Saúde','Vila Mariana',null,pg_temp.key('av'))->>'id')::uuid);
select public.ride_av_confirm(pg_temp.id('av'),true,pg_temp.key('av_confirm'));
select tests.authenticate_service();
select public.ride_transit_operator_confirm(pg_temp.id('transit'),md5('o17-e6c:operadora')::uuid,'REF-211F-PRIVATE',1200);
select public.ride_av_partner_event(md5('ride_av:partner:ensaio')::uuid,'211f-stop',pg_temp.id('av'),'safe_stop',now(),'PRIVATE NOTE 211F');
select tests.authenticate_as('admin');
select public.admin_advance_ride_rental(pg_temp.id('rental'),'confirm',pg_temp.key('rental_confirm'));
select public.admin_advance_ride_rental(pg_temp.id('rental'),'pickup',pg_temp.key('rental_pickup'),null,null,true);
select tests.clear_authentication();
select public.anonymize_user(tests.uid('client_a'));
insert into t select 'review_'||(payload->>'modality'),id from public.support_tasks where kind='ride_modality_deletion_review';

select tests.authenticate_anon();
select throws_ok($$select public.admin_ride_support_queue()$$,'42501',null,'anonymous cannot read operational erasure');
select tests.authenticate_service();
select throws_ok($$select public.admin_ride_support_queue()$$,'42501',null,'service role has no general operator queue');
select tests.authenticate_as('client_b');
select throws_ok($$select public.admin_ride_support_queue()$$,'P0001','not_allowed','ordinary account cannot list opaque records');
select throws_ok($$select public.admin_ride_support_action(pg_temp.id('review_rental'),'claim',null)$$,'P0001','not_allowed','ordinary account cannot claim an erasure');
select tests.authenticate_as('offduty_211f');
select is(jsonb_array_length(pg_temp.queue()),3,'operation sees all three pending obligations');
select ok(not (pg_temp.item('rental')->>'can_claim')::boolean,'off-duty administrator cannot take responsibility');
select throws_ok($$select public.admin_ride_support_action(pg_temp.id('review_rental'),'claim',null)$$,'P0001','ride_support_off_duty','off-duty claim is rejected');
select tests.authenticate_as('admin');
select is(pg_temp.item('transit')#>>'{erasure,obligation}','operator_pending','queue states that the operator must end use');
select is(pg_temp.item('rental')#>>'{erasure,obligation}','rental_pending','queue states that rental and deposit are still open');
select is(pg_temp.item('autonomous')#>>'{erasure,obligation}','remote_support_pending','queue states the unresolved safe stop');
select ok(pg_temp.queue()::text !~ 'Saúde|Jabaquara|Vila Mariana|REF-211F-PRIVATE|PRIVATE NOTE 211F|cents|passenger|renter|licence|contract_ref',
 'general queue exposes no route, personal declaration, money, or partner evidence');
select ok(pg_temp.queue()::text not like '%'||tests.uid('client_a')::text||'%','erased subject identifier is excluded');
select ok(not (pg_temp.item('rental')->>'can_resolve')::boolean,'generic close action is never advertised');
select public.admin_ride_support_action(pg_temp.id('review_rental'),'claim',null);
select is(public.admin_ride_support_action(pg_temp.id('review_rental'),'claim',null),pg_temp.id('review_rental'),'claim retry is idempotent');
select ok((pg_temp.item('rental')->>'can_reconcile')::boolean,'assigned on-duty operator can check reconciliation');
select throws_ok($$select public.admin_ride_support_action(pg_temp.id('review_rental'),'resolve','cost_reviewed')$$,'P0001','invalid_input',
 'ordinary support result cannot declare a deposit settled');
select public.admin_ride_support_action(pg_temp.id('review_rental'),'reconcile',null);
select is(pg_temp.item('rental')->>'resolved_at',null::text,'checking an open obligation does not close the review');
select tests.authenticate_as('backup_211f');
select throws_ok($$select public.admin_ride_support_action(pg_temp.id('review_rental'),'claim',null)$$,'P0001','ride_support_claimed','another on-duty operator cannot steal the claim');
select throws_ok($$select public.admin_ride_support_action(pg_temp.id('review_rental'),'reconcile',null)$$,'P0001','ride_support_not_owner','only the assigned operator can check');

-- Same row in a different deployment cannot be exposed or operated through its old protocol.
select tests.clear_authentication();
update private.ride_rental_bookings set environment='live' where id=pg_temp.id('rental');
update public.support_tasks set payload=jsonb_set(payload,'{environment}','"live"') where id=pg_temp.id('review_rental');
select tests.authenticate_as('admin');
select is(pg_temp.item('rental'),null::jsonb,'queue omits the other environment');
select throws_ok($$select public.admin_ride_support_action(pg_temp.id('review_rental'),'reconcile',null)$$,'P0001','not_allowed','known protocol cannot cross environments');
select tests.clear_authentication();
update private.ride_rental_bookings set environment='simulation' where id=pg_temp.id('rental');
update public.support_tasks set payload=jsonb_set(payload,'{environment}','"simulation"') where id=pg_temp.id('review_rental');

-- The normal rental and partner workflows settle their obligations; a check only purges
-- eligible data. A completed AV trip still waits until remote support closes.
select tests.authenticate_as('admin');
select public.admin_advance_ride_rental(pg_temp.id('rental'),'return',pg_temp.key('return'),0);
select public.admin_advance_ride_rental(pg_temp.id('rental'),'return_deposit',pg_temp.key('deposit'),0);
select public.admin_advance_ride_rental(pg_temp.id('rental'),'close',pg_temp.key('close'));
select is(pg_temp.item('rental')#>>'{erasure,obligation}','ready','settled rental is ready for erasure');
select public.admin_ride_support_action(pg_temp.id('review_rental'),'reconcile',null);
select is(pg_temp.item('rental')#>>'{erasure,obligation}','erased','check completes only eligible erasure');
select ok(pg_temp.item('rental')->>'resolved_at' is not null,'settled rental review closes');
select public.admin_ride_support_action(pg_temp.id('review_rental'),'reconcile',null);
select public.admin_ride_support_action(pg_temp.id('review_transit'),'claim',null);
select public.admin_ride_support_action(pg_temp.id('review_autonomous'),'claim',null);
select tests.authenticate_service();
select public.ride_transit_operator_end(pg_temp.id('transit'),md5('o17-e6c:operadora')::uuid,1300);
select public.ride_av_partner_event(md5('ride_av:partner:ensaio')::uuid,'211f-completed',pg_temp.id('av'),'completed',now(),null);
select tests.authenticate_as('admin');
select public.admin_ride_support_action(pg_temp.id('review_transit'),'reconcile',null);
select is(pg_temp.item('transit')#>>'{erasure,obligation}','erased','operator reconciliation allows erasure');
select is(pg_temp.item('autonomous')->>'resolved_at',null::text,'AV support hold survives the trip ending');
select public.admin_resolve_ride_av_support(pg_temp.id('av'),'assisted');
select public.admin_ride_support_action(pg_temp.id('review_autonomous'),'reconcile',null);
select is(pg_temp.item('autonomous')#>>'{erasure,obligation}','erased','AV review closes after both trip and support');
select tests.clear_authentication();
select ok(not exists(select from pg_proc p where p.oid in (
 'private.ride_modality_erasure_queue(uuid,uuid)'::regprocedure,
 'private.ride_support_queue_before_modality_erasure()'::regprocedure,
 'private.ride_support_action_before_modality_erasure(uuid,text,text)'::regprocedure)
 and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
 or has_function_privilege('service_role',p.oid,'execute'))),'private projections and prior actions are not directly callable');
select finish();
rollback;
