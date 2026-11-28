-- O17 etapa 6 · PAR-603: táxi e moto por regime local, só em ensaio com dados fictícios.
-- Cadastros separados: permissão de táxi e regra tarifária admitida; liberação de condutor e
-- veículo de moto. Ensaios: preço final do táxi, recusa de trajeto, falta de capacete e
-- veículo irregular. Ao vivo nada habilita as modalidades. Nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
create temp table t(k text primary key,id uuid not null);
create temp table w(k text primary key,at timestamptz not null);
grant all on t,w to authenticated,anon,service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.at(p text) returns timestamptz language sql stable as $$select at from w where k=p$$;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('208a:'||p)::uuid$$;
create function pg_temp.audits(p_action text,p_entity text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action and entity_id=p_entity$$;
-- Leitura de conferência como dono do teste, enquanto o papel autenticado age.
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
grant execute on function pg_temp.id(text),pg_temp.at(text),pg_temp.key(text),pg_temp.audits(text,text),pg_temp.v(text) to authenticated,anon,service_role;
create function pg_temp.leg(p_label text) returns void language sql as $$
 insert into t select p_label,l.id from public.ride_legs l where l.ride_id=pg_temp.id(p_label||':ride') $$;
insert into w values('a',now()+interval '3 hours'),('b',now()+interval '8 hours'),('c',now()+interval '14 hours'),('d',now()+interval '20 hours');
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
 select tests.uid(u),'simulation','sedan','approved',private.sp_date(now())+30,tests.uid('admin'),true
 from unnest(array['provider_b','provider_c','provider_d','provider_e']) u;
insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity)
 select 'simulation',p.o,p.d,m,'ficticio-208a',tstzrange(now()-interval '1 day',now()+interval '2 days')
 from (values('Saúde','Jabaquara'),('Jabaquara','Saúde')) p(o,d) cross join unnest(array['cash','pix']) m;

-- ─── Superfície e ambiente real ─────────────────────────────────────────────────────────────
select is((select string_agg(code||':'||operational||':'||flow,',' order by code) from private.ride_modalities where code in ('taxi','moto')),
 'moto:true:moto,taxi:true:taxi','táxi e moto ganham fluxo operacional próprio');
select is((select string_agg(modality||':'||status||':'||coalesce(authorization_ref,'-')||':'||coalesce(valid_until::text,'-'),',' order by modality)
 from private.ride_market_modalities where environment='live' and modality in ('taxi','moto')),'moto:inventory:-:-,taxi:inventory:-:-',
 'ao vivo táxi e moto seguem em inventário, sem linha de autorização');
select is((select string_agg(modality||':'||status||':'||authorization_ref||':'||(valid_until='infinity'),',' order by modality)
 from private.ride_market_modalities where environment='simulation' and modality in ('taxi','moto')),'moto:pilot:ficticio-o17-e6c:true,taxi:pilot:ficticio-o17-e6c:true',
 'o ensaio recebe piloto fictício para as duas modalidades');
select ok((select bool_and(note like 'Ensaio com dados fictícios%') from private.ride_market_modalities where environment='simulation' and modality in ('taxi','moto')),
 'a nota do ensaio diz que os dados são fictícios');
select is(private.ride_modality_issue('live','taxi','Saúde','Jabaquara',now()+interval '1 hour'),'not_authorized','ao vivo o táxi segue recusado');
select is(private.ride_modality_issue('live','moto','Saúde','Jabaquara',now()+interval '1 hour'),'not_authorized','ao vivo a moto segue recusada');
select is((select count(*)::int from private.ride_taxi_fare_rules where environment='live')+(select count(*)::int from private.ride_taxi_permits)
 +(select count(*)::int from private.ride_moto_clearances),0,'nenhum cadastro real é semeado; o ensaio não traz permissão nem liberação');
select is((select count(*)::int||':'||bool_and(kind='meter' and reference='ficticio-o17-e6c') from private.ride_taxi_fare_rules where environment='simulation'),
 (select count(*)::int from private.ride_market_areas where environment='simulation')||':true','cada área do ensaio recebe uma regra de taxímetro fictícia');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relrowsecurity
 and c.relname in ('ride_taxi_permits','ride_taxi_fare_rules','ride_taxi_fare_entries','ride_moto_clearances','ride_leg_taxi_moto','ride_taxi_route_refusals')),6,
 'as seis tabelas têm RLS ligado');
