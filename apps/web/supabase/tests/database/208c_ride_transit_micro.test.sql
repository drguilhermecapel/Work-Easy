-- O17 etapa 6 · PAR-607: transporte público e micromobilidade, só em ensaio com dados fictícios.
-- Informação licenciada de linhas (consulta só de leitura, sem cobrança nem localização), uma
-- conexão acessível, uma interrupção de linha, desbloqueio pendente até a confirmação do
-- operador, fim do uso, bilhete de barco e separação entre informação e venda. Ao vivo nada
-- habilita as modalidades. Nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
create temp table t(k text primary key,id uuid not null);
grant all on t to authenticated,anon,service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('208c:'||p)::uuid$$;
create function pg_temp.op() returns uuid language sql immutable as $$select md5('o17-e6c:operadora')::uuid$$;
create function pg_temp.line(p text) returns uuid language sql immutable as $$select md5('o17-e6c:'||p)::uuid$$;
-- Leitura de conferência como dono do teste, enquanto o papel autenticado age.
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
-- Linhas de todas as tabelas que uma consulta poderia gravar.
create function pg_temp.writes() returns text language plpgsql security definer as $$declare r text; begin
 select (select count(*) from private.ride_transit_requests)||':'||(select count(*) from private.ride_transit_interruptions)||':'
  ||(select count(*) from private.ride_transit_lines)||':'||(select count(*) from private.ride_transit_stops)||':'
  ||(select count(*) from private.ride_transit_inventory)||':'||(select count(*) from private.ride_quotes)||':'
  ||(select count(*) from public.audit_log)||':'||(select count(*) from public.ride_legs)
  ||':'||(select coalesce(sum(n_tup_ins+n_tup_upd+n_tup_del),0) from pg_stat_xact_user_tables where schemaname in ('private','public')) into r; return r; end $$;
grant execute on function pg_temp.id(text),pg_temp.key(text),pg_temp.op(),pg_temp.line(text),pg_temp.v(text),pg_temp.writes() to authenticated,anon,service_role;

-- ─── Superfície e ambiente real ─────────────────────────────────────────────────────────────
select is((select string_agg(code||':'||operational||':'||flow,',' order by code) from private.ride_modalities
 where code in ('transit_info','transit_ticket','bike','scooter','boat')),
 'bike:true:micro,boat:true:boat,scooter:true:micro,transit_info:true:transit_info,transit_ticket:true:transit_ticket',
 'as cinco modalidades ganham fluxo operacional próprio');
select is((select string_agg(modality||':'||status||':'||coalesce(authorization_ref,'-')||':'||coalesce(valid_until::text,'-'),',' order by modality)
 from private.ride_market_modalities where environment='live' and modality in ('transit_info','transit_ticket','bike','scooter','boat')),
 'bike:inventory:-:-,boat:inventory:-:-,scooter:inventory:-:-,transit_info:inventory:-:-,transit_ticket:inventory:-:-',
 'ao vivo as cinco seguem em inventário, sem linha de autorização');
select is((select string_agg(modality||':'||status||':'||authorization_ref||':'||(valid_until='infinity'),',' order by modality)
 from private.ride_market_modalities where environment='simulation' and modality in ('transit_info','transit_ticket','bike','scooter','boat')),
 'bike:pilot:ficticio-o17-e6c:true,boat:pilot:ficticio-o17-e6c:true,scooter:pilot:ficticio-o17-e6c:true,transit_info:pilot:ficticio-o17-e6c:true,transit_ticket:pilot:ficticio-o17-e6c:true',
 'o ensaio recebe piloto fictício para as cinco');
select ok((select bool_and(note like 'Ensaio com dados fictícios%') from private.ride_market_modalities where environment='simulation'
 and modality in ('transit_info','transit_ticket','bike','scooter','boat')),'a nota do ensaio diz que os dados são fictícios');
select is((select string_agg(m||':'||private.ride_modality_issue('live',m,'Saúde','Saúde',now()+interval '1 hour'),',' order by m)
 from unnest(array['transit_info','transit_ticket','bike','scooter','boat']) m),
 'bike:not_authorized,boat:not_authorized,scooter:not_authorized,transit_info:not_authorized,transit_ticket:not_authorized','ao vivo as cinco seguem recusadas');
