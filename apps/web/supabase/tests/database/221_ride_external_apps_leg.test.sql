-- Central de Mobilidade · trecho sem motorista (20261212100000). A lista de outros aplicativos
-- também atende um trecho da corrida avulsa da própria pessoa cuja busca terminou sem motorista.
-- O servidor recusa trecho de outra pessoa, trecho com busca em curso, viagem vinculada a
-- atendimento e pontos já apagados; o registro não guarda coordenadas. Só dados fictícios.
begin;
select no_plan();
select tests.setup_fixture();
create temp table leg_test(k text primary key,v uuid not null);
grant select,insert on leg_test to authenticated;
create function pg_temp.id(p text) returns uuid language sql stable as $$select v from leg_test where k=p$$;
create function pg_temp.key(p text) returns text language sql immutable as $$select md5('221:'||p)$$;
create function pg_temp.handoffs() returns int language sql stable security definer as
 $$select count(*)::int from private.ride_external_handoffs$$;
create function pg_temp.audit_text() returns text language sql stable security definer as
 $$select coalesce(string_agg(data::text||entity_id,' '),'') from public.audit_log where action='ride.external_handoff'$$;
create function pg_temp.handoff_text() returns text language sql stable security definer as
 $$select coalesce(string_agg(to_jsonb(h)::text,' '),'') from private.ride_external_handoffs h$$;
grant execute on function pg_temp.id(text),pg_temp.key(text),pg_temp.handoffs(),pg_temp.audit_text(),pg_temp.handoff_text() to authenticated,anon;
-- A standalone trip of the caller, then (as the backend) its measured route with both points.
create function pg_temp.trip(label text) returns void language plpgsql as $$
declare q uuid; r uuid;
begin
 q:=(public.ride_quote(gen_random_uuid(),null,null,jsonb_build_array(jsonb_build_object('origin','Saúde','destination','Jabaquara','payer','passenger')))->>'id')::uuid;
 r:=(public.ride_consent(q,true)->>'ride_id')::uuid;
 insert into leg_test values(label||'-ride',r);
end $$;
create function pg_temp.measure(label text,p_passenger uuid) returns void language plpgsql as $$
declare v uuid;
begin
 insert into private.ride_route_cases(environment,request_key,creator_id,passenger_id,origin_area,destination_area,status,meters,minutes,source_ref,valid_until)
 values('simulation',gen_random_uuid(),p_passenger,p_passenger,'Saúde','Jabaquara','verified',4400,18,'osrm/car/static',now()-interval '2 hours') returning id into v;
 insert into private.ride_route_points(route_id,origin,destination,initial_digest,delete_by)
 values(v,'{"label":"Rua Fictícia 10","lat":-23.6189,"lng":-46.6392}','{"label":"Avenida Fictícia 200","lat":-23.6466,"lng":-46.6417}',
   '\x00',now()+interval '24 hours');
 update public.ride_legs set route_case_id=v where id=pg_temp.id(label);
 insert into leg_test values(label||'-case',v);
end $$;

update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
select tests.authenticate_as('client_a');
select pg_temp.trip('mine');
select pg_temp.trip('searching');
select tests.authenticate_as('client_b');
select pg_temp.trip('other');
select tests.clear_authentication();
insert into leg_test select replace(t.k,'-ride',''),l.id from leg_test t join public.ride_legs l on l.ride_id=t.v where t.k like '%-ride';
select pg_temp.measure('mine',tests.uid('client_a'));
select pg_temp.measure('searching',tests.uid('client_a'));
select pg_temp.measure('other',tests.uid('client_b'));
update private.ride_dispatch_rounds set status='no_driver' where leg_id in (pg_temp.id('mine'),pg_temp.id('other'));
update private.ride_dispatch_rounds set status='waiting' where leg_id=pg_temp.id('searching');
update private.ride_external_apps set enabled=true where environment='simulation' and code in ('uber','indrive');
update private.ride_external_apps set base_cents=400,km_cents=200,minute_cents=30,minimum_cents=800,source_url='https://example.com/precos',
  observed_at='2026-12-01' where environment='simulation' and code='uber';

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select ok(has_function_privilege('authenticated',signature,'execute') and not has_function_privilege('anon',signature,'execute')
   and not has_function_privilege('service_role',signature,'execute') and not has_function_privilege('public',signature,'execute')
   and (select p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid=signature),
 format('%s é só de sessão autenticada, com search_path vazio',signature))