select is((select count(*)::int from pg_class c cross join (values('anon'),('authenticated'),('service_role')) r(n)
 where c.relnamespace='private'::regnamespace and c.relname in ('ride_taxi_permits','ride_taxi_fare_rules','ride_taxi_fare_entries','ride_moto_clearances',
   'ride_leg_taxi_moto','ride_taxi_route_refusals') and has_table_privilege(r.n,c.oid,'select,insert,update,delete')),0,'nenhum papel da API tem direito sobre as tabelas');
select is((select count(*)::int from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
 where p.pronamespace='private'::regnamespace and p.proname in ('ride_label_list_ok','ride_rehearsal_ref','ride_taxi_price','ride_taxi_permit_issue',
   'ride_moto_issue','ride_moto_issue_rank','ride_moto_supply_issue','ride_taxi_moto_issue','ride_before_taxi_moto_eligible','ride_offer_eligible',
   'require_ride_taxi_moto_driver','check_ride_taxi_moto_leg','freeze_ride_taxi_moto','check_ride_taxi_moto_amendment','ride_taxi_permit_view',
   'ride_taxi_rule_view','ride_moto_clearance_view')
 and a.privilege_type='EXECUTE' and a.grantee in (0,(select oid from pg_roles where rolname='anon'),(select oid from pg_roles where rolname='authenticated'),
   (select oid from pg_roles where rolname='service_role'))),0,'auxiliares e gatilhos não são executáveis pelos papéis da API');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('ride_taxi_moto_options','ride_quote_taxi',
   'ride_quote_moto','ride_taxi_moto_state','driver_refuse_taxi_route','admin_ride_taxi_moto_registry','admin_save_ride_taxi_permit',
   'admin_save_ride_taxi_fare_rule','admin_save_ride_moto_clearance')
 and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
 and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),9,
 'as nove RPCs são só de quem tem sessão, com search_path vazio');
select has_function('private','ride_before_taxi_moto_eligible',array['uuid','ride_legs'],'a elegibilidade anterior foi preservada sob o novo nome');
select throws_ok($$insert into private.ride_taxi_permits(driver_id,environment,permit_ref,municipality,valid_until,reviewed_by)
 values(tests.uid('provider_b'),'live','ficticio-x','São Paulo',now()+interval '1 month',tests.uid('admin'))$$,'23514',null,
 'ao vivo uma permissão com referência de ensaio é recusada pela tabela');
select throws_ok($$insert into private.ride_taxi_fare_rules(environment,area,kind,flag_cents,km_cents,minute_cents,reference,reviewed_ref,valid_until)
 values('live','Saúde','meter',1,1,1,'DEC-1','REV-1','infinity')$$,'23514',null,'ao vivo uma regra tarifária sem validade finita é recusada');
select throws_ok($$insert into private.ride_taxi_fare_rules(environment,area,kind,flag_cents,km_cents,minute_cents,reference,reviewed_ref,valid_until)
 values('simulation','Área x','table',1,null,null,'r','r','infinity')$$,'23514',null,'regra de tabela não leva parâmetros de taxímetro');

-- ─── Cadastros da operação ──────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_taxi_moto_registry()$$,'P0001','not_allowed','quem não é da operação não lê os cadastros');
select throws_ok($$select public.admin_save_ride_taxi_permit(tests.uid('provider_b'),'perm-1','São Paulo',now()+interval '30 days')$$,'P0001','not_allowed',
 'quem não é da operação não registra permissão');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_save_ride_taxi_permit(tests.uid('admin'),'perm-1','São Paulo',now()+interval '30 days')$$,'P0001',null,
 'a operação não registra a própria permissão');
select throws_ok($$select public.admin_save_ride_taxi_permit(tests.uid('provider_b'),'x','São Paulo',now()+interval '30 days')$$,'P0001','invalid_input',
 'referência curta demais é inválida');
select throws_ok($$select public.admin_save_ride_taxi_permit(tests.uid('provider_b'),'perm-1','São Paulo',now()-interval '1 day')$$,'P0001','invalid_input',
 'permissão já vencida é inválida');
select throws_ok($$select public.admin_save_ride_taxi_permit(tests.uid('client_b'),'perm-1','São Paulo',now()+interval '30 days')$$,'P0001','driver_ineligible',
 'quem não é motorista aprovado não recebe permissão');