select is((select count(*)::int from private.ride_transit_operators where environment='live')+(select count(*)::int from private.ride_transit_lines where environment='live')
 +(select count(*)::int from private.ride_transit_inventory where environment='live'),0,'nenhum cadastro real é semeado');
select is((select string_agg(code||':'||kind||':'||licence_ref,',' order by code) from private.ride_transit_lines where environment='simulation'),
 'B1:boat:ficticio-o17-e6c-licenca,E1:bus:ficticio-o17-e6c-licenca,E2:metro:ficticio-o17-e6c-licenca','o ensaio traz três linhas fictícias com licença de dados fictícia');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relrowsecurity
 and c.relname like 'ride\_transit\_%' escape '\' and c.relkind='r'),7,'as sete tabelas têm RLS ligado');
select is((select count(*)::int from pg_class c cross join (values('anon'),('authenticated'),('service_role')) r(n)
 where c.relnamespace='private'::regnamespace and c.relname like 'ride\_transit\_%' escape '\' and c.relkind='r'
   and has_table_privilege(r.n,c.oid,'select,insert,update,delete')),0,'nenhum papel da API tem direito sobre as tabelas');
select is((select count(*)::int from pg_proc p cross join (values('anon'),('authenticated'),('service_role')) r(n)
 where p.pronamespace='private'::regnamespace and p.proname like 'ride\_transit\_%' escape '\' and has_function_privilege(r.n,p.oid,'execute')),0,
 'auxiliares não são executáveis pelos papéis da API');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('ride_transit_info','ride_transit_options',
 'ride_transit_request','ride_transit_requests','ride_transit_cancel','ride_transit_end_use','admin_ride_transit_registry','admin_save_ride_transit_operator',
 'admin_save_ride_transit_line','admin_save_ride_transit_connection','admin_record_ride_transit_interruption','admin_save_ride_transit_inventory')
 and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
 and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and 'search_path=""'=any(p.proconfig)),12,
 'as RPCs de passageiro e de cadastro são só do papel autenticado e fixam search_path vazio');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace
 and p.proname in ('ride_transit_operator_confirm','ride_transit_operator_decline','ride_transit_operator_end')
 and has_function_privilege('service_role',p.oid,'execute') and not has_function_privilege('authenticated',p.oid,'execute')
 and not has_function_privilege('anon',p.oid,'execute')),3,'a resposta do operador é exclusiva do papel de serviço');

-- ─── Informação: só leitura, sem cobrança nem localização ───────────────────────────────────
select is((select provolatile::text from pg_proc where oid='public.ride_transit_info(text,text,timestamptz,boolean)'::regprocedure),'s',
 'a consulta informativa é declarada estável, sem escrita possível');
select ok(not exists(select from pg_proc p cross join unnest(p.proargnames) a where p.oid='public.ride_transit_info(text,text,timestamptz,boolean)'::regprocedure
 and a ~* '(lat|lng|lon|position|location|coord)'),'a consulta recebe áreas, nunca uma posição');
select tests.authenticate_anon();
select throws_ok($$select public.ride_transit_info('Saúde','Terminal de ensaio')$$,'42501',null,'anônimo não consulta linhas');
select tests.authenticate_as('client_a');
insert into t values('antes',md5(pg_temp.writes())::uuid);
-- Conexão acessível: E1 até Vila Mariana, caminhada sem degraus, E2 até o terminal.
select is((select jsonb_path_query_array(public.ride_transit_info('Saúde','Terminal de ensaio'),'$.options[*].legs[*].code')),'["E1","E2"]'::jsonb,
 'Saúde → Terminal de ensaio: uma opção com conexão entre E1 e E2');
select is((select o->'walk'->>'minutes'||':'||(o->'walk'->>'step_free')||':'||(o->>'accessible')||':'||(o->>'interrupted')
 from jsonb_array_elements(public.ride_transit_info('Saúde','Terminal de ensaio')->'options') o),'4:true:true:false',
 'a conexão a pé tem 4 minutos sem degraus e a opção é acessível');
select is((select o->'legs'->0->'from'->>'access_note' from jsonb_array_elements(public.ride_transit_info('Saúde','Terminal de ensaio',null,true)->'options') o),
 'Piso tátil e plataforma no nível do ônibus','a acessibilidade de cada parada acompanha a resposta, também no filtro de acessíveis');
