-- O17 · placar da paridade (20261128100601, DD126). O painel publica lado a lado o aceite técnico
-- por PAR, a prova externa por critério local e a disponibilidade comercial do mesmo recorte. O
-- denominador de uma jornada (país, cidade, mercado) é congelado por um ato registrado; o placar
-- global só credita um PAR quando todo critério dele não excluído tem prova no ambiente real, o
-- PAR tem aceite técnico e cada modalidade da linha composta tem critério; a prova nunca é datada
-- antes do ato de congelamento e a prova real só vale numa implantação real.
-- Só dados fictícios, dentro desta transação; nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
create function pg_temp.id(k text) returns uuid language sql immutable as $$select md5('209'||k)::uuid$$;
grant execute on function pg_temp.id(text) to authenticated,anon;
create function pg_temp.audits(p_action text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action$$;
grant execute on function pg_temp.audits(text) to authenticated;
-- Leitura de conferência, como dono do teste, enquanto o papel autenticado age.
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
grant execute on function pg_temp.v(text) to authenticated;
create function pg_temp.c(k text) returns uuid language sql stable as $$select current_setting('t209.'||k)::uuid$$;
grant execute on function pg_temp.c(text) to authenticated;
create function pg_temp.today() returns date language sql stable security definer as $$select private.sp_date(now())$$;
grant execute on function pg_temp.today() to authenticated;
create function pg_temp.par(p_id text) returns jsonb language sql as
 $$select p from jsonb_array_elements(public.admin_o17_scoreboard()->'pars') p where p->>'id'=p_id$$;
grant execute on function pg_temp.par(text) to authenticated;
create function pg_temp.score() returns text language sql as $$select public.admin_o17_scoreboard()->>'score'$$;
grant execute on function pg_temp.score() to authenticated;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace
   and p.proname in ('admin_o17_scoreboard','admin_o17_save_criterion','admin_o17_remove_criterion','admin_o17_freeze_criteria',
     'admin_o17_exclude_criterion','admin_o17_record_acceptance','admin_o17_record_proof','admin_o17_record_availability')
   and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),8,
 'as oito RPCs do placar são só de pessoa autenticada, com search_path vazio');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'o17\_%'
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhum auxiliar ou gatilho privado do placar é executável pelas funções da API');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relkind='r' and c.relname like 'o17\_%'
   and c.relrowsecurity and not (has_table_privilege('anon',c.oid,'select') or has_table_privilege('authenticated',c.oid,'select')
     or has_table_privilege('service_role',c.oid,'select'))),7,'as sete tabelas do placar ficam no esquema privado, com RLS e sem acesso das funções da API');

-- ─── Referência e repouso ───────────────────────────────────────────────────────────────────
select is((select count(*)::int from private.o17_pars),47,'os 47 IDs PAR do roteiro estão na referência');
select is((select string_agg(stage||':'||n,',' order by stage) from (select stage,count(*) n from private.o17_pars group by stage) s),
 '1:7,2:7,3:8,4:8,5:8,6:9','as etapas têm 7, 7, 8, 8, 8 e 9 IDs, como a tabela do placar');
select is((select title from private.o17_pars where id='PAR-603'),'Táxi e moto por regime local','o título vem do roteiro');
select throws_ok($$update private.o17_pars set title='Outro título' where id='PAR-101'$$,'P0001','o17_record_immutable','a referência não muda');
select throws_ok($$delete from private.o17_pars where id='PAR-101'$$,'P0001','o17_record_immutable','a referência não perde IDs');
select is((select string_agg(id||'='||array_to_string(modalities,'+'),',') from private.o17_pars where modalities<>'{}'),'PAR-603=taxi+moto',
 'só o PAR-603 nomeia modalidades: táxi e moto');
select throws_ok($$insert into private.o17_pars values('PAR-610',6,'ID novo')$$,'P0001','o17_record_immutable','a referência não ganha IDs');
select is((select count(*)::int from private.o17_criteria)+(select count(*)::int from private.o17_freezes)+(select count(*)::int from private.o17_acceptances)
   +(select count(*)::int from private.o17_proofs)+(select count(*)::int from private.o17_availability),0,
 'nenhum critério, ato, aceite, prova ou disponibilidade é semeado');

