-- O17 · PAR-605, viagem compartilhada e corredor compartilhado (somente ensaio). Só dados
-- fictícios, dentro desta transação. Aceite do O17: "Com dois pedidos e uma desistência, a
-- ocupação nunca excede os assentos. Cada passageiro conhece o próprio desvio, limite de preço
-- e alternativa sem acessar o recibo ou o endereço privado do outro." Nada é cobrado.
begin;
select no_plan();
select tests.setup_fixture();
create function pg_temp.id(k text) returns uuid language sql immutable as $$select md5('208b'||k)::uuid$$;
-- Horário de São Paulo de um dia à frente: não depende da hora do relógio nem da data UTC.
create function pg_temp.at(n int,h text) returns timestamptz language sql stable as
 $$select ((now() at time zone 'America/Sao_Paulo')::date+n+h::time) at time zone 'America/Sao_Paulo'$$;
create temp table t208(k text primary key,data jsonb);
grant all on t208 to authenticated;
create function pg_temp.r(k text) returns jsonb language sql stable as $$select data from t208 t where t.k=$1$$;
create function pg_temp.req(k text) returns uuid language sql stable as $$select (data->>'id')::uuid from t208 t where t.k=$1$$;
create function pg_temp.taken(p uuid) returns int language sql stable as
 $$select coalesce(sum(seats),0)::int from private.ride_pool_requests where trip_id=p and (state='accepted' or (state='offered' and offer_expires_at>now()))$$;
create function pg_temp.trip(k text) returns uuid language sql stable as $$select trip_id from private.ride_pool_requests where id=pg_temp.req(k)$$;
grant execute on function pg_temp.id(text),pg_temp.at(int,text),pg_temp.r(text),pg_temp.req(text) to authenticated;
create temp table m208 as select (select count(*) from private.ride_payment_orders)::int as orders,
 (select count(*) from private.ride_financial_events)::int as postings;

-- ─── Catálogo e superfície ─────────────────────────────────────────────────────────────────
select is((select array_agg(code||':'||flow order by position) from private.ride_modalities where par='PAR-605'),
 array['shared:pool','route_share:route_pool'],'viagem e corredor compartilhados ganham fluxo de ensaio');
select is((select array_agg(modality||':'||status||':'||authorization_ref||':'||(valid_until='infinity')::text order by modality)
   from private.ride_market_modalities where environment='simulation' and modality in ('shared','route_share')),
 array['route_share:pilot:ficticio-o17-e6c:true','shared:pilot:ficticio-o17-e6c:true'],'no ensaio as duas têm piloto fictício ficticio-o17-e6c');
select is((select count(*)::int from private.ride_market_modalities where environment='live' and modality in ('shared','route_share')
   and (status<>'inventory' or authorization_ref is not null or valid_until is not null)),0,'ao vivo as duas continuam só em inventário, sem autorização');
select is((select count(*)::int from private.ride_market_modalities where modality in ('shared','route_share') and note ~ '^Somente catálogo'),0,
 'a nota não diz mais "somente catálogo" agora que há fluxo de ensaio');
select ok((select bool_and(note ~ '^Ensaio com dados fictícios, sem operação real\.') from private.ride_market_modalities
   where environment='simulation' and modality in ('shared','route_share')),'a nota do ensaio diz que não há operação real');
select is((select count(*)::int from private.ride_pool_policies where environment<>'simulation' or evidence_ref<>'ficticio-o17-e6c'),0,
 'só o ensaio tem política de agrupamento semeada, com referência fictícia');
select is((select count(*)::int from private.ride_pool_corridors where environment<>'simulation' or evidence_ref<>'ficticio-o17-e6c'),0,
 'só o ensaio tem corredor semeado, com referência fictícia');
select is((select count(*)::int from private.ride_pool_requests)+(select count(*)::int from private.ride_pool_events),0,'nenhum pedido ou evento é semeado');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relname like 'ride\_pool\_%' and c.relkind='r' and c.relrowsecurity),7,
 'as sete tabelas do compartilhamento têm RLS ligada');
