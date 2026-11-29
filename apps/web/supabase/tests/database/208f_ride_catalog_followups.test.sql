-- O17 · ajustes do catálogo depois dos PRs #68 e #69 (somente ensaio, dados fictícios dentro desta
-- transação). 1) Referência de ensaio com acento ou em maiúsculas é recusada no ambiente real em
-- toda tabela com evidência; o ensaio não muda. 2) PAR-605: a grade diária do corredor é listada e
-- salva pela operação, e uma partida movida ou cancelada não volta a ser gerada no mesmo horário.
-- 3) PAR-609: a fila geral de ajuda das corridas também mostra a parada segura do veículo autônomo,
-- com o mesmo fluxo de assumir e encerrar. 4) PAR-603: o cadastro de táxi e moto lista motoristas.
-- Nada depende da hora do relógio nem da data UTC.
begin;
select no_plan();
select tests.setup_fixture();
create function pg_temp.id(k text) returns uuid language sql immutable as $$select md5('208f'||k)::uuid$$;
-- Horário de São Paulo de um dia à frente.
create function pg_temp.at(n int,h text) returns timestamptz language sql stable as
 $$select ((now() at time zone 'America/Sao_Paulo')::date+n+h::time) at time zone 'America/Sao_Paulo'$$;
create function pg_temp.today() returns date language sql stable security definer as $$select private.sp_date(now())$$;
grant execute on function pg_temp.id(text),pg_temp.at(int,text),pg_temp.today() to authenticated;
create function pg_temp.audits(p_action text,p_entity text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action and entity_id=p_entity$$;
-- Tenta gravar uma linha (sempre desfeita): 'check:<restrição>' quando uma restrição de checagem
-- recusa, 'ok' quando a linha passaria, o SQLSTATE em qualquer outro caso.
create function pg_temp.probe(p_table text,p_row jsonb) returns text language plpgsql as $$
declare v_name text;
begin
 execute format('insert into private.%1$I select (jsonb_populate_record(null::private.%1$I,%2$L::jsonb)).*',p_table,p_row);
 raise exception 'probe_ok';
exception
 when check_violation then get stacked diagnostics v_name=constraint_name; return 'check:'||v_name;
 when others then return case when sqlerrm='probe_ok' then 'ok' else sqlstate end;
end $$;
-- Uma linha de ensaio já semeada, como base para a sonda no ambiente real.
create function pg_temp.seed(p_table text) returns jsonb language plpgsql as $$
declare r jsonb;
begin
 execute format('select to_jsonb(x) from private.%I x where x.environment=''simulation'' limit 1',p_table) into r;
 return r;
end $$;
create temp table probes(t text,base jsonb,refs text[],live jsonb);
insert into probes values
 ('ride_shuttle_lines',pg_temp.seed('ride_shuttle_lines'),array['evidence_ref'],'{"enabled":true}'),
 ('ride_block_tariffs',pg_temp.seed('ride_block_tariffs'),array['evidence_ref'],'{}'),
 ('ride_intercity_corridors',pg_temp.seed('ride_intercity_corridors'),array['authority_ref','coverage_ref'],'{"enabled":true}'),
 ('ride_reserve_policies',pg_temp.seed('ride_reserve_policies'),array['evidence_ref'],'{"enabled":true}'),
 ('ride_taxi_permits',jsonb_build_object('driver_id',pg_temp.id('drv'),'permit_ref','ALVARA-208f','municipality','São Paulo',
   'reviewed_by',pg_temp.id('rev'),'reviewed_at',now()),array['permit_ref'],'{}'),
 ('ride_taxi_fare_rules',pg_temp.seed('ride_taxi_fare_rules'),array['reference','reviewed_ref'],'{}'),
 ('ride_moto_clearances',jsonb_build_object('driver_id',pg_temp.id('drv'),'licence_ref','CNH-A-208f','vehicle_ref','CRLV-208f','vehicle_regular',true,
   'helmets',2,'insurance_ref','SEG-208f','insurance_until',now()+interval '30 days','training_ref','CURSO-208f','areas',array['Saúde'],'roads','{}'::text[],
   'reviewed_by',pg_temp.id('rev'),'reviewed_at',now()),array['licence_ref','vehicle_ref','insurance_ref','training_ref'],'{}'),
 ('ride_pool_policies',pg_temp.seed('ride_pool_policies'),array['evidence_ref'],'{"enabled":true}'),
 ('ride_pool_corridors',pg_temp.seed('ride_pool_corridors'),array['evidence_ref'],'{"enabled":true}'),
 ('ride_transit_operators',pg_temp.seed('ride_transit_operators'),array['contract_ref'],'{"enabled":true}'),
 ('ride_transit_lines',pg_temp.seed('ride_transit_lines'),array['licence_ref'],
   jsonb_build_object('enabled',true,'licence_until',now()+interval '30 days')),
 ('ride_transit_inventory',pg_temp.seed('ride_transit_inventory'),array['evidence_ref'],'{"units":3}'),
 ('ride_rental_partners',pg_temp.seed('ride_rental_partners'),array['contract_ref','coverage_ref'],'{"enabled":true}'),
 ('ride_av_partners',pg_temp.seed('ride_av_partners'),array['contract_ref','insurance_ref','authorization_ref'],'{"enabled":true}'),
 ('o17_proofs',jsonb_build_object('id',pg_temp.id('proof'),'criterion_id',pg_temp.id('crit'),'responsible_role','Jurídico local',
   'document_ref','DOC-208f','proved_on',current_date,'recorded_by',pg_temp.id('rev'),'recorded_at',now()),array['document_ref'],'{}');
-- The live row of a probe: real references, a finite validity; one reference replaced by p_ref.
create function pg_temp.live_row(p probes,p_field text,p_ref text) returns jsonb language sql stable as $$
 select p.base||jsonb_build_object('environment','live','valid_until',now()+interval '30 days')
   ||(select coalesce(jsonb_object_agg(f,'REF-REAL-208f-'||f),'{}') from unnest(p.refs) f)||p.live
   ||case when p.base ? 'id' then jsonb_build_object('id',pg_temp.id('row-'||p.t)) else '{}' end
   ||jsonb_build_object(p_field,p_ref)
$$;

-- ─── 1. Referência de ensaio: uma regra só, sem acento nem caixa ─────────────────────────────
select is(array(select private.is_rehearsal_ref(x) from unnest(array['ficticio-1','Fictício-1','FICTÍCIO','  fictício x','FICTICIO','Ensaio 3',
   'ENSAIO','teste-1','TESTE','Test-2','test']) x),array[true,true,true,true,true,true,true,true,true,true,true],
 'fictício, ficticio, ensaio, teste e test são de ensaio com qualquer acento ou caixa');
select is(array(select private.is_rehearsal_ref(x) from unnest(array['ALVARA-123','DOC-208f','Contrato 2026','ato-fictício-no-meio']) x),
 array[false,false,false,false],'uma referência real (o termo de ensaio só conta no início) não é de ensaio');
select is(array(select private.is_rehearsal_ref(x) from unnest(array[U&'Ficti\0301cio-1',U&'FICTI\0301CIO',U&'  fictI\0301cio x',U&'E\0301nsaio 3']) x),
 array[true,true,true,true],'o acento digitado em forma decomposta (letra + acento combinante) também é de ensaio');
select is(private.is_rehearsal_ref(null),null,'sem referência a regra não decide');
select ok((select provolatile='i' from pg_proc where oid='private.is_rehearsal_ref(text)'::regprocedure),'a regra é imutável, usável em restrição');
select ok(not has_function_privilege('authenticated','private.is_rehearsal_ref(text)','execute')
   and not has_function_privilege('anon','private.is_rehearsal_ref(text)','execute'),'a regra não é executável pelas funções da API');
select ok((select bool_and(private.ride_rehearsal_ref(x) and private.ride_transit_rehearsal_ref(x)) from unnest(array['FICTÍCIO-1','Teste']) x)
   and private.ride_rehearsal_ref(null),'as regras antigas de táxi e de transporte seguem a nova (e sem referência continuam de ensaio)');
select is((select count(*)::int from pg_constraint where conname in (select p.t||'_live_evidence' from probes p where p.t<>'o17_proofs')
   and contype='c' and convalidated and pg_get_constraintdef(oid) ~ 'rehearsal_ref'),14,'as 14 restrições de evidência real usam a regra e foram validadas');
select ok((select convalidated and pg_get_constraintdef(oid) ~ 'is_rehearsal_ref' from pg_constraint where conname='o17_proofs_check'),
 'a restrição da prova do placar usa a regra e foi validada');
select is((select count(*)::int from pg_constraint where pg_get_constraintdef(oid) ~ '(ficticio|ensaio)'),0,'nenhuma restrição usa mais a expressão antiga');
select is((select count(*)::int from pg_proc where pronamespace in ('public'::regnamespace,'private'::regnamespace)
   and proname<>'is_rehearsal_ref' and prosrc ~ '\^\\s\*\((ficticio|fict\[)'),0,'fora da regra, nenhuma função usa mais a expressão antiga');

alter table private.o17_proofs disable trigger o17_proofs_guard;
select is(pg_temp.probe(p.t,pg_temp.live_row(p,f,v)),'check:'||case when p.t='o17_proofs' then 'o17_proofs_check' else p.t||'_live_evidence' end,
   format('%s.%s: "%s" é recusado no ambiente real',p.t,f,v))
 from probes p cross join lateral unnest(p.refs) f cross join unnest(array['Fictício-1','FICTÍCIO','Ensaio-1','Teste-1']) v order by p.t,f,v;
-- Decomposed accent (letter + combining mark): refused by the evidence rule, or earlier by the column's
-- own shape check where the field only takes [[:alnum:]_.:/-] (the moto clearance references).
select ok(pg_temp.probe(p.t,pg_temp.live_row(p,f,v)) in ('check:'||case when p.t='o17_proofs' then 'o17_proofs_check' else p.t||'_live_evidence' end,
   'check:'||p.t||'_'||f||'_check'),format('%s.%s: "%s" com acento decomposto é recusado no ambiente real',p.t,f,v))
 from probes p cross join lateral unnest(p.refs) f cross join unnest(array[U&'Ficti\0301cio-1',U&'FICTI\0301CIO']) v order by p.t,f,v;
select isnt(pg_temp.probe(p.t,pg_temp.live_row(p,p.refs[1],'REF-REAL-208f')),'check:'||case when p.t='o17_proofs' then 'o17_proofs_check' else p.t||'_live_evidence' end,
   format('%s: com referência real a restrição de evidência não recusa',p.t))
 from probes p order by p.t;
select isnt(pg_temp.probe(p.t,p.base||p.live||jsonb_build_object(f,v)),'check:'||p.t||'_live_evidence',
   format('%s.%s: no ensaio "%s" passa pela restrição de evidência',p.t,f,v))
 from probes p cross join lateral unnest(p.refs) f cross join unnest(array['FICTÍCIO-208f','Teste-208f']) v
 where p.base->>'environment'='simulation' order by p.t,f,v;
alter table private.o17_proofs enable trigger o17_proofs_guard;
select lives_ok($$update private.ride_shuttle_lines set evidence_ref='FICTÍCIO-208f' where environment='simulation';
  update private.ride_pool_corridors set evidence_ref='Fictício-208f' where environment='simulation';
  update private.ride_av_partners set contract_ref='ENSAIO-208f' where environment='simulation';
  update private.ride_taxi_fare_rules set reference='Teste-208f' where environment='simulation'$$,
 'no ensaio as linhas semeadas aceitam referência de ensaio com acento ou em maiúsculas');
select throws_ok($$select private.ride_registry_evidence('live',true,array['REAL-1','Fictício-1'],now()+interval '30 days')$$,'P0001',
 'ride_registry_evidence_required','as RPCs do cadastro recusam ligar no ambiente real com referência "Fictício"');
select throws_ok($$select private.ride_registry_evidence('live',true,array['FICTÍCIO'],now()+interval '30 days')$$,'P0001',
 'ride_registry_evidence_required','as RPCs do cadastro recusam "FICTÍCIO" no ambiente real');
select throws_ok($$select private.ride_registry_evidence('live',true,array[U&'Ficti\0301cio-1'],now()+interval '30 days')$$,'P0001',
 'ride_registry_evidence_required','as RPCs do cadastro recusam "Fictício" com acento decomposto no ambiente real');
select lives_ok($$select private.ride_registry_evidence('simulation',true,array['FICTÍCIO'],'infinity')$$,'no ensaio a referência fictícia é aceita');
select lives_ok($$select private.ride_registry_evidence('live',true,array['ALVARA-208f'],now()+interval '30 days')$$,
 'no ambiente real a referência real dentro do prazo é aceita');

-- ─── 5. Prova do placar no ambiente real ─────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select set_config('t208f.crit',public.admin_o17_save_criterion(pg_temp.id('k-crit'),null,'PAR-603','Táxi com preço final','BR','São Paulo',
 'corrida_avulsa','todas','taxi')->>'id',false);
select lives_ok(format($$select public.admin_o17_freeze_criteria(%L,'BR','São Paulo','corrida_avulsa','ATO-208f')$$,pg_temp.id('k-fz')),'o denominador é congelado');
select tests.clear_authentication();
update private.ride_deployment set environment='live';
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Jurídico local',%L,pg_temp.today(),null)$$,pg_temp.id('k-p-'||v),
   current_setting('t208f.crit'),v),'P0001','o17_live_reference_required',format('prova real com "%s" é recusada',v))
 from unnest(array['Fictício-208f','FICTÍCIO','Teste-1','ENSAIO',U&'Ficti\0301cio-208f']) v;