select tests.authenticate_as('admin');
select is(pg_temp.score(),'0/47','em repouso o placar global lê 0/47');
select is((public.admin_o17_scoreboard()->>'credited')::int,0,'em repouso nenhum ID é creditado');
select is(public.admin_o17_scoreboard()->'journeys','[]'::jsonb,'em repouso não há jornada com denominador');
select is(jsonb_array_length(public.admin_o17_scoreboard()->'pars'),47,'o placar mostra os 47 IDs lado a lado');
select tests.clear_authentication();

-- ─── Guarda ─────────────────────────────────────────────────────────────────────────────────
select tests.authenticate_anon();
select throws_ok($$select public.admin_o17_scoreboard()$$,'42501',null,'visitante não lê o placar');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-101','Busca','BR','São Paulo','corrida_avulsa','web',null)$$,pg_temp.id('x')),
 '42501',null,'visitante não salva critério');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_o17_scoreboard()$$,'P0001','not_allowed','quem não administra não lê o placar');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-101','Busca','BR','São Paulo','corrida_avulsa','web',null)$$,pg_temp.id('x')),
 'P0001','not_allowed','quem não administra não salva critério');
select throws_ok(format($$select public.admin_o17_remove_criterion(%L,%L)$$,pg_temp.id('x'),pg_temp.id('x')),'P0001','not_allowed','quem não administra não retira critério');
select throws_ok(format($$select public.admin_o17_freeze_criteria(%L,'BR','São Paulo','corrida_avulsa','ATO-1')$$,pg_temp.id('x')),
 'P0001','not_allowed','quem não administra não congela o denominador');
select throws_ok(format($$select public.admin_o17_exclude_criterion(%L,%L,'Não se aplica')$$,pg_temp.id('x'),pg_temp.id('x')),
 'P0001','not_allowed','quem não administra não exclui critério');
select throws_ok(format($$select public.admin_o17_record_acceptance(%L,'PAR-101',repeat('a',40),'teste','web','passou')$$,pg_temp.id('x')),
 'P0001','not_allowed','quem não administra não registra aceite');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Operações','DOC-1',pg_temp.today(),null)$$,pg_temp.id('x'),pg_temp.id('x')),
 'P0001','not_allowed','quem não administra não registra prova');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,now(),now()+interval '1 day','8h às 18h',null)$$,pg_temp.id('x'),pg_temp.id('x')),
 'P0001','not_allowed','quem não administra não registra disponibilidade');
select tests.clear_authentication();

-- ─── Denominador antes do congelamento ──────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select set_config('t209.taxi',public.admin_o17_save_criterion(pg_temp.id('k-taxi'),null,'PAR-603','Táxi com preço final','BR','São Paulo','corrida_avulsa','todas','taxi')->>'id',true);
select is(public.admin_o17_save_criterion(pg_temp.id('k-taxi'),null,'PAR-603','Táxi com preço final','BR','São Paulo','corrida_avulsa','todas','taxi')->>'id',
 pg_temp.c('taxi')::text,'repetir a mesma chave com a mesma entrada responde o mesmo critério');
select is(pg_temp.v($$select count(*) from private.o17_criteria where par_id='PAR-603'$$),'1','a repetição não cria outro critério');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-603','Táxi com preço final','BR','São Paulo','corrida_avulsa','web','taxi')$$,pg_temp.id('k-taxi')),
 'P0001','idempotency_conflict','a mesma chave com outra entrada é recusada');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-603',' táxi com preço final ','br','são paulo','corrida_avulsa','todas','TAXI')$$,pg_temp.id('k-dup')),
 'P0001','o17_criterion_duplicate','o mesmo critério no mesmo recorte não entra duas vezes');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-699','X','BR','São Paulo','corrida_avulsa','web',null)$$,pg_temp.id('k-bad')),
 'P0001','invalid_input','critério de ID fora do roteiro é recusado');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-101','X','BR','São Paulo','corrida','web',null)$$,pg_temp.id('k-bad2')),
 'P0001','invalid_input','mercado fora da lista é recusado');
