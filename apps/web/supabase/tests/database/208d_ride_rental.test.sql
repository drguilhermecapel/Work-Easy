-- O17 etapa 6 · PAR-608: locação sem motorista, só em ensaio com dados fictícios. Cadastro de
-- locadora e de ofertas; a reserva é um contrato com a locadora, sem motorista e sem trecho de
-- corrida. Ensaios: indisponibilidade na retirada, avaria contestada e devolução da caução. O
-- recibo identifica a locadora e concilia a remuneração; nada é cobrado. Ao vivo nada habilita
-- a modalidade. Nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
create temp table t(k text primary key,id uuid not null);
grant all on t to authenticated,anon,service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('208d:'||p)::uuid$$;
create function pg_temp.audits(p_action text,p_entity text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action and entity_id=p_entity$$;
create function pg_temp.v(p_sql text) returns text language plpgsql security definer as $$declare r text; begin execute p_sql into r; return r; end $$;
grant execute on function pg_temp.id(text),pg_temp.key(text),pg_temp.audits(text,text),pg_temp.v(text) to authenticated,anon,service_role;
-- An action of the operation, as the admin; answers the booking state.
create function pg_temp.op(p_booking text,p_action text,p_key text,p_cents int default null,p_note text default null,p_lic boolean default null) returns text
language plpgsql as $$
begin
 perform tests.authenticate_as('admin');
 return public.admin_advance_ride_rental(pg_temp.id(p_booking),p_action,pg_temp.key(p_key),p_cents,p_note,p_lic)->>'state';
end $$;
create function pg_temp.book(p_user text,p_label text,p_offer text,p_years int) returns void language plpgsql as $$
begin
 perform tests.authenticate_as(p_user);
 insert into t values(p_label,(public.ride_book_rental(pg_temp.id(p_offer),p_years,pg_temp.key(p_label))->>'id')::uuid);
 perform tests.clear_authentication();
end $$;
create function pg_temp.receipt(p_label text) returns jsonb language sql stable security definer as
 $$select private.ride_rental_receipt_view(b) from private.ride_rental_bookings b where b.id=pg_temp.id(p_label)$$;
grant execute on function pg_temp.receipt(text) to authenticated;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select is((select operational||':'||flow from private.ride_modalities where code='rental'),'true:rental','a locação ganha fluxo operacional próprio');
select is((select status||':'||coalesce(authorization_ref,'-')||':'||coalesce(valid_until::text,'-') from private.ride_market_modalities
 where environment='live' and modality='rental'),'inventory:-:-','ao vivo a locação segue em inventário, sem linha de autorização');
select is((select status||':'||authorization_ref||':'||(valid_until='infinity') from private.ride_market_modalities
 where environment='simulation' and modality='rental'),'pilot:ficticio-o17-e6c:true','o ensaio recebe piloto fictício para a locação');
select ok((select note like 'Ensaio com dados fictícios%' from private.ride_market_modalities where environment='simulation' and modality='rental'),
 'a nota do ensaio diz que os dados são fictícios');
select is((select count(*)::int from private.ride_rental_partners where environment='live'),0,'nenhuma locadora do ambiente real é semeada');
select is((select count(*)::int from private.ride_rental_partners where environment='simulation' and contract_ref like 'ficticio%' and coverage_ref like 'ficticio%'),1,
 'o ensaio tem uma locadora fictícia');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace
   and p.proname in ('ride_rental_offers','ride_book_rental','ride_my_rentals','ride_contest_rental_damage','ride_rental_receipt',
     'admin_ride_rentals','admin_save_ride_rental_partner','admin_save_ride_rental_offer','admin_advance_ride_rental')
   and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),9,
 'as nove RPCs da locação são só de pessoa autenticada, com search_path vazio');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'ride_rental%'
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('service_role',p.oid,'execute'))),0,
 'nenhum auxiliar privado da locação é executável pelas funções da API');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relname like 'ride_rental%' and c.relkind='r' and c.relrowsecurity
   and not has_table_privilege('authenticated',c.oid,'select') and not has_table_privilege('anon',c.oid,'select')),4,'as quatro tabelas da locação têm RLS e nenhuma leitura direta');