select is(public.admin_save_ride_taxi_permit(tests.uid('provider_b'),'ficticio-taxi-b','São Paulo',now()+interval '30 days')->>'municipality','São Paulo',
 'a operação registra a permissão de táxi do motorista');
select tests.clear_authentication();
insert into w select 'permit-b',valid_until from private.ride_taxi_permits where driver_id=tests.uid('provider_b');
select tests.authenticate_as('admin');
select is(public.admin_save_ride_taxi_permit(tests.uid('provider_b'),'ficticio-taxi-b','São Paulo',pg_temp.at('permit-b'))->>'permit_ref','ficticio-taxi-b',
 'repetir o mesmo registro devolve o mesmo cadastro');
select is(pg_temp.audits('ride.taxi_permit_saved',tests.uid('provider_b')::text),1,'a repetição não gera outra auditoria');
select tests.clear_authentication();
insert into t select 'rule-jab',id from private.ride_taxi_fare_rules where environment='simulation' and area='Jabaquara';
select tests.authenticate_as('admin');
select is(public.admin_save_ride_taxi_fare_rule(pg_temp.id('rule-jab'),'Jabaquara','table',null,null,null,
 '[{"destination":"Saúde","cents":3200}]','ficticio-tabela-208a','ficticio-revisao-208a','infinity')->'entries','[{"cents": 3200, "destination": "Saúde"}]'::jsonb,
 'a operação cadastra uma tabela de preço fixo por destino');
select throws_ok($$select public.admin_save_ride_taxi_fare_rule(pg_temp.key('rule-dup'),'Jabaquara','meter',100,100,100,'[]','r','r',now()+interval '1 day')$$,
 'P0001','ride_registry_duplicate','a área tem uma só regra admitida');
select throws_ok($$select public.admin_save_ride_taxi_fare_rule(pg_temp.key('rule-x'),'Saúde','table',null,null,null,'[]','r','r','infinity')$$,'P0001','invalid_input',
 'tabela sem preços é inválida');
select throws_ok($$select public.admin_save_ride_taxi_fare_rule(pg_temp.key('rule-x'),'Saúde','table',null,null,null,'[{"destination":"Saúde","cents":1.5}]','r','r','infinity')$$,
 'P0001','invalid_input','preço fracionado é inválido');
select is(jsonb_array_length(public.admin_ride_taxi_moto_registry()->'fare_rules'),pg_temp.v($q$select count(*)::int from private.ride_taxi_fare_rules where environment='simulation'$q$)::int,
 'a lista mostra as regras do ambiente da implantação');
-- Só a moto de provider_d, com um capacete.
select is(public.admin_save_ride_moto_clearance(tests.uid('provider_d'),'cnh-a-ficticia','placa-ficticia-d',true,1,'seguro-ficticio-d',now()+interval '30 days',
 'treino-ficticio-d',array['Saúde','Jabaquara'],array['Av. Jabaquara'],now()+interval '30 days')->>'helmets','1','a operação registra a liberação da moto');
select throws_ok($$select public.admin_save_ride_moto_clearance(tests.uid('provider_c'),'cnh-a','placa-c',true,2,'seguro-c',now()+interval '30 days',
 'treino-c',array['Área inexistente'],'{}',now()+interval '30 days')$$,'P0001','invalid_input','área fora da praça é inválida');
select throws_ok($$select public.admin_save_ride_moto_clearance(tests.uid('provider_c'),'cnh-a','placa-c',true,2,'seguro-c',now()-interval '1 day',
 'treino-c',array['Saúde'],'{}',now()+interval '30 days')$$,'P0001','invalid_input','seguro vencido é inválido');
select tests.clear_authentication();
select is((select (s.permit is not null)||':'||(s.clearance is null)
 from (select (select permit_ref from private.ride_taxi_permits where driver_id=tests.uid('provider_b')) permit,
   (select licence_ref from private.ride_moto_clearances where driver_id=tests.uid('provider_b')) clearance) s),'true:true',
 'a permissão de táxi não cria liberação de moto');