select set_config('t209.rio',public.admin_o17_save_criterion(pg_temp.id('k-rio'),null,'PAR-603','Táxi com preço final','BR','Rio de Janeiro','corrida_avulsa','todas','taxi')->>'id',true);
select set_config('t209.p101',public.admin_o17_save_criterion(pg_temp.id('k-101'),null,'PAR-101','Buscar e confirmar pontos','BR','São Paulo','corrida_avulsa','web',null)->>'id',true);
select set_config('t209.p101b',public.admin_o17_save_criterion(pg_temp.id('k-101b'),null,'PAR-101','Pino no mapa','BR','São Paulo','corrida_avulsa','ios',null)->>'id',true);
select set_config('t209.p102',public.admin_o17_save_criterion(pg_temp.id('k-102'),null,'PAR-102','Mapa licenciado','BR','São Paulo','corrida_avulsa','todas',null)->>'id',true);
select set_config('t209.tmp',public.admin_o17_save_criterion(pg_temp.id('k-tmp'),null,'PAR-104','Rascunho','BR','São Paulo','corrida_avulsa','web',null)->>'id',true);
select is(public.admin_o17_save_criterion(pg_temp.id('k-tmp-edit'),pg_temp.c('tmp'),'PAR-104','Preço e previsão','BR','São Paulo','corrida_avulsa','android',null)->>'platform',
 'android','antes do congelamento o critério pode ser alterado');
select is(public.admin_o17_remove_criterion(pg_temp.id('k-tmp-rm'),pg_temp.c('tmp'))->>'removed','true','antes do congelamento o critério pode ser retirado');
select is(public.admin_o17_remove_criterion(pg_temp.id('k-tmp-rm'),pg_temp.c('tmp'))->>'removed','true','repetir a retirada responde o mesmo resultado');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'simulation','Operações','DOC-ENSAIO-1',pg_temp.today(),null)$$,pg_temp.id('k-p0'),pg_temp.c('taxi')),
 'P0001','o17_criterion_not_frozen','prova só é aceita em critério de denominador congelado');

-- ─── Congelamento ──────────────────────────────────────────────────────────────────────────
select throws_ok(format($$select public.admin_o17_freeze_criteria(%L,'BR','Curitiba','corrida_avulsa','ATO-209')$$,pg_temp.id('k-fz-empty')),
 'P0001','invalid_input','jornada sem critério não é congelada');
select set_config('t209.fz',public.admin_o17_freeze_criteria(pg_temp.id('k-fz'),'BR','São Paulo','corrida_avulsa','ATO-209-SP')->>'id',true);
select is(public.admin_o17_freeze_criteria(pg_temp.id('k-fz'),'BR','São Paulo','corrida_avulsa','ATO-209-SP')->>'id',pg_temp.c('fz')::text,
 'repetir o ato de congelamento responde o mesmo ato');
select is(pg_temp.v(format($$select criteria from private.o17_freezes where id=%L$$,pg_temp.c('fz'))),'4','o ato guarda os quatro critérios congelados de São Paulo');
select throws_ok(format($$select public.admin_o17_freeze_criteria(%L,'BR','são paulo','corrida_avulsa','ATO-209-SP-2')$$,pg_temp.id('k-fz2')),
 'P0001','o17_criteria_frozen','a jornada não é congelada duas vezes');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,null,'PAR-105','Reservar','BR','São Paulo','corrida_avulsa','web',null)$$,pg_temp.id('k-late')),
 'P0001','o17_criteria_frozen','depois do congelamento não entra critério na jornada');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,%L,'PAR-102','Mapa licenciado','BR','São Paulo','corrida_avulsa','web',null)$$,pg_temp.id('k-edit'),pg_temp.c('p102')),
 'P0001','o17_criteria_frozen','depois do congelamento o critério não muda');
select throws_ok(format($$select public.admin_o17_save_criterion(%L,%L,'PAR-603','Táxi com preço final','BR','São Paulo','corrida_avulsa','todas','taxi')$$,pg_temp.id('k-move'),pg_temp.c('rio')),
 'P0001','o17_criteria_frozen','um critério de outra praça não entra numa jornada congelada');
