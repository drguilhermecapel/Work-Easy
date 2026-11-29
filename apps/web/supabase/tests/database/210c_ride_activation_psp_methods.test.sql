-- O17 · console "Liberação do turno", domínios "psp" e "method" (20261128100703). O sentido do
-- corredor no PSP, a liberação financeira e a liberação Pix do ambiente real só ligam ou ampliam
-- com a aprovação de outro administrador financeiro ativo, conferida de novo na aprovação.
-- Desligar ou encurtar é na hora, por um administrador. Cartão e outros meios seguem recusados.
-- Só dados fictícios desta transação; nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('admin_b','Admin B');
select tests.create_user('admin_c','Admin C');
insert into public.admins(user_id) values(tests.uid('admin_b')),(tests.uid('admin_c'));
update public.profiles set deleted_at=now() where id=tests.uid('admin_c');
create temp table t210c_sim as select count(*)::int n from private.ride_method_releases where environment='simulation';
grant select on t210c_sim to authenticated;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('210c:'||p)::uuid$$;
create function pg_temp.c(k text) returns text language sql stable as $$select current_setting('t210c.'||k)$$;
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.audits(p_action text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action$$;
create function pg_temp.wallet(p text) returns text language sql immutable as $$select md5('210c-wallet:'||p)::uuid::text$$;
create function pg_temp.corr(p_contract text,p_wallet text) returns jsonb language sql immutable as
 $$select jsonb_build_object('contract_ref',p_contract,'platform_wallet',p_wallet)$$;
create function pg_temp.pending(p_id text) returns jsonb language sql as
 $$select p from jsonb_array_elements(public.admin_ride_activation_overview()->'pending') p where p->>'id'=p_id$$;
grant execute on function pg_temp.key(text),pg_temp.c(text),pg_temp.v(text),pg_temp.audits(text),pg_temp.wallet(text),
 pg_temp.corr(text,text),pg_temp.pending(text) to authenticated,anon;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select is((select string_agg(domain,',' order by position) from private.ride_activation_domains where domain in ('psp','method')),'psp,method',
 'o registro de domínios traz PSP e meios de pagamento');
select ok((select bool_and(to_regprocedure(format('private.%I(jsonb)','ride_activation_'||o||'_'||d)) is not null)
   from unnest(array['psp','method']) d cross join unnest(array['check','state','apply','disable','live']) o),
 'PSP e meios de pagamento têm as cinco funções do contrato');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'ride\_activation\_%'
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhuma função dos domínios novos é executável pelas funções da API');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'ride\_activation\_%'
   and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'],false)),0,'toda função privilegiada do console fixa o search_path vazio');

-- ─── Ambiente real desligado depois da migração ─────────────────────────────────────────────
select is((select enabled from private.ride_live_finance_release),false,'a liberação financeira real segue desligada');
select is((select count(*)::int from private.ride_live_psp_corridors),0,'nenhum sentido de corredor real no PSP');
select is((select count(*)::int from private.ride_method_releases where environment='live'),0,'nenhum meio de pagamento liberado no ambiente real');
select is((select monetization_enabled or module_enabled from private.ride_network where environment='live'),false,'a rede real segue desligada');
select is((select count(*)::int from private.ride_activation_proposals)+(select count(*)::int from private.ride_activation_stops),0,
 'a migração não grava proposta nem desligamento');

-- ─── Acesso ─────────────────────────────────────────────────────────────────────────────────
select tests.authenticate_anon();
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('anon'),'psp','{"scope":"finance"}','{}','FIN-2026-001',now()+interval '30 days')$$,
 '42501',null,'visitante anônimo não propõe');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('anon-off'),'psp','{"scope":"finance"}','parar')$$,'42501',null,
 'visitante anônimo não desliga');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('cli'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}','PIX-2026-001',now()+interval '30 days')$$,
 'P0001','not_allowed','quem não é administrador não propõe meio de pagamento');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('cli-off'),'psp','{"scope":"finance"}','parar')$$,'P0001','not_allowed',
 'quem não é administrador não desliga a liberação financeira');
select tests.authenticate_as('admin_c');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('inativo'),'psp','{"scope":"finance"}','{}','FIN-2026-001',now()+interval '30 days')$$,
 'P0001','not_allowed','administrador com perfil encerrado não propõe');