select is((select count(*)::int from information_schema.role_table_grants where table_schema='private' and table_name like 'ride\_pool\_%'
   and grantee in ('PUBLIC','anon','authenticated','service_role')),0,'nenhuma função da API tem privilégio nas tabelas do compartilhamento');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and (p.proname like 'ride\_pool\_%' or p.proname in
   ('guard_ride_pool_request','guard_ride_pool_trip','erase_ride_pool'))
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute')
     or has_function_privilege('service_role',p.oid,'execute'))),0,'nenhum auxiliar privado do compartilhamento é executável pelas funções da API');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace and p.proname in ('ride_pool_board','ride_pool_estimate',
     'ride_pool_request','ride_pool_answer','ride_pool_withdraw','ride_pool_receipt','admin_ride_pool_registry','admin_save_ride_pool_policy',
     'admin_save_ride_pool_corridor','admin_save_ride_pool_departure')
   and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),10,
 'as dez RPCs são só de pessoa autenticada, com search_path vazio');
select throws_ok($$insert into private.ride_pool_policies(environment,destination_area,seats_total,share_bps,extra_seat_bps,window_minutes,evidence_ref,valid_until,enabled)
  values('live','Área real 208b',3,7000,3000,20,'ficticio-208b',now()+interval '30 days',true)$$,'23514',null,'política real ligada exige referência que não seja de ensaio');

-- ─── Permissões e portões (negativos) ──────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_pool_board()$$,'P0001','ride_feature_disabled','com o módulo desligado o quadro não abre');
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Jabaquara',%L,1,10,null,3000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('k-off')),
 'P0001','ride_feature_disabled','com o despacho desligado nenhum pedido é registrado');
select tests.authenticate_anon();
select throws_ok($$select public.ride_pool_board()$$,'42501',null,'visitante anônimo não abre o quadro');
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Jabaquara',%L,1,10,null,3000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('k-anon')),
 '42501',null,'visitante anônimo não pede viagem compartilhada');
select throws_ok(format($$select public.ride_pool_answer(%L,true,%L)$$,pg_temp.id('x'),pg_temp.id('k-anon')),'42501',null,'visitante anônimo não responde proposta');
select throws_ok(format($$select public.ride_pool_withdraw(%L,%L)$$,pg_temp.id('x'),pg_temp.id('k-anon')),'42501',null,'visitante anônimo não desiste');
select throws_ok(format($$select public.ride_pool_receipt(%L)$$,pg_temp.id('x')),'42501',null,'visitante anônimo não lê recibo');
select throws_ok($$select public.admin_ride_pool_registry()$$,'42501',null,'visitante anônimo não lê o cadastro');
select tests.authenticate_service();
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Jabaquara',%L,1,10,null,3000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('k-svc')),
 '42501',null,'a chave de serviço não pede em nome de ninguém');
select tests.clear_authentication();

-- ─── AO VIVO: o código continua recusado ───────────────────────────────────────────────────
update private.ride_deployment set environment='live';
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='live';
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 select a,'TEST-208b','TEST-208b','TEST-208b',now()+interval '30 days',true,true,false from unnest(array['Saúde','Jabaquara']) a;
insert into private.ride_market_areas(environment,market,area) values('live','sao-paulo','Saúde'),('live','sao-paulo','Jabaquara');
insert into private.ride_routes(environment,origin,destination,meters,minutes) values('live','Saúde','Jabaquara',4400,18);
insert into private.ride_tariffs(environment,valid_from,base_cents,km_cents,minute_cents,minimum_cents,commission_bps) values('live','2020-01-01',450,180,35,1200,0);
insert into private.ride_pool_policies(environment,destination_area,seats_total,share_bps,extra_seat_bps,window_minutes,evidence_ref,valid_until,enabled)
 values('live','Jabaquara',3,7000,3000,20,'CONTRATO-208b',now()+interval '30 days',true);
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_request_modality('shared','Saúde','Jabaquara')$$,'P0001','ride_modality_unavailable','ao vivo a porta única recusa a viagem compartilhada');
select throws_ok($$select public.ride_request_modality('route_share','Saúde','Jabaquara')$$,'P0001','ride_modality_unavailable','ao vivo a porta única recusa o corredor');
select throws_ok(format($$select public.ride_pool_request('shared','Saúde','Jabaquara',%L,1,10,null,3000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('k-live')),
 'P0001','ride_modality_unavailable','ao vivo, mesmo com política e área, o pedido passa pelo portão da modalidade e é recusado');
select throws_ok(format($$select public.ride_pool_estimate('shared','Saúde','Jabaquara',1,%L)$$,pg_temp.at(2,'10:00')),
 'P0001','ride_modality_unavailable','ao vivo não há estimativa de viagem compartilhada');
select is(public.ride_pool_board()->'shared_destinations','[]'::jsonb,'ao vivo nenhum destino compartilhado é anunciado');
select is(public.ride_pool_board()->'corridors','[]'::jsonb,'ao vivo nenhum corredor é anunciado');
select is(public.ride_pool_board()->>'simulation','false','o quadro identifica o ambiente ao vivo');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_pool_requests),0,'nenhuma recusa ao vivo deixou pedido registrado');
update private.ride_deployment set environment='simulation';

