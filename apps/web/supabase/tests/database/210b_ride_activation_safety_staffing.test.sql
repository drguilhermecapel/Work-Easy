-- O17 · console "Liberação do turno", domínios "safety" e "staffing" (20261128100702). Gravar ou
-- ampliar a apólice do corredor ou a escala de plantão no ambiente real é uma proposta de um
-- administrador financeiro que só vale com a aprovação de outro administrador ativo, conferida de
-- novo na aprovação. Encerrar ou encurtar é na hora. Titular e suplente são dois administradores
-- ativos diferentes e a lista de canais com plantão continua exigindo os dois. O ensaio segue
-- editável por um administrador. Só dados fictícios desta transação; nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
select tests.create_user('admin_b','Admin B');
select tests.create_user('admin_c','Admin C');
select tests.create_user('admin_d','Admin D');
insert into public.admins(user_id) values(tests.uid('admin_b')),(tests.uid('admin_c')),(tests.uid('admin_d'));
update public.profiles set deleted_at=now() where id=tests.uid('admin_c');
select set_config('t210b.u_admin',tests.uid('admin')::text,false),set_config('t210b.u_b',tests.uid('admin_b')::text,false),
 set_config('t210b.u_c',tests.uid('admin_c')::text,false),set_config('t210b.u_d',tests.uid('admin_d')::text,false),
 set_config('t210b.u_cli',tests.uid('client_a')::text,false);
insert into private.ride_pilot(id,period,approved_ref,budget_cents)
 values('00000000-0000-4000-8000-0000000210b0',tstzrange(now()-interval '1 day',now()+interval '60 days'),'ORC-2026-004',500000);
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('210b:'||p)::uuid$$;
create function pg_temp.c(k text) returns text language sql stable as $$select current_setting('t210b.'||k)$$;
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
create function pg_temp.audits(p_action text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action$$;
create function pg_temp.tgt(p_from timestamptz) returns jsonb language sql stable as
 $$select jsonb_build_object('origin','Saúde','destination','Jabaquara','from',p_from)$$;
create function pg_temp.pol(p_coverage text) returns jsonb language sql immutable as
 $$select jsonb_build_object('insurer','Seguradora Exemplo S.A.','coverage',p_coverage,'exclusions','Viagens fora do corredor',
   'territory','São Paulo, corredor Saúde e Jabaquara','claim_channel','sinistros@seguradora.example','reply_minutes',30,'emergency_number','190')$$;
create function pg_temp.staff(p_lead text,p_backup text,p_from timestamptz) returns jsonb language sql stable as
 $$select jsonb_build_object('pilot','00000000-0000-4000-8000-0000000210b0','from',p_from,'lead_id',current_setting('t210b.u_'||p_lead),
   'backup_id',current_setting('t210b.u_'||p_backup),'channel','email','address','plantao@operacao.example','team','Plantão da rede direta')$$;
create function pg_temp.pending(p_id text) returns jsonb language sql as
 $$select p from jsonb_array_elements(public.admin_ride_activation_overview()->'pending') p where p->>'id'=p_id$$;
create function pg_temp.ts(p timestamptz) returns text language sql stable security definer as $$select private.ride_activation_ts(p)$$;
create function pg_temp.live(p_domain text) returns jsonb language sql as
 $$select d->'live' from jsonb_array_elements(public.admin_ride_activation_overview()->'domains') d where d->>'domain'=p_domain$$;
grant execute on function pg_temp.key(text),pg_temp.c(text),pg_temp.v(text),pg_temp.audits(text),pg_temp.tgt(timestamptz),pg_temp.pol(text),
 pg_temp.staff(text,text,timestamptz),pg_temp.pending(text),pg_temp.live(text),pg_temp.ts(timestamptz) to authenticated,anon;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select ok((select array_agg(domain order by position) from private.ride_activation_domains) @> array['safety','staffing'],
 'o registro de domínios traz o seguro do corredor e o plantão');
select ok((select bool_and(to_regprocedure(format('private.%I(jsonb)','ride_activation_'||o||'_'||d)) is not null)
   from unnest(array['safety','staffing']) d cross join unnest(array['check','state','apply','disable','live']) o),
 'seguro e plantão têm as cinco funções do contrato');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'ride\_activation\_%'
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhuma função privada do console é executável pelas funções da API');
select is((select has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_proc p where p.oid='public.admin_ride_safety_simulation(uuid,jsonb,jsonb,text,timestamptz)'::regprocedure),true,
 'o ensaio do seguro é só de pessoa autenticada, com search_path vazio');

-- ─── Ambiente real desligado depois da migração ─────────────────────────────────────────────
select is((select count(*)::int from private.ride_safety_policies where environment='live'),0,'nenhuma apólice real gravada');
select is((select count(*)::int from private.ride_coverage),0,'nenhuma escala de plantão gravada');
select is((select count(*)::int from private.ride_support_channels),0,'nenhum canal de plantão gravado');
select is((select count(*)::int from private.ride_staffed_channels),0,'nenhum canal com plantão');
select is((select module_enabled or quote_enabled or dispatch_enabled or monetization_enabled from private.ride_network where environment='live'),false,
 'a rede real segue desligada');
select is((select count(*)::int from private.ride_activation_proposals)+(select count(*)::int from private.ride_activation_stops),0,
 'a migração não grava proposta nem desligamento');

-- ─── Acesso ─────────────────────────────────────────────────────────────────────────────────
select tests.authenticate_anon();
select throws_ok($$select public.admin_ride_safety_simulation(pg_temp.key('anon'),pg_temp.tgt(now()),pg_temp.pol('x'),'ficticio-o17',now()+interval '1 day')$$,
 '42501',null,'visitante anônimo não grava ensaio');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('anon2'),'safety',pg_temp.tgt(now()),pg_temp.pol('x'),'APO-2026-001',now()+interval '1 day')$$,
 '42501',null,'visitante anônimo não propõe apólice');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('cli'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','b',now()),'CANAL-2026-001',now()+interval '1 day')$$,'P0001','not_allowed','quem não é administrador não propõe escala');
select throws_ok($$select public.admin_ride_safety_simulation(pg_temp.key('cli2'),pg_temp.tgt(now()),pg_temp.pol('x'),'ficticio-o17',now()+interval '1 day')$$,
 'P0001','not_allowed','quem não é administrador não grava ensaio');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('cli3'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}','parar')$$,
 'P0001','not_allowed','quem não é administrador não encerra escala');