-- ─── Ensaio · preço final do táxi ───────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select is(public.ride_taxi_moto_options('Saúde','Jabaquara',pg_temp.at('a'))#>>'{taxi,rule,kind}','meter','a área informa a regra admitida');
select is(public.ride_taxi_moto_options('Jabaquara','Saúde',pg_temp.at('a'))#>>'{taxi,rule,table_cents}','3200','a tabela informa o preço do destino');
select ok(public.ride_taxi_moto_options('Saúde','Jabaquara',pg_temp.at('a'))#>'{taxi,reason}'='null'::jsonb,'o táxi está aberto no ensaio');
select throws_ok($$select public.ride_quote_taxi(null,pg_temp.at('a'),'Saúde','Jabaquara')$$,'P0001','invalid_input','chave nula é inválida');
select throws_ok($$select public.ride_quote_taxi(pg_temp.key('t-vm'),pg_temp.at('a'),'Jabaquara','Vila Mariana')$$,'P0001','ride_taxi_fare_unavailable',
 'sem preço na tabela para o destino o táxi não é cotado');
insert into t select 't:quote',(public.ride_quote_taxi(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Jabaquara')->>'id')::uuid;
insert into t select 'tt:quote',(public.ride_quote_taxi(pg_temp.key('tt'),pg_temp.at('c'),'Jabaquara','Saúde')->>'id')::uuid;
select tests.clear_authentication();
create temp table expect as select (550+(l->>'meters')::int*300/1000+(l->>'duration_minutes')::int*60) as cents
 from private.ride_quotes q cross join lateral jsonb_array_elements(q.legs) l where q.id=pg_temp.id('t:quote');
grant select on expect to authenticated;
select tests.authenticate_as('client_a');
select is((public.ride_quote_taxi(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Jabaquara')#>>'{taxi,final_cents}')::int,(select cents from expect),
 'o passageiro vê o preço final do taxímetro admitido antes de aceitar');
select is((select (l->>'fare_cents')::int from jsonb_array_elements(public.ride_quote_taxi(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Jabaquara')->'legs') l),
 (select cents from expect),'o trecho da proposta tem o preço final como tarifa');
select is((public.ride_quote_taxi(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Jabaquara')->>'id')::uuid||':'||
 (public.ride_quote_taxi(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Jabaquara')->>'replayed'),pg_temp.id('t:quote')||':true','repetir a cotação devolve a mesma proposta');
select throws_ok($$select public.ride_quote_taxi(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Vila Mariana')$$,'P0001','idempotency_conflict',
 'a mesma chave com outro destino é conflito');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('t'),pg_temp.at('a'),'Saúde','Jabaquara',array['Av. Jabaquara'])$$,'P0001','idempotency_conflict',
 'a chave do táxi não serve à moto');
select is((public.ride_quote_taxi(pg_temp.key('tt'),pg_temp.at('c'),'Jabaquara','Saúde')#>>'{taxi,final_cents}')||':'||
 (public.ride_quote_taxi(pg_temp.key('tt'),pg_temp.at('c'),'Jabaquara','Saúde')#>>'{taxi,kind}'),'3200:table','a tabela fixa dá o preço final do destino');
select tests.clear_authentication();
select is((select (l->>'fee_cents')::int+(l->>'driver_cents')::int=(l->>'fare_cents')::int and (l->>'extras_cents')::int=0
 and (l->>'limit_cents')=(l->>'fare_cents') and q.total_cents=(l->>'fare_cents')::int from private.ride_quotes q cross join lateral jsonb_array_elements(q.legs) l
 where q.id=pg_temp.id('t:quote')),true,'motorista + comissão = preço final, sem adicional e com limite igual ao preço');
select is((select price_rules->'1'->>'kind' from private.ride_quotes where id=pg_temp.id('t:quote')),'taxi','a regra de preço do trecho é a do táxi');
select is((select array_agg(modality) from private.ride_quote_modes where quote_id=pg_temp.id('t:quote')),array['taxi'],'a modalidade táxi fica presa à proposta');
-- Regra alterada depois da proposta: o aceite pede nova cotação.
update private.ride_taxi_fare_entries set cents=3300 where rule_id=pg_temp.id('rule-jab');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_consent(pg_temp.id('tt:quote'),true)$$,'P0001','requote_required','preço admitido alterado depois da proposta exige nova cotação');
insert into t select 't:ride',(public.ride_consent(pg_temp.id('t:quote'),true)->>'ride_id')::uuid;
select tests.clear_authentication();
select pg_temp.leg('t');
select is((select fare_cents from public.ride_legs where id=pg_temp.id('t')),(select cents from expect),'o trecho nasce com o preço final aceito');
select is((select kind||':'||rule_kind||':'||price_cents||':'||reference from private.ride_leg_taxi_moto where leg_id=pg_temp.id('t')),
 'taxi:meter:'||(select cents from expect)||':ficticio-o17-e6c','os termos do táxi ficam congelados no trecho');
select tests.authenticate_as('client_a');
select is(public.ride_taxi_moto_state(pg_temp.id('t'))->>'price_cents',(select cents::text from expect),'o passageiro lê o preço do táxi');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_taxi_moto_state(pg_temp.id('t'))$$,'P0001','not_allowed','outra pessoa não lê o trecho');
select tests.clear_authentication();

-- Despacho: só quem tem permissão de táxi válida recebe a oferta.
select is((select string_agg(u||':'||private.ride_offer_eligible(tests.uid(u),l),',' order by u) from public.ride_legs l
 cross join unnest(array['provider_b','provider_d','provider_e']) u where l.id=pg_temp.id('t')),'provider_b:true,provider_d:false,provider_e:false',
 'só o motorista com permissão de táxi é elegível; a liberação de moto não serve ao táxi');
select tests.authenticate_as('provider_d');
select throws_ok($$select public.ride_accept_offer(pg_temp.id('t'),pg_temp.key('t-accept-d'))$$,'P0001','offer_unavailable','motorista de moto não aceita o táxi');
select tests.clear_authentication();
select throws_ok($$update public.ride_legs set driver_id=tests.uid('provider_e'),status='accepted' where id=pg_temp.id('t')$$,'P0001','ride_taxi_permit_required',
 'nenhum caminho designa motorista sem permissão');
update private.ride_taxi_permits set municipality='Município de ensaio B' where driver_id=tests.uid('provider_b');
select is(private.ride_offer_eligible(tests.uid('provider_b'),(select l from public.ride_legs l where id=pg_temp.id('t'))),false,
 'permissão de outro município não serve à praça');
update private.ride_taxi_permits set municipality='São Paulo',valid_until=pg_temp.at('a') where driver_id=tests.uid('provider_b');
select is(private.ride_taxi_moto_issue(tests.uid('provider_b'),(select l from public.ride_legs l where id=pg_temp.id('t'))),'ride_taxi_permit_expired',
 'permissão que vence antes do fim do trecho não serve');
update private.ride_taxi_permits set valid_until=now()+interval '30 days' where driver_id=tests.uid('provider_b');
select tests.authenticate_as('provider_b');
select is(public.ride_accept_offer(pg_temp.id('t'),pg_temp.key('t-accept-b'))->>'status','accepted','o taxista com permissão aceita');
select is(public.ride_taxi_moto_state(pg_temp.id('t'))->>'may_refuse','true','o taxista designado pode recusar o trajeto');

-- ─── Ensaio · recusa de trajeto pelo taxista ────────────────────────────────────────────────
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'motivo inventado',null,pg_temp.key('r1'))$$,'P0001','invalid_input','motivo fora da lista é inválido');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'other',null,pg_temp.key('r1'))$$,'P0001','invalid_input','"outro" exige descrição');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'other',repeat('x',201),pg_temp.key('r1'))$$,'P0001','invalid_input','descrição longa demais é inválida');
select tests.authenticate_as('client_a');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'road_blocked',null,pg_temp.key('r-pass'))$$,'P0001','not_allowed','o passageiro não recusa como taxista');
select tests.authenticate_as('provider_e');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'road_blocked',null,pg_temp.key('r-e'))$$,'P0001','not_allowed','outro motorista não recusa o trecho');
select tests.authenticate_as('provider_b');
select is(public.driver_refuse_taxi_route(pg_temp.id('t'),'road_blocked','Via interditada no ensaio',pg_temp.key('r1'))->>'status','requested',
 'a recusa devolve o trecho ao despacho');
select is(public.driver_refuse_taxi_route(pg_temp.id('t'),'road_blocked','Via interditada no ensaio',pg_temp.key('r1'))->>'replayed','true',
 'repetir a recusa devolve o mesmo resultado');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'unsafe_route',null,pg_temp.key('r1'))$$,'P0001','idempotency_conflict',
 'a mesma chave com outro motivo é conflito');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('t'),'road_blocked',null,pg_temp.key('r2'))$$,'P0001','not_allowed',
 'depois da recusa o trecho não é mais do taxista');
select tests.clear_authentication();
select is((select status||':'||coalesce(driver_id::text,'sem motorista')||':'||(driver_slot is null) from public.ride_legs where id=pg_temp.id('t')),
 'requested:sem motorista:true','o trecho volta sem motorista e sem agenda');
select is((select count(*)::int||':'||min(reason)||':'||min(note) from private.ride_taxi_route_refusals where leg_id=pg_temp.id('t')),'1:road_blocked:Via interditada no ensaio',
 'a recusa fica registrada uma vez, com o motivo');
select is((select action||':'||from_status||':'||to_status from private.ride_events where leg_id=pg_temp.id('t') and operation_key=pg_temp.key('r1')),
 'taxi_route_refused:accepted:requested','o histórico do trecho registra a recusa');
select ok(exists(select from private.ride_passenger_notices where leg_id=pg_temp.id('t') and owner_id=tests.uid('client_a') and event='taxi_route_refused'),
 'o passageiro recebe o aviso da recusa');
select is(private.ride_offer_eligible(tests.uid('provider_b'),(select l from public.ride_legs l where id=pg_temp.id('t'))),false,'quem recusou não recebe a mesma oferta');
select tests.authenticate_as('admin');
select ok(public.admin_save_ride_taxi_permit(tests.uid('provider_e'),'ficticio-taxi-e','São Paulo',now()+interval '30 days') is not null,'outra permissão é registrada');
select tests.clear_authentication();
select is(private.ride_offer_eligible(tests.uid('provider_e'),(select l from public.ride_legs l where id=pg_temp.id('t'))),true,'outro taxista com permissão recebe a oferta');

-- ─── Ensaio · moto: capacete, veículo irregular, liberação, área e via ─────────────────────
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-h'),pg_temp.at('b'),'Saúde','Jabaquara',array['Av. Jabaquara'])$$,'P0001','ride_moto_helmet_missing',
 'sem capacete para o passageiro a moto é recusada');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-x'),pg_temp.at('b'),'Saúde','Jabaquara',array[repeat('x',121)])$$,'P0001','invalid_input',
 'via com nome longo demais é inválida');