-- ─── Evidência, validade e campos ───────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f1'),'psp','{"scope":"finance"}','{}','Fictício-PSP',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência fictícia com acento é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f2'),'psp','{"scope":"finance"}','{}','  FICTICIO-PSP',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência fictícia em maiúsculas é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f3'),'psp','{"scope":"finance"}','{}','Ensaio Asaas',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','referência de ensaio é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f4'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('teste de contrato',pg_temp.wallet('plat')),'HOM-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','contrato com referência de teste é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f5'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}','TESTE-pix',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','liberação Pix com referência de teste é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f6'),'psp','{"scope":"finance"}','{}','FIN-2026-001','infinity')$$,
 'P0001','ride_activation_evidence_required','validade sem fim é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f7'),'psp','{"scope":"finance"}','{}','FIN-2026-001',now()+interval '25 months')$$,
 'P0001','ride_activation_evidence_required','validade além de 24 meses é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f8'),'psp','{"scope":"finance"}','{"api_key":"x"}','FIN-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','a liberação financeira não aceita chave de API nem outro campo');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f9'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('CTR-2026-001',pg_temp.wallet('plat'))||'{"access_token":"x"}','HOM-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','o corredor não aceita token nem outro campo');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f10'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('CTR-2026-001','carteira-1'),'HOM-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','a carteira da plataforma tem o formato guardado hoje');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f11'),'psp','{"scope":"wallets"}','{}','HOM-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','o domínio PSP não grava carteiras de motorista nem clientes');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f12'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"card"}','{}','CARD-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_method_unsupported','cartão segue recusado no ambiente real');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f13'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"cash"}','{}','CASH-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_method_unsupported','dinheiro segue recusado no ambiente real');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f14'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('CTR-2026-001',pg_temp.wallet('plat')),'HOM-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_area','o corredor exige as duas áreas reais com cobrança');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f15'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}','PIX-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_corridor','a liberação Pix exige o sentido do corredor no PSP');

reset role;
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 values('Saúde','DOM-2026-001','DPO-2026-014','OPS-2026-031',now()+interval '90 days',true,true,true),
  ('Jabaquara','DOM-2026-002','DPO-2026-014','OPS-2026-031',now()+interval '90 days',true,true,true);
insert into public.ride_drivers(id,vehicle,environment,status) select tests.uid('provider_c'),'compact','live','pending'
 where not exists(select from public.ride_drivers where id=tests.uid('provider_c'));
insert into private.ride_live_psp_wallets(driver_id,wallet_id,evidence_ref,valid_until) values(tests.uid('provider_c'),pg_temp.wallet('motorista')::uuid,'WAL-2026-001',now()+interval '30 days');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f16'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('CTR-2026-001',pg_temp.wallet('motorista')),'HOM-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_wallet_conflict','a carteira da plataforma não pode ser a de um motorista');

-- ─── Quatro olhos: sentido do corredor ──────────────────────────────────────────────────────
select set_config('t210c.c1',public.admin_ride_activation_propose(pg_temp.key('c1'),'psp','{"scope":"corridor","origin":" Saúde ","destination":"Jabaquara"}',
 pg_temp.corr('CTR-2026-001',upper(pg_temp.wallet('plat'))),'HOM-2026-001',now()+interval '60 days')->>'id',false);
select is(public.admin_ride_activation_propose(pg_temp.key('c1'),'psp','{"scope":"corridor","origin":" Saúde ","destination":"Jabaquara"}',
 pg_temp.corr('CTR-2026-001',upper(pg_temp.wallet('plat'))),'HOM-2026-001',now()+interval '60 days')->>'id',pg_temp.c('c1'),
 'repetir a proposta com a mesma chave devolve a mesma proposta');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('c1'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('CTR-2026-002',pg_temp.wallet('plat')),'HOM-2026-001',now()+interval '60 days')$$,'P0001','idempotency_conflict',
 'a mesma chave com outra proposta é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('c1b'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}',
   pg_temp.corr('CTR-2026-002',pg_temp.wallet('plat')),'HOM-2026-001',now()+interval '60 days')$$,'P0001','ride_activation_pending_exists',
 'não há duas propostas pendentes para o mesmo sentido');
select is(pg_temp.v('select count(*) from private.ride_live_psp_corridors'),'0','a proposta sozinha não grava o corredor');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('own'),pg_temp.c('c1')::uuid,true,null)$$,'P0001','ride_activation_own_proposal',
 'quem propôs não aprova');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('own2'),pg_temp.c('c1')::uuid,false,'desisto')$$,'P0001','ride_activation_own_proposal',
 'quem propôs não rejeita');