select is((select (o->>'accessible')||':'||(o->'legs'->0->>'code')||':'||(o->'legs'->0->'to'->>'accessible')
 from jsonb_array_elements(public.ride_transit_info('Saúde','Jabaquara')->'options') o),'false:E1:false',
 'Saúde → Jabaquara pela E1 chega a parada sem acessibilidade');
select is(jsonb_array_length(public.ride_transit_info('Saúde','Jabaquara',null,true)->'options'),0,'o filtro de acessíveis tira essa opção');
select is((public.ride_transit_info('Saúde','Terminal de ensaio')->'options'->0->'legs'->0->>'licence_ref'),'ficticio-o17-e6c-licenca',
 'cada trecho traz a referência da licença dos dados');
select throws_ok($$select public.ride_transit_info('Saúde','Saúde')$$,'P0001','invalid_input','origem e destino iguais são recusados');
select throws_ok($$select public.ride_transit_info('Saúde','Terminal de ensaio',now()+interval '40 days')$$,'P0001','invalid_input','horizonte limitado a 30 dias');
select throws_ok($$select public.ride_transit_info('Saúde','Bairro inexistente')$$,'P0001','ride_modality_unavailable','área fora da praça é recusada');
select is(md5(pg_temp.writes())::uuid,pg_temp.id('antes'),'nenhuma linha foi gravada pelas consultas informativas');
select tests.clear_authentication();

-- ─── Informação não habilita a venda ───────────────────────────────────────────────────────
update private.ride_market_modalities set status='inventory',authorization_ref=null,valid_until=null where environment='simulation' and modality='transit_ticket';
select tests.authenticate_as('client_a');
select is((public.ride_transit_info('Saúde','Terminal de ensaio')->>'ticket_sale'),'false','sem a linha do bilhete a resposta diz que não há venda');
select is(jsonb_array_length(public.ride_transit_info('Saúde','Terminal de ensaio')->'options'),1,'a informação continua respondendo');
select throws_ok($$select public.ride_transit_request(pg_temp.key('sem-venda'),'transit_ticket',pg_temp.op(),'Saúde',pg_temp.line('linha-e1'))$$,
 'P0001','ride_modality_unavailable','a autorização da informação não vende bilhete');
select tests.clear_authentication();
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity' where environment='simulation' and modality='transit_ticket';
update private.ride_market_modalities set status='inventory',authorization_ref=null,valid_until=null where environment='simulation' and modality='transit_info';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_transit_info('Saúde','Terminal de ensaio')$$,'P0001','ride_modality_unavailable','sem a linha da informação não há consulta');
select is((public.ride_transit_options('Saúde')->'kinds'->>'transit_ticket'),null,'e a venda de bilhete segue pela sua própria linha');
select tests.clear_authentication();
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity' where environment='simulation' and modality='transit_info';

-- ─── Interrupção de linha ──────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_record_ride_transit_interruption(pg_temp.key('obra'),pg_temp.line('linha-e2'),now()-interval '1 hour',
 now()+interval '2 hours','works','Obra fictícia na estação')$$,'P0001','not_allowed','passageiro não registra interrupção');
select tests.authenticate_as('admin');
select is((public.admin_record_ride_transit_interruption(pg_temp.key('obra'),pg_temp.line('linha-e2'),date_trunc('minute',now())-interval '1 hour',
 date_trunc('minute',now())+interval '2 hours','works','Obra fictícia na estação')->>'active'),'true','a operação registra a interrupção da E2');
select is((public.admin_record_ride_transit_interruption(pg_temp.key('obra'),pg_temp.line('linha-e2'),date_trunc('minute',now())-interval '1 hour',
 date_trunc('minute',now())+interval '2 hours','works','Obra fictícia na estação')->>'reason'),'works','repetir o registro responde o mesmo');
select is(pg_temp.v($$select count(*) from public.audit_log where action='ride.transit_interruption_saved' and entity_id='$$||pg_temp.key('obra')||$$'$$),'1',
 'a repetição não gera outra auditoria');
select throws_ok($$select public.admin_record_ride_transit_interruption(pg_temp.key('obra'),pg_temp.line('linha-e1'),now(),now()+interval '1 hour','works','Outra')$$,
 'P0001','idempotency_conflict','a mesma chave em outra linha é conflito');