select throws_ok(format($$select public.admin_o17_remove_criterion(%L,%L)$$,pg_temp.id('k-rm'),pg_temp.c('p102')),
 'P0001','o17_criteria_frozen','depois do congelamento o critério não é retirado');
select tests.clear_authentication();
select throws_ok(format($$update private.o17_criteria set platform='web' where id=%L$$,pg_temp.c('p102')),'P0001','o17_criteria_frozen',
 'a regra do congelamento vale para qualquer escritor');
select throws_ok(format($$delete from private.o17_criteria where id=%L$$,pg_temp.c('p102')),'P0001','o17_criteria_frozen',
 'nem quem escreve direto na tabela retira critério congelado');
select tests.authenticate_as('admin');

-- ─── Exclusão por inaplicabilidade ─────────────────────────────────────────────────────────
select throws_ok(format($$select public.admin_o17_exclude_criterion(%L,%L,'  ')$$,pg_temp.id('k-ex0'),pg_temp.c('p101b')),
 'P0001','o17_exclusion_reason_required','exclusão sem motivo é recusada');
select throws_ok(format($$select public.admin_o17_exclude_criterion(%L,%L,null)$$,pg_temp.id('k-ex1'),pg_temp.c('p101b')),
 'P0001','o17_exclusion_reason_required','exclusão com motivo vazio é recusada');
select is(public.admin_o17_exclude_criterion(pg_temp.id('k-ex'),pg_temp.c('p101b'),'iOS fora do piloto web')->>'excluded','true',
 'depois do congelamento a exclusão com motivo é aceita');
select is(public.admin_o17_exclude_criterion(pg_temp.id('k-ex'),pg_temp.c('p101b'),'iOS fora do piloto web')->>'excluded_reason','iOS fora do piloto web',
 'repetir a exclusão responde o mesmo critério com o motivo');
select throws_ok(format($$select public.admin_o17_exclude_criterion(%L,%L,'Outro motivo')$$,pg_temp.id('k-ex2'),pg_temp.c('p101b')),
 'P0001','o17_criterion_excluded','um critério não é excluído duas vezes');
select is(pg_temp.audits('o17.criterion_excluded'),1,'a exclusão fica na auditoria');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Operações','DOC-209-X',pg_temp.today(),null)$$,pg_temp.id('k-pex'),pg_temp.c('p101b')),
 'P0001','o17_criterion_excluded','critério excluído não recebe prova');

-- ─── Aceite técnico ────────────────────────────────────────────────────────────────────────
select throws_ok(format($$select public.admin_o17_record_acceptance(%L,'PAR-603','abc123','supabase/tests/database/209','web','passou')$$,pg_temp.id('k-ac0')),
 'P0001','invalid_input','o aceite exige o SHA completo de 40 caracteres');
select set_config('t209.ac',public.admin_o17_record_acceptance(pg_temp.id('k-ac'),'PAR-603',repeat('ab',20),'supabase/tests/database/209','todas','Táxi e moto recusados sem autorização')->>'id',true);
select is(public.admin_o17_record_acceptance(pg_temp.id('k-ac'),'PAR-603',repeat('ab',20),'supabase/tests/database/209','todas','Táxi e moto recusados sem autorização')->>'id',
 pg_temp.c('ac')::text,'repetir o aceite responde o mesmo registro');
select throws_ok(format($$select public.admin_o17_record_acceptance(%L,'PAR-603',repeat('ab',20),'supabase/tests/database/209','web','Outro resultado')$$,pg_temp.id('k-ac')),
 'P0001','idempotency_conflict','o mesmo aceite com outra entrada é recusado');
select is(pg_temp.score(),'0/47','o aceite técnico sozinho não credita o placar global');

-- ─── Prova de ensaio nunca credita ─────────────────────────────────────────────────────────
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'simulation','Operações','ficticio-o17-209-antes',pg_temp.today()-1,null)$$,pg_temp.id('k-sb'),pg_temp.c('taxi')),
 'P0001','o17_proof_before_freeze','prova datada antes do ato de congelamento é recusada');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'simulation','Operações','ficticio-o17-209-antigo','2001-01-01',null)$$,pg_temp.id('k-sb2'),pg_temp.c('taxi')),
 'P0001','o17_proof_before_freeze','uma data antiga não contorna o congelamento');
