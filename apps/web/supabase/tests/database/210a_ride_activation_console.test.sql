-- O17 · console "Liberação do turno" (20261128100701). Ligar ou ampliar algo no ambiente real é
-- uma proposta de um administrador financeiro que só vale com a aprovação de outro administrador
-- ativo; a proposta vence em 72 horas e toda regra é conferida de novo na aprovação. Desligar é
-- na hora, por um administrador, com motivo e auditoria. Referência de ensaio, fictícia ou de
-- teste é recusada. Só dados fictícios desta transação; nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('admin_b','Admin B');
select tests.create_user('admin_c','Admin C');
select tests.create_user('admin_d','Admin D');
insert into public.admins(user_id) values(tests.uid('admin_b')),(tests.uid('admin_c')),(tests.uid('admin_d'));
update public.profiles set deleted_at=now() where id=tests.uid('admin_c');
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('210a:'||p)::uuid$$;
create function pg_temp.c(k text) returns text language sql stable as $$select current_setting('t210a.'||k)$$;
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.audits(p_action text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action$$;
create function pg_temp.area(p_legal text,q boolean,d boolean,m boolean) returns jsonb language sql immutable as
 $$select jsonb_build_object('legal_ref',p_legal,'privacy_ref','DPO-2026-014','ops_ref','OPS-2026-031','quote_enabled',q,'dispatch_enabled',d,'monetization_enabled',m)$$;
create function pg_temp.net(a boolean,q boolean,d boolean,m boolean) returns jsonb language sql immutable as
 $$select jsonb_build_object('module_enabled',a,'quote_enabled',q,'dispatch_enabled',d,'monetization_enabled',m)$$;
create function pg_temp.pending(p_id text) returns jsonb language sql as
 $$select p from jsonb_array_elements(public.admin_ride_activation_overview()->'pending') p where p->>'id'=p_id$$;
grant execute on function pg_temp.key(text),pg_temp.c(text),pg_temp.v(text),pg_temp.audits(text),pg_temp.area(text,boolean,boolean,boolean),
 pg_temp.net(boolean,boolean,boolean,boolean),pg_temp.pending(text) to authenticated,anon;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'admin\_ride\_activation\_%'
   and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),5,
 'as cinco RPCs do console são só de pessoa autenticada, com search_path vazio');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace
   and (p.proname like 'ride\_activation\_%' or p.proname like 'guard\_ride\_activation\_%')
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhum auxiliar ou função de domínio do console é executável pelas funções da API');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relkind='r' and c.relname like 'ride\_activation\_%'
   and c.relrowsecurity and not (has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'select')
     or has_table_privilege('service_role',c.oid,'select'))),4,'as quatro tabelas do console ficam no esquema privado, com RLS e sem leitura pela API');
select is((select string_agg(domain,',' order by position) from private.ride_activation_domains where domain in ('area','modality','network')),'area,modality,network',
 'o registro de domínios traz área, modalidade e rede');
select ok((select bool_and(to_regprocedure(format('private.%I(jsonb)','ride_activation_'||o||'_'||d)) is not null)
   from unnest(array['area','modality','network']) d cross join unnest(array['check','state','apply','disable','live']) o),
 'cada domínio registrado tem as cinco funções do contrato');

-- ─── Ambiente real desligado depois da migração ─────────────────────────────────────────────
select is((select module_enabled or quote_enabled or dispatch_enabled or monetization_enabled from private.ride_network where environment='live'),false,
 'ao vivo a rede segue com módulo, cotação, despacho e cobrança desligados');
select is((select release_ref is null and release_until is null from private.ride_network where environment='live'),true,'a rede real não tem ato de liberação gravado');
select is((select count(*)::int from private.ride_area_authorizations where quote_enabled or dispatch_enabled or monetization_enabled),0,
 'nenhuma área real tem cotação, despacho ou cobrança ligados');
select is((select count(*)::int from private.ride_market_modalities where environment='live' and status<>'inventory'),0,
 'toda modalidade real segue em inventário');
select is((select enabled from private.ride_live_finance_release),false,'a liberação financeira real segue desligada');
select is((select environment from private.ride_deployment),'simulation','a implantação segue em ensaio');
select is((select count(*)::int from private.ride_activation_proposals)+(select count(*)::int from private.ride_activation_stops),0,
 'a migração não grava proposta nem desligamento');