select is(public.admin_o17_record_proof(pg_temp.id('k-p-real'),current_setting('t208f.crit')::uuid,'live','Jurídico local','DOC-208f',
 pg_temp.today(),null)->>'document_ref','DOC-208f','prova real com referência real é registrada');
select tests.clear_authentication();
update private.ride_deployment set environment='simulation';

-- ─── 2. PAR-603: o cadastro de táxi e moto lista os motoristas aprovados ───────────────────────
insert into public.ride_drivers(id,environment,vehicle,status) values(tests.uid('provider_e'),'simulation','sedan','pending')
 on conflict(id) do update set status='pending';
select tests.authenticate_as('admin');
select set_config('t208f.reg',public.admin_ride_taxi_moto_registry()::text,false);
select tests.clear_authentication();
select ok(jsonb_typeof(current_setting('t208f.reg')::jsonb->'drivers')='array','o cadastro de táxi e moto traz a lista de motoristas');
select is((select count(*)::int from jsonb_array_elements(current_setting('t208f.reg')::jsonb->'drivers') d
   where not exists(select from public.ride_drivers x join public.profiles p on p.id=x.id
     where x.id=(d->>'id')::uuid and x.environment='simulation' and x.status='approved' and d->>'label'=coalesce(nullif(trim(p.full_name),''),'Motorista sem nome'))),0,
 'só motoristas aprovados do ensaio aparecem, com o nome do perfil');