select throws_ok($$insert into private.ride_rental_partners(id,environment,name,contract_ref,coverage_ref,damage_channel,commission_bps,valid_until,enabled)
 values(gen_random_uuid(),'live','Locadora real','ficticio-x','APOL-1','Canal',1000,now()+interval '30 days',true)$$,'23514',null,
 'locadora ligada ao vivo com contrato de ensaio é recusada pela tabela');
select throws_ok($$insert into private.ride_rental_partners(id,environment,name,contract_ref,coverage_ref,damage_channel,commission_bps,valid_until,enabled)
 values(gen_random_uuid(),'live','Locadora real','CONTRATO-1','APOL-1','Canal',1000,'infinity',true)$$,'23514',null,
 'locadora ligada ao vivo sem validade finita é recusada pela tabela');
select throws_ok($$insert into private.ride_rental_partners(id,environment,name,contract_ref,coverage_ref,damage_channel,commission_bps,valid_until,enabled)
 values(gen_random_uuid(),'simulation','Locadora cara','ficticio','ficticio','Canal',5000,'infinity',true)$$,'23514',null,
 'a comissão permitida pelo contrato tem teto de 30%');

-- ─── Ambiente real: a modalidade segue recusada ────────────────────────────────────────────
update private.ride_deployment set environment='live';
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='live';
insert into private.ride_market_areas(environment,market,area) values('live','sao-paulo','Área real 208d'),('live','sao-paulo','Outra área real 208d');
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 values('Área real 208d','LEG-208d','PRI-208d','OPS-208d',now()+interval '30 days',true,true,true),
   ('Outra área real 208d','LEG-208d','PRI-208d','OPS-208d',now()+interval '30 days',true,true,true);
insert into private.ride_rental_partners(id,environment,name,contract_ref,coverage_ref,damage_channel,commission_bps,valid_until,enabled)
 values(pg_temp.key('live_partner'),'live','Locadora real 208d','CONTRATO-208d','APOL-208d','Canal 208d',1000,now()+interval '60 days',true);
insert into private.ride_rental_offers(id,environment,partner_id,vehicle_class,pickup_area,return_area,period,min_licence_years,price_cents,deposit_cents,fuel_rule,coverage,units)
 values(pg_temp.key('live_offer'),'live',pg_temp.key('live_partner'),'sedan','Área real 208d','Outra área real 208d',
   tstzrange(now()+interval '1 day',now()+interval '3 days'),2,30000,100000,'full_to_full','Cobertura 208d',3);
insert into t values('live_offer',pg_temp.key('live_offer'));
select is(private.ride_modality_issue('live','rental','Área real 208d','Outra área real 208d',now()+interval '3 days'),'not_authorized',
 'ao vivo a locação segue recusada mesmo com locadora e área reais');
select tests.authenticate_as('client_a');
select is(public.ride_rental_offers()->'offers','[]'::jsonb,'ao vivo nenhuma oferta é listada');
select is((public.ride_rental_offers()->>'available')::boolean,false,'ao vivo a locação aparece indisponível');
select throws_ok($$select public.ride_book_rental(pg_temp.id('live_offer'),5,gen_random_uuid())$$,'P0001','ride_modality_unavailable',
 'ao vivo a reserva é recusada pela porta de modalidades');
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_save_ride_rental_partner(%L,'Outra locadora','ficticio-contrato','APOL-2','Canal',1000,now()+interval '30 days',true)$$,
 gen_random_uuid()),'P0001','ride_registry_evidence_required','ao vivo a locadora não é ligada com referência de ensaio');
select throws_ok(format($$select public.admin_save_ride_rental_partner(%L,'Outra locadora','CONTRATO-2','APOL-2','Canal',1000,'infinity',true)$$,
 gen_random_uuid()),'P0001','ride_registry_evidence_required','ao vivo a locadora não é ligada sem validade finita');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_rental_bookings),0,'nenhuma reserva nasce ao vivo');
update private.ride_deployment set environment='simulation';