select tests.authenticate_as('admin_c');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('inat'),pg_temp.c('c1')::uuid,true,null)$$,'P0001','not_allowed',
 'administrador inativo não aprova');
select tests.authenticate_as('admin_b');
select is((select jsonb_typeof(p->'before')='null' and p->'after'->>'origin'='Saúde' and p->'after'->>'platform_wallet'=pg_temp.wallet('plat')
   and p->'after'->>'contract_ref'='CTR-2026-001' and not (p->>'mine')::boolean from pg_temp.pending(pg_temp.c('c1')) p),true,
 'o segundo administrador vê o antes e o depois, com a carteira normalizada');
select is(public.admin_ride_activation_decide(pg_temp.key('ok-c1'),pg_temp.c('c1')::uuid,true,'Contrato conferido')->>'status','approved','outro administrador aprova o corredor');
select is(pg_temp.v($$select contract_ref||':'||platform_wallet::text||':'||(valid_until>now()+interval '59 days')::text from private.ride_live_psp_corridors
   where origin='Saúde' and destination='Jabaquara'$$),'CTR-2026-001:'||pg_temp.wallet('plat')||':true','a aprovação grava o sentido com a validade proposta');
select is(public.admin_ride_activation_decide(pg_temp.key('ok-c1'),pg_temp.c('c1')::uuid,true,'Contrato conferido')->>'status','approved',
 'repetir a aprovação com a mesma chave devolve a mesma decisão');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('ok-c1b'),pg_temp.c('c1')::uuid,true,null)$$,'P0001','ride_activation_not_pending',
 'uma proposta decidida não é decidida de novo');
select is(pg_temp.audits('ride.activation_approved'),1,'a aprovação fica na auditoria uma vez');
select is(pg_temp.v('select count(*) from private.ride_live_psp_customers')||pg_temp.v('select count(*) from private.ride_live_psp_wallets'),'01',
 'o console não grava pagador nem carteira de motorista');

-- ─── Quatro olhos: liberação Pix ────────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('m0'),'method','{"origin":"Jabaquara","destination":"Saúde","method":"pix"}','{}','PIX-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_corridor','o sentido contrário não tem corredor');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('m0b'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}','PIX-2026-001',now()+interval '90 days')$$,
 'P0001','ride_activation_needs_corridor','a liberação Pix não passa da validade do corredor');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('m0c'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{"brands":["VISA"]}','PIX-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','a liberação Pix não aceita outro campo');
select set_config('t210c.m1',public.admin_ride_activation_propose(pg_temp.key('m1'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}',
 'PIX-2026-001',now()+interval '30 days')->>'id',false);
select is(pg_temp.v($$select count(*) from private.ride_method_releases where environment='live'$$),'0','a proposta Pix sozinha não libera nada');
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_decide(pg_temp.key('ok-m1'),pg_temp.c('m1')::uuid,true,null)->>'status','approved','outro administrador aprova o Pix');
select set_config('t210c.rel',pg_temp.v($$select id::text from private.ride_method_releases where environment='live'$$),false);
select is(pg_temp.v($$select method||':'||evidence_ref||':'||(validity @> now())::text||':'||(upper(validity)>now()+interval '29 days')::text
   from private.ride_method_releases where environment='live'$$),'pix:PIX-2026-001:true:true','o Pix real do sentido fica liberado com a validade proposta');
-- Ampliar a validade é outra proposta; a linha em vigor é a mesma (pedidos abertos seguem com ela).
select tests.authenticate_as('admin');
select set_config('t210c.m2',public.admin_ride_activation_propose(pg_temp.key('m2'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}',
 'PIX-2026-002',now()+interval '45 days')->>'id',false);
select tests.authenticate_as('admin_b');
select is((select p->'before'->>'evidence_ref'||'>'||(p->'after'->>'evidence_ref') from pg_temp.pending(pg_temp.c('m2')) p),'PIX-2026-001>PIX-2026-002',
 'quem aprova vê a referência de antes e a de depois');
select is(public.admin_ride_activation_decide(pg_temp.key('ok-m2'),pg_temp.c('m2')::uuid,true,null)->>'status','approved','a ampliação é aprovada por outro administrador');
select is(pg_temp.v($$select count(*)::text||':'||min(id::text)||':'||min(evidence_ref) from private.ride_method_releases where environment='live'$$),
 '1:'||pg_temp.c('rel')||':PIX-2026-002','a ampliação atualiza a mesma liberação');