select is((select count(*)::int from jsonb_array_elements(current_setting('t208f.reg')::jsonb->'drivers') d where d->>'id'=tests.uid('provider_e')::text),0,
 'motorista ainda não aprovado não aparece');

-- ─── 3. PAR-605: grade diária do corredor ──────────────────────────────────────────────────
select set_config('t208f.corridor',(select id::text from private.ride_pool_corridors where environment='simulation' limit 1),false);
create function pg_temp.c() returns uuid language sql stable as $$select current_setting('t208f.corridor')::uuid$$;
grant execute on function pg_temp.c() to authenticated;
select is((select array_agg(environment||':'||evidence_ref||':'||enabled::text||':'||(valid_until='infinity')::text order by departs_local)
   from private.ride_pool_schedules where corridor_id=pg_temp.c()),array['simulation:ficticio-o17-e6c:true:true','simulation:ficticio-o17-e6c:true:true'],
 'os horários semeados herdam o ambiente e a referência fictícia do corredor, ligados e sem prazo');
select tests.authenticate_anon();
select throws_ok(format($$select public.admin_ride_pool_schedule(%L)$$,pg_temp.c()),'42501',null,'visitante não lê a grade');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select throws_ok(format($$select public.admin_ride_pool_schedule(%L)$$,pg_temp.c()),'P0001','not_allowed','quem não administra não lê a grade');
select throws_ok(format($$select public.admin_save_ride_pool_schedule(%L,'12:00',null,'ficticio-208f','infinity',true)$$,pg_temp.c()),'P0001','not_allowed',
 'quem não administra não muda a grade');