select lives_ok(format($$select public.admin_o17_record_proof(%L,%L,'simulation','Operações','ficticio-o17-209-%s',pg_temp.today(),null)$$,pg_temp.id('k-s'||k),pg_temp.c(k),k))
 from unnest(array['taxi','p101','p102']) k;
select is(pg_temp.score(),'0/47','provas de ensaio em todos os critérios não creditam nenhum ID');
select is(public.admin_o17_scoreboard()->>'environment','simulation','o placar mostra que a implantação é de ensaio');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Jurídico local','DOC-209-TAXI',pg_temp.today(),null)$$,pg_temp.id('k-lsim'),pg_temp.c('taxi')),
 'P0001','o17_live_deployment_required','numa implantação de ensaio a prova do ambiente real é recusada');
select tests.clear_authentication();
select throws_ok(format($$insert into private.o17_proofs(criterion_id,environment,responsible_role,document_ref,proved_on,recorded_by)
   values(%L,'live','Jurídico local','DOC-209-DIRETO',private.sp_date(now()),%L)$$,pg_temp.c('taxi'),tests.uid('admin')),
 'P0001','o17_live_deployment_required','nem escrevendo direto na tabela a implantação de ensaio recebe prova real');
select throws_ok(format($$insert into private.o17_proofs(criterion_id,environment,responsible_role,document_ref,proved_on,recorded_by)
   values(%L,'simulation','Operações','ficticio-o17-209-direto','2001-01-01',%L)$$,pg_temp.c('taxi'),tests.uid('admin')),
 'P0001','o17_proof_before_freeze','nem escrevendo direto na tabela a prova fica antes do congelamento');
-- Daqui em diante, uma implantação real vazia, só nesta transação.
update private.ride_deployment set environment='live';
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Operações','ficticio-o17-209',pg_temp.today(),null)$$,pg_temp.id('k-lf'),pg_temp.c('taxi')),
 'P0001','o17_live_reference_required','prova real com referência de ensaio é recusada');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Operações','DOC-209',current_date+2,null)$$,pg_temp.id('k-lfut'),pg_temp.c('taxi')),
 'P0001','invalid_input','prova com data futura é recusada');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,now()-interval '1 day',now()+interval '30 days','8h às 20h',null)$$,pg_temp.id('k-av0'),pg_temp.c('taxi')),
 'P0001','o17_live_proof_required','disponibilidade exige prova real do critério, não basta o ensaio');

-- ─── Táxi não credita moto; uma praça não credita outra; o ID composto pede a linha inteira ─
select set_config('t209.pt',public.admin_o17_record_proof(pg_temp.id('k-lt'),pg_temp.c('taxi'),'live','Jurídico local','DOC-209-TAXI',pg_temp.today(),repeat('c',64))->>'id',true);
select is(public.admin_o17_record_proof(pg_temp.id('k-lt'),pg_temp.c('taxi'),'live','Jurídico local','DOC-209-TAXI',pg_temp.today(),repeat('c',64))->>'id',
 pg_temp.c('pt')::text,'repetir a prova responde o mesmo registro');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Jurídico local','DOC-209-OUTRO',pg_temp.today(),null)$$,pg_temp.id('k-lt'),pg_temp.c('taxi')),
 'P0001','idempotency_conflict','a mesma chave de prova com outro documento é recusada');