-- ─── ENSAIO ────────────────────────────────────────────────────────────────────────────────
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
select tests.authenticate_as('client_a');
select is(public.ride_request_modality('shared','Vila Mariana','Jabaquara')->>'flow','pool','no ensaio a porta única entrega o fluxo pool');
select is(public.ride_request_modality('route_share','Saúde','Jabaquara')->>'flow','route_pool','no ensaio a porta única entrega o fluxo route_pool');
select is(public.ride_request_modality('shared','Vila Mariana','Jabaquara')->>'status','pilot','e o status é piloto de ensaio');
select is((select jsonb_build_object('solo',e->'solo_cents','price',e->'price_cents','charged',e->'charged_cents') from
   (select public.ride_pool_estimate('shared','Vila Mariana','Jabaquara',1,pg_temp.at(2,'10:00')) e) x),
 '{"solo":2941,"price":2058,"charged":0}'::jsonb,'a estimativa mostra o preço compartilhado e a alternativa individual');
select is((public.ride_pool_estimate('shared','Vila Mariana','Jabaquara',2,pg_temp.at(2,'10:00'))->>'price_cents')::int,2941,'cada assento extra soma 30% da tarifa individual');
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Jabaquara',%L,2,10,null,2000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('k-cap')),
 'P0001','ride_pool_price_above_cap','preço acima do limite do passageiro é recusado');
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Jabaquara',now()+interval '1 minute',1,10,null,3000,%L)$$,pg_temp.id('k-soon')),
 'P0001','invalid_input','embarque a menos de cinco minutos é recusado');
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Cidade vizinha de ensaio',%L,1,10,null,9000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('k-far')),
 'P0001',null,'destino sem política de agrupamento é recusado');

-- Ensaio 1 · duas solicitações e uma desistência.
insert into t208 values('a1',public.ride_pool_request('shared','Vila Mariana','Jabaquara',pg_temp.at(2,'10:00'),2,10,null,3000,pg_temp.id('a1')));
select is(pg_temp.r('a1')->>'state','waiting','o primeiro pedido espera um itinerário compatível');
select is(pg_temp.r('a1')->>'reason','no_match','e diz que ainda não há com quem agrupar');
select is(public.ride_pool_request('shared','Vila Mariana','Jabaquara',pg_temp.at(2,'10:00'),2,10,null,3000,pg_temp.id('a1')),pg_temp.r('a1'),
 'repetir a mesma chave devolve a mesma resposta');
select throws_ok(format($$select public.ride_pool_request('shared','Vila Mariana','Jabaquara',%L,1,10,null,3000,%L)$$,pg_temp.at(2,'10:00'),pg_temp.id('a1')),
 'P0001','idempotency_conflict','a mesma chave com outro pedido é conflito');
select throws_ok(format($$select public.ride_pool_request('shared','Saúde','Jabaquara',%L,1,10,null,3000,%L)$$,pg_temp.at(2,'11:00'),pg_temp.id('a-dup')),
 'P0001','ride_already_requested','um passageiro tem um pedido compartilhado aberto por vez');