-- Conferência de novo na aprovação: o corredor é encurtado entre a proposta e a aprovação.
select tests.authenticate_as('admin');
select set_config('t210c.m3',public.admin_ride_activation_propose(pg_temp.key('m3'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}',
 'PIX-2026-003',now()+interval '55 days')->>'id',false);
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_disable(pg_temp.key('enc-c1'),'psp',jsonb_build_object('scope','corridor','origin','Saúde','destination','Jabaquara',
   'until',now()+interval '50 days'),'Aditivo do contrato')->>'changed','true','um administrador encurta o corredor na hora');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('m3'),pg_temp.c('m3')::uuid,true,null)$$,'P0001','ride_activation_needs_corridor',
 'a aprovação confere de novo a validade do corredor');
select is(pg_temp.v($$select evidence_ref from private.ride_method_releases where environment='live'$$),'PIX-2026-002','a recusa da aprovação não muda o Pix');
select is(public.admin_ride_activation_decide(pg_temp.key('m3-rej'),pg_temp.c('m3')::uuid,false,'Corredor encurtado')->>'status','rejected','a proposta é rejeitada com nota');

-- ─── Quatro olhos: liberação financeira ─────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select set_config('t210c.f1',public.admin_ride_activation_propose(pg_temp.key('fin1'),'psp','{"scope":"finance"}','{}','FIN-2026-001',now()+interval '30 days')->>'id',false);
select is(pg_temp.v('select enabled::text from private.ride_live_finance_release'),'false','a proposta sozinha não liga a liberação financeira');
select tests.authenticate_as('admin_b');
select is((select p->'before'->>'enabled'||'>'||(p->'after'->>'enabled') from pg_temp.pending(pg_temp.c('f1')) p),'false>true','quem aprova vê a liberação desligada e ligada');
select is(public.admin_ride_activation_decide(pg_temp.key('ok-f1'),pg_temp.c('f1')::uuid,true,null)->>'status','approved','outro administrador liga a liberação financeira');
select is(pg_temp.v($$select enabled::text||':'||evidence_ref||':'||(until_at>now()+interval '29 days')::text from private.ride_live_finance_release$$),
 'true:FIN-2026-001:true','a liberação financeira real liga com a referência e a validade');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('fin-nc'),'psp','{"scope":"finance"}','{}','FIN-2026-001',
   (select (public.admin_ride_activation_overview()->'domains'->(select ordinality::int-1 from jsonb_array_elements(public.admin_ride_activation_overview()->'domains')
     with ordinality where value->>'domain'='psp')->'live'->'finance'->>'until_at')::timestamptz))$$,
 'P0001','ride_activation_no_change','uma proposta igual ao estado atual é recusada');

-- ─── Desligar e encurtar: na hora, por um administrador ─────────────────────────────────────
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('off-past'),'psp',jsonb_build_object('scope','finance','until',now()-interval '1 minute'),'Fim')$$,
 'P0001','invalid_input','encurtar exige um instante à frente');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('off-x'),'psp','{"scope":"finance","x":1}','Fim')$$,'P0001','invalid_input',
 'desligar não aceita campo desconhecido');
select is(public.admin_ride_activation_disable(pg_temp.key('enc-f'),'psp',jsonb_build_object('scope','finance','until',now()+interval '10 days'),'Revisão do caixa')->>'changed',
 'true','um administrador encurta a liberação financeira na hora');
select is(pg_temp.v($$select enabled::text||':'||(until_at<now()+interval '11 days')::text from private.ride_live_finance_release$$),'true:true','a liberação segue ligada até a nova data');
select is(public.admin_ride_activation_disable(pg_temp.key('enc-f2'),'psp',jsonb_build_object('scope','finance','until',now()+interval '20 days'),'Revisão')->>'changed',
 'false','encurtar para depois do fim atual não amplia nada');
select set_config('t210c.off1',public.admin_ride_activation_disable(pg_temp.key('off-f'),'psp','{"scope":"finance"}','Incidente na conciliação')->>'id',false);
select is(pg_temp.v('select enabled::text from private.ride_live_finance_release'),'false','um administrador desliga a liberação financeira na hora');
select is(public.admin_ride_activation_disable(pg_temp.key('off-f'),'psp','{"scope":"finance"}','Incidente na conciliação')->>'id',pg_temp.c('off1'),
 'repetir o desligamento com a mesma chave devolve o mesmo registro');