select is(pg_temp.score(),'0/47','a prova de táxi em São Paulo não credita o PAR-603 enquanto o táxi do Rio não tem prova');
select lives_ok(format($$select public.admin_o17_freeze_criteria(%L,'BR','Rio de Janeiro','corrida_avulsa','ATO-209-RJ')$$,pg_temp.id('k-fzrj')),'o Rio congela o próprio denominador');
select lives_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Jurídico local','DOC-209-RJ',pg_temp.today(),null)$$,pg_temp.id('k-lrj'),pg_temp.c('rio')),'o táxi do Rio recebe prova real');
select is(pg_temp.score(),'0/47','todo táxi provado, com aceite e sem critério de moto, não credita o PAR-603 composto');
select is(pg_temp.par('PAR-603')->'missing_modalities','["moto"]'::jsonb,'o placar mostra que falta a modalidade moto no denominador');
select is((pg_temp.par('PAR-603')->>'credited')::boolean,false,'o PAR-603 segue sem crédito com só o táxi');
-- A moto entra numa jornada própria, ainda aberta.
select set_config('t209.moto',public.admin_o17_save_criterion(pg_temp.id('k-moto'),null,'PAR-603','Moto com capacete e área permitida','BR','Campinas','corrida_avulsa','todas','moto')->>'id',true);
select is(pg_temp.par('PAR-603')->'missing_modalities','[]'::jsonb,'com o critério de moto a linha inteira está no denominador');
select is(pg_temp.score(),'0/47','a moto sem prova segura o PAR-603');
select is((select (c->>'live_proof')::boolean from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j, jsonb_array_elements(j->'criteria') c
   where c->>'id'=pg_temp.c('moto')::text),false,'a moto não herda a prova do táxi');
select throws_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Segurança','DOC-209-MOTO',pg_temp.today(),null)$$,pg_temp.id('k-lm0'),pg_temp.c('moto')),
 'P0001','o17_criterion_not_frozen','a moto de Campinas só recebe prova depois do congelamento');
select lives_ok(format($$select public.admin_o17_freeze_criteria(%L,'BR','Campinas','corrida_avulsa','ATO-209-CPS')$$,pg_temp.id('k-fzcps')),'Campinas congela o próprio denominador');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,now()-interval '1 day',now()+interval '30 days','8h às 20h',null)$$,pg_temp.id('k-avm'),pg_temp.c('moto')),
 'P0001','o17_live_proof_required','a moto não tem disponibilidade sem prova própria');
select is(public.admin_o17_record_availability(pg_temp.id('k-av'),pg_temp.c('taxi'),now()-interval '1 day',now()+interval '30 days','8h às 20h',pg_temp.today())->>'current','true',
 'com prova real o táxi registra o intervalo autorizado e o horário de suporte');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,now()-interval '1 day',now()+interval '30 days','8h às 20h',current_date+3)$$,pg_temp.id('k-avf'),pg_temp.c('taxi')),
 'P0001','invalid_input','a primeira viagem real não fica no futuro');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,
   (pg_temp.today()-2)::timestamp at time zone 'America/Sao_Paulo',
   (pg_temp.today()-1)::timestamp at time zone 'America/Sao_Paulo','8h às 20h',pg_temp.today()-1)$$,
   pg_temp.id('k-av-end'),pg_temp.c('taxi')),
 'P0001','invalid_input','meia-noite no fim exclusivo da janela não autoriza viagens naquele dia');
select lives_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Segurança','DOC-209-MOTO',pg_temp.today(),null)$$,pg_temp.id('k-lm'),pg_temp.c('moto')),
 'a moto recebe a própria prova real');
select is(pg_temp.score(),'1/47','o placar lê 1/47 quando todo critério do PAR-603, táxi e moto, tem prova real');
select is((pg_temp.par('PAR-603')->>'credited')::boolean,true,'o PAR-603 é o ID creditado');
-- A mesma prova real numa implantação de ensaio não conta.
select tests.clear_authentication();
update private.ride_deployment set environment='simulation';
select tests.authenticate_as('admin');
select is(pg_temp.score(),'0/47','numa implantação de ensaio nenhuma prova real credita o placar');
select is(pg_temp.par('PAR-603')->'available','0'::jsonb,'o PAR não conta janela comercial em ensaio');
select is(pg_temp.par('PAR-603')->'first_trips','0'::jsonb,'o PAR não conta primeira viagem real em ensaio');
select is((select jsonb_build_array(j->'available',j->'first_trips') from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j
   where j->>'city'='São Paulo'),'[0,0]'::jsonb,'a jornada não conta janela comercial nem primeira viagem real em ensaio');
select is((select c->'availability' from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j,
   jsonb_array_elements(j->'criteria') c where c->>'id'=pg_temp.c('taxi')::text),
 '[]'::jsonb,'o critério não exibe a janela real em ensaio');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,now()-interval '1 day',now()+interval '30 days','8h às 20h',null)$$,
   pg_temp.id('k-av-sim'),pg_temp.c('taxi')),
 'P0001','o17_live_deployment_required','o ensaio não registra uma janela comercial mesmo com prova real anterior');