select tests.authenticate_as('client_b');
insert into t208 values('b1',public.ride_pool_request('shared','Saúde','Jabaquara',pg_temp.at(2,'10:15'),1,5,null,1500,pg_temp.id('b1')));
select is(pg_temp.r('b1')->>'state','offered','o segundo pedido compatível agrupa os dois e recebe proposta');
select is(pg_temp.r('b1')->'grouped','true'::jsonb,'a resposta diz que houve agrupamento');
select is(jsonb_build_object('stop',pg_temp.r('b1')#>'{proposal,stop_label}','at',(pg_temp.r('b1')#>>'{proposal,stop_at}')::timestamptz=pg_temp.at(2,'10:19'),
   'detour',pg_temp.r('b1')#>'{proposal,detour_minutes}','price',pg_temp.r('b1')->'price_cents','solo',pg_temp.r('b1')->'solo_cents',
   'cap',pg_temp.r('b1')->'price_cap_cents','others',pg_temp.r('b1')#>'{proposal,other_seats}'),
 '{"stop":"Saúde","at":true,"detour":0,"price":1310,"solo":1872,"cap":1500,"others":2}'::jsonb,
 'o segundo passageiro vê o próprio embarque, desvio, preço, limite e alternativa, e só a contagem de outros assentos');
insert into t208 values('b-board',public.ride_pool_board());
select ok(not ((pg_temp.r('b-board')->'my_requests')::text ~ 'Vila Mariana') and not ((pg_temp.r('b-board')->'my_requests')::text ~ tests.uid('client_a')::text)
   and not ((pg_temp.r('b-board')->'my_requests')::text ~ coalesce((select full_name from public.profiles where id=tests.uid('client_a')),'@@nada@@'))
   and not jsonb_path_exists(pg_temp.r('b-board')->'my_requests','$.** ? (@ == 3000 || @ == "3000")'),
 'o quadro do segundo passageiro não traz endereço, identidade, nome nem limite de preço do outro');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.r('b1')->'proposal') k),
 array['answer_by','arrives_at','corridor','departs_at','detour_minutes','other_seats','stop_at','stop_label','walk_minutes'],
 'a proposta tem só campos do próprio passageiro');
select is(jsonb_array_length(pg_temp.r('b-board')->'my_requests'),1,'cada passageiro lista só os próprios pedidos');
select throws_ok(format($$select public.ride_pool_answer(%L,true,%L)$$,pg_temp.req('a1'),pg_temp.id('b-x')),'P0001','not_allowed',
 'um passageiro não responde a proposta do outro');