-- ─── Acesso ─────────────────────────────────────────────────────────────────────────────────
select tests.authenticate_anon();
select throws_ok($$select public.admin_ride_activation_overview()$$,'42501',null,'visitante anônimo não lê o console');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('anon'),'network','{}',null)$$,'42501',null,'visitante anônimo não desliga nada');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_activation_overview()$$,'P0001','not_allowed','quem não é administrador não lê o console');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('cli'),'network','{}',pg_temp.net(true,false,false,false),'ATO-2026-001',now()+interval '30 days')$$,
 'P0001','not_allowed','quem não é administrador não propõe');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('cli-off'),'network','{}','parar')$$,'P0001','not_allowed','quem não é administrador não desliga');
select tests.authenticate_as('admin_c');
select throws_ok($$select public.admin_ride_activation_overview()$$,'P0001','not_allowed','administrador com perfil encerrado não usa o console');

-- ─── Evidência e validade ───────────────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f1'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,false,false),'Fictício-1',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência fictícia com acento é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f2'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,false,false),'  FICTICIO-2',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência fictícia sem acento e em maiúsculas é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f3'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,false,false),'ensaio-3',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência de ensaio é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f4'),'area','{"area":"Saúde"}',pg_temp.area('Teste jurídico',true,false,false),'ATO-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência de teste em qualquer campo da área é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f5'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,false,false),'ATO-2026-001','infinity')$$,
 'P0001','ride_activation_evidence_required','validade sem fim é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f6'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,false,false),'ATO-2026-001',now()+interval '25 months')$$,
 'P0001','ride_activation_evidence_required','validade além de 24 meses é recusada');
-- Variantes Unicode da mesma palavra: acento decomposto, letras de largura total, ligadura,
-- acento abaixo da letra e caractere invisível no meio.
reset role;
select is((select string_agg(x||'='||private.ride_activation_real_ref(x)::text,' ' order by o) from unnest(array[normalize('Fictício-NET-01',NFD),
   'ＴＥＳＴＥ 1','ﬁcticio-2','ẹnsaio-3','fic'||chr(8203)||'ticio-4',normalize('ÉNSAIO',NFD)]) with ordinality u(x,o)),
 (select string_agg(x||'=false',' ' order by o) from unnest(array[normalize('Fictício-NET-01',NFD),'ＴＥＳＴＥ 1','ﬁcticio-2','ẹnsaio-3',
   'fic'||chr(8203)||'ticio-4',normalize('ÉNSAIO',NFD)]) with ordinality u(x,o)),
 'acento decomposto, largura total, ligadura, acento abaixo e caractere invisível não escapam da regra');
select is(private.ride_activation_real_ref(normalize('Ação-DOM-2026',NFD)),true,'uma referência real com acento decomposto segue aceita');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f1d'),'network','{}',pg_temp.net(true,false,false,false),normalize('Fictício-NET-01',NFD),now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','a proposta com referência fictícia em acento decomposto é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f7'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',false,true,false),'ATO-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_switch_order','despacho sem cotação na área é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f8'),'deployment','{}','{}','ATO-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_domain_unknown','domínio fora do registro é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f9'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,false,false)||'{"x":1}','ATO-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','campo desconhecido na proposta é recusado');

-- ─── Quatro olhos: área ─────────────────────────────────────────────────────────────────────
select set_config('t210a.p1',public.admin_ride_activation_propose(pg_temp.key('p1'),'area','{"area":" Saúde "}',pg_temp.area('DOM-2026-001',true,true,false),
 'ATO-2026-001',now()+interval '30 days')->>'id',false);
select is(public.admin_ride_activation_propose(pg_temp.key('p1'),'area','{"area":" Saúde "}',pg_temp.area('DOM-2026-001',true,true,false),
 'ATO-2026-001',now()+interval '30 days')->>'id',pg_temp.c('p1'),'repetir a proposta com a mesma chave devolve a mesma proposta');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('p1'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-002',true,true,false),'ATO-2026-001',now()+interval '30 days')$$,
 'P0001','idempotency_conflict','a mesma chave com outra proposta é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('p1b'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-002',true,false,false),'ATO-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_pending_exists','não há duas propostas pendentes para a mesma área');
