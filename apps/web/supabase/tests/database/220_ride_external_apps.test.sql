-- Central de Mobilidade · outros aplicativos (20261212090000). Tudo começa desligado; a lista só
-- traz aplicativos ligados; a faixa é uma estimativa própria, calculada com a medição do trajeto
-- da pessoa e parâmetros informados por um administrador, e não existe sem parâmetros nem para
-- o inDrive. Nenhuma coordenada sai na lista nem na auditoria. No ambiente real, ligar passa por
-- quatro olhos com evidência real; desligar é na hora. Só dados fictícios desta transação.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('admin_b','Admin B');
insert into public.admins(user_id) values(tests.uid('admin_b'));
create temp table ext_test(k text primary key,v uuid not null);
grant select,insert on ext_test to authenticated;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('220:'||p)::uuid$$;
create function pg_temp.id(p text) returns uuid language sql stable as $$select v from ext_test where k=p$$;
create function pg_temp.audits(p_action text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action$$;
create function pg_temp.audit_text(p_action text) returns text language sql stable security definer as
 $$select coalesce(string_agg(data::text||entity_id,' '),'') from public.audit_log where action=p_action$$;
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.handoffs() returns int language sql stable security definer as
 $$select count(*)::int from private.ride_external_handoffs$$;
-- A route case with both points, written as the backend would after measuring.
create function pg_temp.route(p_label text,p_env text,p_passenger uuid,p_status text,p_meters int,p_minutes int) returns void
language plpgsql as $$
declare v uuid;
begin
 insert into private.ride_route_cases(environment,request_key,creator_id,passenger_id,origin_area,destination_area,status,meters,minutes,source_ref,valid_until)
 values(p_env,gen_random_uuid(),p_passenger,p_passenger,'Saúde','Jabaquara',p_status,p_meters,p_minutes,
   case when p_status='verified' then 'osrm/car/static' end,now()+interval '30 minutes') returning id into v;
 insert into private.ride_route_points(route_id,origin,destination,initial_digest,delete_by)
 values(v,'{"label":"Rua Fictícia 10","lat":-23.6189,"lng":-46.6392}','{"label":"Avenida Fictícia 200","lat":-23.6466,"lng":-46.6417}',
   '\x00',now()+interval '24 hours');
 insert into ext_test values(p_label,v);
end $$;
create function pg_temp.estimate(base int,km int,minute int,minimum int,spread int default null) returns jsonb language sql immutable as
 $$select jsonb_strip_nulls(jsonb_build_object('base_cents',base,'km_cents',km,'minute_cents',minute,'minimum_cents',minimum,'spread_bps',spread,
   'source_url','https://example.com/precos','observed_at','2026-12-01'))$$;
grant execute on function pg_temp.v(text),pg_temp.key(text),pg_temp.id(text),pg_temp.audits(text),pg_temp.audit_text(text),pg_temp.handoffs(),
 pg_temp.estimate(int,int,int,int,int) to authenticated,anon;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select ok(has_function_privilege('authenticated',signature,'execute') and not has_function_privilege('anon',signature,'execute')
   and not has_function_privilege('service_role',signature,'execute') and not has_function_privilege('public',signature,'execute')
   and (select p.prosecdef and p.proconfig @> array['search_path=""'] from pg_proc p where p.oid=signature),
 format('%s é só de sessão autenticada, com search_path vazio',signature))
from unnest(array['public.ride_external_options(uuid)'::regprocedure,'public.ride_external_handoff(text,text,uuid)'::regprocedure,
 'public.ride_admin_external_apps()'::regprocedure,
 'public.ride_admin_set_external_apps_enabled(uuid,boolean,text,timestamptz,text)'::regprocedure,
 'public.ride_admin_set_external_app(uuid,text,boolean,jsonb,text,timestamptz,text)'::regprocedure,
 'public.ride_dashboard()'::regprocedure,'public.ride_export_my_data()'::regprocedure]) as routines(signature);
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace
   and (p.proname like '%ride\_external\_%' or p.proname like '%\_external\_apps')
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhum auxiliar é executável pelas funções da API');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relkind='r' and c.relname like 'ride\_external\_%'
   and c.relrowsecurity and not exists(select from pg_policy p where p.polrelid=c.oid)
   and not exists(select from unnest(array['anon','authenticated','service_role']) r cross join unnest(array['select','insert','update','delete']) x
     where has_table_privilege(r,c.oid,x))),2,'as duas tabelas ficam no esquema privado, com RLS, sem política e sem acesso pela API');