select tests.authenticate_as('admin_c');
select throws_ok($$select public.admin_ride_safety_simulation(pg_temp.key('c1'),pg_temp.tgt(now()),pg_temp.pol('x'),'ficticio-o17',now()+interval '1 day')$$,
 'P0001','not_allowed','administrador com perfil encerrado não grava ensaio');

-- ─── Evidência, validade e forma ────────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f1'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP'),'Fictício-apólice',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','apólice com referência fictícia com acento é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f2'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP'),' TESTE-9',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','apólice com referência de teste em maiúsculas é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f3'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP'),'APO-2026-001','infinity')$$,
 'P0001','ride_activation_evidence_required','apólice sem fim é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f4'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP'),'APO-2026-001',now()+interval '25 months')$$,
 'P0001','ride_activation_evidence_required','apólice além de 24 meses é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f5'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','d',now()-interval '1 hour'),'ensaio-canal',now()+interval '10 days')$$,
 'P0001','ride_activation_evidence_required','escala com referência de ensaio é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f6'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP')||'{"media_key":null}','APO-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','campo desconhecido na apólice é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f7'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP')||'{"reply_minutes":1.5}','APO-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','prazo de resposta fracionado é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f8'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP')||'{"emergency_number":"19O"}','APO-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','número de emergência só com dígitos');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f9'),'safety','{"origin":"Saúde","destination":"Jabaquara"}',pg_temp.pol('APP'),'APO-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','a apólice exige o início do período');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f10'),'safety',pg_temp.tgt(now()+interval '40 days'),pg_temp.pol('APP'),'APO-2026-001',now()+interval '30 days')$$,
 'P0001','invalid_input','o período da apólice começa antes da validade');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f11'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('APP'),'APO-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_needs_area','a apólice real exige as duas áreas do corredor registradas');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f12'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','admin',now()-interval '1 hour'),'CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','ride_activation_staff_invalid','titular e suplente são pessoas diferentes');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f13'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','cli',now()-interval '1 hour'),'CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','ride_activation_staff_invalid','suplente que não é administrador é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f14'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('c','admin',now()-interval '1 hour'),'CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','ride_activation_staff_invalid','titular com perfil encerrado é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f15'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','d',now()-interval '1 hour')||'{"pilot":"00000000-0000-4000-8000-0000000210bf"}','CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','ride_activation_needs_pilot','a escala exige um piloto aprovado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f16'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','d',now()+interval '70 days'),'CANAL-2026-001',now()+interval '80 days')$$,
 'P0001','ride_activation_needs_pilot','a escala fora do período do piloto é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f17'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','d',now()-interval '1 hour')||'{"address":"plantao@"}','CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','invalid_input','endereço do canal inválido é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f18'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b9"}',
   pg_temp.staff('admin','d',now()-interval '1 hour')||'{"api_key":"x"}','CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','invalid_input','campo desconhecido na escala é recusado');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('f19'),'staffing','{"id":"não-uuid"}',
   pg_temp.staff('admin','d',now()-interval '1 hour'),'CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','invalid_input','a escala é identificada por um uuid');

