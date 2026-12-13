-- Central de Mobilidade · entrada direta (20261213130000). A pessoa abre outro aplicativo com dois
-- endereços quaisquer, sem trajeto medido e sem a rede WorkEasy: vale a mesma chave da lista, os
-- mesmos aplicativos e o mesmo limite, e o registro não guarda trajeto, área, coordenada nem faixa.
-- A busca de endereços tem limite por conta e só serve a função de borda. Só dados fictícios.
begin;
select no_plan();
select tests.setup_fixture();
create temp table direct_test as select tests.uid('client_a') as a;
grant select on direct_test to authenticated,anon,service_role;
create function pg_temp.a() returns uuid language sql stable as $$select a from direct_test$$;
create function pg_temp.key(p text) returns text language sql immutable as $$select md5('223:'||p)$$;
create function pg_temp.handoff_text() returns text language sql stable security definer as
 $$select coalesce(string_agg(to_jsonb(h)::text,' '),'') from private.ride_external_handoffs h$$;
create function pg_temp.handoffs() returns int language sql stable security definer as
 $$select count(*)::int from private.ride_external_handoffs$$;
create function pg_temp.audit_text() returns text language sql stable security definer as
 $$select coalesce(string_agg(data::text,' '),'') from public.audit_log where action='ride.external_handoff'$$;
create function pg_temp.usage() returns int language sql stable security definer as
 $$select coalesce(sum(calls),0)::int from private.ride_geocode_usage$$;
grant execute on function pg_temp.a(),pg_temp.key(text),pg_temp.handoff_text(),pg_temp.handoffs(),pg_temp.audit_text(),pg_temp.usage() to authenticated,anon,service_role;

-- The network of this deployment is off, as in a deployment without drivers.
update private.ride_network set module_enabled=false,quote_enabled=false,external_apps_enabled=false where environment='simulation';

-- ── Off: nothing is listed and nothing is recorded ──
select tests.authenticate_as('client_a');
select is(public.ride_dashboard()->>'external_direct','false','desligada, a tela não mostra a entrada direta');
select throws_ok($$select public.ride_external_direct_options()$$,'P0001','ride_feature_disabled','lista recusada com a chave desligada');
select throws_ok($$select public.ride_external_direct_handoff(pg_temp.key('off'),'uber')$$,'P0001','ride_feature_disabled',
 'encaminhamento recusado com a chave desligada');
select tests.clear_authentication();

-- ── On, with the module and the quote still off ──
update private.ride_network set external_apps_enabled=true where environment='simulation';
update private.ride_external_apps set enabled=true where environment='simulation' and code in ('uber','indrive');
select throws_ok($$select public.ride_external_direct_options()$$,'P0001','not_allowed','sem sessão não há lista');
select tests.authenticate_as('client_a');
select is(public.ride_dashboard()->>'external_direct','true','ligada, a tela mostra a entrada direta com o módulo desligado');
select is(public.ride_dashboard()->>'external_apps','false','a lista do pedido de corrida continua dependendo da cotação');
select is((select string_agg(e->>'code',',' order by o) from jsonb_array_elements(public.ride_external_direct_options()) with ordinality x(e,o)),
 'uber,indrive','só os aplicativos ligados, na ordem do servidor');
select ok(not exists(select from jsonb_array_elements(public.ride_external_direct_options()) e where jsonb_typeof(e->'estimate')<>'null'),
 'a entrada direta nunca tem estimativa');
select throws_ok($$select public.ride_external_direct_handoff(pg_temp.key('99'),'99')$$,'P0001','ride_external_app_unavailable',
 'aplicativo desligado é recusado');
select throws_ok($$select public.ride_external_direct_handoff('curta','uber')$$,'P0001','invalid_input','chave inválida é recusada');
select is(public.ride_external_direct_handoff(pg_temp.key('u'),'uber')->>'replayed','false','primeiro encaminhamento registrado');
select is(public.ride_external_direct_handoff(pg_temp.key('u'),'uber')->>'replayed','true','a mesma chave repete o mesmo registro');
select throws_ok($$select public.ride_external_direct_handoff(pg_temp.key('u'),'indrive')$$,'P0001','idempotency_conflict',
 'a mesma chave para outro aplicativo é conflito');
select is(pg_temp.handoffs(),1,'uma linha só');
select ok(pg_temp.handoff_text() !~ '-23\.|-46\.|Rua|Avenida' and pg_temp.handoff_text() ~ '"route_case_id": ?null'
 and pg_temp.handoff_text() ~ '"origin_area": ?null' and pg_temp.handoff_text() ~ '"low_cents": ?null',
 'o registro não guarda trajeto, área, coordenada, endereço nem faixa');