select throws_ok(format($$select public.admin_cancel_ride_pool_departure(%L,'Motivo do ensaio')$$,gen_random_uuid()),'P0001','not_allowed',
 'quem não administra não cancela partida');
select tests.clear_authentication();
select tests.authenticate_as('admin');
select is((select jsonb_agg(h->>'departs_local') from jsonb_array_elements(public.admin_ride_pool_schedule(pg_temp.c())->'schedule') h),
 '["07:30", "18:30"]'::jsonb,'a operação lê a grade do corredor');
select throws_ok(format($$select public.admin_ride_pool_schedule(%L)$$,gen_random_uuid()),'P0001','invalid_input','corredor desconhecido é recusado');
select throws_ok(format($$select public.admin_save_ride_pool_schedule(%L,'12:00',0,'ficticio-208f','infinity',true)$$,pg_temp.c()),'P0001','invalid_input',
 'horário sem assento é recusado');
select throws_ok(format($$select public.admin_save_ride_pool_schedule(%L,'12:00:30',null,'ficticio-208f','infinity',true)$$,pg_temp.c()),'P0001','invalid_input',
 'horário com segundos é recusado');
select throws_ok(format($$select public.admin_save_ride_pool_schedule(%L,'12:00',null,' ','infinity',true)$$,pg_temp.c()),'P0001','invalid_input',
 'horário sem referência da evidência é recusado');
select throws_ok(format($$select public.admin_save_ride_pool_schedule(%L,'12:00',null,'ficticio-208f',now()-interval '1 day',true)$$,pg_temp.c()),'P0001','invalid_input',
 'horário ligado com validade vencida é recusado');
select is((public.admin_save_ride_pool_schedule(pg_temp.c(),'12:00',4,'ficticio-208f','infinity',true)->'schedule'->1)-'updated_at',
 jsonb_build_object('departs_local','12:00','seats_total',4,'evidence_ref','ficticio-208f','valid_until',null,'enabled',true),
 'a operação cadastra um horário com assentos próprios');
select is((public.admin_save_ride_pool_schedule(pg_temp.c(),'12:00',4,'ficticio-208f','infinity',true)->'schedule'->1->>'seats_total')::int,4,
 'repetir o mesmo horário devolve a mesma grade');
select is(pg_temp.audits('ride.pool_schedule_saved',pg_temp.c()::text),1,'a repetição idêntica não grava outra auditoria');
select is(public.admin_save_ride_pool_schedule(pg_temp.c(),'18:30',null,'ficticio-208f',now()+interval '60 days',false)->'schedule'->2->>'enabled','false',
 'a operação desliga um horário, que fica na grade');