select is(pg_temp.v('select count(*) from private.ride_area_authorizations'),'0','a proposta sozinha não grava a área');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('own'),pg_temp.c('p1')::uuid,true,null)$$,
 'P0001','ride_activation_own_proposal','quem propôs não aprova');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('own2'),pg_temp.c('p1')::uuid,false,'desisto')$$,
 'P0001','ride_activation_own_proposal','quem propôs não rejeita: retira a proposta');
select tests.authenticate_as('admin_b');
select is((select jsonb_typeof(p->'before')='null' and p->'after'->>'quote_enabled'='true' and p->'after'->>'area'='Saúde' and not (p->>'mine')::boolean
   and p->>'status'='pending' from pg_temp.pending(pg_temp.c('p1')) p),true,'o segundo administrador vê o antes e o depois da proposta');
select throws_ok($$select public.admin_ride_activation_withdraw(pg_temp.key('wd-b'),pg_temp.c('p1')::uuid)$$,'P0001','not_allowed','só quem propôs retira a proposta');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('rej-empty'),pg_temp.c('p1')::uuid,false,' ')$$,'P0001','invalid_input','rejeitar exige nota');
select is(public.admin_ride_activation_decide(pg_temp.key('ok1'),pg_temp.c('p1')::uuid,true,'Conferido com o Diário Oficial')->>'status','approved',
 'outro administrador ativo aprova');
select is(pg_temp.v($$select quote_enabled::text||dispatch_enabled::text||monetization_enabled::text||(until_at>now())::text||legal_ref
   from private.ride_area_authorizations where area='Saúde'$$),'truetruefalsetrueDOM-2026-001','a aprovação grava a área com a validade proposta');
select is(public.admin_ride_activation_decide(pg_temp.key('ok1'),pg_temp.c('p1')::uuid,true,'Conferido com o Diário Oficial')->>'status','approved',
 'repetir a aprovação com a mesma chave devolve a mesma decisão');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('ok1b'),pg_temp.c('p1')::uuid,true,null)$$,
 'P0001','ride_activation_not_pending','uma proposta decidida não é decidida de novo');
select is(pg_temp.audits('ride.activation_approved'),1,'a aprovação fica na auditoria uma vez');
select tests.authenticate_as('admin_c');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('c1'),pg_temp.c('p1')::uuid,true,null)$$,'P0001','not_allowed',
 'administrador inativo não aprova');

-- Quem propôs perde o papel antes da aprovação: a proposta não vale mais.
select tests.authenticate_as('admin_d');
select set_config('t210a.d1',public.admin_ride_activation_propose(pg_temp.key('d1'),'area','{"area":"Butantã"}',pg_temp.area('DOM-2026-004',true,false,false),
 'ATO-2026-004',now()+interval '30 days')->>'id',false);
reset role;
delete from public.admins where user_id=tests.uid('admin_d');
update public.profiles set deleted_at=now() where id=tests.uid('admin_d');
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('d1'),pg_temp.c('d1')::uuid,true,null)$$,'P0001','ride_activation_proposer_inactive',
 'a proposta de quem deixou de ser administrador ativo não é aprovada');
select is(pg_temp.v($$select count(*) from private.ride_area_authorizations where area='Butantã'$$),'0','a área dessa proposta não é gravada');
select is((select d->>'status' from jsonb_array_elements(public.admin_ride_activation_overview()->'decisions') d where d->>'id'=pg_temp.c('d1')),'withdrawn',
 'a leitura do console retira a proposta de quem perdeu o papel');
select is(pg_temp.audits('ride.activation_withdrawn'),1,'a retirada automática fica na auditoria');

-- ─── Rede: pré-requisitos conferidos na proposta e na aprovação ─────────────────────────────
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('n0'),'network','{}',pg_temp.net(false,true,false,false),'ATO-2026-009',now()+interval '30 days')$$,
 'P0001','ride_activation_switch_order','cotação sem módulo é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('n1'),'network','{}',pg_temp.net(true,true,true,false),'ATO-2026-009',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_modality','cotação real exige o carro econômico autorizado');