select tests.authenticate_as('admin');
select is(public.admin_save_ride_moto_clearance(tests.uid('provider_d'),'cnh-a-ficticia','placa-ficticia-d',false,2,'seguro-ficticio-d',now()+interval '30 days',
 'treino-ficticio-d',array['Saúde','Jabaquara'],array['Av. Jabaquara'],now()+interval '30 days')->>'vehicle_regular','false','a operação marca o veículo como irregular');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-v'),pg_temp.at('b'),'Saúde','Jabaquara',array['Av. Jabaquara'])$$,'P0001','ride_moto_vehicle_irregular',
 'com o veículo irregular a moto é recusada');
select tests.clear_authentication();
delete from private.ride_moto_clearances where driver_id=tests.uid('provider_d');
select tests.authenticate_as('admin');
select ok(public.admin_save_ride_moto_clearance(tests.uid('provider_c'),'cnh-a-ficticia-c','placa-ficticia-c',true,2,'seguro-ficticio-c',now()+interval '30 days',
 'treino-ficticio-c',array['Jabaquara','Saúde'],array['Av. Jabaquara','Rua Domingos de Morais'],now()+interval '30 days') is not null,'outra moto é liberada');
select tests.clear_authentication();
update private.ride_moto_clearances set insurance_until=pg_temp.at('b') where driver_id=tests.uid('provider_c');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-e'),pg_temp.at('b'),'Saúde','Jabaquara',array['Av. Jabaquara'])$$,'P0001','ride_moto_clearance_expired',
 'com o seguro vencendo antes do fim da viagem a moto é recusada');