select is(pg_temp.audits('ride.pool_schedule_saved',pg_temp.c()::text),2,'cada mudança da grade fica na auditoria');
select tests.clear_authentication();
select is(private.ride_pool_slot_seats(pg_temp.c(),pg_temp.at(1,'12:00')),4,'a partida das 12:00 terá os assentos do horário');
select is(private.ride_pool_slot_seats(pg_temp.c(),pg_temp.at(1,'07:30')),(select seats_total::int from private.ride_pool_corridors where id=pg_temp.c()),
 'sem assentos próprios vale a lotação do corredor');
select ok(pg_temp.at(1,'12:00') in (select private.ride_pool_slots(pg_temp.c(),now()+interval '3 days')),'o novo horário entra na grade gerada');
select ok(pg_temp.at(1,'18:30') not in (select private.ride_pool_slots(pg_temp.c(),now()+interval '3 days')),'o horário desligado não é mais gerado');
-- Live: a schedule time follows the corridor's environment and its evidence rule.
insert into private.ride_market_areas(environment,market,area) values('live','sao-paulo','Área real 208f');
insert into private.ride_pool_corridors(id,environment,label,destination_area,seat_cents,seats_total,minutes,window_minutes,evidence_ref,valid_until,enabled)
 values(pg_temp.id('live-c'),'live','Corredor real 208f','Área real 208f',900,10,30,30,'ficticio-208f','infinity',false);
select is(pg_temp.probe('ride_pool_schedules',jsonb_build_object('corridor_id',pg_temp.id('live-c'),'departs_local','09:00','evidence_ref',v,
   'valid_until',now()+interval '30 days','enabled',true,'updated_at',now(),'environment','simulation')),'check:ride_pool_schedules_live_evidence',
   format('horário ligado de corredor real com "%s" é recusado, qualquer que seja o ambiente informado',v))
 from unnest(array['Fictício-1','FICTÍCIO','ficticio-1']) v;
select is(pg_temp.probe('ride_pool_schedules',jsonb_build_object('corridor_id',pg_temp.id('live-c'),'departs_local','09:00','evidence_ref','Fictício-1',
   'valid_until','infinity','enabled',false,'updated_at',now())),'ok','horário desligado de corredor real não exige evidência real');
select is(pg_temp.probe('ride_pool_schedules',jsonb_build_object('corridor_id',pg_temp.id('live-c'),'departs_local','09:00','evidence_ref','ATO-208f',
   'valid_until',now()+interval '30 days','enabled',true,'updated_at',now())),'ok','horário real com evidência real e prazo é aceito');

-- Movida ou cancelada, a partida não volta no mesmo horário.
select tests.authenticate_as('admin');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('d1'),pg_temp.c(),pg_temp.at(2,'07:30')),
 'a operação abre a partida das 07:30 de depois de amanhã');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('d1'),pg_temp.c(),pg_temp.at(2,'08:15')),
 'e a move para as 08:15');
select tests.clear_authentication();
select is((select reason||':'||trip_id::text from private.ride_route_share_skips where corridor_id=pg_temp.c() and departs_at=pg_temp.at(2,'07:30')),
 'moved:'||pg_temp.id('d1')::text,'o horário original fica marcado como movido');
select ok(pg_temp.at(2,'07:30') not in (select private.ride_pool_slots(pg_temp.c(),now()+interval '9 days')),'a grade não oferece mais o horário original');
select ok(pg_temp.at(3,'07:30') in (select private.ride_pool_slots(pg_temp.c(),now()+interval '9 days')),'o mesmo horário de outro dia continua');
select lives_ok(format($$select private.ride_pool_roll('simulation',%L,%L)$$,(select destination_area from private.ride_pool_corridors where id=pg_temp.c()),
 pg_temp.at(3,'23:00')),'um novo pedido gera as partidas da grade');
select is((select count(*)::int from private.ride_pool_trips where corridor_id=pg_temp.c() and departs_at=pg_temp.at(2,'07:30')),0,
 'a partida movida não é recriada no horário original');
select is((select array_agg(seats_total||':'||state order by departs_at) from private.ride_pool_trips where corridor_id=pg_temp.c()
   and departs_at in (pg_temp.at(2,'08:15'),pg_temp.at(3,'07:30'),pg_temp.at(3,'12:00'))),
 array['10:forming','10:forming','4:forming'],'as demais partidas são geradas, com os assentos do seu horário');
select set_config('t208f.d3',(select id::text from private.ride_pool_trips where corridor_id=pg_temp.c() and departs_at=pg_temp.at(3,'07:30')),false);
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_cancel_ride_pool_departure(%L,'abc')$$,current_setting('t208f.d3')),'P0001','invalid_input',
 'cancelar exige um motivo de 4 a 200 caracteres');