select is(jsonb_array_length(public.admin_ride_transit_registry()->'interruptions'),1,'o cadastro lista a interrupção');
select tests.authenticate_as('client_a');
select is((select (o->>'interrupted')||':'||(o->'legs'->1->'interruptions'->0->>'note')
 from jsonb_array_elements(public.ride_transit_info('Saúde','Terminal de ensaio')->'options') o),'true:Obra fictícia na estação',
 'a opção com a E2 aparece interrompida, com a nota da operação');
select is((select o->>'interrupted' from jsonb_array_elements(public.ride_transit_info('Saúde','Terminal de ensaio',now()+interval '3 hours')->'options') o),
 'false','depois do fim da interrupção a opção volta ao normal');
select tests.clear_authentication();

-- ─── Desbloqueio de bicicleta pendente até o operador ──────────────────────────────────────
select tests.authenticate_as('client_a');
select is((public.ride_transit_options('Saúde')->'kinds'->>'bike'),null,'a bicicleta está aberta no ensaio em Saúde');
select is((select u->>'free' from jsonb_array_elements(public.ride_transit_options('Saúde')->'units') u where u->>'kind'='bike'),'5','cinco bicicletas livres');
select throws_ok($$select public.ride_transit_request(pg_temp.key('bike'),'bike',pg_temp.op(),'Saúde',pg_temp.line('linha-e1'))$$,'P0001','invalid_input',
 'bicicleta não leva linha');
insert into t select 'bike',(public.ride_transit_request(pg_temp.key('bike'),'bike',pg_temp.op(),'Saúde')->>'id')::uuid;
select is((select r->>'status'||':'||(r->>'charged_cents')||':'||(r->>'replayed') from public.ride_transit_request(pg_temp.key('bike'),'bike',pg_temp.op(),'Saúde') r),
 'pending:0:true','o pedido fica pendente, sem cobrança, e a repetição responde o mesmo');
select is((public.ride_transit_request(pg_temp.key('bike'),'bike',pg_temp.op(),'Saúde')->>'id')::uuid,pg_temp.id('bike'),'a repetição devolve o mesmo pedido');
select throws_ok($$select public.ride_transit_request(pg_temp.key('bike'),'scooter',pg_temp.op(),'Saúde')$$,'P0001','idempotency_conflict',
 'a mesma chave com outro pedido é conflito');
select throws_ok($$select public.ride_transit_request(pg_temp.key('bike-2'),'bike',pg_temp.op(),'Saúde')$$,'P0001','ride_transit_request_open',
 'só um pedido aberto por tipo');
select is((select u->>'free' from jsonb_array_elements(public.ride_transit_options('Saúde')->'units') u where u->>'kind'='bike'),'4','o pedido pendente ocupa uma unidade');
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike'),pg_temp.op(),'op-ensaio-001',750)$$,'42501',null,
 'o passageiro não confirma pelo operador');
select throws_ok($$select public.ride_transit_end_use(pg_temp.id('bike'))$$,'P0001','ride_transit_request_closed','não se encerra o uso antes do desbloqueio');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_transit_cancel(pg_temp.id('bike'))$$,'P0001','not_allowed','outra pessoa não cancela o pedido');
select throws_ok($$select public.ride_transit_end_use(pg_temp.id('bike'))$$,'P0001','not_allowed','outra pessoa não encerra o uso');
select is(jsonb_array_length(public.ride_transit_requests()),0,'outra pessoa não vê o pedido');
select tests.authenticate_anon();
select throws_ok($$select public.ride_transit_request(pg_temp.key('anon'),'bike',pg_temp.op(),'Saúde')$$,'42501',null,'anônimo não pede desbloqueio');
select tests.authenticate_service();
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike'),md5('outro')::uuid,'op-ensaio-001',750)$$,'P0001','not_allowed',
 'só o operador responsável confirma');
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike'),pg_temp.op(),'x',750)$$,'P0001','invalid_input','a referência de confirmação é obrigatória');
select is((select r->>'status'||':'||(r->>'confirmation_ref')||':'||(r->>'stated_cents')||':'||(r->>'charged_cents')||':'||(r->>'started_at' is not null)
 from public.ride_transit_operator_confirm(pg_temp.id('bike'),pg_temp.op(),'op-ensaio-001',750) r),'in_use:op-ensaio-001:750:0:true',
 'o operador confirma o desbloqueio: valor declarado registrado, nada cobrado aqui');