select throws_ok(format($$select public.admin_o17_record_availability(%L,%L,now()-interval '1 day',now()+interval '30 days','8h às 20h',pg_temp.today())$$,
   pg_temp.id('k-av'),pg_temp.c('taxi')),
 'P0001','o17_live_deployment_required','a repetição de uma operação real também é recusada em ensaio');
select tests.clear_authentication();
select throws_ok(format($$insert into private.o17_availability(criterion_id,authorized,support_hours,recorded_by)
   values(%L,tstzrange(now(),now()+interval '1 day','[)'),'8h às 20h',%L)$$,pg_temp.c('taxi'),tests.uid('admin')),
 'P0001','o17_live_deployment_required','a tabela também recusa registro comercial em ensaio');
update private.ride_deployment set environment='live';
select tests.authenticate_as('admin');

-- Exclusão com motivo sai do denominador; dependência bloqueada fica nele.
select lives_ok(format($$select public.admin_o17_record_proof(%L,%L,'live','Produto','DOC-209-101',pg_temp.today(),null)$$,pg_temp.id('k-l101'),pg_temp.c('p101')),'o PAR-101 web recebe prova real');
select is(pg_temp.score(),'1/47','sem aceite técnico o PAR-101 provado não é creditado');
select lives_ok(format($$select public.admin_o17_record_acceptance(%L,'PAR-101',repeat('cd',20),'test/mobilidade','web','Pontos conferidos no mapa')$$,pg_temp.id('k-ac101')),
 'o PAR-101 recebe aceite técnico');
select is(pg_temp.score(),'2/47','o PAR-101 é creditado: o critério iOS foi excluído com motivo');
select is((select (j->>'denominator')::int from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j where j->>'city'='São Paulo'),3,
 'o denominador de São Paulo é 3: quatro congelados menos uma exclusão');
select is((select (j->>'live_proofs')::int from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j where j->>'city'='São Paulo'),2,
 'dois critérios de São Paulo têm prova real; o mapa bloqueado segue no denominador');
select is((select (j->>'available')::int from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j where j->>'city'='São Paulo'),1,
 'só o táxi está disponível comercialmente em São Paulo');
select is((select (j->>'first_trips')::int from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j where j->>'city'='São Paulo'),1,
 'o histórico da primeira viagem permanece ao voltar ao ambiente real');
select is((select (p->>'credited')::boolean from jsonb_array_elements(public.admin_o17_scoreboard()->'pars') p where p->>'id'='PAR-102'),false,
 'o PAR-102 sem prova real fica sem crédito');
select is((select jsonb_array_length(p->'acceptances') from jsonb_array_elements(public.admin_o17_scoreboard()->'pars') p where p->>'id'='PAR-603'),1,
 'o aceite técnico aparece ao lado do PAR');

-- ─── Registros imutáveis e auditoria ───────────────────────────────────────────────────────
select tests.clear_authentication();
select throws_ok($$update private.o17_proofs set environment='live'$$,'P0001','o17_record_immutable','a prova registrada não muda');
select throws_ok($$delete from private.o17_freezes$$,'P0001','o17_record_immutable','o ato de congelamento não é apagado');
select throws_ok($$delete from private.o17_acceptances$$,'P0001','o17_record_immutable','o aceite técnico não é apagado');
select throws_ok($$update private.o17_availability set support_hours='24h'$$,'P0001','o17_record_immutable','a disponibilidade registrada não muda');
select is(pg_temp.audits('o17.criterion_saved'),8,'cada critério salvo fica na auditoria, sem repetir nas repetições');
select is(pg_temp.audits('o17.criterion_removed')+pg_temp.audits('o17.criteria_frozen')+pg_temp.audits('o17.acceptance_recorded')
   +pg_temp.audits('o17.availability_recorded'),7,'retirada, três congelamentos, dois aceites e disponibilidade ficam na auditoria');
select is(pg_temp.audits('o17.proof_recorded'),7,'três provas de ensaio e quatro reais ficam na auditoria');

select * from finish();
rollback;