-- ─── Quatro olhos: apólice ──────────────────────────────────────────────────────────────────
reset role;
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at)
 values('Saúde','DOM-2026-001','DPO-2026-014','OPS-2026-031',now()+interval '90 days'),('Jabaquara','DOM-2026-002','DPO-2026-014','OPS-2026-031',now()+interval '90 days');
select tests.authenticate_as('admin');
select set_config('t210b.p1',public.admin_ride_activation_propose(pg_temp.key('p1'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Acidentes pessoais de passageiros'),
 'APO-2026-001',now()+interval '30 days')->>'id',false);
select is(public.admin_ride_activation_propose(pg_temp.key('p1'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Acidentes pessoais de passageiros'),
 'APO-2026-001',now()+interval '30 days')->>'id',pg_temp.c('p1'),'repetir a proposta com a mesma chave devolve a mesma proposta');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('p1'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Outra'),'APO-2026-001',now()+interval '30 days')$$,
 'P0001','idempotency_conflict','a mesma chave com outra apólice é recusada');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('p1b'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Outra'),'APO-2026-001',now()+interval '30 days')$$,
 'P0001','ride_activation_pending_exists','não há duas propostas pendentes para a mesma apólice');
select is(pg_temp.v($$select count(*) from private.ride_safety_policies$$),'0','a proposta sozinha não grava a apólice');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('own'),pg_temp.c('p1')::uuid,true,null)$$,
 'P0001','ride_activation_own_proposal','quem propôs a apólice não aprova');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('own2'),pg_temp.c('p1')::uuid,false,'desisto')$$,
 'P0001','ride_activation_own_proposal','quem propôs a apólice não rejeita');
select tests.authenticate_as('admin_c');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('c2'),pg_temp.c('p1')::uuid,true,null)$$,'P0001','not_allowed',
 'administrador inativo não aprova a apólice');
select tests.authenticate_as('admin_b');
select is((select jsonb_typeof(p->'before')='null' and p->'after'->>'insurer'='Seguradora Exemplo S.A.' and p->'after'->>'approval_ref'='APO-2026-001'
   and p->'after'->>'reply_minutes'='30' and not (p->>'mine')::boolean from pg_temp.pending(pg_temp.c('p1')) p),true,
 'o segundo administrador vê o antes e o depois da apólice');
select is(public.admin_ride_activation_decide(pg_temp.key('ok1'),pg_temp.c('p1')::uuid,true,'Apólice conferida pela operação')->>'status','approved',
 'outro administrador ativo aprova a apólice');