select is((public.ride_transit_operator_confirm(pg_temp.id('bike'),pg_temp.op(),'op-ensaio-001',750)->>'replayed'),'true','a confirmação repetida responde o mesmo');
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike'),pg_temp.op(),'op-ensaio-002',750)$$,'P0001','idempotency_conflict',
 'outra referência para o mesmo pedido é conflito');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_transit_cancel(pg_temp.id('bike'))$$,'P0001','ride_transit_request_closed','depois do desbloqueio não há cancelamento');
select is((select r->>'status'||':'||(r->>'ended_by')||':'||(r->>'stated_cents') from public.ride_transit_end_use(pg_temp.id('bike')) r),'ended:passenger:750',
 'fim do uso registrado pela passageira');
select is((public.ride_transit_end_use(pg_temp.id('bike'))->>'status'),'ended','encerrar de novo responde o mesmo');
select is((select u->>'free' from jsonb_array_elements(public.ride_transit_options('Saúde')->'units') u where u->>'kind'='bike'),'5','a unidade volta ao inventário');
select is((public.ride_transit_requests()->0->>'id')::uuid,pg_temp.id('bike'),'a passageira vê o seu pedido');
select tests.clear_authentication();
select is(pg_temp.v($$select sum(charged_cents)::text from private.ride_transit_requests$$),'0','nenhum centavo movimentado pelo produto');
-- A passageira encerrou primeiro: o operador ainda registra, uma vez, o valor final que declara, e a mudança fica auditada.
select tests.authenticate_service();
select is((select r->>'status'||':'||(r->>'ended_by')||':'||(r->>'stated_cents')||':'||(r->>'confirmed_cents')||':'||(r->>'final_stated')
 from public.ride_transit_operator_end(pg_temp.id('bike'),pg_temp.op(),820) r),'ended:passenger:820:750:true',
 'depois do fim pela passageira o operador registra o valor final, e o valor da confirmação continua guardado');
select is((public.ride_transit_operator_end(pg_temp.id('bike'),pg_temp.op(),820)->>'stated_cents'),'820','repetir o mesmo valor final responde o mesmo');
select throws_ok($$select public.ride_transit_operator_end(pg_temp.id('bike'),pg_temp.op(),900)$$,'P0001','idempotency_conflict',
 'o valor final só é registrado uma vez');
select is((public.ride_transit_operator_confirm(pg_temp.id('bike'),pg_temp.op(),'op-ensaio-001',750)->>'replayed'),'true',
 'a confirmação repetida continua respondendo o mesmo depois do valor final');
select tests.clear_authentication();
select is(pg_temp.v($$select (data->>'previous_cents')||'>'||(data->>'stated_cents') from public.audit_log where action='ride.transit_ended'
 and entity_id='$$||pg_temp.id('bike')||$$'$$),'750>820','a troca do valor fica auditada com o valor anterior');

-- ─── Inventório por área do operador, recusa e expiração ───────────────────────────────────
select tests.authenticate_as('admin');
select is((public.admin_save_ride_transit_inventory(pg_temp.op(),'Saúde','scooter',1,'ficticio-o17-e6c','infinity')->>'units'),'1','a operação reduz os patinetes a um');
select tests.authenticate_as('client_a');
insert into t select 'scooter-a',(public.ride_transit_request(pg_temp.key('scooter-a'),'scooter',pg_temp.op(),'Saúde')->>'id')::uuid;
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_transit_request(pg_temp.key('scooter-b'),'scooter',pg_temp.op(),'Saúde')$$,'P0001','ride_transit_unit_unavailable',
 'sem unidade livre o pedido é recusado');
select throws_ok($$select public.ride_transit_request(pg_temp.key('scooter-c'),'scooter',pg_temp.op(),'Vila Mariana')$$,'P0001','ride_transit_unit_unavailable',
 'fora da área do operador não há unidade');
select tests.authenticate_service();
select is((public.ride_transit_operator_decline(pg_temp.id('scooter-a'),pg_temp.op(),'no_unit')->>'status'),'declined','o operador recusa o pedido');
select tests.authenticate_as('client_b');
insert into t select 'scooter-b',(public.ride_transit_request(pg_temp.key('scooter-b'),'scooter',pg_temp.op(),'Saúde')->>'id')::uuid;
select ok(pg_temp.id('scooter-b') is not null,'com a recusa a unidade fica livre para outra pessoa');
select tests.clear_authentication();
update private.ride_transit_requests set created_at=now()-interval '1 hour',expires_at=now()-interval '1 minute' where id=pg_temp.id('scooter-b');
select tests.authenticate_service();
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('scooter-b'),pg_temp.op(),'op-ensaio-003',300)$$,'P0001','ride_transit_request_expired',
 'pedido vencido não é confirmado');
