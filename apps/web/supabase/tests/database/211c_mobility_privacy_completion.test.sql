-- Personal export and erasure of PAR-605/607/608/609. Real public RPCs, two independent
-- accounts, an operator obligation and a remote-support hold. All data is synthetic.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
update private.ride_av_zones set open_from=null,open_until=null where environment='simulation';
create temp table t(k text primary key,id uuid not null);
create temp table x(k text primary key,data jsonb not null);
grant all on t,x to authenticated,anon,service_role;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('211c:'||p)::uuid$$;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.data(p text) returns jsonb language sql stable as $$select data from x where k=p$$;
create function pg_temp.op() returns uuid language sql immutable as $$select md5('o17-e6c:operadora')::uuid$$;
create function pg_temp.av_partner() returns uuid language sql immutable as $$select md5('ride_av:partner:ensaio')::uuid$$;
grant execute on function pg_temp.key(text),pg_temp.id(text),pg_temp.data(text),pg_temp.op(),pg_temp.av_partner() to authenticated,anon,service_role;

-- Public surface stays own-session only; no privileged old implementation is reachable.
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace
 and (p.proname like '%before_privacy' or p.proname in ('purge_ride_modality_erasure','request_ride_modality_erasure',
  'erase_additional_ride_modalities','guard_erased_ride_rental','ride_export_before_new_modalities',
  'ride_rental_replay','ride_av_apply_event','purge_ride_safety',
  'ride_av_apply_event_before_erasure','purge_ride_safety_before_new_modalities'))
 and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
   or has_function_privilege('service_role',p.oid,'execute'))),0,'no API role can call an old mutation, erasure or export helper');
select ok((select reloptions @> array['security_invoker=true'] from pg_class where oid='public.my_ride_data_export'::regclass),
 'account-download view keeps security_invoker');
select is((select array_agg(command order by command) from cron.job where command like '%purge_ride_safety%'),
 array['select private.purge_ride_safety()'],'retention reuses the existing job');
select tests.authenticate_anon();
select throws_ok($$select public.ride_export_my_data()$$,'42501',null,'anonymous caller cannot export');
select throws_ok($$select private.request_ride_modality_erasure('00000000-0000-0000-0000-000000000001'::uuid)$$,
 '42501',null,'anonymous caller cannot request erasure for an arbitrary account');
select throws_ok($$select private.purge_ride_modality_erasure()$$,'42501',null,'anonymous caller cannot purge mobility records');
select tests.authenticate_as('client_a');
select throws_ok($$select private.request_ride_modality_erasure('00000000-0000-0000-0000-000000000001'::uuid)$$,
 '42501',null,'authenticated caller cannot bypass account erasure authorization');
select throws_ok($$select private.purge_ride_safety()$$,'42501',null,'authenticated caller cannot run the retention job');
select throws_ok($$select private.ride_av_apply_event(null::uuid,'denied',null::uuid,'completed',now(),null,'partner')$$,
 '42501',null,'authenticated caller cannot impersonate an autonomous partner through its helper');
select tests.authenticate_service();
select throws_ok($$select public.ride_export_my_data()$$,'42501',null,'service key cannot select an arbitrary personal export');
select throws_ok($$select private.request_ride_modality_erasure('00000000-0000-0000-0000-000000000001'::uuid)$$,
 '42501',null,'service role cannot call owner-only erasure');
select throws_ok($$select private.purge_ride_modality_erasure()$$,'42501',null,'service role cannot run the private cleanup helper');
select tests.clear_authentication();

-- A rental offer can be picked up now (two-hour pickup window), without wall-clock assumptions.
select tests.authenticate_as('admin');
select public.admin_save_ride_rental_offer(pg_temp.key('offer'),md5('ride_rental:partner:ensaio')::uuid,'sedan','Saúde','Jabaquara',
 now()+interval '1 hour',now()+interval '1 day',2,30000,100000,'full_to_full','Cobertura fictícia 211c',10,true);