select ok((select bool_and(to_regprocedure(format('private.%I(jsonb)','ride_activation_'||o||'_external_apps')) is not null)
   from unnest(array['check','state','apply','disable','live']) o)
 and exists(select from private.ride_activation_domains where domain='external_apps'),'o domínio do console tem as cinco funções do contrato');

-- ─── Tudo desligado depois da migração ──────────────────────────────────────────────────────
select is((select count(*)::int from private.ride_network where external_apps_enabled or external_apps_ref is not null or external_apps_until is not null),0,
 'a chave começa desligada nos dois ambientes, sem ato gravado');
select is((select string_agg(environment||':'||code,',' order by environment,position) from private.ride_external_apps),
 'live:uber,live:99,live:indrive,simulation:uber,simulation:99,simulation:indrive','três aplicativos por ambiente, na ordem');
select is((select count(*)::int from private.ride_external_apps where enabled or num_nulls(base_cents,km_cents,minute_cents,minimum_cents,source_url,observed_at)<>6
   or evidence_ref is not null or valid_until is not null),0,'nenhum aplicativo começa ligado e nenhum número foi semeado');
select is(pg_temp.handoffs(),0,'a migração não grava encaminhamento');

-- ─── Restrições da tabela ───────────────────────────────────────────────────────────────────
select throws_ok($$update private.ride_external_apps set base_cents=100,km_cents=100,minute_cents=10,minimum_cents=500,
  source_url='https://example.com/x',observed_at='2026-12-01' where environment='simulation' and code='indrive'$$,
 '23514',null,'o inDrive nunca recebe parâmetros de estimativa');
select throws_ok($$update private.ride_external_apps set base_cents=100 where environment='simulation' and code='uber'$$,
 '23514',null,'parâmetros entram todos juntos');
select throws_ok($$update private.ride_external_apps set base_cents=100,km_cents=100,minute_cents=10,minimum_cents=500
  where environment='simulation' and code='uber'$$,'23514',null,'parâmetros exigem fonte e data de observação');
select throws_ok($$update private.ride_external_apps set base_cents=100,km_cents=100,minute_cents=10,minimum_cents=500,
  source_url='http://example.com/x',observed_at='2026-12-01' where environment='simulation' and code='uber'$$,'23514',null,'a fonte é um endereço https');
select throws_ok($$insert into private.ride_external_apps(environment,code,position) values('simulation','outro',40)$$,'23514',null,
 'só Uber, 99 e inDrive');

-- ─── Ambiente real: quatro olhos para ligar, desligamento na hora ───────────────────────────
savepoint live;
update private.ride_deployment set environment='live';
update private.ride_network set module_enabled=true,quote_enabled=true where environment='live';
select pg_temp.route('live',  'live',tests.uid('client_a'),'verified',4400,18);
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('live'))$$,'P0001','ride_feature_disabled','ao vivo a lista começa desligada');
select throws_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('cli-live'),true,'ATO-2026-101',now()+interval '30 days')$$,
 'P0001','not_allowed','quem não é administrador não propõe ao vivo');
select tests.authenticate_as('admin');
select is(public.ride_admin_external_apps()->>'four_eyes','true','a tela informa que o ambiente real exige quatro olhos');
select throws_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('fake'),true,'Teste-1',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência de teste é recusada ao vivo');
select throws_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('noref'),true,null,now()+interval '30 days')$$,
 'P0001','invalid_input','ligar ao vivo exige referência de evidência');
select throws_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('nountil'),true,'ATO-2026-101',null)$$,
 'P0001','ride_activation_evidence_required','ligar ao vivo exige validade');
insert into ext_test select 'p-switch',(public.ride_admin_set_external_apps_enabled(pg_temp.key('on'),true,'ATO-2026-101',now()+interval '30 days')->'proposal'->>'id')::uuid;
select is(public.ride_admin_set_external_apps_enabled(pg_temp.key('on'),true,'ATO-2026-101',now()+interval '30 days')->>'applied','false',
 'ligar ao vivo é uma proposta, e repetir a chave devolve a mesma');