select throws_ok(format($$select public.admin_cancel_ride_pool_departure(%L,'Motorista indisponível')$$,gen_random_uuid()),'P0001','invalid_input',
 'partida desconhecida é recusada');
select is(public.admin_cancel_ride_pool_departure(current_setting('t208f.d3')::uuid,'Motorista indisponível (ensaio)')->'departures'
   @> jsonb_build_array(jsonb_build_object('id',current_setting('t208f.d3'),'state','cancelled')),true,'a operação cancela uma partida sem assento tomado');
select lives_ok(format($$select public.admin_cancel_ride_pool_departure(%L,'Motorista indisponível (ensaio)')$$,current_setting('t208f.d3')),
 'cancelar de novo devolve o corredor');
select is(pg_temp.audits('ride.pool_departure_cancelled',current_setting('t208f.d3')),1,'o cancelamento é auditado uma vez');
select is((public.admin_ride_pool_schedule(pg_temp.c())->'skipped'),
 jsonb_build_array(jsonb_build_object('departs_at',pg_temp.at(2,'07:30'),'reason','moved'),jsonb_build_object('departs_at',pg_temp.at(3,'07:30'),'reason','cancelled')),
 'a grade mostra os horários suprimidos à frente e o motivo');
select tests.clear_authentication();
insert into private.ride_pool_trips(id,environment,kind,corridor_id,destination_area,departs_at,minutes,seats_total)
 select pg_temp.id('past'),'simulation','route_share',c.id,c.destination_area,now()-interval '1 hour',c.minutes,c.seats_total
 from private.ride_pool_corridors c where c.id=pg_temp.c();
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_cancel_ride_pool_departure(%L,'Motorista indisponível')$$,pg_temp.id('past')),'P0001','ride_registry_frozen',
 'partida cujo horário já chegou não é cancelada');
select tests.clear_authentication();
select ok(pg_temp.at(3,'07:30') not in (select private.ride_pool_slots(pg_temp.c(),now()+interval '9 days')),'a partida cancelada também suprime o horário');
-- Only a slot of the schedule is skipped: an extra departure moved away, or the intermediate time of a
-- departure moved twice, leaves no skip, and a departure moved back onto its slot holds it again.
select tests.authenticate_as('admin');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('x1'),pg_temp.c(),pg_temp.at(4,'10:00')),
 'a operação abre uma partida extra às 10:00, fora da grade');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('x1'),pg_temp.c(),pg_temp.at(4,'11:00')),
 'e a move para as 11:00');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_route_share_skips where corridor_id=pg_temp.c() and departs_at=pg_temp.at(4,'10:00')),0,
 'mover uma partida extra não suprime um horário que não é da grade');
select tests.authenticate_as('admin');
select lives_ok(format($$select public.admin_save_ride_pool_schedule(%L,'10:00',null,'ficticio-208f','infinity',true)$$,pg_temp.c()),
 'depois a operação inclui as 10:00 na grade');
select tests.clear_authentication();
select ok(pg_temp.at(4,'10:00') in (select private.ride_pool_slots(pg_temp.c(),now()+interval '9 days')),
 'o novo horário das 10:00 é gerado também no dia da partida extra');
select tests.authenticate_as('admin');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('m1'),pg_temp.c(),pg_temp.at(5,'07:30')),
 'a operação abre a partida das 07:30 de outro dia');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('m1'),pg_temp.c(),pg_temp.at(5,'09:40')),
 'a move para as 09:40');
select lives_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('m1'),pg_temp.c(),pg_temp.at(5,'07:30')),
 'e a devolve às 07:30');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_route_share_skips where corridor_id=pg_temp.c() and departs_at in (pg_temp.at(5,'07:30'),pg_temp.at(5,'09:40'))),0,
 'nem o horário intermediário nem o original ficam suprimidos quando a partida volta ao seu horário');
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
select tests.authenticate_as('client_a');
select is((select count(*)::int from jsonb_array_elements(public.ride_pool_board()->'corridors') c cross join jsonb_array_elements(c->'departures') d
   where (d->>'departs_at')::timestamptz in (pg_temp.at(2,'07:30'),pg_temp.at(3,'07:30'),pg_temp.at(1,'18:30'))),0,
 'o quadro do passageiro não mostra horário movido, cancelado ou desligado');
select tests.clear_authentication();

-- ─── 4. PAR-609: parada segura na fila geral de ajuda ───────────────────────────────────────
select tests.create_user('support_backup_208f');
select tests.create_user('support_off_208f');
insert into public.admins(user_id) values(tests.uid('support_backup_208f')),(tests.uid('support_off_208f'));
insert into private.ride_pilot(id,period,approved_ref,budget_cents) values(pg_temp.id('pilot'),tstzrange(now()-interval '3 hours',now()+interval '1 day'),'fixture-208f',10000);
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id) values(pg_temp.id('coverage'),pg_temp.id('pilot'),
 tstzrange(now()-interval '2 hours',now()+interval '2 hours'),tests.uid('admin'),tests.uid('support_backup_208f'));