select is(pg_temp.v($$select approval_ref||':'||reply_minutes||':'||emergency_number||':'||(upper(period)=now()+interval '30 days')::text||':'||(media_key is null)::text
   from private.ride_safety_policies where environment='live' and origin='Saúde' and destination='Jabaquara'$$),'APO-2026-001:30:190:true:true',
 'a aprovação grava a apólice real com a referência e o período propostos');
select is(public.admin_ride_activation_decide(pg_temp.key('ok1'),pg_temp.c('p1')::uuid,true,'Apólice conferida pela operação')->>'status','approved',
 'repetir a aprovação devolve a mesma decisão');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('ok1b'),pg_temp.c('p1')::uuid,true,null)$$,
 'P0001','ride_activation_not_pending','a apólice decidida não é decidida de novo');
select is(pg_temp.audits('ride.activation_approved'),1,'a aprovação da apólice fica na auditoria');
select is((select count(*)::int from jsonb_array_elements(pg_temp.live('safety')->'policies') x where x->>'approval_ref'='APO-2026-001'),1,
 'o console mostra a apólice real');

-- Sobreposição e renovação conferida de novo na aprovação.
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('ov'),'safety',pg_temp.tgt(now()+interval '10 days'),pg_temp.pol('Sobreposta'),'APO-2026-002',now()+interval '60 days')$$,
 'P0001','ride_activation_overlap','outra apólice sobreposta no mesmo sentido é recusada');
select set_config('t210b.p2',public.admin_ride_activation_propose(pg_temp.key('p2'),'safety',pg_temp.tgt(now()+interval '30 days'),pg_temp.pol('Renovação'),
 'APO-2026-002',now()+interval '90 days')->>'id',false);
reset role;
delete from private.ride_area_authorizations where area='Jabaquara';
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('p2'),pg_temp.c('p2')::uuid,true,null)$$,
 'P0001','ride_activation_needs_area','a aprovação confere de novo as áreas do corredor');
select is(pg_temp.v($$select count(*) from private.ride_safety_policies$$),'1','a recusa da aprovação não grava a renovação');
reset role;
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at) values('Jabaquara','DOM-2026-002','DPO-2026-014','OPS-2026-031',now()+interval '90 days');
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_decide(pg_temp.key('p2b'),pg_temp.c('p2')::uuid,true,null)->>'status','approved','com as áreas registradas a renovação é aprovada');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('nc'),'safety',pg_temp.tgt(now()+interval '30 days'),pg_temp.pol('Renovação'),'APO-2026-002',now()+interval '90 days')$$,
 'P0001','ride_activation_no_change','uma apólice igual à gravada é recusada');

-- Encurtar vence a proposta pendente e é na hora.
select set_config('t210b.p3',public.admin_ride_activation_propose(pg_temp.key('p3'),'safety',pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Cobertura ampliada'),
 'APO-2026-003',now()+interval '30 days')->>'id',false);
select tests.authenticate_as('admin_b');
select is(public.admin_ride_activation_disable(pg_temp.key('sh1'),'safety',pg_temp.tgt(now()-interval '1 day')||jsonb_build_object('until',now()+interval '20 days'),
 'Exclusão nova informada pela seguradora')->>'changed','true','um administrador encurta a apólice na hora');
select is(pg_temp.v($$select (upper(period)=now()+interval '20 days')::text from private.ride_safety_policies where lower(period)=now()-interval '1 day'$$),'true',
 'a apólice real termina no instante informado');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('p3'),pg_temp.c('p3')::uuid,true,null)$$,'P0001','ride_activation_stale',
 'a proposta feita sobre a apólice antes de encurtar não é aprovada');
select is(public.admin_ride_activation_disable(pg_temp.key('sh2'),'safety',pg_temp.tgt(now()-interval '1 day')||jsonb_build_object('until',now()+interval '25 days'),
 'Conferência')->>'changed','false','encerrar não amplia a apólice');