select is(public.ride_admin_external_apps()->'switch'->>'enabled','false','a proposta não liga nada');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('self'),pg_temp.id('p-switch'),true,null)$$,
 'P0001','ride_activation_own_proposal','quem propôs não aprova');
insert into ext_test select 'p-uber',(public.ride_admin_set_external_app(pg_temp.key('uber-on'),'uber',true,pg_temp.estimate(400,200,30,800),
 'ATO-2026-102',now()+interval '30 days')->'proposal'->>'id')::uuid;
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('indrive-est'),'indrive',true,pg_temp.estimate(400,200,30,800),
 'ATO-2026-103',now()+interval '30 days')$$,'P0001','invalid_input','proposta de estimativa para o inDrive é recusada');
select is(pg_temp.v($$select enabled from private.ride_external_apps where environment='live' and code='uber'$$),'false','a proposta não liga o aplicativo');
select tests.authenticate_as('admin_b');
select lives_ok($$select public.admin_ride_activation_decide(pg_temp.key('ok-switch'),pg_temp.id('p-switch'),true,null)$$,'outro administrador aprova a chave');
select lives_ok($$select public.admin_ride_activation_decide(pg_temp.key('ok-uber'),pg_temp.id('p-uber'),true,null)$$,'outro administrador aprova o aplicativo');
select is(public.ride_admin_external_apps()->'switch'->>'evidence_ref','ATO-2026-101','a chave guarda a evidência do ato');
select is(public.ride_admin_external_apps()->>'in_effect','true','com as duas aprovações a lista vale ao vivo');
select tests.authenticate_as('client_a');
select is(public.ride_external_options(pg_temp.id('live')),
 '[{"code":"uber","has_prefill":true,"estimate":{"low_cents":1547,"high_cents":2093,"observed_at":"2026-12-01","source_url":"https://example.com/precos"}}]'::jsonb,
 'ao vivo a lista traz o aplicativo aprovado, com a faixa própria');
select is(public.ride_dashboard()->>'external_apps','true','o painel informa a chave ligada');
select tests.clear_authentication();
update private.ride_external_apps set valid_until=now()-interval '1 minute' where environment='live' and code='uber';
select tests.authenticate_as('client_a');
select is(public.ride_external_options(pg_temp.id('live')),'[]'::jsonb,'aplicativo com validade vencida sai da lista');
select tests.clear_authentication();
update private.ride_external_apps set valid_until=now()+interval '1 day' where environment='live' and code='uber';
select tests.authenticate_as('admin_b');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('uber-off0'),'uber',false,null,null,null,null)$$,
 'P0001','invalid_input','desligar ao vivo exige motivo');
select is(public.ride_admin_set_external_app(pg_temp.key('uber-off'),'uber',false,null,null,null,'Pedido do jurídico')->>'applied','true',
 'desligar um aplicativo ao vivo é na hora, por um administrador');
select is(pg_temp.v($$select enabled or base_cents is not null from private.ride_external_apps where environment='live' and code='uber'$$),'false',
 'o aplicativo desligado volta ao estado inicial, sem estimativa');
select is(public.ride_admin_set_external_apps_enabled(pg_temp.key('off'),false,null,null,'Pedido do jurídico')->>'applied','true','desligar a chave ao vivo é na hora');
select is(pg_temp.audits('ride.activation_disabled'),2,'os dois desligamentos ficam na auditoria');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('live'))$$,'P0001','ride_feature_disabled','com a chave desligada a lista some');
select is(public.ride_dashboard()->>'external_apps','false','o painel informa a chave desligada');
select tests.clear_authentication();
update private.ride_network set external_apps_enabled=true,external_apps_until=now()-interval '1 minute' where environment='live';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('live'))$$,'P0001','ride_feature_disabled','ato vencido desliga a lista ao vivo');
select tests.clear_authentication();
rollback to savepoint live;