select set_config('t210a.m1',public.admin_ride_activation_propose(pg_temp.key('m1'),'modality','{"market":"sao-paulo","modality":"car"}',
 '{"roles":["passenger"],"open_from":"07:00","open_until":"19:00"}','CMUV-2026-077',now()+interval '30 days')->>'id',false);
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_decide(pg_temp.key('m1'),pg_temp.c('m1')::uuid,true,null)->>'status','approved','a modalidade é aprovada por outro administrador');
select is(pg_temp.v($$select status||':'||authorization_ref||':'||open_from::text||':'||array_to_string(roles,',') from private.ride_market_modalities
   where environment='live' and market='sao-paulo' and modality='car'$$),'authorized:CMUV-2026-077:07:00:00:passenger','o carro econômico real fica autorizado com a janela');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('n2'),'network','{}',pg_temp.net(true,true,true,true),'ATO-2026-009',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_area','cobrança real exige área com cobrança');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('n3s'),'network','{}',pg_temp.net(true,true,true,false),'ATO-2026-009',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_safety','cotação real exige apólice real em vigor nos dois sentidos');
select is((public.admin_ride_activation_overview()->'readiness'->>'safety_policy')::boolean,false,'sem apólice real o pré-requisito do seguro fica pendente');
reset role;
insert into private.ride_safety_policies(environment,origin,destination,period,insurer,coverage,exclusions,territory,claim_channel,approval_ref,reply_minutes)
 values('live','Saúde','Saúde',tstzrange(now()-interval '1 day',now()+interval '30 days'),'Seguradora A','APP','Dolo','São Paulo','0800','SUSEP-2026-1',30);
select tests.authenticate_as('admin');
select is((public.admin_ride_activation_overview()->'readiness'->>'safety_policy')::boolean,true,'com a apólice real em vigor o pré-requisito fica atendido');
select set_config('t210a.n3',public.admin_ride_activation_propose(pg_temp.key('n3'),'network','{}',pg_temp.net(true,true,true,false),'ATO-2026-009',now()+interval '30 days')->>'id',false);
-- A área vence entre a proposta e a aprovação.
reset role;
update private.ride_area_authorizations set until_at=now()-interval '1 minute' where area='Saúde';
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('n3'),pg_temp.c('n3')::uuid,true,null)$$,
 'P0001','ride_activation_needs_area','a aprovação confere de novo a área do corredor');
select is(pg_temp.v($$select module_enabled::text from private.ride_network where environment='live'$$),'false','a recusa da aprovação não liga a rede');
reset role;
update private.ride_area_authorizations set until_at=now()+interval '30 days' where area='Saúde';
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_decide(pg_temp.key('n3b'),pg_temp.c('n3')::uuid,true,null)->>'status','approved','com a área em dia a rede é aprovada');
select is(pg_temp.v($$select module_enabled::text||quote_enabled::text||dispatch_enabled::text||monetization_enabled::text||release_ref
   from private.ride_network where environment='live'$$),'truetruetruefalseATO-2026-009','a rede real liga módulo, cotação e despacho com a referência do ato');
reset role;
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 values('Jabaquara','DOM-2026-002','DPO-2026-014','OPS-2026-031',now()+interval '30 days',true,true,true);
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('n4'),'network','{}',pg_temp.net(true,true,true,true),'ATO-2026-010',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_finance','cobrança real exige a liberação financeira');

-- ─── Leitura da rede liberada pelo console ──────────────────────────────────────────────────
reset role;
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '1 hour',true,false),true,'a rede liberada cobre a viagem com carro autorizado e apólice');
update private.ride_network set release_until=now()-interval '1 minute' where environment='live';
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '1 hour',false,false),false,'vencido o ato de liberação, a rede não cobre nova viagem');
select is(private.ride_activation_network_current(),false,'vencido o ato, as chaves reais contam como desligadas');
update private.ride_network set release_until=now()+interval '30 days' where environment='live';
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '31 days',false,false),false,'a viagem além da validade do ato não é coberta');
update private.ride_safety_policies set period=tstzrange(lower(period),now()+interval '2 hours') where environment='live' and origin='Saúde';
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '3 hours',true,false),false,'despacho além da apólice em vigor não é coberto');
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '3 hours',false,false),true,'a cotação não depende da apólice');
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_disable(pg_temp.key('mod-cut'),'modality','{"market":"sao-paulo","modality":"car"}'::jsonb
   ||jsonb_build_object('until',now()+interval '2 hours'),'Seguro do carro renovado só até hoje')->'after'->>'status','authorized',
 'encurtar a modalidade mantém a autorização até o novo fim');