select tests.authenticate_as('client_a');
insert into t values('pool_a',(public.ride_pool_request('shared','Saúde','Jabaquara',now()+interval '1 day',1,15,0,1000000,pg_temp.key('pool_a'))->>'id')::uuid);
insert into t values('transit_pending',(public.ride_transit_request(pg_temp.key('transit_pending'),'scooter',pg_temp.op(),'Saúde')->>'id')::uuid);
insert into t values('transit_active',(public.ride_transit_request(pg_temp.key('transit_active'),'bike',pg_temp.op(),'Saúde')->>'id')::uuid);
insert into t values('rental_active',(public.ride_book_rental(pg_temp.key('offer'),5,pg_temp.key('rental_active'))->>'id')::uuid);
insert into t values('rental_closed',(public.ride_book_rental(pg_temp.key('offer'),6,pg_temp.key('rental_closed'))->>'id')::uuid);
insert into t values('rental_pending',(public.ride_book_rental(pg_temp.key('offer'),7,pg_temp.key('rental_pending'))->>'id')::uuid);
insert into t values('av_pending',(public.ride_av_request('Saúde','Vila Mariana',null,pg_temp.key('av_pending'))->>'id')::uuid);
insert into t values('av_active',(public.ride_av_request('Saúde','Vila Mariana',null,pg_temp.key('av_active'))->>'id')::uuid);
insert into t values('av_closed',(public.ride_av_request('Saúde','Vila Mariana',null,pg_temp.key('av_closed'))->>'id')::uuid);
select public.ride_av_confirm(pg_temp.id('av_active'),true,pg_temp.key('av_active_confirm'));
select public.ride_av_confirm(pg_temp.id('av_closed'),true,pg_temp.key('av_closed_confirm'));
select tests.authenticate_as('client_b');
insert into t values('pool_b',(public.ride_pool_request('shared','Vila Mariana','Jabaquara',now()+interval '1 day',1,15,0,1000000,pg_temp.key('pool_b'))->>'id')::uuid);
insert into t values('transit_b',(public.ride_transit_request(pg_temp.key('transit_b'),'bike',pg_temp.op(),'Saúde')->>'id')::uuid);
insert into t values('rental_b',(public.ride_book_rental(pg_temp.key('offer'),8,pg_temp.key('rental_b'))->>'id')::uuid);
insert into t values('av_b',(public.ride_av_request('Vila Mariana','Saúde',null,pg_temp.key('av_b'))->>'id')::uuid);
select tests.authenticate_service();
select public.ride_transit_operator_confirm(pg_temp.id('transit_active'),pg_temp.op(),'CONF-211c-PRIVATE',1200);
select public.ride_av_partner_event(pg_temp.av_partner(),'211c-stop',pg_temp.id('av_active'),'safe_stop',now(),'nota de suporte privada 211c');
select public.ride_av_partner_event(pg_temp.av_partner(),'211c-closed',pg_temp.id('av_closed'),'completed',now(),'nota terminal privada 211c');
select tests.authenticate_as('admin');
select public.admin_advance_ride_rental(pg_temp.id('rental_active'),'confirm',pg_temp.key('rental_active_confirm'));
select public.admin_advance_ride_rental(pg_temp.id('rental_active'),'pickup',pg_temp.key('rental_active_pickup'),null,null,true);
select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'confirm',pg_temp.key('rental_closed_confirm'));
select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'pickup',pg_temp.key('rental_closed_pickup'),null,null,true);
select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'return',pg_temp.key('rental_closed_return'),0);
select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'return_deposit',pg_temp.key('rental_closed_deposit'),0,'nota da locadora privada 211c');
select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'close',pg_temp.key('rental_closed_close'));
select tests.clear_authentication();