-- ─── Ensaio: desligado por padrão ───────────────────────────────────────────────────────────
select pg_temp.route('mine','simulation',tests.uid('client_a'),'verified',4400,18);
select pg_temp.route('draft','simulation',tests.uid('client_a'),'awaiting_review',null,null);
select pg_temp.route('other','simulation',tests.uid('client_b'),'verified',4400,18);
-- Transport linked to a service: the professional is the passenger and the client typed the destination.
select pg_temp.route('linked','simulation',tests.uid('provider_a'),'verified',4400,18);
update private.ride_route_cases set client_id=tests.uid('client_a'),service_endpoint='destination' where id=pg_temp.id('linked');
select pg_temp.route('booked','simulation',tests.uid('provider_a'),'verified',4400,18);
update private.ride_route_cases set booking_id=tests.make_booking('provider_a','client_a','t-reparo',
  tstzrange(now()+interval '2 hours',now()+interval '3 hours'),'accepted') where id=pg_temp.id('booked');
-- A verification that ran out: the points are still kept, the own network no longer quotes it.
select pg_temp.route('expired','simulation',tests.uid('client_a'),'verified',4400,18);
update private.ride_route_cases set valid_until=now()-interval '2 hours' where id=pg_temp.id('expired');
select tests.authenticate_anon();
select throws_ok($$select public.ride_external_options(pg_temp.id('mine'))$$,'42501',null,'visitante anônimo não lê a lista');
select throws_ok($$select public.ride_external_handoff('chave-anon-1','uber',pg_temp.id('mine'))$$,'42501',null,'visitante anônimo não registra encaminhamento');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','com o módulo desligado a lista é recusada');
select tests.clear_authentication();
update private.ride_network set module_enabled=true where environment='simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','com a cotação desligada a lista é recusada');
select tests.clear_authentication();
update private.ride_network set quote_enabled=true where environment='simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','com o módulo ligado a chave própria segue desligada');
select throws_ok($$select public.ride_external_handoff('chave-off-01','uber',pg_temp.id('mine'))$$,'P0001','ride_feature_disabled',
 'sem a chave não há encaminhamento');
select is(public.ride_dashboard()->>'external_apps','false','o painel traz a chave desligada');

-- ─── Administração no ensaio ────────────────────────────────────────────────────────────────
select throws_ok($$select public.ride_admin_external_apps()$$,'P0001','not_allowed','quem não é administrador não lê a administração');
select throws_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('cli'),true)$$,'P0001','not_allowed','quem não é administrador não liga a chave');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('cli-app'),'uber',true)$$,'P0001','not_allowed','quem não é administrador não liga aplicativo');
select tests.authenticate_as('admin');
select is(public.ride_admin_external_apps()->>'four_eyes','false','no ensaio a gravação é direta');
select is(jsonb_array_length(public.ride_admin_external_apps()->'apps'),3,'a administração lê os três aplicativos');
select is(public.ride_admin_set_external_apps_enabled(pg_temp.key('sim-on'),true)->'state'->>'enabled','true','administrador liga a chave no ensaio');
select is(pg_temp.audits('ride.external_apps_switch'),1,'a mudança da chave fica na auditoria');
select is(public.ride_admin_set_external_apps_enabled(pg_temp.key('sim-on'),true)->>'applied','true','repetir a chave devolve a mesma resposta');
select is(pg_temp.audits('ride.external_apps_switch'),1,'a repetição não grava de novo');
select throws_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('sim-on'),false)$$,'P0001','idempotency_conflict',
 'a mesma chave com outro pedido é recusada');
select tests.authenticate_as('client_a');
select is(public.ride_dashboard()->>'external_apps','true','o painel passa a informar a chave ligada');
select is(public.ride_external_options(pg_temp.id('mine')),'[]'::jsonb,'chave ligada com todos os aplicativos desligados: lista vazia');
select throws_ok($$select public.ride_external_handoff('chave-app-off','uber',pg_temp.id('mine'))$$,'P0001','ride_external_app_unavailable',
 'aplicativo desligado não recebe encaminhamento');