-- ─── Permissões ─────────────────────────────────────────────────────────────────────────────
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
insert into t values('partner',md5('ride_rental:partner:ensaio')::uuid);
select tests.authenticate_anon();
select throws_ok($$select public.ride_rental_offers()$$,'42501',null,'visitante anônimo não lista ofertas de locação');
select throws_ok($$select public.ride_book_rental(gen_random_uuid(),5,gen_random_uuid())$$,'42501',null,'visitante anônimo não reserva');
select throws_ok($$select public.admin_ride_rentals()$$,'42501',null,'visitante anônimo não lê o cadastro');
select tests.authenticate_service();
select throws_ok($$select public.ride_book_rental(gen_random_uuid(),5,gen_random_uuid())$$,'42501',null,'a chave de serviço não reserva em nome de pessoa');
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_rentals()$$,'P0001','not_allowed','cliente não lê o cadastro de locadoras');
select throws_ok(format($$select public.admin_save_ride_rental_offer(%L,%L,'sedan','Saúde','Jabaquara',now()+interval '1 day',now()+interval '2 days',2,30000,100000,'full_to_full','Cobertura',1,true)$$,
 gen_random_uuid(),pg_temp.id('partner')),'P0001','not_allowed','cliente não cadastra oferta');
select throws_ok($$select * from private.ride_rental_bookings$$,'42501',null,'cliente não lê a tabela de reservas');

-- ─── Cadastro no ensaio ─────────────────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select is((public.admin_save_ride_rental_partner(pg_temp.key('p2'),' Locadora dois ','ficticio-208d','ficticio-208d-apolice','Canal de avaria 208d',1500,'infinity',true))->>'name',
 'Locadora dois','o financeiro cadastra outra locadora fictícia');
select is((public.admin_save_ride_rental_partner(pg_temp.key('p2'),'Locadora dois','ficticio-208d','ficticio-208d-apolice','Canal de avaria 208d',1500,'infinity',true))->>'id',
 pg_temp.key('p2')::text,'repetir o cadastro devolve a mesma locadora');
select is(pg_temp.audits('ride.rental_partner_saved',pg_temp.key('p2')::text),1,'a repetição idêntica não grava outra auditoria');
select throws_ok(format($$select public.admin_save_ride_rental_partner(%L,'Locadora dois','ficticio','ficticio','Canal',1000,'infinity',true)$$,gen_random_uuid()),
 'P0001','ride_registry_duplicate','duas locadoras com o mesmo nome são recusadas');
select throws_ok(format($$select public.admin_save_ride_rental_offer(%L,%L,'sedan','Fora do mercado','Jabaquara',now()+interval '1 day',now()+interval '2 days',2,30000,100000,'full_to_full','Cobertura',1,true)$$,
 gen_random_uuid(),pg_temp.id('partner')),'P0001','invalid_input','a retirada precisa ser área da praça');
select throws_ok(format($$select public.admin_save_ride_rental_offer(%L,%L,'sedan','Saúde','Jabaquara',now()+interval '1 day',now()+interval '40 days',2,30000,100000,'full_to_full','Cobertura',1,true)$$,
 gen_random_uuid(),pg_temp.id('partner')),'P0001','invalid_input','o período tem no máximo 30 dias');
select throws_ok(format($$select public.admin_save_ride_rental_offer(%L,%L,'sedan','Saúde','Jabaquara',now()+interval '1 day',now()+interval '2 days',2,30000,-1,'full_to_full','Cobertura',1,true)$$,
 gen_random_uuid(),pg_temp.id('partner')),'P0001','invalid_input','caução negativa é recusada');
insert into t select k,pg_temp.key(k) from unnest(array['offer','offer_one']) k;
select lives_ok(format($$select public.admin_save_ride_rental_offer(%L,%L,'sedan','Saúde','Jabaquara',now()+interval '1 day',now()+interval '3 days',3,25050,150000,'full_to_full','Cobertura básica de ensaio',5,true)$$,
 pg_temp.id('offer'),pg_temp.id('partner')),'o financeiro cadastra uma oferta de sedã por dois dias');
select lives_ok(format($$select public.admin_save_ride_rental_offer(%L,%L,'compact','Vila Mariana','Vila Mariana',now()+interval '2 days',now()+interval '2 days 6 hours',1,9000,50000,'same_level','Cobertura de ensaio',1,true)$$,
 pg_temp.id('offer_one'),pg_temp.key('p2')),'uma oferta com uma única unidade');
select is(pg_temp.audits('ride.rental_offer_saved',pg_temp.id('offer')::text),1,'o cadastro da oferta é auditado');
select tests.clear_authentication();