-- Export includes only the subject's side, even when business gates are closed.
update private.ride_network set module_enabled=false where environment='simulation';
select tests.authenticate_as('client_a');
insert into x values('a',public.ride_export_my_data());
select is(jsonb_array_length(pg_temp.data('a')->'pool_requests'),1,'exports the own shared request');
select is(jsonb_array_length(pg_temp.data('a')->'transit_requests'),2,'exports both own operator requests');
select is(jsonb_array_length(pg_temp.data('a')->'rentals'),3,'exports pending, active and closed own rentals');
select is(jsonb_array_length(pg_temp.data('a')->'autonomous_trips'),3,'exports pending, active and closed own autonomous trips');
select is(pg_temp.data('a')#>>'{pool_requests,0,origin}','Saúde','shared export contains the own pickup');
select ok((pg_temp.data('a')->'pool_requests')::text not like '%Vila Mariana%','shared export has no other passenger pickup');
select ok(pg_temp.data('a')::text not like '%'||pg_temp.id('pool_b')::text||'%'
 and pg_temp.data('a')::text not like '%'||pg_temp.id('transit_b')::text||'%'
 and pg_temp.data('a')::text not like '%'||pg_temp.id('rental_b')::text||'%'
 and pg_temp.data('a')::text not like '%'||pg_temp.id('av_b')::text||'%','no record of the other account leaks');
select ok((pg_temp.data('a')->'pool_requests')::text not like '%operation_key%'
 and (pg_temp.data('a')->'transit_requests')::text not like '%CONF-211c-PRIVATE%'
 and (pg_temp.data('a')->'rentals')::text not like '%contract_ref%'
 and (pg_temp.data('a')->'autonomous_trips')::text not like '%authorization_ref%','no integration credential, operation key or evidence reference is exported');
select ok(pg_temp.data('a')::text not like '%nota de suporte privada 211c%'
 and pg_temp.data('a')::text not like '%nota da locadora privada 211c%','private operator and support notes are not in the export');
select is((select mobility from public.my_ride_data_export),pg_temp.data('a'),'account-export view reaches the new projection');
select tests.authenticate_as('client_b');
insert into x values('b',public.ride_export_my_data());
select is(jsonb_array_length(pg_temp.data('b')->'pool_requests'),1,'the other account exports its own shared request');
select is(jsonb_array_length(pg_temp.data('b')->'transit_requests'),1,'the other account exports its own operator request');
select is(jsonb_array_length(pg_temp.data('b')->'rentals'),1,'the other account exports its own rental');
select is(jsonb_array_length(pg_temp.data('b')->'autonomous_trips'),1,'the other account exports its own autonomous trip');
select tests.authenticate_as('admin');
select ok(public.ride_export_my_data()->'pool_requests'='[]'::jsonb
 and public.ride_export_my_data()->'transit_requests'='[]'::jsonb
 and public.ride_export_my_data()->'rentals'='[]'::jsonb
 and public.ride_export_my_data()->'autonomous_trips'='[]'::jsonb,'administrator receives no expanded personal export');
select tests.clear_authentication();
update private.ride_network set module_enabled=true where environment='simulation';

-- Logical deletion keeps obligations; it cannot invent a returned deposit or a safe arrival.
select lives_ok($$select public.anonymize_user(tests.uid('client_a'))$$,'normal account erasure handles every new modality');
select is((select count(*)::int from private.ride_pool_requests where passenger_id=tests.uid('client_a')),0,'shared requests are erased by their existing policy');
select is((select count(*)::int from private.ride_pool_events where actor_id=tests.uid('client_a')),0,'shared events no longer identify the deleted passenger');
select is((select status from private.ride_transit_requests where id=pg_temp.id('transit_pending')),'cancelled','unconfirmed operator request is cancelled');
select ok((select passenger_id is null from private.ride_transit_requests where id=pg_temp.id('transit_pending')),'cancelled request loses the subject key immediately');
select ok((select status='in_use' and passenger_id=tests.uid('client_a') and erasure_requested_at is not null
 from private.ride_transit_requests where id=pg_temp.id('transit_active')),'actual operator use stays open pending reconciliation');
select ok((select state='picked_up' and renter_id=tests.uid('client_a') and deposit_cents=100000 and retained_cents is null
 from private.ride_rental_bookings where id=pg_temp.id('rental_active')),'ongoing rental and unsettled deposit remain intact');
select ok((select renter_id is null and licence_years is null and resolution_note is null and returned_cents=100000
 from private.ride_rental_bookings where id=pg_temp.id('rental_closed')),'closed rental loses personal declarations, not reconciled money');
select ok((select state='declined' and passenger_id is null and origin='[removido]' and destination='[removido]'
 from private.ride_av_trips where id=pg_temp.id('av_pending')),'unconfirmed autonomous request is withdrawn and minimized');
select ok((select state='safe_stop' and passenger_id=tests.uid('client_a') and origin='Saúde'
 from private.ride_av_trips where id=pg_temp.id('av_active')),'active safe stop preserves operational evidence for human support');
select ok((select passenger_id is null and origin='[removido]' from private.ride_av_trips where id=pg_temp.id('av_closed')),'finished autonomous trip loses the passenger and itinerary');
select ok((select note is null and note_digest is not null from private.ride_av_events where event_id='211c-closed'),'finished partner note is replaced by a private replay digest');
select ok(not exists(select from private.ride_av_actions where trip_id=pg_temp.id('av_closed')
 and (actor_id is not null or data ? 'origin' or data ? 'destination')),'finished autonomous actions retain no actor or raw route');
select is((select count(*)::int from public.support_tasks where kind='ride_modality_deletion_review' and resolved_at is null),4,
 'operator use, two open rentals and the autonomous trip receive review tasks');
select ok(not exists(select from public.support_tasks where kind='ride_modality_deletion_review'
 and (payload ? 'user_id' or payload::text like '%'||tests.uid('client_a')::text||'%')),'review tasks contain record references without personal identity');
select private.request_ride_modality_erasure(tests.uid('client_a'));
select is((select count(*)::int from public.support_tasks where kind='ride_modality_deletion_review'),4,'repeated erasure never duplicates review tasks');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_advance_ride_rental(pg_temp.id('rental_pending'),'confirm',pg_temp.key('late_confirm'))$$,
 'P0001','not_allowed','deletion cannot be followed by confirmation of a new rental obligation');