from unnest(array['public.ride_external_leg_options(uuid)'::regprocedure,'public.ride_external_leg_handoff(text,text,uuid)'::regprocedure]) as routines(signature);
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace
   and p.proname in ('ride_external_leg_case','ride_external_list','ride_external_record')
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhum auxiliar novo é executável pelas funções da API');

-- ─── Chave desligada ────────────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','com a chave desligada não há lista para o trecho');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('off'),'uber',pg_temp.id('mine'))$$,'P0001','ride_feature_disabled',
 'com a chave desligada não há encaminhamento do trecho');
select tests.clear_authentication();
update private.ride_network set external_apps_enabled=true where environment='simulation';

-- ─── Lista ──────────────────────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select is(public.ride_external_leg_options(pg_temp.id('mine')),
 '[{"code":"uber","has_prefill":true,"estimate":{"low_cents":1547,"high_cents":2093,"observed_at":"2026-12-01","source_url":"https://example.com/precos"}},
   {"code":"indrive","has_prefill":false,"estimate":null}]'::jsonb,
 'o trecho sem motorista recebe a mesma lista, com a faixa da medição do próprio trecho, mesmo com a validade do trajeto vencida');
select ok(public.ride_external_leg_options(pg_temp.id('mine'))::text !~ '-23\.6|-46\.6|Fictícia','a lista não traz ponto nem coordenada');
select throws_ok($$select public.ride_external_options(pg_temp.id('mine-case'))$$,'P0001','route_unavailable',
 'pela entrada do trajeto, a medição vencida continua recusada');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('searching'))$$,'P0001','route_unavailable','trecho com busca em curso é recusado');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('other'))$$,'P0001','not_allowed','trecho de outra pessoa é recusado');
select throws_ok($$select public.ride_external_leg_options(gen_random_uuid())$$,'P0001','not_allowed','trecho inexistente é recusado');
select throws_ok($$select public.ride_external_leg_options(null)$$,'P0001','invalid_input','trecho nulo é recusado');

-- ─── Encaminhamento ─────────────────────────────────────────────────────────────────────────
select throws_ok($$select public.ride_external_leg_handoff('curta','uber',pg_temp.id('mine'))$$,'P0001','invalid_input','chave fora do formato é recusada');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('s'),'uber',pg_temp.id('searching'))$$,'P0001','route_unavailable',
 'encaminhar trecho com busca em curso é recusado');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('o'),'uber',pg_temp.id('other'))$$,'P0001','not_allowed',
 'encaminhar trecho de outra pessoa é recusado');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('n'),'99',pg_temp.id('mine'))$$,'P0001','ride_external_app_unavailable',
 'aplicativo desligado é recusado');
select is(pg_temp.handoffs(),0,'as recusas não gravam encaminhamento');
select is(public.ride_external_leg_handoff(pg_temp.key('u'),'uber',pg_temp.id('mine'))-'id',
 '{"app":"uber","has_prefill":true,"replayed":false,
   "origin":{"latitude":-23.6189,"longitude":-46.6392,"label":"Rua Fictícia 10"},
   "destination":{"latitude":-23.6466,"longitude":-46.6417,"label":"Avenida Fictícia 200"}}'::jsonb,
 'o encaminhamento devolve os dois pontos do próprio trecho');
select is(public.ride_external_leg_handoff(pg_temp.key('u'),'uber',pg_temp.id('mine'))->>'replayed','true','repetir a chave devolve o mesmo registro');
select is(pg_temp.handoffs(),1,'a repetição não grava de novo');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('u'),'indrive',pg_temp.id('mine'))$$,'P0001','idempotency_conflict',
 'a mesma chave com outro aplicativo é conflito');