-- ─── Ofertas e reserva ──────────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select is(jsonb_array_length(public.ride_rental_offers()->'offers'),2,'a pessoa vê as duas ofertas do ensaio');
select is((select o->>'partner_name' from jsonb_array_elements(public.ride_rental_offers('Saúde')->'offers') o),'Locadora de ensaio',
 'a oferta identifica a locadora');
select is((select (o->>'min_licence_years')||':'||(o->>'deposit_cents')||':'||(o->>'fuel_rule')||':'||(o->>'damage_channel') from jsonb_array_elements(public.ride_rental_offers('Saúde')->'offers') o),
 '3:150000:full_to_full:Canal de avaria de ensaio (dados fictícios)','a oferta mostra exigência, caução, combustível e canal de avaria');
select throws_ok($$select public.ride_book_rental(pg_temp.id('offer'),2,gen_random_uuid())$$,'P0001','ride_rental_requirement_unmet',
 'habilitação mais curta que a exigida é recusada');
select throws_ok($$select public.ride_book_rental(gen_random_uuid(),5,gen_random_uuid())$$,'P0001','offer_unavailable','oferta inexistente é recusada');
select tests.clear_authentication();
select pg_temp.book('client_a','b_unavail','offer',5);
select pg_temp.book('client_a','b_damage','offer',5);
select pg_temp.book('client_a','b_clean','offer',5);
select tests.authenticate_as('client_a');
select is(public.ride_book_rental(pg_temp.id('offer'),5,pg_temp.key('b_damage'))->>'id',pg_temp.id('b_damage')::text,'repetir a reserva devolve a mesma');
select throws_ok($$select public.ride_book_rental(pg_temp.id('offer'),7,pg_temp.key('b_damage'))$$,'P0001','idempotency_conflict',
 'mesma chave com outra habilitação é conflito');
select is((select count(*)::int from jsonb_array_elements(public.ride_my_rentals())),3,'a pessoa vê as três reservas');
select is((public.ride_my_rentals()->0->>'state'),'requested','a reserva nasce pedida');
select tests.clear_authentication();
select is(pg_temp.v($$select count(*)::text from private.ride_rental_bookings b where b.id=pg_temp.id('b_damage') and b.commission_bps=1200
 and b.commission_cents=3006 and b.partner_cents=22044 and b.price_cents=25050$$),'1','a comissão do contrato (12%) é truncada uma vez em centavos');
select is(pg_temp.v($$select count(*)::text from public.ride_legs$$),'0','a locação não cria trecho de corrida');
select throws_ok($$update private.ride_rental_bookings set commission_cents=1 where id=pg_temp.id('b_damage')$$,'23514',null,
 'a tabela recusa comissão fora do contrato');
-- Units: one left on the single-unit offer.
select pg_temp.book('client_a','b_one','offer_one',2);
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_book_rental(pg_temp.id('offer_one'),5,gen_random_uuid())$$,'P0001','offer_unavailable','sem unidade livre a oferta é recusada');
select is(jsonb_array_length(public.ride_rental_offers()->'offers'),1,'a oferta esgotada sai da lista');
-- Another person.
select throws_ok($$select public.ride_rental_receipt(pg_temp.id('b_damage'))$$,'P0001','not_allowed','outra pessoa não lê o recibo');
select throws_ok($$select public.ride_contest_rental_damage(pg_temp.id('b_damage'),'Não fui eu',gen_random_uuid())$$,'P0001','not_allowed','outra pessoa não contesta a avaria');
select is(jsonb_array_length(public.ride_my_rentals()),0,'outra pessoa não vê as reservas');
select tests.clear_authentication();

-- ─── Indisponibilidade e retirada só na janela da retirada; a unidade indisponível não volta à venda ──
select is(pg_temp.op('b_one','confirm','o1'),'confirmed','a reserva da unidade única é confirmada');
select throws_ok($$select pg_temp.op('b_one','unavailable','o2')$$,'P0001','ride_rental_outside_pickup_window',
 'dias antes da retirada a locadora não declara indisponibilidade');
select throws_ok($$select pg_temp.op('b_one','pickup','o3',null,null,true)$$,'P0001','ride_rental_outside_pickup_window',
 'dias antes da retirada o veículo não é retirado');