select tests.authenticate_as('client_b');
select is(public.ride_export_my_data()->'transit_requests',pg_temp.data('b')->'transit_requests','another passenger operator request is unchanged');
select is(public.ride_export_my_data()->'rentals',pg_temp.data('b')->'rentals','another renter contract is unchanged');
select is(public.ride_export_my_data()->'autonomous_trips',pg_temp.data('b')->'autonomous_trips','another autonomous trip is unchanged');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_export_my_data()$$,'P0001','not_allowed','deleted account token cannot export');
select throws_ok($$select public.ride_pool_request('shared','Saúde','Jabaquara',now()+interval '1 day',1,15,0,1000000,pg_temp.key('late_pool'))$$,
 'P0001','not_allowed','deleted account cannot recreate a shared request');
select throws_ok($$select public.ride_transit_request(pg_temp.key('late_transit'),'bike',pg_temp.op(),'Saúde')$$,
 'P0001','not_allowed','deleted account cannot recreate an operator request');
select throws_ok($$select public.ride_book_rental(pg_temp.key('offer'),5,pg_temp.key('late_rental'))$$,
 'P0001','not_allowed','deleted account cannot recreate a rental');
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',null,pg_temp.key('late_av'))$$,
 'P0001','not_allowed','deleted account cannot recreate an autonomous trip');

-- Operator reconciliation remains possible after account deletion. The existing job
-- then finishes data minimization, without changing reconciled amounts or references.
select tests.authenticate_service();
select public.ride_transit_operator_end(pg_temp.id('transit_active'),pg_temp.op(),1400);
select public.ride_av_partner_event(pg_temp.av_partner(),'211c-active-completed',pg_temp.id('av_active'),'completed',now(),'nota final privada 211c');
select tests.authenticate_as('admin');
select public.admin_advance_ride_rental(pg_temp.id('rental_active'),'return',pg_temp.key('rental_active_return'),0);
select public.admin_advance_ride_rental(pg_temp.id('rental_active'),'return_deposit',pg_temp.key('rental_active_deposit'),0);
select public.admin_advance_ride_rental(pg_temp.id('rental_active'),'close',pg_temp.key('rental_active_close'));
select public.admin_advance_ride_rental(pg_temp.id('rental_pending'),'unavailable',pg_temp.key('rental_pending_unavailable'));
select public.admin_advance_ride_rental(pg_temp.id('rental_pending'),'close',pg_temp.key('rental_pending_close'));
select tests.clear_authentication();
select private.purge_ride_modality_erasure();
select ok((select passenger_id is null and stated_cents=1400 and confirmation_ref='CONF-211c-PRIVATE'
 from private.ride_transit_requests where id=pg_temp.id('transit_active')),'operator settlement is retained without its former passenger');
select ok((select renter_id is null and returned_cents=100000 and state='closed'
 from private.ride_rental_bookings where id=pg_temp.id('rental_active')),'rental erasure finishes only after the deposit and contract close');
select ok((select passenger_id=tests.uid('client_a') from private.ride_av_trips where id=pg_temp.id('av_active')),
 'partner completion alone cannot erase unresolved remote-support evidence');
select is((select count(*)::int from public.support_tasks where kind='ride_modality_deletion_review' and resolved_at is null),1,
 'only the unresolved remote-support review remains open');

-- Resolve the actual remote-support case through the on-duty administrator.
select tests.create_user('support_backup_211c');
insert into public.admins(user_id) values(tests.uid('support_backup_211c'));
insert into private.ride_pilot(id,period,approved_ref,budget_cents) values(pg_temp.key('pilot'),tstzrange(now()-interval '3 hours',now()+interval '1 day'),'fixture-211c',10000);
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id) values(pg_temp.key('coverage'),pg_temp.key('pilot'),
 tstzrange(now()-interval '2 hours',now()+interval '2 hours'),tests.uid('admin'),tests.uid('support_backup_211c'));
insert into private.ride_support_channels values(pg_temp.key('coverage'),'email','plantao@example.test','Equipe fictícia','TEST-211c');
select tests.authenticate_as('admin');
select public.admin_resolve_ride_av_support(pg_temp.id('av_active'),'assisted');
select tests.clear_authentication();
select private.purge_ride_modality_erasure();
select ok((select passenger_id is null and origin='[removido]' from private.ride_av_trips where id=pg_temp.id('av_active')),
 'autonomous erasure finishes after the trip and support case both close');
