-- Editing stop order cannot silently move a verified walking connection. The operation
-- explicitly removes the old link, edits the line, and registers the revised link.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
create temp table t(k text primary key,v jsonb not null);
grant all on t to authenticated,anon,service_role;
create function pg_temp.line(p text) returns uuid language sql immutable as $$select md5('o17-e6c:'||p)::uuid$$;
create function pg_temp.stops() returns jsonb language sql stable as $$select v from t where k='stops'$$;
create function pg_temp.save(p_stops jsonb) returns jsonb language sql as $$
 select public.admin_save_ride_transit_line(pg_temp.line('linha-e1'),md5('o17-e6c:operadora')::uuid,'E1',
  'Linha fictícia Saúde–Jabaquara','bus','ficticio-o17-e6c-licenca','infinity',true,p_stops)$$;
create function pg_temp.removal_audits() returns int language sql security definer as $$
 select count(*)::int from public.audit_log where action='ride.transit_connection_removed'$$;
grant execute on function pg_temp.line(text),pg_temp.stops(),pg_temp.save(jsonb),pg_temp.removal_audits() to authenticated,anon,service_role;

select tests.authenticate_as('admin');
insert into t select 'stops',l->'stops' from jsonb_array_elements(public.admin_ride_transit_registry()->'lines') l
 where l->>'id'=pg_temp.line('linha-e1')::text;
select is((pg_temp.save(pg_temp.stops())->'stops'),pg_temp.stops(),'unchanged line remains editable with a connection');
select throws_ok($$select pg_temp.save(jsonb_build_array(pg_temp.stops()->0,pg_temp.stops()->2,pg_temp.stops()->1))$$,
 'P0001','ride_transit_connection_in_use','reordering cannot attach the Vila Mariana link to Jabaquara');
select throws_ok($$select pg_temp.save(jsonb_set(pg_temp.stops(),'{1,area}','"Saúde"'))$$,
 'P0001','ride_transit_connection_in_use','moving the connected stop to another area is rejected');
select throws_ok($$select pg_temp.save(jsonb_set(pg_temp.stops(),'{1,name}','"Outra parada"'))$$,
 'P0001','ride_transit_connection_in_use','renaming a connected stop requires reviewing the link first');
select is((select l->'stops' from jsonb_array_elements(public.admin_ride_transit_registry()->'lines') l
 where l->>'id'=pg_temp.line('linha-e1')::text),pg_temp.stops(),'rejected structure updates roll back the entire stop list');

-- Access facts can be corrected without moving either endpoint.
select is(pg_temp.save(jsonb_set(jsonb_set(pg_temp.stops(),'{1,accessible}','false'),'{1,access_note}','"Elevador em manutenção"'))
 ->'stops'->1->>'access_note','Elevador em manutenção','access notes remain editable on a connected stop');
select tests.authenticate_as('client_a');
select is(public.ride_transit_info('Saúde','Terminal de ensaio')->'options'->0->'walk'->>'from','Ponto Vila Mariana',
 'the public route keeps the original connection endpoint after rejected reordering');
select is(public.ride_transit_info('Saúde','Terminal de ensaio')->'options'->0->>'accessible','false',
 'updated accessibility reaches the public route without moving its connection');
select tests.authenticate_as('admin');
select pg_temp.save(pg_temp.stops());

-- Deleting the last linked stop must not invoke the FK cascade silently. An unrelated
-- connection is kept throughout the explicit revision workflow.
select public.admin_save_ride_transit_connection(pg_temp.line('linha-e1'),3,pg_temp.line('travessia-b1'),2,5,false,null);
select public.admin_save_ride_transit_connection(pg_temp.line('linha-e2'),2,pg_temp.line('travessia-b1'),1,2,true,null);
select throws_ok($$select pg_temp.save(jsonb_build_array(pg_temp.stops()->0,pg_temp.stops()->1))$$,
 'P0001','ride_transit_connection_in_use','removing a linked terminal stop is rejected before the FK cascade');
select tests.clear_authentication();
select throws_ok($$delete from private.ride_transit_stops where line_id=pg_temp.line('linha-e1') and seq=2$$,
 'P0001','ride_transit_connection_in_use','the table guard also prevents direct structural deletion');
select is((select count(*)::int from private.ride_transit_connections),3,'all existing connections survive failed edits');

-- The new surface is an active finance-administrator operation, scoped to deployment.
select tests.authenticate_anon();
select throws_ok($$select public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),2,pg_temp.line('linha-e2'),1)$$,
 '42501',null,'anonymous role cannot remove a connection');
select tests.authenticate_service();
select throws_ok($$select public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),2,pg_temp.line('linha-e2'),1)$$,
 '42501',null,'partner service role cannot remove a connection');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),2,pg_temp.line('linha-e2'),1)$$,
 'P0001','not_allowed','ordinary account cannot remove a connection');