insert into private.ride_support_channels values(pg_temp.id('coverage'),'email','plantao@example.test','Equipe de ensaio','TEST-208f');
insert into private.ride_av_trips(id,environment,passenger_id,request_key,partner_id,zone_id,origin,destination,pickup_at,fare_cents,partner_name,
  technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,zone_name,conditions,state,confirm_by,confirmed_at)
 select pg_temp.id('trip-'||k),'simulation',tests.uid('client_a'),pg_temp.id('key-'||k),p.id,z.id,'Saúde','Vila Mariana',now(),1500,p.name,
   p.technology_partner,p.contract_ref,p.insurance_ref,p.authorization_ref,p.support_channel,z.name,z.conditions,'in_trip',now()+interval '10 minutes',now()
 from private.ride_av_partners p join private.ride_av_zones z on z.partner_id=p.id cross join unnest(array['a','b']) k where p.environment='simulation';
select tests.authenticate_as('admin');
select is(public.admin_ride_av_rehearse_event(pg_temp.id('trip-a'),'safe_stop','f-1','Sensor (ensaio)')->>'state','safe_stop','parada segura de ensaio');
select is(public.admin_ride_av_rehearse_event(pg_temp.id('trip-b'),'safe_stop','f-2','Obstáculo (ensaio)')->>'state','safe_stop','outra parada segura');
select tests.clear_authentication();
select set_config('t208f.task',(select task_id::text from private.ride_av_support_cases where trip_id=pg_temp.id('trip-a')),false);
select set_config('t208f.taskb',(select task_id::text from private.ride_av_support_cases where trip_id=pg_temp.id('trip-b')),false);
select tests.authenticate_as('admin');
create function pg_temp.item(p text) returns jsonb language sql stable as
 $$select q from jsonb_array_elements(public.admin_ride_support_queue()) q where q->>'protocol'=p$$;
grant execute on function pg_temp.item(text) to authenticated;
select is(pg_temp.item(current_setting('t208f.task'))-'created_at',jsonb_build_object('protocol',current_setting('t208f.task'),'leg',null,
  'trip',pg_temp.id('trip-a'),'environment','simulation','kind','ride_av_remote_support','reason','safe_stop','resolved_at',null,'claimed_by',null,
  'code',null,'claimed_by_me',false,'can_claim',true,'can_resolve',false),'a fila geral mostra a parada segura em aberto, sem trecho');
select is((select count(*)::int from jsonb_array_elements(public.admin_ride_support_queue()) q where q->>'kind'='ride_av_remote_support'),2,
 'as duas paradas seguras abertas aparecem na fila');
select throws_ok(format($$select public.admin_ride_support_action(%L,'resolve','assisted')$$,current_setting('t208f.task')),'P0001','ride_support_not_owner',
 'sem assumir não se encerra');
select is(public.admin_ride_support_action(current_setting('t208f.task')::uuid,'claim',null)::text,current_setting('t208f.task'),'o plantonista assume a parada segura');
select is(public.admin_ride_support_action(current_setting('t208f.task')::uuid,'claim',null)::text,current_setting('t208f.task'),'assumir de novo devolve o protocolo');
select is((pg_temp.item(current_setting('t208f.task'))->>'can_resolve')::boolean,true,'quem assumiu pode encerrar');
select tests.clear_authentication();
select tests.authenticate_as('support_off_208f');
select throws_ok(format($$select public.admin_ride_support_action(%L,'claim',null)$$,current_setting('t208f.task')),'P0001','ride_support_off_duty',
 'administrador fora do plantão não assume');
select tests.clear_authentication();
select tests.authenticate_as('support_backup_208f');
select throws_ok(format($$select public.admin_ride_support_action(%L,'claim',null)$$,current_setting('t208f.task')),'P0001','ride_support_claimed',
 'outro plantonista não toma um caso assumido por quem está de plantão');
select throws_ok(format($$select public.admin_ride_support_action(%L,'resolve','assisted')$$,current_setting('t208f.task')),'P0001','ride_support_not_owner',
 'só quem assumiu encerra');
select is((pg_temp.item(current_setting('t208f.task'))->>'claimed_by_me')::boolean,false,'para o outro plantonista o caso é de outra pessoa');
select tests.clear_authentication();
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_ride_support_action(%L,'resolve','cost_reviewed')$$,current_setting('t208f.task')),'P0001','invalid_input',
 'custo revisado não é resultado de atendimento remoto');
select is(public.admin_ride_support_action(current_setting('t208f.task')::uuid,'resolve','assisted')::text,current_setting('t208f.task'),
 'o plantonista encerra a parada segura pela fila geral');
select is(public.admin_ride_support_action(current_setting('t208f.task')::uuid,'resolve','assisted')::text,current_setting('t208f.task'),
 'repetir o encerramento com o mesmo código devolve o protocolo');