reset role;
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '3 hours',false,false),false,'a cotação além da validade do carro não é coberta');
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '1 hour',false,false),true,'a cotação dentro da validade do carro segue coberta');
update private.ride_market_modalities set status='inventory' where environment='live' and modality='car';
select is(private.ride_scope_covers('Saúde','Saúde',now()+interval '1 hour',false,false),false,'carro de volta ao inventário para a rede liberada');
update private.ride_market_modalities set status='authorized' where environment='live' and modality='car';

-- ─── Encurtar e desligar em parte vale na hora ──────────────────────────────────────────────
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('pz1'),'network','{"switch":"x"}','Parar')$$,'P0001','invalid_input','chave desconhecida é recusada');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('pz2'),'network',jsonb_build_object('until',now()-interval '1 minute'),'Parar')$$,
 'P0001','invalid_input','encurtar para o passado é recusado');
select is(public.admin_ride_activation_disable(pg_temp.key('pz3'),'network','{"switch":"dispatch"}','Plantão de despacho suspenso')->'after'
   ->>'dispatch_enabled','false','um administrador desliga só o despacho');
select is(pg_temp.v($$select module_enabled::text||quote_enabled::text||dispatch_enabled::text from private.ride_network where environment='live'$$),
 'truetruefalse','módulo e cotação seguem ligados');
select is((public.admin_ride_activation_disable(pg_temp.key('pz4'),'network',jsonb_build_object('until',now()+interval '1 day'),'Ato revisto')->'after'
   ->>'release_until')::timestamptz<=now()+interval '1 day',true,'um administrador encurta a validade do ato');
select is(pg_temp.v($$select quote_enabled::text||(release_until<=now()+interval '1 day')::text from private.ride_network where environment='live'$$),
 'truetrue','encurtar mantém as chaves e traz o fim para antes');
select is(public.admin_ride_activation_disable(pg_temp.key('pz5'),'area','{"area":"Jabaquara","switch":"monetization"}','Cobrança suspensa')->'after'
   ->>'monetization_enabled','false','um administrador desliga só a cobrança da área');
select is(pg_temp.v($$select quote_enabled::text||dispatch_enabled::text from private.ride_area_authorizations where area='Jabaquara'$$),'truetrue',
 'a área segue com cotação e despacho');
select is((public.admin_ride_activation_disable(pg_temp.key('pz6'),'area',jsonb_build_object('area','Jabaquara','until',now()+interval '1 day'),'Parecer vence antes')
   ->'after'->>'until_at')::timestamptz<=now()+interval '1 day',true,'um administrador encurta a validade da área');
select is(pg_temp.v($$select count(*) from private.ride_activation_proposals where status='pending'$$),'0','encurtar e desligar em parte não criam proposta');

-- ─── Desligar é na hora, por um administrador ───────────────────────────────────────────────
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('off0'),'network','{}',' ')$$,'P0001','invalid_input','desligar exige motivo');
select set_config('t210a.off1',public.admin_ride_activation_disable(pg_temp.key('off1'),'network','{}','Plantão sem suplente')->>'id',false);
select is(pg_temp.v($$select (module_enabled or quote_enabled or dispatch_enabled or monetization_enabled)::text from private.ride_network where environment='live'$$),
 'false','um administrador desliga a rede real na hora');
select is(public.admin_ride_activation_disable(pg_temp.key('off1'),'network','{}','Plantão sem suplente')->>'id',pg_temp.c('off1'),
 'repetir o desligamento com a mesma chave devolve o mesmo registro');
select is(public.admin_ride_activation_disable(pg_temp.key('off2'),'network','{}','Conferência')->>'changed','false','desligar o que já está desligado não muda nada');
select is(pg_temp.audits('ride.activation_disabled'),7,'cada desligamento, encurtamento e desligamento parcial fica na auditoria');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('off3'),'area','{"area":"Vila Sônia"}','Parar')$$,
 'P0001','ride_activation_not_found','não se desliga uma área sem registro');
select is(public.admin_ride_activation_disable(pg_temp.key('off4'),'modality','{"market":"sao-paulo","modality":"car"}','Seguro suspenso')->'after'->>'status','inventory',
 'a modalidade real volta ao inventário na hora');