select tests.clear_authentication();
-- O período chega: a retirada começa em uma hora (a oferta ainda está à venda até lá).
update private.ride_rental_offers set period=tstzrange(now()+interval '1 hour',now()+interval '7 hours') where id=pg_temp.id('offer_one');
update private.ride_rental_bookings set period=tstzrange(now()+interval '1 hour',now()+interval '7 hours') where offer_id=pg_temp.id('offer_one');
select is(pg_temp.op('b_one','unavailable','o4'),'unavailable_at_pickup','na janela da retirada a locadora declara o veículo indisponível');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_book_rental(pg_temp.id('offer_one'),5,pg_temp.key('b_one_again'))$$,'P0001','offer_unavailable',
 'o veículo declarado indisponível não volta à venda para o mesmo período');
select tests.clear_authentication();
select is(pg_temp.op('b_one','close','o5'),'closed','a reserva indisponível é encerrada');
select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_book_rental(pg_temp.id('offer_one'),5,pg_temp.key('b_one_again'))$$,'P0001','offer_unavailable',
 'nem depois de encerrada');
select tests.clear_authentication();
-- Os três ensaios seguintes acontecem na janela da retirada da oferta de sedã.
update private.ride_rental_offers set period=tstzrange(now()+interval '1 hour',now()+interval '2 days') where id=pg_temp.id('offer');
update private.ride_rental_bookings set period=tstzrange(now()+interval '1 hour',now()+interval '2 days') where offer_id=pg_temp.id('offer');

-- ─── Ensaio 1: indisponibilidade na retirada ────────────────────────────────────────────────
select is(pg_temp.op('b_unavail','confirm','u1'),'confirmed','a locadora confirma a reserva');
select is(pg_temp.op('b_unavail','confirm','u1'),'confirmed','repetir a confirmação devolve o mesmo estado');
select throws_ok($$select pg_temp.op('b_unavail','close','u1')$$,'P0001','idempotency_conflict','mesma chave com outra ação é conflito');
select throws_ok($$select pg_temp.op('b_unavail','return','u2',0)$$,'P0001','ride_rental_state_invalid','não se devolve um veículo não retirado');
select is(pg_temp.op('b_unavail','unavailable','u3'),'unavailable_at_pickup','na retirada o veículo não está disponível');
select throws_ok($$select pg_temp.op('b_unavail','pickup','u4',null,null,true)$$,'P0001','ride_rental_state_invalid','sem veículo não há retirada');
select is(pg_temp.op('b_unavail','close','u5'),'closed','a reserva indisponível é encerrada');
select is(pg_temp.receipt('b_unavail')-'partner',
 jsonb_build_object('booking_id',pg_temp.id('b_unavail'),'simulation',true,'final',true,'charged',false,'price_cents',0,'commission_bps',1200,'commission_cents',0,
   'partner_cents',0,'deposit_cents',150000,'deposit_held',false,'damage_claim_cents',null,'retained_cents',null,'returned_cents',null,'reconciled',true),
 'o recibo da indisponibilidade não deve remuneração nem retém caução');
select is(pg_temp.receipt('b_unavail')->'partner'->>'name','Locadora de ensaio','o recibo identifica a locadora');
select is(pg_temp.audits('ride.rental_unavailable',pg_temp.id('b_unavail')::text),1,'a indisponibilidade é auditada');