select throws_ok(format($$select public.admin_ride_support_action(%L,'resolve','escalated')$$,current_setting('t208f.task')),'P0001','ride_support_closed',
 'encerrado, o caso não muda de código');
select is(pg_temp.item(current_setting('t208f.task'))->>'code','assisted','a fila mostra o caso encerrado com o código');
select is(public.admin_resolve_ride_av_support(pg_temp.id('trip-a'),'assisted')->'support'->>'code','assisted',
 'o painel dedicado vê o mesmo encerramento e a repetição devolve a viagem');
select throws_ok(format($$select public.admin_resolve_ride_av_support(%L,'escalated')$$,pg_temp.id('trip-a')),'P0001','ride_support_closed',
 'o painel dedicado também não muda o código');
select is(pg_temp.audits('ride.av_support_resolved',pg_temp.id('trip-a')::text),1,'o encerramento pela fila é auditado');
select is(public.admin_resolve_ride_av_support(pg_temp.id('trip-b'),'escalated')->'support'->>'code','escalated','o painel dedicado segue encerrando');
select is(pg_temp.item(current_setting('t208f.taskb'))->>'code','escalated',
 'o encerramento pelo painel dedicado aparece na fila geral');
select throws_ok(format($$select public.admin_ride_support_action(%L,'claim',null)$$,gen_random_uuid()),'P0001','not_allowed',
 'protocolo que não é parada segura segue a regra da fila por trecho');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_support_queue()$$,'P0001','not_allowed','quem não administra não lê a fila');
select throws_ok(format($$select public.admin_ride_support_action(%L,'claim',null)$$,current_setting('t208f.task')),'P0001','not_allowed',
 'quem não administra não assume a parada segura');
select tests.clear_authentication();
select tests.authenticate_anon();
select throws_ok($$select public.admin_ride_support_queue()$$,'42501',null,'visitante não lê a fila');
select tests.clear_authentication();
select is((select array_agg(action order by id) from private.ride_support_history where task_id=current_setting('t208f.task')::uuid),array['claim','resolve'],
 'assumir e encerrar ficam no histórico do plantão');
select is((select code||':'||(resolved_by=tests.uid('admin'))::text from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id
   where c.task_id=current_setting('t208f.task')::uuid),'assisted:true','o caso autônomo guarda o código e quem encerrou');
select ok(not has_function_privilege('authenticated','private.ride_support_queue_legs()','execute')
   and not has_function_privilege('authenticated','private.ride_support_action_legs(uuid,text,text)','execute')
   and not has_function_privilege('authenticated','private.ride_av_support_queue(uuid,uuid)','execute'),
 'as funções por trecho e da fila autônoma ficam privadas');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('admin_ride_pool_schedule',
     'admin_save_ride_pool_schedule','admin_cancel_ride_pool_departure','admin_ride_support_queue','admin_ride_support_action')
   and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),5,
 'as cinco RPCs são só de pessoa autenticada, com search_path vazio');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname in ('is_rehearsal_ref','fill_ride_pool_schedule',
     'skip_ride_pool_slot','ride_pool_slot_seats','ride_pool_schedule_view','ride_av_support_queue','ride_support_queue_legs','ride_support_action_legs')
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhum auxiliar novo é executável pelas funções da API');
select is((select count(*)::int from information_schema.role_table_grants where table_schema='private' and table_name='ride_route_share_skips'
   and grantee in ('PUBLIC','anon','authenticated','service_role')),0,'a tabela de horários suprimidos não tem privilégio da API');

-- Palavras comuns que começam com "test" continuam valendo como evidência real.
select is(private.is_rehearsal_ref('Testemunho notarial 123'),false,'"testemunho" não é referência de ensaio');
select is(private.is_rehearsal_ref('Testamento-9'),false,'"testamento" não é referência de ensaio');
select is(private.is_rehearsal_ref('TESTE 1'),true,'"TESTE 1" segue recusado');
select is(private.is_rehearsal_ref('test'),true,'"test" sozinho segue recusado');
select is(private.is_rehearsal_ref('Ensaios-2'),true,'"ensaio" como prefixo segue recusado');
-- Regra única de referência de ensaio (20261128100901), igual no console de liberação.
select is(private.is_rehearsal_ref('Ｆｉｃｔíｃｉｏ-1'),true,'letras de largura total seguem recusadas');
select is(private.is_rehearsal_ref('*Ensaio 3'),true,'pontuação no início não esconde o ensaio');
select is(private.is_rehearsal_ref(E'Fic\u200bticio'),true,'caractere invisível não esconde o fictício');
select is(private.ride_activation_real_ref('Testemunho notarial 123'),true,'o console aceita testemunho como evidência real');
select is(private.ride_activation_real_ref('teste-9'),false,'o console recusa teste como palavra');
select * from finish();
rollback;