select tests.authenticate_as('admin');
select lives_ok($$select public.ride_admin_set_external_app(pg_temp.key('uber'),'uber',true)$$,'administrador liga o Uber sem parâmetros');
select lives_ok($$select public.ride_admin_set_external_app(pg_temp.key('indrive'),'indrive',true)$$,'administrador liga o inDrive');
select is(pg_temp.audits('ride.external_app_set'),2,'cada mudança de aplicativo fica na auditoria');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('indrive-est'),'indrive',true,pg_temp.estimate(400,200,30,800))$$,
 'P0001','invalid_input','o inDrive não aceita parâmetros de estimativa');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('bad-url'),'uber',true,pg_temp.estimate(400,200,30,800)||'{"source_url":"http://example.com"}')$$,
 'P0001','invalid_input','a fonte precisa ser https');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('future'),'uber',true,pg_temp.estimate(400,200,30,800)||'{"observed_at":"2999-01-01"}')$$,
 'P0001','invalid_input','a data de observação não fica no futuro');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('partial'),'uber',true,pg_temp.estimate(400,200,30,800)-'km_cents')$$,
 'P0001','invalid_input','os quatro parâmetros entram juntos');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('nosource'),'uber',true,pg_temp.estimate(400,200,30,800)-'source_url')$$,
 'P0001','invalid_input','parâmetros exigem a fonte');
select throws_ok($$select public.ride_admin_set_external_app(pg_temp.key('unknown'),'outro',true)$$,'P0001','ride_activation_not_found','aplicativo desconhecido é recusado');

-- ─── Lista e estimativa ─────────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select is(public.ride_external_options(pg_temp.id('mine')),
 '[{"code":"uber","has_prefill":true,"estimate":null},{"code":"indrive","has_prefill":false,"estimate":null}]'::jsonb,
 'só os aplicativos ligados, na ordem, e sem parâmetros não há estimativa');
select tests.authenticate_as('admin');
select lives_ok($$select public.ride_admin_set_external_app(pg_temp.key('uber-est'),'uber',true,pg_temp.estimate(400,200,30,800))$$,'administrador informa os parâmetros do Uber');
select lives_ok($$select public.ride_admin_set_external_app(pg_temp.key('99-est'),'99',true,pg_temp.estimate(100,100,10,2000,1000))$$,'administrador informa os parâmetros do 99');
select is(public.ride_admin_external_apps()->'apps'->0->'estimate'->>'spread_bps','1500','sem margem informada vale a margem padrão');
select tests.authenticate_as('client_a');
-- Uber: max(800, 400 + 4,4 km × 200 + 18 min × 30) = 1820; ±15% = 1547 a 2093.
select is(public.ride_external_options(pg_temp.id('mine'))->0->'estimate',
 '{"low_cents":1547,"high_cents":2093,"observed_at":"2026-12-01","source_url":"https://example.com/precos"}'::jsonb,
 'a faixa usa a medição do trajeto e a forma da tarifa, com a margem dos dois lados');
-- 99: max(2000, 100 + 440 + 180) = 2000; a faixa não desce abaixo do mínimo informado.
select is(public.ride_external_options(pg_temp.id('mine'))->1->'estimate'->>'low_cents','2000','o piso da faixa é o valor mínimo informado');
select is(public.ride_external_options(pg_temp.id('mine'))->1->'estimate'->>'high_cents','2200','o teto aplica a margem informada');
select is(public.ride_external_options(pg_temp.id('mine'))->2,'{"code":"indrive","has_prefill":false,"estimate":null}'::jsonb,
 'o inDrive nunca tem estimativa nem link preenchido');
select is(public.ride_external_options(pg_temp.id('draft'))->0->'estimate','null'::jsonb,'trajeto sem medição conferida não tem estimativa');
select ok(public.ride_external_options(pg_temp.id('mine'))::text !~* '"lat|"lng|latitude|longitude|-23\.|-46\.|Fictícia','a lista não traz coordenada nem endereço');
select throws_ok($$select public.ride_external_options(pg_temp.id('other'))$$,'P0001','not_allowed','o trajeto de outra pessoa é recusado');
select throws_ok($$select public.ride_external_options(gen_random_uuid())$$,'P0001','not_allowed','trajeto inexistente é recusado');

-- ─── Encaminhamento ─────────────────────────────────────────────────────────────────────────
select throws_ok($$select public.ride_external_handoff('curta','uber',pg_temp.id('mine'))$$,'P0001','invalid_input','chave fora do formato é recusada');
select throws_ok($$select public.ride_external_handoff('chave-outro-1','uber',pg_temp.id('other'))$$,'P0001','not_allowed',
 'não há encaminhamento com o trajeto de outra pessoa');