select tests.clear_authentication();
insert into private.ride_transit_operators(id,environment,name,contract_ref,kinds,valid_until,enabled)
 values(md5('211h:live-op')::uuid,'live','Operador não habilitado','CONTRACT-211H',array['transit_info'],now()+interval '1 month',false);
insert into private.ride_transit_lines(id,environment,operator_id,code,name,kind,licence_ref,licence_until,enabled) values
 (md5('211h:live-a')::uuid,'live',md5('211h:live-op')::uuid,'LA','Linha não habilitada A','bus','LICENCE-211H',now()+interval '1 month',false),
 (md5('211h:live-b')::uuid,'live',md5('211h:live-op')::uuid,'LB','Linha não habilitada B','bus','LICENCE-211H',now()+interval '1 month',false);
insert into private.ride_transit_stops(line_id,seq,area,name,accessible) values
 (md5('211h:live-a')::uuid,1,'Saúde','Parada A',true),(md5('211h:live-b')::uuid,1,'Saúde','Parada B',true);
insert into private.ride_transit_connections(from_line,from_seq,to_line,to_seq,walk_minutes,step_free)
 values(md5('211h:live-a')::uuid,1,md5('211h:live-b')::uuid,1,1,true);
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_remove_ride_transit_connection(md5('211h:live-a')::uuid,1,md5('211h:live-b')::uuid,1)$$,
 'P0001','invalid_input','removal cannot cross the deployment environment');
select throws_ok($$select public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),0,pg_temp.line('linha-e2'),1)$$,
 'P0001','invalid_input','invalid stop sequence is rejected');

select is(public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),2,pg_temp.line('linha-e2'),1),true,
 'explicit removal deletes the requested connection');
select is(public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),2,pg_temp.line('linha-e2'),1),false,
 'repeating the same removal is a harmless no-op');
select is(pg_temp.removal_audits(),1,'only the effective removal is audited');
select is((select count(*)::int from jsonb_array_elements(public.admin_ride_transit_registry()->'connections') c
 where c->>'from_line'=pg_temp.line('linha-e2')::text),1,'an unrelated link is preserved');
select is((select jsonb_array_length(l->'stops') from jsonb_array_elements(public.admin_ride_transit_registry()->'lines') l
 where l->>'id'=pg_temp.line('linha-e1')::text),3,'removing a connection never removes its stops');
select public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),3,pg_temp.line('travessia-b1'),2);
select is(pg_temp.save(jsonb_build_array(pg_temp.stops()->0,pg_temp.stops()->2,pg_temp.stops()->1))->'stops'->1->>'name','Ponto Jabaquara',
 'the operation can revise stop order after explicitly removing affected links');
select tests.authenticate_as('client_a');
select is(jsonb_array_length(public.ride_transit_info('Saúde','Terminal de ensaio')->'options'),0,
 'the revised line publishes no stale walking connection');
select tests.authenticate_as('admin');
select public.admin_save_ride_transit_connection(pg_temp.line('linha-e1'),3,pg_temp.line('linha-e2'),1,4,true,'Passagem conferida');
select tests.authenticate_as('client_a');
select is(public.ride_transit_info('Saúde','Terminal de ensaio')->'options'->0->'walk'->>'from','Ponto Vila Mariana',
 'the newly checked connection uses the stop at its new sequence');

select tests.clear_authentication();
select is((select count(*)::int from private.ride_transit_connections where from_line=md5('211h:live-a')::uuid),1,
 'the other deployment remains unchanged');
select ok(not exists(select from pg_proc p cross join (values('anon'),('authenticated'),('service_role')) r(n)
 where p.oid in ('private.ride_transit_registry_lock_lines(text,uuid[])'::regprocedure,
   'private.guard_ride_transit_connected_stop()'::regprocedure,
   'private.ride_transit_line_before_connection_guard(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb)'::regprocedure,
   'private.ride_transit_connection_before_line_lock(uuid,int,uuid,int,int,boolean,text)'::regprocedure)
 and has_function_privilege(r.n,p.oid,'execute')),'no API role can bypass the new wrappers');
select ok((select p.prosecdef and 'search_path=""'=any(p.proconfig) and has_function_privilege('authenticated',p.oid,'execute')
 and not has_function_privilege('anon',p.oid,'execute') and not has_function_privilege('service_role',p.oid,'execute')
 from pg_proc p where p.oid='public.admin_remove_ride_transit_connection(uuid,int,uuid,int)'::regprocedure),
 'the removal RPC fixes search_path and has only the intended API grant');
update public.profiles set deleted_at=now() where id=tests.uid('admin');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_remove_ride_transit_connection(pg_temp.line('linha-e1'),3,pg_temp.line('linha-e2'),1)$$,
 'P0001','not_allowed','a deleted administrator cannot remove a connection');
select * from finish();
rollback;