select tests.authenticate_as('client_b');
select is((public.ride_transit_requests()->0->>'status'),'expired','a passageira vê o pedido como vencido');

-- ─── Bilhete de barco ─────────────────────────────────────────────────────────────────────
select throws_ok($$select public.ride_transit_request(pg_temp.key('barco-sem-linha'),'boat',pg_temp.op(),'Terminal de ensaio')$$,'P0001','invalid_input',
 'bilhete de barco exige a travessia');
select throws_ok($$select public.ride_transit_request(pg_temp.key('barco-onibus'),'boat',pg_temp.op(),'Terminal de ensaio',pg_temp.line('linha-e2'))$$,
 'P0001','invalid_input','linha que não é de barco não vende bilhete de barco');
insert into t select 'barco',(public.ride_transit_request(pg_temp.key('barco'),'boat',pg_temp.op(),'Terminal de ensaio',pg_temp.line('travessia-b1'))->>'id')::uuid;
select tests.authenticate_service();
select is((public.ride_transit_operator_confirm(pg_temp.id('barco'),pg_temp.op(),'op-barco-001',1200)->>'status'),'confirmed','o operador fluvial emite o bilhete');
select is((select r->>'status'||':'||(r->>'ended_by')||':'||(r->>'stated_cents') from public.ride_transit_operator_end(pg_temp.id('barco'),pg_temp.op(),1100) r),
 'ended:operator:1100','o operador registra o uso do bilhete com o valor final que declarou');
select throws_ok($$select public.ride_transit_operator_end(pg_temp.id('barco'),pg_temp.op(),900)$$,'P0001','idempotency_conflict','outro valor final é conflito');
select tests.clear_authentication();
select is(pg_temp.v($$select count(*) from public.audit_log where action='ride.transit_confirmed'$$),'2','cada confirmação do operador fica auditada');
select is(pg_temp.v($$select count(*) from public.audit_log where action in ('ride.transit_ended','ride.transit_declined')$$),'3',
 'os encerramentos do operador e a recusa também ficam auditados');

-- ─── O operador só confirma enquanto segue habilitado, sob contrato e com inventário válido ──
select tests.authenticate_as('client_b');
insert into t select 'bike-off',(public.ride_transit_request(pg_temp.key('bike-off'),'bike',pg_temp.op(),'Saúde')->>'id')::uuid;
select tests.clear_authentication();
update private.ride_transit_inventory set valid_until=now()-interval '1 minute' where operator_id=pg_temp.op() and area='Saúde' and kind='bike';
select tests.authenticate_service();
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike-off'),pg_temp.op(),'op-ensaio-009',500)$$,'P0001','ride_transit_unit_unavailable',
 'com o inventário vencido o operador não desbloqueia');
select tests.clear_authentication();
update private.ride_transit_inventory set valid_until='infinity' where operator_id=pg_temp.op() and area='Saúde' and kind='bike';
update private.ride_transit_operators set enabled=false where id=pg_temp.op();
select tests.authenticate_service();
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike-off'),pg_temp.op(),'op-ensaio-009',500)$$,'P0001','ride_transit_unit_unavailable',
 'um operador desabilitado não desbloqueia');
select tests.clear_authentication();
update private.ride_transit_operators set enabled=true,valid_until=now()-interval '1 minute' where id=pg_temp.op();
select tests.authenticate_service();
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike-off'),pg_temp.op(),'op-ensaio-009',500)$$,'P0001','ride_transit_unit_unavailable',
 'um operador com contrato vencido não desbloqueia');
select tests.clear_authentication();
update private.ride_transit_operators set valid_until='infinity',kinds=array['transit_info','transit_ticket','scooter','boat'] where id=pg_temp.op();
select tests.authenticate_service();
select throws_ok($$select public.ride_transit_operator_confirm(pg_temp.id('bike-off'),pg_temp.op(),'op-ensaio-009',500)$$,'P0001','ride_transit_unit_unavailable',
 'um operador sem a bicicleta no contrato não desbloqueia');