-- Desligar vence a proposta pendente: o estado mudou e a aprovação é recusada.
select set_config('t210a.s1',public.admin_ride_activation_propose(pg_temp.key('s1'),'area','{"area":"Saúde"}',pg_temp.area('DOM-2026-001',true,true,true),
 'ATO-2026-011',now()+interval '30 days')->>'id',false);
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_disable(pg_temp.key('s1-off'),'area','{"area":"Saúde"}','Exigência nova do CMUV')->>'changed','true','a área é desligada na hora');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('s1'),pg_temp.c('s1')::uuid,true,null)$$,'P0001','ride_activation_stale',
 'a proposta feita sobre outro estado não é aprovada');
select is(public.admin_ride_activation_decide(pg_temp.key('s1-rej'),pg_temp.c('s1')::uuid,false,'Estado mudou')->>'status','rejected','a proposta defasada é rejeitada com nota');

-- ─── Vencimento e retirada ──────────────────────────────────────────────────────────────────
reset role;
insert into private.ride_activation_proposals(id,domain,target,payload,before,after,evidence_ref,valid_until,proposer,created_at,expires_at)
 values('00000000-0000-4000-8000-0000000210a1','area','{"area":"Vila Mariana"}',pg_temp.area('DOM-2026-003',true,false,false),null,
  '{"area":"Vila Mariana"}','ATO-2026-012',now()+interval '30 days',tests.uid('admin'),now()-interval '73 hours',now()-interval '1 hour');
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('e1'),'00000000-0000-4000-8000-0000000210a1',true,null)$$,
 'P0001','ride_activation_expired','proposta vencida não é aprovada');
select is((select count(*)::int from jsonb_array_elements(public.admin_ride_activation_overview()->'decisions') d
   where d->>'id'='00000000-0000-4000-8000-0000000210a1' and d->>'status'='expired'),1,'a leitura do console marca a proposta vencida');
select tests.authenticate_as('admin');
select set_config('t210a.e2',public.admin_ride_activation_propose(pg_temp.key('e2'),'area','{"area":"Vila Mariana"}',pg_temp.area('DOM-2026-003',true,false,false),
 'ATO-2026-012',now()+interval '1 day')->>'id',false);
-- A evidência vence entre a proposta e a aprovação.
reset role;
alter table private.ride_activation_proposals disable trigger ride_activation_proposal_guard;
update private.ride_activation_proposals set valid_until=now()-interval '1 minute' where id=pg_temp.c('e2')::uuid;
alter table private.ride_activation_proposals enable trigger ride_activation_proposal_guard;
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('e2'),pg_temp.c('e2')::uuid,true,null)$$,
 'P0001','ride_activation_evidence_required','a aprovação confere de novo a validade da evidência');
select is(pg_temp.v($$select count(*) from private.ride_area_authorizations where area='Vila Mariana'$$),'0','a área com evidência vencida não é gravada');
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_withdraw(pg_temp.key('w1'),pg_temp.c('e2')::uuid)->>'status','withdrawn','quem propôs retira a proposta');
select is(public.admin_ride_activation_withdraw(pg_temp.key('w1'),pg_temp.c('e2')::uuid)->>'status','withdrawn','repetir a retirada devolve o mesmo resultado');
select throws_ok($$select public.admin_ride_activation_withdraw(pg_temp.key('w2'),pg_temp.c('e2')::uuid)$$,'P0001','ride_activation_not_pending',
 'uma proposta retirada não é retirada de novo');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('nc'),'network','{}',pg_temp.net(false,false,false,false),'ATO-2026-009',
   (select (public.admin_ride_activation_overview()->'domains'->2->'live'->>'release_until')::timestamptz))$$,
 'P0001','ride_activation_no_change','uma proposta igual ao estado atual é recusada');

-- ─── Registros imutáveis ────────────────────────────────────────────────────────────────────
reset role;
select throws_ok($$update private.ride_activation_proposals set payload='{}' where id=pg_temp.c('p1')::uuid$$,'P0001','not_allowed',
 'uma proposta decidida não muda');
select throws_ok($$delete from private.ride_activation_stops$$,'P0001','not_allowed','um desligamento registrado não é apagado');

select tests.clear_authentication();
select * from finish();
rollback;