select throws_ok($$select public.ride_external_handoff('chave-inval-1','outro',pg_temp.id('mine'))$$,'P0001','ride_external_app_unavailable',
 'aplicativo desconhecido é recusado');
select is(public.ride_external_handoff('chave-uber-01','uber',pg_temp.id('mine'))-'id',
 '{"app":"uber","has_prefill":true,"replayed":false,"origin":{"latitude":-23.6189,"longitude":-46.6392,"label":"Rua Fictícia 10"},
   "destination":{"latitude":-23.6466,"longitude":-46.6417,"label":"Avenida Fictícia 200"}}'::jsonb,
 'o encaminhamento devolve os dois pontos do próprio trajeto');
select is(pg_temp.handoffs(),1,'um encaminhamento gravado');
select is(public.ride_external_handoff('chave-uber-01','uber',pg_temp.id('mine'))->>'replayed','true','a mesma chave devolve o mesmo registro');
select is(pg_temp.handoffs(),1,'a repetição não grava de novo');
select is(pg_temp.audits('ride.external_handoff'),1,'e não audita de novo');
select throws_ok($$select public.ride_external_handoff('chave-uber-01','99',pg_temp.id('mine'))$$,'P0001','idempotency_conflict',
 'a chave não serve para outro aplicativo');
select throws_ok($$select public.ride_external_handoff('chave-uber-01','uber',pg_temp.id('draft'))$$,'P0001','idempotency_conflict',
 'a chave não serve para outro trajeto');
select is(public.ride_external_handoff('chave-indrive-1','indrive',pg_temp.id('mine'))-'id',
 '{"app":"indrive","has_prefill":false,"replayed":false,"origin":null,"destination":null}'::jsonb,
 'sem link preenchido, nenhum ponto é devolvido');
select ok(pg_temp.audit_text('ride.external_handoff') !~* '"lat|"lng|latitude|longitude|-23\.|-46\.|Fictícia|Saúde|Jabaquara','a auditoria não traz coordenada, endereço nem bairro');

-- ─── Só corrida avulsa, com trajeto dentro da validade e cotação ligada ─────────────────────
select throws_ok($$select public.ride_external_options(pg_temp.id('expired'))$$,'P0001','route_unavailable','trajeto vencido não tem lista nem estimativa');
select throws_ok($$select public.ride_external_handoff('chave-vencida-1','uber',pg_temp.id('expired'))$$,'P0001','route_unavailable',
 'trajeto vencido não é encaminhado, mesmo com os pontos ainda guardados');
select throws_ok($$select public.ride_external_handoff('chave-vencida-2','indrive',pg_temp.id('expired'))$$,'P0001','route_unavailable',
 'nem para aplicativo sem link preenchido');
select tests.authenticate_as('provider_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('linked'))$$,'P0001','not_allowed','trajeto com cliente do atendimento não tem lista');
select throws_ok($$select public.ride_external_handoff('chave-vinculo-1','uber',pg_temp.id('linked'))$$,'P0001','not_allowed',
 'o ponto digitado pelo cliente do atendimento não é encaminhado');
select throws_ok($$select public.ride_external_options(pg_temp.id('booked'))$$,'P0001','not_allowed','trajeto vinculado a um atendimento não tem lista');
select throws_ok($$select public.ride_external_handoff('chave-vinculo-2','indrive',pg_temp.id('booked'))$$,'P0001','not_allowed',
 'transporte vinculado a um atendimento não é encaminhado');
select tests.clear_authentication();
update private.ride_network set quote_enabled=false where environment='simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','parar a cotação para a lista');
select throws_ok($$select public.ride_external_handoff('chave-cotacao-1','uber',pg_temp.id('mine'))$$,'P0001','ride_feature_disabled',
 'parar a cotação para os encaminhamentos');