select is((select count(*)::int from public.support_tasks where kind='ride_modality_deletion_review' and resolved_at is null),0,
 'all data-erasure reviews are settled after their underlying obligations');

-- Replays after free-text erasure still distinguish the original event from a changed one.
select tests.authenticate_service();
select is((public.ride_av_partner_event(pg_temp.av_partner(),'211c-closed',pg_temp.id('av_closed'),'completed',now(),'nota terminal privada 211c')->>'replay')::boolean,
 true,'partner can replay the original completed event after its note was erased');
select throws_ok($$select public.ride_av_partner_event(pg_temp.av_partner(),'211c-closed',pg_temp.id('av_closed'),'completed',now(),'texto diferente')$$,
 'P0001','idempotency_conflict','changed partner note is still rejected after erasure');
select public.ride_av_partner_event(pg_temp.av_partner(),'211c-late',pg_temp.id('av_closed'),'arriving',now(),'nova nota privada 211c');
select is((public.ride_av_partner_event(pg_temp.av_partner(),'211c-late',pg_temp.id('av_closed'),'arriving',now(),'nova nota privada 211c')->>'replay')::boolean,
 true,'late partner event can be replayed without restoring its text');
select tests.clear_authentication();
select ok((select note is null and note_digest is not null from private.ride_av_events where event_id='211c-late'),'late event does not reintroduce personal text');
select tests.authenticate_as('admin');
select lives_ok($$select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'return_deposit',pg_temp.key('rental_closed_deposit'),0,'nota da locadora privada 211c')$$,
 'rental reconciliation command can be replayed after free-text erasure');
select throws_ok($$select public.admin_advance_ride_rental(pg_temp.id('rental_closed'),'return_deposit',pg_temp.key('rental_closed_deposit'),0,'texto diferente')$$,
 'P0001','idempotency_conflict','rental replay continues to reject a changed payload');
select tests.clear_authentication();

-- Deterministic regression for cleanup between the wrapper's event read and a legacy
-- second read. Install a transaction-local test hook in the actual legacy body: entering
-- it performs the real cleanup before its own read. A replay must use its single event
-- snapshot, so neither this boundary nor an actual concurrent purge changes the answer.
select tests.authenticate_as('client_b');
select public.ride_av_confirm(pg_temp.id('av_b'),true,pg_temp.key('av_b_confirm'));
select tests.authenticate_service();
select public.ride_av_partner_event(pg_temp.av_partner(),'211c-race',pg_temp.id('av_b'),'completed',now(),'nota antes da limpeza 211c');
select tests.clear_authentication();
update private.ride_av_trips set erasure_requested_at=now() where id=pg_temp.id('av_b');
select ok((select note is not null and note_digest is null from private.ride_av_events where event_id='211c-race'),
 'the replay starts before its note has been scrubbed');
do $$ declare source text:=pg_get_functiondef('private.ride_av_apply_event_before_erasure(uuid,text,uuid,text,timestamptz,text,text)'::regprocedure);
begin
 if position(E'\nbegin\n' in source)=0 then raise exception 'test hook could not find the legacy entry point'; end if;
 execute replace(source,E'\nbegin\n',E'\nbegin\n perform private.purge_ride_modality_erasure();\n');
end $$;
select tests.authenticate_service();
select is((public.ride_av_partner_event(pg_temp.av_partner(),'211c-race',pg_temp.id('av_b'),'completed',now(),'nota antes da limpeza 211c')->>'replay')::boolean,
 true,'original partner replay survives cleanup at the legacy reread boundary');
select throws_ok($$select public.ride_av_partner_event(pg_temp.av_partner(),'211c-race',pg_temp.id('av_b'),'completed',now(),'alterada')$$,
 'P0001','idempotency_conflict','the same boundary still rejects a changed replay');
select tests.clear_authentication();
select throws_ok($$select private.ride_av_apply_event_before_erasure(pg_temp.av_partner(),'211c-race',pg_temp.id('av_b'),'completed',now(),'nota antes da limpeza 211c','partner')$$,
 'P0001','idempotency_conflict','the test boundary reproduces the stale-note failure of a second read');
select private.purge_ride_modality_erasure();
select tests.authenticate_service();
select is((public.ride_av_partner_event(pg_temp.av_partner(),'211c-race',pg_temp.id('av_b'),'completed',now(),'nota antes da limpeza 211c')->>'replay')::boolean,
 true,'original replay also succeeds after cleanup has committed its digest');
select tests.clear_authentication();
select finish();
rollback;