select is(public.admin_ride_activation_disable(pg_temp.key('sh3'),'safety',pg_temp.tgt(now()-interval '1 day'),'Apólice suspensa')->'after'->>'until',
 pg_temp.ts(now()),'encerrar sem instante termina a apólice agora');
select is(public.admin_ride_activation_disable(pg_temp.key('sh3'),'safety',pg_temp.tgt(now()-interval '1 day'),'Apólice suspensa')->'after'->>'until',
 pg_temp.ts(now()),'repetir o encerramento com a mesma chave devolve o mesmo registro');
select is(jsonb_typeof(public.admin_ride_activation_disable(pg_temp.key('sh4'),'safety',pg_temp.tgt(now()+interval '30 days'),'Renovação cancelada')->'after'),'null',
 'a apólice que ainda não começou é retirada');
select is(pg_temp.v($$select count(*) from private.ride_safety_policies where environment='live'$$),'1','só a apólice encerrada fica gravada');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('sh5'),'safety',pg_temp.tgt(now()+interval '30 days'),'De novo')$$,
 'P0001','ride_activation_not_found','não se encerra apólice sem registro');
-- Uma apólice futura já citada por uma ocorrência fica reduzida ao primeiro instante.
reset role;
insert into private.ride_safety_policies(id,environment,origin,destination,period,insurer,coverage,exclusions,territory,claim_channel,approval_ref,reply_minutes)
 values('00000000-0000-4000-8000-0000000210b4','live','Saúde','Jabaquara',tstzrange(now()+interval '40 days',now()+interval '50 days'),'S','C','E','T','canal','APO-2026-004',30);
set local session_replication_role=replica;
insert into private.ride_case_details(protocol,leg,reporter,category,source_key,severity,policy_id)
 values(gen_random_uuid(),gen_random_uuid(),tests.uid('client_a'),'other',gen_random_uuid(),'normal','00000000-0000-4000-8000-0000000210b4');
set local session_replication_role=origin;
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_disable(pg_temp.key('sh6'),'safety',pg_temp.tgt(now()+interval '40 days'),'Seguradora recusou a renovação')->'after'->>'until',
 pg_temp.ts(now()+interval '40 days'),'a apólice futura citada por ocorrência termina no próprio início');
select is(pg_temp.audits('ride.activation_disabled'),5,'cada encerramento fica na auditoria');

-- ─── Ensaio: um administrador edita ─────────────────────────────────────────────────────────
select set_config('t210b.sim',public.admin_ride_safety_simulation(pg_temp.key('sim1'),pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Cobertura de ensaio'),
 'ficticio-o17-seguro',now()+interval '30 days')->>'approval_ref',false);
select is(pg_temp.c('sim'),'ficticio-o17-seguro','o ensaio do seguro aceita referência fictícia e vale na hora');
select is(public.admin_ride_safety_simulation(pg_temp.key('sim1'),pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Cobertura de ensaio'),
 'ficticio-o17-seguro',now()+interval '30 days')->>'coverage','Cobertura de ensaio','repetir o ensaio com a mesma chave devolve a mesma apólice');