select tests.clear_authentication();
update private.ride_moto_clearances set insurance_until=now()+interval '30 days' where driver_id=tests.uid('provider_c');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-a'),pg_temp.at('b'),'Saúde','Vila Mariana',array['Av. Jabaquara'])$$,'P0001','ride_moto_area_not_permitted',
 'área fora da liberação é recusada');
-- Nenhum registro de rota guarda as vias: o passageiro declara ao menos uma, e lista vazia não passa por nenhuma liberação.
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-0'),pg_temp.at('b'),'Saúde','Jabaquara','{}')$$,'P0001','ride_moto_roads_required',
 'sem vias informadas a moto não é cotada');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-0'),pg_temp.at('b'),'Saúde','Jabaquara',null)$$,'P0001','ride_moto_roads_required',
 'vias nulas também não cotam a moto');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-r'),pg_temp.at('b'),'Saúde','Jabaquara',array['Via expressa de ensaio'])$$,'P0001','ride_moto_road_not_permitted',
 'via fora da liberação é recusada');
select is(pg_temp.v($q$select count(*)::int from private.ride_quotes where actor_id='$q$||tests.uid('client_b')||$q$'$q$),'0','as recusas não deixam proposta');
insert into t select 'm:quote',(public.ride_quote_moto(pg_temp.key('m'),pg_temp.at('b'),'Saúde','Jabaquara',array['Av. Jabaquara',' Av. Jabaquara'])->>'id')::uuid;
select is(public.ride_quote_moto(pg_temp.key('m'),pg_temp.at('b'),'Saúde','Jabaquara',array['Av. Jabaquara'])->>'replayed','true','repetir a cotação da moto devolve a mesma proposta');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m'),pg_temp.at('b'),'Saúde','Jabaquara',array['Rua Domingos de Morais'])$$,'P0001','idempotency_conflict',
 'a mesma chave com outras vias é conflito');