select tests.clear_authentication();
select is(pg_temp.v($$select status from private.ride_transit_requests where id='$$||pg_temp.id('bike-off')||$$'$$),'pending','o pedido segue pendente, sem desbloqueio');
update private.ride_transit_operators set kinds=array['transit_info','transit_ticket','bike','scooter','boat'] where id=pg_temp.op();
select tests.authenticate_service();
select is((public.ride_transit_operator_confirm(pg_temp.id('bike-off'),pg_temp.op(),'op-ensaio-009',500)->>'status'),'in_use',
 'de volta à regra o operador desbloqueia');
select tests.clear_authentication();

-- ─── Cadastro da operação ─────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_transit_registry()$$,'P0001','not_allowed','passageiro não lê o cadastro');
select tests.authenticate_as('admin');
select is((public.admin_save_ride_transit_operator(pg_temp.key('op2'),'Operadora fictícia dois','ficticio-208c',array['transit_info','bike'],'infinity',true)->>'enabled'),
 'true','a operação cadastra outra operadora');
select is((jsonb_array_length(public.admin_save_ride_transit_line(pg_temp.key('l9'),pg_temp.key('op2'),'E9','Linha fictícia nove','bus','ficticio-208c','infinity',true,
 '[{"area":"Jabaquara","name":"Ponto J","accessible":true},{"area":"Vila Mariana","name":"Ponto V","accessible":true,"access_note":"Rampa"}]')->'stops')),2,
 'e uma linha com duas paradas');
select is((public.admin_save_ride_transit_line(pg_temp.key('l9'),pg_temp.key('op2'),'E9','Linha fictícia nove','bus','ficticio-208c','infinity',true,
 '[{"area":"Jabaquara","name":"Ponto J","accessible":true},{"area":"Vila Mariana","name":"Ponto V","accessible":true,"access_note":"Rampa"}]')->>'code'),'E9',
 'repetir o cadastro da linha responde o mesmo');
select is(pg_temp.v($$select count(*) from public.audit_log where action='ride.transit_line_saved' and entity_id='$$||pg_temp.key('l9')||$$'$$),'1',
 'a repetição não gera outra auditoria');
select throws_ok($$select public.admin_save_ride_transit_line(pg_temp.key('l9'),pg_temp.key('op2'),'E9','Linha','bus','ficticio-208c','infinity',true,
 '[{"area":"Jabaquara","name":"Ponto J","accessible":true}]')$$,'P0001','invalid_input','uma linha precisa de ao menos duas paradas');
select throws_ok($$select public.admin_save_ride_transit_line(pg_temp.key('l8'),pg_temp.key('op2'),'E8','Linha','bus','ficticio-208c','infinity',true,
 '[{"area":"Jabaquara","name":"Ponto J","accessible":"sim"},{"area":"Saúde","name":"Ponto S","accessible":true}]')$$,'P0001','invalid_input',
 'a acessibilidade de cada parada é obrigatória e booleana');
select is((public.admin_save_ride_transit_connection(pg_temp.line('linha-e1'),2,pg_temp.key('l9'),2,3,false,'Escada na passagem')->>'step_free'),'false',
 'a operação registra uma caminhada com degraus');
select throws_ok($$select public.admin_save_ride_transit_inventory(pg_temp.key('op2'),'Saúde','boat',3,'ficticio-208c','infinity')$$,'P0001','invalid_input',
 'inventário só para os tipos do contrato da operadora');
select tests.clear_authentication();
select throws_ok($$insert into private.ride_transit_operators(id,environment,name,contract_ref,kinds,valid_until,enabled)
 values(gen_random_uuid(),'live','Real','ficticio-x',array['bike'],now()+interval '1 month',true)$$,'23514',null,
 'ao vivo uma operadora habilitada exige contrato real e validade finita');
select throws_ok($$insert into private.ride_transit_lines(id,environment,operator_id,code,name,kind,licence_ref,licence_until,enabled)
 values(gen_random_uuid(),'live',pg_temp.op(),'X1','Real','bus','ensaio-x','infinity',true)$$,'23514',null,'ao vivo uma linha habilitada exige licença real');
select throws_ok($$update private.ride_transit_requests set charged_cents=100 where id=pg_temp.id('bike')$$,'23514',null,'o produto nunca registra cobrança');

select * from finish();
rollback;