select throws_ok(format($$select public.ride_pool_withdraw(%L,%L)$$,pg_temp.req('a1'),pg_temp.id('b-y')),'P0001','not_allowed','nem desiste pelo outro');
select tests.authenticate_as('client_a');
insert into t208 values('a-board',public.ride_pool_board());
select is(jsonb_build_object('state',pg_temp.r('a-board')#>'{my_requests,0,state}','detour',pg_temp.r('a-board')#>'{my_requests,0,proposal,detour_minutes}',
   'stop',pg_temp.r('a-board')#>'{my_requests,0,proposal,stop_label}','others',pg_temp.r('a-board')#>'{my_requests,0,proposal,other_seats}'),
 '{"state":"offered","detour":8,"stop":"Vila Mariana","others":1}'::jsonb,'o primeiro passageiro recebe a própria proposta: 8 minutos de desvio dentro do limite de 10');
select ok(not ((pg_temp.r('a-board')->'my_requests')::text ~ 'Saúde'),'e não vê o embarque do outro passageiro');
insert into t208 values('a2',public.ride_pool_answer(pg_temp.req('a1'),true,pg_temp.id('a2')));
select is(pg_temp.r('a2')->>'state','accepted','o primeiro passageiro aceita a própria proposta');
select is(public.ride_pool_answer(pg_temp.req('a1'),true,pg_temp.id('a2')),pg_temp.r('a2'),'repetir o aceite com a mesma chave devolve a mesma resposta');
select throws_ok(format($$select public.ride_pool_answer(%L,false,%L)$$,pg_temp.req('a1'),pg_temp.id('a2')),'P0001','idempotency_conflict',
 'a mesma chave para recusar depois de aceitar é conflito');
select tests.clear_authentication();
select is((select state from private.ride_pool_requests where id=pg_temp.req('b1')),'offered','o aceite de um não decide pelo outro');
select tests.authenticate_as('client_b');
insert into t208 values('b2',public.ride_pool_answer(pg_temp.req('b1'),true,pg_temp.id('b2')));
select is(pg_temp.r('b2')->>'state','accepted','o segundo passageiro aceita individualmente');
select tests.clear_authentication();
select is(pg_temp.taken(pg_temp.trip('b1')),3,'dois assentos mais um: o carro de três lugares está completo');
select is((select seats_total from private.ride_pool_trips where id=pg_temp.trip('b1'))::int,3,'a capacidade vem da política do destino');

-- Recibos por passageiro.
select tests.authenticate_as('client_b');
insert into t208 values('b-rec',public.ride_pool_receipt(pg_temp.req('b1')));
select is(jsonb_build_object('price',pg_temp.r('b-rec')->'price_cents','charged',pg_temp.r('b-rec')->'charged_cents','origin',pg_temp.r('b-rec')->'origin_area'),
 '{"price":1310,"charged":0,"origin":"Saúde"}'::jsonb,'o recibo do segundo passageiro é só dele e nada foi cobrado');
-- O preço do outro (2941) é procurado como valor: dentro do texto ele também aparece, por acaso, em código e horário aleatórios.
select ok(not (pg_temp.r('b-rec')::text ~ 'Vila Mariana|29,41') and not jsonb_path_exists(pg_temp.r('b-rec'),'$.** ? (@ == 2941 || @ == "2941")'),'o recibo não mostra nada do outro passageiro');
select throws_ok(format($$select public.ride_pool_receipt(%L)$$,pg_temp.req('a1')),'P0001','not_allowed','um passageiro não lê o recibo do outro');
select tests.authenticate_as('client_a');
select is((public.ride_pool_receipt(pg_temp.req('a1'))->>'price_cents')::int,2941,'o primeiro passageiro lê o próprio recibo, com o preço de dois assentos');

-- Ensaio 3 · lotação esgotada.
select tests.authenticate_as('provider_a');
insert into t208 values('p1',public.ride_pool_request('shared','Saúde','Jabaquara',pg_temp.at(2,'10:18'),1,5,null,1500,pg_temp.id('p1')));
select is(pg_temp.r('p1')->>'state','waiting','com o carro completo o terceiro pedido espera');
select is(pg_temp.r('p1')->>'reason','seats_full','e o motivo é a lotação');
select tests.clear_authentication();
select throws_ok(format($$insert into private.ride_pool_requests(environment,kind,passenger_id,operation_key,origin_area,destination_area,pickup_at,seats,
   max_detour_minutes,price_cap_cents,price_cents,state,trip_id,stop_label,stop_at,detour_minutes,walk_minutes,offered_at,offer_expires_at)
   values('simulation','shared',%L,%L,'Saúde','Jabaquara',%L,1,5,1500,1310,'offered',%L,'Saúde',%L,0,0,now(),now()+interval '10 minutes')$$,
   tests.uid('provider_c'),pg_temp.id('raw'),pg_temp.at(2,'10:19'),pg_temp.trip('b1'),pg_temp.at(2,'10:19')),'P0001','ride_pool_seats_full',
 'nenhum escritor reserva assento além da capacidade, nem fora das RPCs');
select throws_ok(format($$update private.ride_pool_requests set seats=1 where id=%L$$,pg_temp.req('a1')),'P0001','ride_pool_frozen',
 'um pedido aceito não muda de assentos');
select throws_ok(format($$update private.ride_pool_trips set seats_total=2 where id=%L$$,pg_temp.trip('b1')),'P0001','ride_pool_frozen',
 'a viagem não encolhe abaixo dos assentos reservados');

-- A desistência libera o assento, que vai ao pedido em espera; a ocupação segue no limite.
select tests.authenticate_as('client_b');
insert into t208 values('b3',public.ride_pool_withdraw(pg_temp.req('b1'),pg_temp.id('b3')));
select is(jsonb_build_object('state',pg_temp.r('b3')->'state','refund',pg_temp.r('b3')->'refund_due_cents'),'{"state":"withdrawn","refund":0}'::jsonb,
 'o segundo passageiro desiste; nada a restituir porque nada foi cobrado');
select is(public.ride_pool_withdraw(pg_temp.req('b1'),pg_temp.id('b3')),pg_temp.r('b3'),'repetir a desistência com a mesma chave devolve a mesma resposta');
select throws_ok(format($$select public.ride_pool_withdraw(%L,%L)$$,pg_temp.req('b1'),pg_temp.id('b4')),'P0001','ride_pool_closed','não se desiste duas vezes');
select throws_ok(format($$select public.ride_pool_answer(%L,true,%L)$$,pg_temp.req('b1'),pg_temp.id('b5')),'P0001','ride_pool_closed',
 'um pedido desistido não volta a ser aceito');
select tests.clear_authentication();
select is((select state from private.ride_pool_requests where id=pg_temp.req('p1')),'offered','o assento liberado é oferecido ao pedido que esperava');
select is(pg_temp.taken(pg_temp.trip('b1')),3,'a ocupação continua em três: nunca acima dos assentos');
select tests.authenticate_as('provider_a');
select is(public.ride_pool_answer(pg_temp.req('p1'),true,pg_temp.id('p2'))->>'state','accepted','o terceiro passageiro aceita a vaga liberada');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_pool_trips t where private.ride_pool_taken(t.id)>t.seats_total),0,
 'nenhuma viagem tem mais assentos ocupados que a capacidade');