select throws_ok($$select public.ride_quote_taxi(pg_temp.key('m'),pg_temp.at('b'),'Saúde','Jabaquara')$$,'P0001','idempotency_conflict','a chave da moto não serve ao táxi');
insert into t select 'm:ride',(public.ride_consent(pg_temp.id('m:quote'),true)->>'ride_id')::uuid;
select tests.clear_authentication();
select pg_temp.leg('m');
select is(private.ride_moto_issue(tests.uid('provider_c'),'simulation','Saúde','Jabaquara','{}',now()),'ride_moto_road_not_permitted',
 'na oferta, um trecho sem vias não é liberado para nenhum condutor');
select is((select kind||':'||array_to_string(roads,'|') from private.ride_leg_taxi_moto where leg_id=pg_temp.id('m')),'moto:Av. Jabaquara',
 'as vias da viagem ficam congeladas no trecho');
select is((select string_agg(u||':'||private.ride_offer_eligible(tests.uid(u),l),',' order by u) from public.ride_legs l
 cross join unnest(array['provider_b','provider_c','provider_e']) u where l.id=pg_temp.id('m')),'provider_b:false,provider_c:true,provider_e:false',
 'só a moto liberada recebe a oferta; a permissão de táxi não serve à moto');
update private.ride_moto_clearances set helmets=1 where driver_id=tests.uid('provider_c');
select is(private.ride_taxi_moto_issue(tests.uid('provider_c'),(select l from public.ride_legs l where id=pg_temp.id('m'))),'ride_moto_helmet_missing',
 'sem o segundo capacete a oferta sai do condutor');
update private.ride_moto_clearances set helmets=2,vehicle_regular=false where driver_id=tests.uid('provider_c');
select is(private.ride_offer_eligible(tests.uid('provider_c'),(select l from public.ride_legs l where id=pg_temp.id('m'))),false,'veículo irregular não recebe a oferta');
update private.ride_moto_clearances set vehicle_regular=true where driver_id=tests.uid('provider_c');
select tests.authenticate_as('provider_b');
select throws_ok($$select public.ride_accept_offer(pg_temp.id('m'),pg_temp.key('m-accept-b'))$$,'P0001','offer_unavailable','o taxista não aceita a moto');
select tests.authenticate_as('provider_c');
select is(public.ride_accept_offer(pg_temp.id('m'),pg_temp.key('m-accept-c'))->>'status','accepted','a moto liberada aceita');
select throws_ok($$select public.driver_refuse_taxi_route(pg_temp.id('m'),'road_blocked',null,pg_temp.key('m-r'))$$,'P0001','not_allowed','a recusa de trajeto é só do táxi');
select tests.clear_authentication();
update private.ride_moto_clearances set vehicle_regular=false where driver_id=tests.uid('provider_c');
select throws_ok($$update public.ride_legs set status='arriving' where id=pg_temp.id('m')$$,'P0001','ride_moto_vehicle_irregular',
 'veículo irregular não sai para o embarque');