select throws_ok($$select public.admin_ride_safety_simulation(pg_temp.key('sim1'),pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Outra'),'ficticio-o17-seguro',now()+interval '30 days')$$,
 'P0001','idempotency_conflict','a mesma chave com outro ensaio é recusada');
select is(public.admin_ride_safety_simulation(pg_temp.key('sim2'),pg_temp.tgt(now()-interval '1 day'),pg_temp.pol('Cobertura revista'),
 'ficticio-o17-seguro',now()+interval '20 days')->>'coverage','Cobertura revista','o mesmo administrador revisa o ensaio');
select throws_ok($$select public.admin_ride_safety_simulation(pg_temp.key('sim3'),pg_temp.tgt(now()),pg_temp.pol('Sobreposta'),'ficticio-o17-seguro',now()+interval '5 days')$$,
 'P0001','ride_activation_overlap','o ensaio também não sobrepõe apólices');
select throws_ok($$select public.admin_ride_safety_simulation(pg_temp.key('sim4'),pg_temp.tgt(now()+interval '60 days'),pg_temp.pol('Sem fim'),'ficticio-o17-seguro','infinity')$$,
 'P0001','invalid_input','o ensaio também exige um fim');
select is(pg_temp.v($$select count(*)::text||':'||min(coverage) from private.ride_safety_policies where environment='simulation'$$),'1:Cobertura revista',
 'o ensaio grava uma linha de simulação');
select is(pg_temp.v($$select count(*) from private.ride_safety_policies where environment='live'$$),'2','o ensaio não toca o ambiente real');
select is((select count(*)::int from jsonb_array_elements(pg_temp.live('safety')->'simulation')),1,'o console mostra o ensaio à parte');

-- ─── Quatro olhos: escala de plantão ────────────────────────────────────────────────────────
select set_config('t210b.s1',public.admin_ride_activation_propose(pg_temp.key('s1'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b1"}',
 pg_temp.staff('admin','d',now()-interval '1 hour'),'CANAL-2026-001',now()+interval '10 days')->>'id',false);
select throws_ok($$select public.admin_ride_activation_propose(pg_temp.key('s1x'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b1"}',
   pg_temp.staff('d','admin',now()-interval '1 hour'),'CANAL-2026-001',now()+interval '10 days')$$,
 'P0001','ride_activation_pending_exists','não há duas propostas pendentes para a mesma escala');
select is(pg_temp.v($$select count(*) from private.ride_coverage$$),'0','a proposta sozinha não grava a escala');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('s1own'),pg_temp.c('s1')::uuid,true,null)$$,
 'P0001','ride_activation_own_proposal','quem propôs a escala não aprova');
select tests.authenticate_as('admin_b');
select is((select p->'after'->>'lead_name'||'/'||(p->'after'->>'backup_name')||'/'||(p->'after'->>'verified_ref') from pg_temp.pending(pg_temp.c('s1')) p),
 'Admin/Admin D/CANAL-2026-001','o segundo administrador vê titular, suplente e a referência do teste do canal');
select is(public.admin_ride_activation_decide(pg_temp.key('s1ok'),pg_temp.c('s1')::uuid,true,null)->>'status','approved','outro administrador aprova a escala');
select is(pg_temp.v($$select c.lead_id::text||x.channel||x.verified_ref||(upper(c.period)=now()+interval '10 days')::text from private.ride_coverage c
   join private.ride_support_channels x on x.coverage_id=c.id where c.id='00000000-0000-4000-8000-0000000210b1'$$),
 pg_temp.c('u_admin')||'emailCANAL-2026-001true','a aprovação grava a escala e o canal com a validade proposta');
select is(pg_temp.v($$select count(*) from private.ride_staffed_channels where id='00000000-0000-4000-8000-0000000210b1'$$),'1',
 'com titular e suplente ativos o canal entra no plantão');
select is((select (x->>'staffed')::boolean from jsonb_array_elements(pg_temp.live('staffing')->'coverage') x where x->>'id'='00000000-0000-4000-8000-0000000210b1'),true,
 'o console mostra a escala em plantão');
select ok((select count(*)=3 from jsonb_array_elements(pg_temp.live('staffing')->'admins')),'o console lista só os administradores ativos');
-- A regra da lista de plantão continua: sem os dois administradores ativos o canal sai.
reset role;
delete from public.admins where user_id=tests.uid('admin_d');
select is((select count(*)::int from private.ride_staffed_channels),0,'suplente que deixa de ser administrador tira o canal do plantão');
insert into public.admins(user_id) values(tests.uid('admin_d'));
select is((select count(*)::int from private.ride_staffed_channels),1,'com os dois administradores de volta o canal volta ao plantão');

-- Encurtar e encerrar a escala é na hora.
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_disable(pg_temp.key('st1'),'staffing',jsonb_build_object('id','00000000-0000-4000-8000-0000000210b1','until',now()+interval '5 days'),
 'Suplente de férias a partir do dia 5')->'after'->>'until',pg_temp.ts(now()+interval '5 days'),'um administrador encurta a escala na hora');