-- Ensaio 2 · desvio acima do limite.
select tests.authenticate_as('provider_b');
insert into t208 values('q1',public.ride_pool_request('shared','Jabaquara','Saúde',pg_temp.at(2,'10:00'),1,10,null,5000,pg_temp.id('q1')));
select tests.authenticate_as('provider_c');
insert into t208 values('q2',public.ride_pool_request('shared','Vila Mariana','Saúde',pg_temp.at(2,'10:29'),1,10,null,5000,pg_temp.id('q2')));
select is(jsonb_build_object('state',pg_temp.r('q2')->'state','reason',pg_temp.r('q2')->'reason','grouped',pg_temp.r('q2')->'grouped'),
 '{"state":"waiting","reason":"detour_above_limit","grouped":false}'::jsonb,'o agrupamento com desvio de 30 minutos acima do limite de 10 é recusado');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_pool_trips where kind='shared' and destination_area='Saúde'),0,'nenhuma viagem foi formada com o desvio recusado');
select throws_ok(format($$insert into private.ride_pool_requests(environment,kind,passenger_id,operation_key,origin_area,destination_area,pickup_at,seats,
   max_detour_minutes,price_cap_cents,price_cents,state,trip_id,stop_label,stop_at,detour_minutes,walk_minutes,offered_at,offer_expires_at)
   values('simulation','shared',%L,%L,'Saúde','Jabaquara',%L,1,5,1500,1310,'waiting',null,null,null,8,null,null,null)$$,
   tests.uid('provider_d'),pg_temp.id('raw2'),pg_temp.at(2,'10:19')),'23514',null,
 'nenhum escritor grava desvio acima do limite do passageiro');

-- Corredor compartilhado: ponto, caminhada e horário antes do aceite.
-- As partidas saem da grade diária do corredor, sob demanda: nenhuma data fixa é semeada, então
-- o ensaio não acaba duas semanas depois da migração. Uma partida antiga não atrapalha.
select is((select count(*)::int from private.ride_pool_trips where kind='route_share'),0,'nenhuma partida do corredor é semeada com data fixa');
select is((select array_agg(to_char(h.departs_local,'HH24:MI') order by h.departs_local) from private.ride_pool_schedules h
   join private.ride_pool_corridors c on c.id=h.corridor_id where c.label='Corredor de ensaio Vila Mariana–Jabaquara'),array['07:30','18:30'],
 'o corredor de ensaio tem a grade diária 07:30 e 18:30');
insert into private.ride_pool_trips(environment,kind,corridor_id,destination_area,departs_at,minutes,seats_total)
 select c.environment,'route_share',c.id,c.destination_area,now()-interval '15 days',c.minutes,c.seats_total
 from private.ride_pool_corridors c where c.label='Corredor de ensaio Vila Mariana–Jabaquara';