update private.ride_moto_clearances set vehicle_regular=true where driver_id=tests.uid('provider_c');

-- Autorizações separadas: fechar a moto não fecha o táxi, e o contrário.
update private.ride_market_modalities set status='inventory',authorization_ref=null,valid_until=null where environment='simulation' and modality='moto';
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_quote_moto(pg_temp.key('m-closed'),pg_temp.at('d'),'Saúde','Jabaquara',array['Av. Jabaquara'])$$,'P0001','ride_modality_unavailable',
 'sem a linha da moto a moto é recusada');
select ok(public.ride_quote_taxi(pg_temp.key('t-open'),pg_temp.at('d'),'Saúde','Jabaquara') ? 'taxi','e o táxi continua cotado');
select tests.clear_authentication();
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity' where environment='simulation' and modality='moto';
update private.ride_market_modalities set status='inventory',authorization_ref=null,valid_until=null where environment='simulation' and modality='taxi';
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_quote_taxi(pg_temp.key('t-closed'),pg_temp.at('d'),'Jabaquara','Saúde')$$,'P0001','ride_modality_unavailable',
 'sem a linha do táxi o táxi é recusado');
select ok(public.ride_quote_moto(pg_temp.key('m-open'),pg_temp.at('d'),'Saúde','Jabaquara',array['Av. Jabaquara']) ? 'moto','e a moto continua cotada');
select tests.clear_authentication();
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity' where environment='simulation' and modality='taxi';

-- O modo táxi ou moto só nasce pela própria porta, com seus termos.
select tests.authenticate_as('client_b');
insert into t select 'plain:quote',(public.ride_quote(pg_temp.key('plain'),null,pg_temp.at('c'),'[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]')->>'id')::uuid;
select tests.clear_authentication();
select private.ride_attach_quote_mode(pg_temp.id('plain:quote'),'taxi');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_consent(pg_temp.id('plain:quote'),true)$$,'P0001','requote_required',
 'táxi anexado a uma cotação comum, sem preço admitido, não vira trecho');
select tests.clear_authentication();

-- ─── Permissões ─────────────────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select * from private.ride_taxi_permits$$,'42501',null,'cliente não lê permissões');
select throws_ok($$select * from private.ride_moto_clearances$$,'42501',null,'cliente não lê liberações');
select throws_ok($$select * from private.ride_taxi_route_refusals$$,'42501',null,'cliente não lê recusas');
select throws_ok($$select private.ride_moto_supply_issue('simulation','Saúde','Jabaquara','{}',now())$$,'42501',null,'cliente não chama o auxiliar');
select tests.authenticate_anon();
select throws_ok($$select public.ride_taxi_moto_options('Saúde','Jabaquara')$$,'42501',null,'anônimo não lê opções');
select throws_ok($$select public.ride_quote_taxi(gen_random_uuid(),null,'Saúde','Jabaquara')$$,'42501',null,'anônimo não cota táxi');
select throws_ok($$select public.ride_quote_moto(gen_random_uuid(),null,'Saúde','Jabaquara','{}')$$,'42501',null,'anônimo não cota moto');
select throws_ok($$select public.driver_refuse_taxi_route(gen_random_uuid(),'other','x',gen_random_uuid())$$,'42501',null,'anônimo não recusa trajeto');
select throws_ok($$select public.admin_ride_taxi_moto_registry()$$,'42501',null,'anônimo não lê cadastros');
select tests.authenticate_service();
select throws_ok($$select public.ride_quote_taxi(gen_random_uuid(),null,'Saúde','Jabaquara')$$,'42501',null,'o papel de serviço não cota no lugar do passageiro');
select throws_ok($$select public.driver_refuse_taxi_route(gen_random_uuid(),'other','x',gen_random_uuid())$$,'42501',null,'o papel de serviço não recusa no lugar do taxista');
select tests.clear_authentication();

-- A porta única abre os dois fluxos no ensaio; ao vivo o motivo segue a falta de autorização.
select tests.authenticate_as('client_a');
select is(public.ride_request_modality('taxi','Saúde','Jabaquara')->>'flow','taxi','no ensaio a porta única abre o fluxo do táxi');
select is(public.ride_request_modality('moto','Saúde','Jabaquara')->>'flow','moto','no ensaio a porta única abre o fluxo da moto');
select tests.clear_authentication();

select * from finish();
rollback;