select is(public.ride_dashboard()->>'external_apps','false','e o painel informa a lista desligada');
select tests.authenticate_as('admin');
select is(public.ride_admin_external_apps()->>'in_effect','false','a administração informa que a lista não vale');
select is(public.ride_admin_external_apps()->>'quote_enabled','false','e que a cotação está desligada');
select tests.clear_authentication();
update private.ride_network set quote_enabled=true where environment='simulation';
select tests.authenticate_as('client_a');
select is(pg_temp.handoffs(),2,'nenhuma das recusas gravou encaminhamento');
select is(pg_temp.audits('ride.external_handoff'),2,'nem auditoria');
select tests.clear_authentication();
select is((select jsonb_agg(to_jsonb(h)-array['id','actor_id','route_case_id','created_at','request_key'] order by h.created_at,h.app desc)
   from private.ride_external_handoffs h),
 '[{"environment":"simulation","app":"uber","origin_area":"Saúde","destination_area":"Jabaquara","low_cents":1547,"high_cents":2093},
   {"environment":"simulation","app":"indrive","origin_area":"Saúde","destination_area":"Jabaquara","low_cents":null,"high_cents":null}]'::jsonb,
 'o registro guarda só o aplicativo, os bairros e a faixa mostrada');
select is((select count(*)::int from information_schema.columns where table_schema='private' and table_name='ride_external_handoffs'
   and data_type in ('jsonb','json','point','double precision','numeric')),0,'a tabela não tem coluna capaz de guardar coordenada');
delete from private.ride_route_points where route_id=pg_temp.id('mine');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_handoff('chave-uber-02','uber',pg_temp.id('mine'))$$,'P0001','route_unavailable',
 'com os pontos já apagados não há link a montar');
select is(jsonb_array_length(public.ride_export_my_data()->'external_handoffs'),2,'a pessoa exporta os próprios encaminhamentos');
select tests.authenticate_as('client_b');
select is(jsonb_array_length(public.ride_export_my_data()->'external_handoffs'),0,'e ninguém exporta os de outra pessoa');

-- ─── Limite por hora ────────────────────────────────────────────────────────────────────────
select tests.clear_authentication();
insert into private.ride_external_handoffs(environment,actor_id,app,route_case_id,origin_area,destination_area,request_key)
 select 'simulation',tests.uid('client_b'),'indrive',pg_temp.id('other'),'Saúde','Jabaquara','limite-'||lpad(n::text,3,'0') from generate_series(1,19) n;
select tests.authenticate_as('client_b');
select lives_ok($$select public.ride_external_handoff('chave-limite-20','uber',pg_temp.id('other'))$$,'o vigésimo encaminhamento da hora passa');
select throws_ok($$select public.ride_external_handoff('chave-limite-21','uber',pg_temp.id('other'))$$,'P0001','rate_limited','o vigésimo primeiro é recusado');
select is(public.ride_external_handoff('chave-limite-20','uber',pg_temp.id('other'))->>'replayed','true','repetir uma chave já gravada não conta no limite');

-- ─── Retenção e exclusão da conta ───────────────────────────────────────────────────────────
select tests.clear_authentication();
update private.ride_external_handoffs set created_at=now()-interval '31 days' where request_key='limite-001';
select private.purge_ride_safety();
select is((select count(*)::int from private.ride_external_handoffs where request_key='limite-001'),0,'encaminhamento com mais de 30 dias é apagado pela rotina de retenção');
select is((select count(*)::int from private.ride_external_handoffs where actor_id=tests.uid('client_b')),19,'os recentes ficam');
update public.profiles set deleted_at=now() where id=tests.uid('client_b');
select is((select count(*)::int from private.ride_external_handoffs where actor_id=tests.uid('client_b')),0,'a exclusão da conta apaga os encaminhamentos da pessoa');
select is((select count(*)::int from private.ride_external_handoffs where actor_id=tests.uid('client_a')),2,'e não toca os de outra pessoa');

-- ─── Desligar no ensaio ─────────────────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select lives_ok($$select public.ride_admin_set_external_app(pg_temp.key('uber-off'),'uber',false)$$,'administrador desliga o Uber');
select tests.authenticate_as('client_a');
select is(public.ride_external_options(pg_temp.id('mine'))->0->>'code','99','aplicativo desligado sai da lista');
select tests.authenticate_as('admin');
select lives_ok($$select public.ride_admin_set_external_apps_enabled(pg_temp.key('sim-off'),false,null,null,'fim do ensaio')$$,'administrador desliga a chave');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_options(pg_temp.id('mine'))$$,'P0001','ride_feature_disabled','com a chave desligada a lista volta a ser recusada');

select * from finish();
rollback;