select tests.authenticate_as('provider_d');
insert into t208 values('board-d',public.ride_pool_board());
select is((select jsonb_agg(s->'walk_minutes' order by s->>'label') from jsonb_array_elements(pg_temp.r('board-d')#>'{corridors,0,stops}') s),'[6,4]'::jsonb,
 'o quadro mostra os pontos do corredor com os minutos de caminhada');
select ok(jsonb_array_length(pg_temp.r('board-d')#>'{corridors,0,departures}')>0,'e as próximas partidas com assentos livres');
select ok((select bool_and((d->>'departs_at')::timestamptz>now() and (d->>'seats_left')::int=10)
   from jsonb_array_elements(pg_temp.r('board-d')#>'{corridors,0,departures}') d),'as partidas do quadro são futuras e com os dez assentos livres');
select ok(pg_temp.r('board-d')#>'{corridors,0,departures}' @> jsonb_build_array(jsonb_build_object('departs_at',pg_temp.at(1,'07:30'))),
 'a partida de amanhã às 07:30 aparece no quadro');
select is((select jsonb_build_object('stop',e#>'{corridor,stop_label}','walk',e#>'{corridor,walk_minutes}','price',e->'price_cents')
   from (select public.ride_pool_estimate('route_share','Saúde','Jabaquara',1,pg_temp.at(1,'07:49')) e) x),
 '{"stop":"Ponto de ensaio Saúde","walk":6,"price":900}'::jsonb,'a estimativa do corredor mostra ponto, caminhada e preço por assento');
select throws_ok(format($$select public.ride_pool_request('route_share','Saúde','Jabaquara',%L,1,null,5,2000,%L)$$,pg_temp.at(1,'07:49'),pg_temp.id('d-walk')),
 'P0001','ride_pool_walk_above_limit','caminhada acima do limite do passageiro é recusada');
insert into t208 values('d1',public.ride_pool_request('route_share','Saúde','Jabaquara',pg_temp.at(1,'07:49'),2,null,10,2000,pg_temp.id('d1')));
select is(jsonb_build_object('state',pg_temp.r('d1')->'state','stop',pg_temp.r('d1')#>'{proposal,stop_label}','walk',pg_temp.r('d1')#>'{proposal,walk_minutes}',
   'at',(pg_temp.r('d1')#>>'{proposal,stop_at}')::timestamptz=pg_temp.at(1,'07:49'),'departs',(pg_temp.r('d1')#>>'{proposal,departs_at}')::timestamptz=pg_temp.at(1,'07:30'),
   'price',pg_temp.r('d1')->'price_cents'),
 '{"state":"offered","stop":"Ponto de ensaio Saúde","walk":6,"at":true,"departs":true,"price":1800}'::jsonb,
 'a proposta do corredor informa ponto, caminhada, horário no ponto e preço antes do aceite');
insert into t208 values('d2',public.ride_pool_answer(pg_temp.req('d1'),false,pg_temp.id('d2')));
select is(pg_temp.r('d2')->>'state','declined','o passageiro pode recusar a proposta');
select tests.clear_authentication();
select is(pg_temp.taken(pg_temp.trip('d1')),0,'a recusa libera os assentos da partida');
select is((select departs_at from private.ride_pool_trips where id=pg_temp.trip('d1')),pg_temp.at(1,'07:30'),'o pedido criou a partida da grade no horário');

-- Uma proposta sem resposta no prazo não segura assento nem pode ser aceita depois.
select tests.authenticate_as('provider_e');
insert into t208 values('e1',public.ride_pool_request('route_share','Vila Mariana','Jabaquara',pg_temp.at(1,'18:30'),1,null,10,2000,pg_temp.id('e1')));
select tests.clear_authentication();
alter table private.ride_pool_requests disable trigger ride_pool_request_guard;
update private.ride_pool_requests set offer_expires_at=now()-interval '1 minute' where id=pg_temp.req('e1');
alter table private.ride_pool_requests enable trigger ride_pool_request_guard;
select is(pg_temp.taken(pg_temp.trip('e1')),0,'uma proposta vencida não segura assento');
select tests.authenticate_as('provider_e');
select throws_ok(format($$select public.ride_pool_answer(%L,true,%L)$$,pg_temp.req('e1'),pg_temp.id('e2')),'P0001','ride_pool_closed',
 'uma proposta vencida não é aceita');
select is(public.ride_pool_board()#>>'{my_requests,0,state}','expired','e aparece como vencida no quadro');
select tests.clear_authentication();

-- ─── Cadastro da operação ──────────────────────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_pool_registry()$$,'P0001',null,'quem não é da operação não lê o cadastro');
select throws_ok($$select public.admin_save_ride_pool_policy('Saúde',4,7000,3000,20,'ficticio-o17-e6c','infinity',true)$$,'P0001',null,
 'quem não é da operação não altera política');
select tests.clear_authentication();
insert into t208 select 'seeded',jsonb_build_object('id',id) from private.ride_pool_corridors where label='Corredor de ensaio Vila Mariana–Jabaquara';
select tests.authenticate_as('admin');
select is((select jsonb_build_object('sim',x->'simulation','policies',jsonb_array_length(x->'policies'),'corridors',jsonb_array_length(x->'corridors'))
   from (select public.admin_ride_pool_registry() x) y),'{"sim":true,"policies":3,"corridors":1}'::jsonb,'o cadastro do ensaio lista políticas e corredor');
select ok(not (public.admin_ride_pool_registry()::text ~ tests.uid('client_a')::text),'o cadastro só conta pedidos, sem identificar passageiros');
select is(public.admin_save_ride_pool_policy('Saúde',4,7000,3000,20,'ficticio-o17-e6c','infinity',true)->>'seats_total','4','a operação altera a capacidade de um destino');
select is(public.admin_save_ride_pool_policy('Saúde',4,7000,3000,20,'ficticio-o17-e6c','infinity',true)->>'seats_total','4','salvar de novo o mesmo valor é idempotente');
select is((select count(*)::int from public.audit_log where action='ride.pool_policy_saved'),1,'só a mudança efetiva é auditada');
select is(public.admin_save_ride_pool_corridor(pg_temp.id('c2'),'Corredor de teste 208b','Saúde',700,8,30,30,
   '[{"area":"Jabaquara","label":"Ponto teste Jabaquara","walk_minutes":3,"offset_minutes":0}]','ficticio-208b','infinity',true)->>'label',
 'Corredor de teste 208b','a operação cadastra um corredor com pontos');
select throws_ok(format($$select public.admin_save_ride_pool_corridor(%L,'Corredor de ensaio Vila Mariana–Jabaquara','Jabaquara',900,10,37,30,
   '[{"area":"Saúde","label":"Outro ponto","walk_minutes":2,"offset_minutes":0}]','ficticio-o17-e6c','infinity',true)$$,
   pg_temp.req('seeded')),'P0001','ride_registry_frozen',
 'os pontos de um corredor já pedido não mudam');
select throws_ok($$select public.admin_save_ride_pool_corridor(gen_random_uuid(),'Corredor inválido','Saúde',700,8,30,30,
   '[{"area":"Saúde","label":"Ponto","walk_minutes":3,"offset_minutes":0}]','ficticio-208b','infinity',true)$$,'P0001','invalid_input',
 'um ponto no próprio destino é recusado');
select ok(public.admin_save_ride_pool_departure(pg_temp.id('c2d1'),pg_temp.id('c2'),pg_temp.at(3,'08:00'))->'departures' @> '[{"seats_taken":0}]',
 'a operação cadastra uma partida do corredor');
select throws_ok(format($$select public.admin_save_ride_pool_departure(%L,%L,%L)$$,pg_temp.id('c2d2'),pg_temp.id('c2'),pg_temp.at(3,'08:00')),
 'P0001','ride_registry_duplicate','duas partidas no mesmo horário são recusadas');
select tests.clear_authentication();
-- A reserva de um assento trava a linha da viagem: pedidos concorrentes contam um depois do outro.
create extension if not exists pgrowlocks with schema extensions;
select is((select count(*)::int from extensions.pgrowlocks('private.ride_pool_trips') r join private.ride_pool_trips t on t.ctid=r.locked_row
   where t.id=pg_temp.id('c2d1')),0,'a partida nova ainda não está travada');
select tests.authenticate_as('provider_b');
select is(public.ride_pool_request('route_share','Jabaquara','Saúde',pg_temp.at(3,'08:00'),1,null,5,1000,pg_temp.id('lock'))->>'state','offered',
 'um pedido no corredor novo recebe proposta');
select tests.clear_authentication();
select is((select array_agg(m) from extensions.pgrowlocks('private.ride_pool_trips') r join private.ride_pool_trips t on t.ctid=r.locked_row
   cross join unnest(r.modes) m where t.id=pg_temp.id('c2d1')),array['For Update'],'e a reserva tomou a trava exclusiva da linha da viagem');
update private.ride_deployment set environment='live';
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_save_ride_pool_policy('Jabaquara',3,7000,3000,20,'ficticio-208b',now()+interval '6 months',true)$$,'P0001',
 'ride_registry_evidence_required','ao vivo a operação não liga política com referência de ensaio');
select is(public.admin_ride_pool_registry()->>'simulation','false','o cadastro ao vivo diz que não é ensaio');
select tests.clear_authentication();
update private.ride_deployment set environment='simulation';

-- ─── Exclusão de conta ─────────────────────────────────────────────────────────────────────
update public.profiles set deleted_at=now() where id=tests.uid('provider_a');
select is((select count(*)::int from private.ride_pool_requests where passenger_id=tests.uid('provider_a')),0,'a exclusão de conta apaga os pedidos da pessoa');
select is(pg_temp.taken(pg_temp.trip('a1')),2,'e devolve o assento à viagem');
select is((select count(*)::int from private.ride_pool_events where actor_id=tests.uid('provider_a')),0,'e tira a identidade dos eventos');

select is((select count(*)::int from private.ride_payment_orders),(select orders from m208),'nenhuma ordem de pagamento foi criada');
select is((select count(*)::int from private.ride_financial_events),(select postings from m208),'nenhum lançamento financeiro foi criado');
select * from finish();
rollback;