select is(public.ride_external_leg_handoff(pg_temp.key('i'),'indrive',pg_temp.id('mine'))-'id',
 '{"app":"indrive","has_prefill":false,"replayed":false,"origin":null,"destination":null}'::jsonb,'o inDrive não recebe ponto');
select ok(pg_temp.handoff_text() !~ '-23\.6|-46\.6|Fictícia' and pg_temp.audit_text() !~ '-23\.6|-46\.6|Fictícia|Saúde|Jabaquara',
 'o registro e a auditoria não guardam coordenada nem endereço');

-- ─── Viagem vinculada, pontos apagados, cotação desligada, limite ───────────────────────────
select tests.clear_authentication();
select is((select count(*)::int from public.ride_legs l where l.id=pg_temp.id('mine') and l.status='requested'),1,
 'o encaminhamento não altera o trecho na rede WorkEasy');
update private.ride_route_cases set client_id=tests.uid('client_b'),service_endpoint='destination' where id=pg_temp.id('mine-case');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('mine'))$$,'P0001','not_allowed','trajeto com cliente do serviço é recusado');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('c'),'uber',pg_temp.id('mine'))$$,'P0001','not_allowed',
 'encaminhar trajeto com cliente do serviço é recusado');
select tests.clear_authentication();
update private.ride_route_cases set client_id=null,service_endpoint=null where id=pg_temp.id('mine-case');
update public.rides set booking_id=tests.make_booking('provider_a','client_a','t-reparo',tstzrange(now()+interval '2 hours',now()+interval '3 hours'),'accepted')
 where id=(select ride_id from public.ride_legs where id=pg_temp.id('mine'));
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('mine'))$$,'P0001','not_allowed','viagem vinculada a atendimento é recusada');
select tests.clear_authentication();
update public.rides set booking_id=null where id=(select ride_id from public.ride_legs where id=pg_temp.id('mine'));
-- A leg that carries a dependent: the guardian is the passenger of record. Only the link row
-- matters to the rule, so it is written without the family records it points to.
select tests.authenticate_as('client_a');
select is(jsonb_array_length(public.ride_external_leg_options(pg_temp.id('mine'))),2,'sem dependente no trecho a lista está de volta');
select tests.clear_authentication();
set local session_replication_role=replica;
insert into private.ride_leg_dependents(leg_id,dependent_id,guardian_id,consented_at) values(pg_temp.id('mine'),gen_random_uuid(),gen_random_uuid(),now());
set local session_replication_role=origin;
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('mine'))$$,'P0001','not_allowed','trecho que leva dependente é recusado');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('dep'),'uber',pg_temp.id('mine'))$$,'P0001','not_allowed',
 'encaminhar trecho que leva dependente é recusado');
select tests.clear_authentication();
delete from private.ride_leg_dependents where leg_id=pg_temp.id('mine');
update private.ride_route_points set delete_by=now()-interval '1 minute' where route_id=pg_temp.id('mine-case');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('gone'),'uber',pg_temp.id('mine'))$$,'P0001','route_unavailable',
 'sem os pontos guardados não há encaminhamento com trajeto');
select tests.clear_authentication();
update private.ride_route_points set delete_by=now()+interval '1 day' where route_id=pg_temp.id('mine-case');
update private.ride_network set quote_enabled=false where environment='simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','com a cotação desligada a lista do trecho some');
select tests.clear_authentication();
update private.ride_network set quote_enabled=true where environment='simulation';
insert into private.ride_external_handoffs(environment,actor_id,app,route_case_id,origin_area,destination_area,request_key)
 select 'simulation',tests.uid('client_a'),'uber',pg_temp.id('mine-case'),'Saúde','Jabaquara','lote-221-'||g from generate_series(1,18) g;
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_leg_handoff(pg_temp.key('many'),'uber',pg_temp.id('mine'))$$,'P0001','rate_limited',
 'o limite por hora é o mesmo da entrada do trajeto e soma as duas');
select is(public.ride_external_leg_handoff(pg_temp.key('u'),'uber',pg_temp.id('mine'))->>'replayed','true','a repetição não conta no limite');
select tests.clear_authentication();
select * from finish();
rollback;