select is(public.admin_ride_activation_disable(pg_temp.key('st2'),'staffing',jsonb_build_object('id','00000000-0000-4000-8000-0000000210b1','until',now()+interval '9 days'),
 'Conferência')->>'changed','false','encerrar não amplia a escala');
select throws_ok($$select public.admin_ride_activation_disable(pg_temp.key('st3'),'staffing','{"id":"00000000-0000-4000-8000-0000000210bf"}','Parar')$$,
 'P0001','ride_activation_not_found','não se encerra escala sem registro');

-- Re-conferência na aprovação: o suplente sai entre a proposta e a aprovação.
select set_config('t210b.s2',public.admin_ride_activation_propose(pg_temp.key('s2'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b2"}',
 pg_temp.staff('admin','d',now()+interval '1 day'),'CANAL-2026-002',now()+interval '12 days')->>'id',false);
select set_config('t210b.s3',public.admin_ride_activation_propose(pg_temp.key('s3'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b3"}',
 pg_temp.staff('admin','b',now()+interval '2 days'),'CANAL-2026-003',now()+interval '12 days')->>'id',false);
reset role;
update public.profiles set deleted_at=now() where id=tests.uid('admin_d');
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('s2'),pg_temp.c('s2')::uuid,true,null)$$,
 'P0001','ride_activation_staff_invalid','a aprovação confere de novo que titular e suplente seguem ativos');
select is(pg_temp.v($$select count(*) from private.ride_coverage$$),'0','a escala com administrador encerrado não fica gravada');
-- A evidência vence entre a proposta e a aprovação.
reset role;
alter table private.ride_activation_proposals disable trigger ride_activation_proposal_guard;
update private.ride_activation_proposals set valid_until=now()-interval '1 minute' where id=pg_temp.c('s3')::uuid;
alter table private.ride_activation_proposals enable trigger ride_activation_proposal_guard;
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('s3'),pg_temp.c('s3')::uuid,true,null)$$,
 'P0001','ride_activation_evidence_required','a aprovação confere de novo a validade da escala');
-- Proposta vencida.
reset role;
insert into private.ride_activation_proposals(id,domain,target,payload,before,after,evidence_ref,valid_until,proposer,created_at,expires_at)
 values('00000000-0000-4000-8000-0000000210b5','staffing','{"id":"00000000-0000-4000-8000-0000000210b5"}','{}',null,'{}','CANAL-2026-005',
  now()+interval '10 days',tests.uid('admin'),now()-interval '73 hours',now()-interval '1 hour');
select tests.authenticate_as('admin_b');
select throws_ok($$select public.admin_ride_activation_decide(pg_temp.key('s5'),'00000000-0000-4000-8000-0000000210b5',true,null)$$,
 'P0001','ride_activation_expired','escala com proposta vencida não é aprovada');
-- Escala futura encerrada antes de começar é retirada com o canal.
reset role;
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id)
 values('00000000-0000-4000-8000-0000000210b6','00000000-0000-4000-8000-0000000210b0',tstzrange(now()+interval '3 days',now()+interval '4 days'),tests.uid('admin'),tests.uid('admin_b'));
insert into private.ride_support_channels(coverage_id,channel,address,team,verified_ref) values('00000000-0000-4000-8000-0000000210b6','phone','+5511900000000','Plantão','CANAL-2026-006');
select tests.authenticate_as('admin_b');
select is(jsonb_typeof(public.admin_ride_activation_disable(pg_temp.key('st6'),'staffing','{"id":"00000000-0000-4000-8000-0000000210b6"}','Escala cancelada')->'after'),'null',
 'a escala que ainda não começou é retirada');
select is(pg_temp.v($$select count(*) from private.ride_support_channels$$),'0','o canal da escala retirada sai junto');

select tests.clear_authentication();
select * from finish();
rollback;