select ok(pg_temp.audit_text() ~ '"direct": ?true' and pg_temp.audit_text() ~ '"app": ?"uber"','a auditoria diz o aplicativo e que foi a entrada direta');
select is(jsonb_typeof(public.ride_external_direct_handoff(pg_temp.key('i'),'indrive')->'origin'),'null','nenhum ponto é devolvido');
select ok(public.ride_export_my_data()->'external_handoffs' @> jsonb_build_array(jsonb_build_object('app','uber')),
 'o encaminhamento direto entra no download de dados');

-- The hourly limit is the one of the other entries.
select tests.clear_authentication();
insert into private.ride_external_handoffs(environment,actor_id,app,request_key)
 select 'simulation',pg_temp.a(),'uber',md5('223:fill:'||g) from generate_series(1,18) g;
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_direct_handoff(pg_temp.key('many'),'uber')$$,'P0001','rate_limited','limite de 20 por hora');
select is(public.ride_external_direct_handoff(pg_temp.key('u'),'uber')->>'replayed','true','a repetição não conta no limite');
select tests.clear_authentication();

-- A direct row never carries an area or a range.
select throws_ok($$insert into private.ride_external_handoffs(environment,actor_id,app,request_key,origin_area)
 values('simulation',pg_temp.a(),'uber',md5('223:bad1'),'Saúde')$$,'23514',null,'área sem trajeto é recusada pela tabela');
select throws_ok($$insert into private.ride_external_handoffs(environment,actor_id,app,request_key,low_cents,high_cents)
 values('simulation',pg_temp.a(),'uber',md5('223:bad2'),1000,2000)$$,'23514',null,'faixa sem trajeto é recusada pela tabela');

-- ── Live needs the validity of the switch, and not the release of the network ──
update private.ride_deployment set environment='live';
update private.ride_network set module_enabled=false,quote_enabled=false,external_apps_enabled=true,external_apps_until=null where environment='live';
update private.ride_external_apps set enabled=true,valid_until=now()+interval '1 day' where environment='live' and code='uber';
select tests.authenticate_as('client_a');
select is(public.ride_dashboard()->>'external_direct','false','no ambiente real, sem validade a entrada direta fica desligada');
select tests.clear_authentication();
update private.ride_network set external_apps_until=now()+interval '1 day' where environment='live';
select tests.authenticate_as('client_a');
select is(public.ride_dashboard()->>'external_direct','true','com validade em vigor ela liga, mesmo com módulo e cotação desligados');
select is((select string_agg(e->>'code',',') from jsonb_array_elements(public.ride_external_direct_options()) e),'uber',
 'no ambiente real só aparece aplicativo com validade em vigor');
select tests.clear_authentication();
update private.ride_network set external_apps_until=now()-interval '1 minute' where environment='live';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_external_direct_options()$$,'P0001','ride_feature_disabled','validade vencida desliga sem ato de ninguém');
select tests.clear_authentication();
update private.ride_deployment set environment='simulation';

-- ── Address search: gate, limit and served area ──
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_geocode_gate(pg_temp.a())$$,'42501',null,'a conta não chama o controle da busca');
select throws_ok($$select public.ride_geocode_areas('[]')$$,'42501',null,'a conta não chama a consulta de áreas');
select tests.clear_authentication();
select tests.authenticate_service();
select lives_ok($$select public.ride_geocode_gate(pg_temp.a())$$,'a função de borda passa pelo controle com a entrada direta ligada');
select throws_ok($$select public.ride_geocode_gate(null)$$,'P0001','not_allowed','sem conta não há busca');
select is(pg_temp.usage(),1,'uma chamada contada');
select tests.clear_authentication();
update private.ride_geocode_usage set calls=60;
select tests.authenticate_service();
select throws_ok($$select public.ride_geocode_gate(pg_temp.a())$$,'P0001','rate_limited','limite de 60 buscas por minuto por conta');
select throws_ok($$select public.ride_geocode_areas('{}')$$,'P0001','invalid_input','a consulta de áreas só aceita uma lista');
select is(public.ride_geocode_areas('[{"lat":48.8584,"lng":2.2945},{"lat":"x"}]'),'[null,null]'::jsonb,
 'ponto fora de toda área atendida, ou inválido, não tem área');
select tests.clear_authentication();
update private.ride_network set external_apps_enabled=false where environment='simulation';
delete from private.ride_geocode_usage;
select tests.authenticate_service();
select throws_ok($$select public.ride_geocode_gate(pg_temp.a())$$,'P0001','ride_feature_disabled',
 'sem entrada direta e sem cotação, a busca não tem uso e é recusada');
select tests.clear_authentication();
update private.ride_network set module_enabled=true,quote_enabled=true where environment='simulation';
select tests.authenticate_service();
select lives_ok($$select public.ride_geocode_gate(pg_temp.a())$$,'com a cotação ligada a busca serve o pedido de corrida');
select tests.clear_authentication();

-- The usage rows leave with the account's handoffs.
select private.purge_ride_external_handoffs(pg_temp.a());
select is(pg_temp.usage()+pg_temp.handoffs(),0,'a exclusão da conta leva os encaminhamentos e o contador da busca');
select * from finish();
rollback;