select is(public.admin_ride_activation_disable(pg_temp.key('off-f3'),'psp','{"scope":"finance"}','Conferência')->>'changed','false',
 'desligar o que já está desligado não muda nada');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('off-nf'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Vila Sônia"}','Parar')$$,
 'P0001','ride_activation_not_found','não se desliga um sentido sem registro');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('off-nfm'),'method','{"origin":"Saúde","destination":"Vila Sônia","method":"pix"}','Parar')$$,
 'P0001','ride_activation_not_found','não se desliga um Pix sem registro');
select is(public.admin_ride_activation_disable(pg_temp.key('enc-m'),'method',jsonb_build_object('origin','Saúde','destination','Jabaquara','method','pix',
   'until',now()+interval '5 days'),'Revisão do PSP')->>'changed','true','um administrador encurta o Pix na hora');
select is(pg_temp.v($$select count(*)::text||':'||min(id::text)||':'||bool_and(upper(validity)<now()+interval '6 days')::text
   from private.ride_method_releases where environment='live'$$),'1:'||pg_temp.c('rel')||':true','o Pix encurtado segue na mesma liberação');

-- Desligar vence a proposta pendente: o estado mudou e a aprovação é recusada.
select set_config('t210c.s1',public.admin_ride_activation_propose(pg_temp.key('s1'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','{}',
 'PIX-2026-004',now()+interval '40 days')->>'id',false);
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_disable(pg_temp.key('s1-off'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','Chave do PSP trocada')->>'changed',
 'true','o Pix real é desligado na hora');
select is(pg_temp.v($$select count(*) from private.ride_method_releases where environment='live' and validity @> now()$$),'0','nenhum Pix real em vigor depois de desligar');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('s1'),pg_temp.c('s1')::uuid,true,null)$$,'P0001','ride_activation_stale',
 'a proposta feita sobre outro estado não é aprovada');
-- Neste teste o Pix começou no mesmo instante da transação: sem passado a guardar, a linha sai.
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('s1-off2'),'method','{"origin":"Saúde","destination":"Jabaquara","method":"pix"}','Conferência')$$,
 'P0001','ride_activation_not_found','o Pix que começou e terminou no mesmo instante não deixa registro');
select is(public.admin_ride_activation_disable(pg_temp.key('off-c'),'psp','{"scope":"corridor","origin":"Saúde","destination":"Jabaquara"}','Contrato suspenso')->>'changed',
 'true','um administrador desliga o sentido do corredor na hora');
select is(pg_temp.v($$select (valid_until>now())::text from private.ride_live_psp_corridors where origin='Saúde' and destination='Jabaquara'$$),'false',
 'o sentido desligado não vale mais');
select is(pg_temp.audits('ride.activation_disabled'),8,'cada desligamento ou encurtamento fica na auditoria');

-- ─── Vencimento e retirada ──────────────────────────────────────────────────────────────────
reset role;
insert into private.ride_activation_proposals(id,domain,target,payload,before,after,evidence_ref,valid_until,proposer,created_at,expires_at)
 values('00000000-0000-4000-8000-0000000210c1','psp','{"scope":"finance"}','{}',null,'{"enabled":true}','FIN-2026-009',now()+interval '30 days',
  tests.uid('admin'),now()-interval '73 hours',now()-interval '1 hour');
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('e1'),'00000000-0000-4000-8000-0000000210c1',true,null)$$,'P0001','ride_activation_expired',
 'proposta vencida não é aprovada');
select is((select count(*)::int from jsonb_array_elements(public.admin_ride_activation_overview()->'decisions') d
   where d->>'id'='00000000-0000-4000-8000-0000000210c1' and d->>'status'='expired'),1,'a leitura do console marca a proposta vencida');
select tests.authenticate_as('admin');
select set_config('t210c.e2',public.admin_ride_activation_propose(pg_temp.key('e2'),'psp','{"scope":"finance"}','{}','FIN-2026-010',now()+interval '1 day')->>'id',false);
reset role;
alter table private.ride_activation_proposals disable trigger ride_activation_proposal_guard;
update private.ride_activation_proposals set valid_until=now()-interval '1 minute' where id=pg_temp.c('e2')::uuid;
alter table private.ride_activation_proposals enable trigger ride_activation_proposal_guard;
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('e2'),pg_temp.c('e2')::uuid,true,null)$$,'P0001','ride_activation_evidence_required',
 'a aprovação confere de novo a validade da evidência');