-- ─── Ensaio 2: avaria contestada ────────────────────────────────────────────────────────────
select is(pg_temp.op('b_damage','confirm','d1'),'confirmed','confirmada');
select throws_ok($$select pg_temp.op('b_damage','pickup','d2')$$,'P0001','ride_rental_requirement_unmet','a retirada exige habilitação conferida pela operação');
select is(pg_temp.op('b_damage','pickup','d3',null,null,true),'picked_up','veículo retirado');
select is((pg_temp.receipt('b_damage')->>'deposit_held')::boolean,true,'com a retirada a caução fica registrada como retida');
select throws_ok($$select pg_temp.op('b_damage','return','d4',30000)$$,'P0001','invalid_input','avaria sem descrição é recusada');
select is(pg_temp.op('b_damage','return','d5',30000,'Risco na porta traseira'),'returned','devolvido com avaria de R$ 300,00');
select tests.authenticate_as('client_a');
select is((select b->>'can_contest' from jsonb_array_elements(public.ride_my_rentals()) b where b->>'id'=pg_temp.id('b_damage')::text),'true','a pessoa pode contestar');
select is(public.ride_contest_rental_damage(pg_temp.id('b_damage'),' O risco já existia na retirada ',pg_temp.key('c1'))->>'state','damage_contested','a pessoa contesta a avaria');
select is(public.ride_contest_rental_damage(pg_temp.id('b_damage'),'O risco já existia na retirada',pg_temp.key('c1'))->>'state','damage_contested','repetir a contestação devolve o mesmo');
select throws_ok($$select public.ride_contest_rental_damage(pg_temp.id('b_damage'),'Outro motivo',pg_temp.key('c1'))$$,'P0001','idempotency_conflict','mesma chave com outro motivo é conflito');
select throws_ok($$select public.ride_contest_rental_damage(pg_temp.id('b_damage'),'De novo',gen_random_uuid())$$,'P0001','ride_rental_state_invalid','não se contesta duas vezes');
select throws_ok($$select public.ride_contest_rental_damage(pg_temp.id('b_damage'),repeat('x',201),gen_random_uuid())$$,'P0001','invalid_input','motivo longo é recusado');
select tests.clear_authentication();
select throws_ok($$select pg_temp.op('b_damage','return_deposit','d6',10000)$$,'P0001','invalid_input','a decisão da contestação exige nota');
select throws_ok($$select pg_temp.op('b_damage','return_deposit','d7',40000,'Acima da avaria')$$,'P0001','ride_rental_deposit_invalid','não se retém mais que a avaria');
select is(pg_temp.op('b_damage','return_deposit','d8',10000,'Parte do risco era anterior'),'deposit_returned','caução devolvida com retenção parcial');
select is(pg_temp.op('b_damage','close','d9'),'closed','reserva encerrada');
select is((select (r->>'retained_cents')||':'||(r->>'returned_cents')||':'||(r->>'price_cents')||':'||(r->>'commission_cents')||':'||(r->>'partner_cents')||':'||(r->>'reconciled')
 from pg_temp.receipt('b_damage') r),'10000:140000:25050:3006:22044:true','o recibo concilia remuneração e caução');
select tests.authenticate_as('client_a');
select is(public.ride_rental_receipt(pg_temp.id('b_damage'))->'partner'->>'contract_ref','ficticio-o17-e6c-contrato','a pessoa lê o recibo com o contrato da locadora');
select tests.clear_authentication();

-- ─── Ensaio 3: devolução da caução sem avaria ───────────────────────────────────────────────
select is(pg_temp.op('b_clean','confirm','k1'),'confirmed','confirmada');
select is(pg_temp.op('b_clean','pickup','k2',null,null,true),'picked_up','retirada');
select is(pg_temp.op('b_clean','return','k3',0),'returned','devolvida sem avaria');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_contest_rental_damage(pg_temp.id('b_clean'),'Nada a contestar',gen_random_uuid())$$,'P0001','ride_rental_state_invalid','sem avaria não há contestação');
select tests.clear_authentication();
select throws_ok($$select pg_temp.op('b_clean','return_deposit','k4',1)$$,'P0001','ride_rental_deposit_invalid','sem avaria nada é retido');
select is(pg_temp.op('b_clean','return_deposit','k5',0),'deposit_returned','caução devolvida por inteiro');
select is((pg_temp.receipt('b_clean')->>'returned_cents')::int,150000,'o recibo devolve a caução inteira');
select throws_ok($$select pg_temp.op('b_clean','return_deposit','k6',0)$$,'P0001','ride_rental_state_invalid','a caução não é devolvida duas vezes');

-- ─── Leitura do financeiro e portão fechado ─────────────────────────────────────────────────
select tests.authenticate_as('admin');
select is(jsonb_array_length(public.admin_ride_rentals()->'bookings'),4,'o financeiro vê as reservas do ensaio');
select is((public.admin_ride_rentals()->>'simulation')::boolean,true,'o cadastro diz que é ensaio');
select tests.clear_authentication();
update private.ride_network set module_enabled=false where environment='simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_rental_offers()$$,'P0001','ride_feature_disabled','com o módulo fechado não há ofertas');
select throws_ok($$select public.ride_book_rental(pg_temp.id('offer'),5,gen_random_uuid())$$,'P0001','ride_feature_disabled','com o módulo fechado não há reserva');
select tests.clear_authentication();

select * from finish();
rollback;