select is(pg_temp.v('select enabled::text from private.ride_live_finance_release'),'false','a liberação com evidência vencida não liga');
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_withdraw(pg_temp.key('w1'),pg_temp.c('e2')::uuid)->>'status','withdrawn','quem propôs retira a proposta');
select throws_ok($$select public.admin_ride_activation_withdraw(pg_temp.key('w2'),pg_temp.c('e2')::uuid)$$,'P0001','ride_activation_not_pending',
 'uma proposta retirada não é retirada de novo');

-- ─── Leitura do console e ensaio intocado ───────────────────────────────────────────────────
select is((select jsonb_typeof(d->'live'->'finance')||':'||jsonb_array_length(d->'live'->'corridors')::text from jsonb_array_elements(public.admin_ride_activation_overview()->'domains') d
   where d->>'domain'='psp'),'object:1','o console mostra a liberação financeira e os sentidos do corredor');
select is((select jsonb_array_length(d->'live')::text from jsonb_array_elements(public.admin_ride_activation_overview()->'domains') d
   where d->>'domain'='method'),'0','o Pix removido no mesmo instante em que começou não aparece');
select is(pg_temp.v('select count(*) from private.ride_method_releases where environment=''simulation'''),(select n::text from t210c_sim),
 'as liberações de ensaio não mudam');

-- ─── Desligar com liberação agendada adiante ────────────────────────────────────────────────
-- Linhas gravadas fora do console: uma em vigor e outras agendadas logo depois. Desligar corta a
-- que vale agora e retira as agendadas; encurtar corta a que passa do novo fim.
reset role;
insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity) values
 ('live','Jabaquara','Saúde','pix','PIX-A',tstzrange(now()-interval '1 day',now()+interval '10 days')),
 ('live','Jabaquara','Saúde','pix','PIX-B',tstzrange(now()+interval '10 days',now()+interval '40 days')),
 ('live','Jabaquara','Saúde','pix','PIX-C',tstzrange(now()+interval '50 days',now()+interval '60 days')),
 ('live','Saúde','Jabaquara','cash','CASH-A',tstzrange(now()-interval '1 day',now()+interval '10 days')),
 ('live','Saúde','Jabaquara','cash','CASH-B',tstzrange(now()+interval '10 days',now()+interval '40 days'));
select tests.authenticate_as('admin');
select is((select jsonb_array_length(o->'before'->'scheduled')::text||':'||(o->>'changed')||':'||jsonb_array_length(o->'after'->'scheduled')::text
   from public.admin_ride_activation_disable(pg_temp.key('ahead-1'),'method','{"origin":"Jabaquara","destination":"Saúde","method":"pix"}','Incidente no PSP') o),
 '2:true:0','desligar mostra e retira as liberações agendadas');
select is(pg_temp.v($$select count(*) filter (where validity @> now())::text||':'||count(*) filter (where upper(validity)>now())::text||':'||string_agg(evidence_ref,',')
   from private.ride_method_releases where environment='live' and origin='Jabaquara' and destination='Saúde'$$),'0:0:PIX-A',
 'nenhum Pix em vigor nem agendado depois de desligar; a liberação passada fica no histórico');
select is(public.admin_ride_activation_disable(pg_temp.key('ahead-2'),'method',jsonb_build_object('origin','Saúde','destination','Jabaquara','method','cash',
   'until',now()+interval '15 days'),'Revisão do caixa')->>'changed','true','encurtar alcança a liberação agendada');
select is(pg_temp.v($$select string_agg(evidence_ref||':'||(upper(validity)<=now()+interval '15 days')::text,',' order by lower(validity))
   from private.ride_method_releases where environment='live' and origin='Saúde' and destination='Jabaquara' and method='cash'$$),'CASH-A:true,CASH-B:true',
 'nenhuma liberação passa do novo fim');

reset role;
select throws_ok($$update private.ride_activation_proposals set payload='{}' where id=pg_temp.c('c1')::uuid$$,'P0001','not_allowed','uma proposta decidida não muda');

select tests.clear_authentication();
select * from finish();
rollback;
