-- O17 etapa 6 · PAR-609: veículo autônomo de parceiro, só em ensaio com dados fictícios. Cadastro
-- do parceiro e das zonas; a pessoa confirma de forma explícita a viagem sem motorista ou recusa e
-- recebe a alternativa com motorista. Eventos do parceiro entram só pela chave de serviço, com id
-- idempotente e proteção contra fora de ordem. Ensaios: recusa do passageiro, limite da zona,
-- interrupção segura e recuperação assistida. Ao vivo nada habilita a modalidade. As janelas de
-- horário são montadas em torno do instante da transação, então nada depende da hora do dia.
begin;
select no_plan();
select tests.setup_fixture();
create temp table t(k text primary key,id uuid not null);
select set_config('t208e.legs',(select count(*) from public.ride_legs)::text,false);
grant all on t to authenticated,anon,service_role;
create function pg_temp.id(p text) returns uuid language sql stable as $$select id from t where k=p$$;
create function pg_temp.key(p text) returns uuid language sql immutable as $$select md5('208e:'||p)::uuid$$;
create function pg_temp.audits(p_action text,p_entity text) returns int language sql stable security definer as
 $$select count(*)::int from public.audit_log where action=p_action and entity_id=p_entity$$;
create function pg_temp.trip(p text) returns private.ride_av_trips language sql stable security definer as
 $$select x from private.ride_av_trips x where x.id=pg_temp.id(p)$$;
grant execute on function pg_temp.id(text),pg_temp.key(text),pg_temp.audits(text,text),pg_temp.trip(text) to authenticated,anon,service_role;
-- The zone hours as a window around the transaction instant, in São Paulo wall time.
create function pg_temp.hours(p_from interval,p_until interval) returns void language sql as $$
 update private.ride_av_zones set open_from=((now()+p_from) at time zone 'America/Sao_Paulo')::time,
   open_until=((now()+p_until) at time zone 'America/Sao_Paulo')::time where id=md5('ride_av:zone:ensaio')::uuid
$$;
-- A trip asked by a passenger; its id is kept under the label.
create function pg_temp.ask(p_user text,p_label text,p_origin text default 'Saúde',p_dest text default 'Vila Mariana') returns text language plpgsql as $$
declare r jsonb;
begin
 perform tests.authenticate_as(p_user);
 r:=public.ride_av_request(p_origin,p_dest,null,pg_temp.key(p_label));
 insert into t values(p_label,(r->>'id')::uuid) on conflict(k) do nothing;
 perform tests.clear_authentication();
 return r->>'state';
end $$;
create function pg_temp.confirm(p_user text,p_label text,p_key text) returns text language plpgsql as $$
declare r text;
begin
 perform tests.authenticate_as(p_user);
 r:=public.ride_av_confirm(pg_temp.id(p_label),true,pg_temp.key(p_key))->>'state';
 perform tests.clear_authentication();
 return r;
end $$;
-- A partner event through the service key; answers the outcome.
create function pg_temp.ev(p_label text,p_event text,p_kind text,p_seconds int,p_note text default null) returns text language plpgsql as $$
declare r text;
begin
 perform tests.authenticate_service();
 r:=public.ride_av_partner_event(md5('ride_av:partner:ensaio')::uuid,p_event,pg_temp.id(p_label),p_kind,now()+make_interval(secs=>p_seconds),p_note)->>'outcome';
 perform tests.clear_authentication();
 return r;
end $$;

-- ─── Superfície ─────────────────────────────────────────────────────────────────────────────
select is((select operational||':'||flow from private.ride_modalities where code='autonomous'),'true:av','o veículo autônomo ganha fluxo operacional próprio');
select is((select status||':'||coalesce(authorization_ref,'-')||':'||coalesce(valid_until::text,'-') from private.ride_market_modalities
 where environment='live' and modality='autonomous'),'inventory:-:-','ao vivo o veículo autônomo segue em inventário, sem linha de autorização');
select is((select status||':'||authorization_ref||':'||(valid_until='infinity') from private.ride_market_modalities
 where environment='simulation' and modality='autonomous'),'pilot:ficticio-o17-e6c:true','o ensaio recebe piloto fictício para o veículo autônomo');
select ok((select note like 'Ensaio com dados fictícios%' from private.ride_market_modalities where environment='simulation' and modality='autonomous'),
 'a nota do ensaio diz que os dados são fictícios');
select is((select count(*)::int from private.ride_av_partners where environment='live'),0,'nenhum parceiro do ambiente real é semeado');
select is((select count(*)::int from private.ride_av_partners where environment='simulation' and contract_ref like 'ficticio%'
 and insurance_ref like 'ficticio%' and authorization_ref like 'ficticio%'),1,'o ensaio tem um parceiro fictício');
select is((select areas from private.ride_av_zones where id=md5('ride_av:zone:ensaio')::uuid),array['Saúde','Vila Mariana'],'a zona de ensaio cobre duas áreas');
select is((select count(*)::int from pg_proc p where p.pronamespace='public'::regnamespace
   and p.proname in ('ride_av_zones','ride_av_request','ride_av_confirm','ride_av_decline','ride_av_trip','ride_av_my_trips',
     'admin_ride_av_registry','admin_save_ride_av_partner','admin_save_ride_av_zone','admin_ride_av_rehearse_event','admin_resolve_ride_av_support')
   and has_function_privilege('authenticated',p.oid,'execute') and not has_function_privilege('anon',p.oid,'execute')
   and not has_function_privilege('service_role',p.oid,'execute') and p.prosecdef and p.proconfig @> array['search_path=""']),11,
 'as onze RPCs de pessoa são só de pessoa autenticada, com search_path vazio');
select ok((select has_function_privilege('service_role',p.oid,'execute') and not has_function_privilege('authenticated',p.oid,'execute')
   and not has_function_privilege('anon',p.oid,'execute') and p.proconfig @> array['search_path=""']
 from pg_proc p where p.pronamespace='public'::regnamespace and p.proname='ride_av_partner_event'),'o evento do parceiro é só da chave de serviço');
select is((select count(*)::int from pg_proc p where p.pronamespace='private'::regnamespace and p.proname like 'ride_av%'
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('service_role',p.oid,'execute'))),0,
 'nenhum auxiliar privado do veículo autônomo é executável pelas funções da API');
select is((select count(*)::int from pg_class c where c.relnamespace='private'::regnamespace and c.relname like 'ride_av%' and c.relkind='r' and c.relrowsecurity
   and not has_table_privilege('authenticated',c.oid,'select') and not has_table_privilege('anon',c.oid,'select')
   and not has_table_privilege('service_role',c.oid,'select')),6,'as seis tabelas do veículo autônomo têm RLS e nenhuma leitura direta');
select is((select count(*)::int from pg_constraint k join pg_class c on c.oid=k.conrelid where c.relnamespace='private'::regnamespace and c.relname like 'ride_av%'
   and k.contype='f' and k.confrelid in ('public.ride_drivers'::regclass,'public.ride_legs'::regclass)),0,
 'a frota do parceiro não usa o cadastro nem o dossiê de motoristas da rede, nem trechos de corrida');
select throws_ok($$insert into private.ride_av_partners(id,environment,name,technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,valid_until,enabled)
 values(gen_random_uuid(),'live','Frota real','Parceiro','CONTRATO-1','ficticio-seguro','AUT-1','Central',now()+interval '30 days',true)$$,'23514',null,
 'parceiro ligado ao vivo com seguro de ensaio é recusado pela tabela');
select throws_ok($$insert into private.ride_av_partners(id,environment,name,technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,valid_until,enabled)
 values(gen_random_uuid(),'live','Frota real','Parceiro','CONTRATO-1','APOL-1','AUT-1','Central','infinity',true)$$,'23514',null,
 'parceiro ligado ao vivo sem validade finita é recusado pela tabela');

-- ─── Ambiente real: a modalidade segue recusada ────────────────────────────────────────────
update private.ride_deployment set environment='live';
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='live';
insert into private.ride_market_areas(environment,market,area) values('live','sao-paulo','Área real 208e'),('live','sao-paulo','Outra área real 208e');
insert into private.ride_area_authorizations(area,legal_ref,privacy_ref,ops_ref,until_at,quote_enabled,dispatch_enabled,monetization_enabled)
 values('Área real 208e','LEG-208e','PRI-208e','OPS-208e',now()+interval '30 days',true,true,true),
   ('Outra área real 208e','LEG-208e','PRI-208e','OPS-208e',now()+interval '30 days',true,true,true);
insert into private.ride_av_partners(id,environment,name,technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,valid_until,enabled)
 values(pg_temp.key('live_partner'),'live','Frota real 208e','Parceiro 208e','CONTRATO-208e','APOL-208e','AUT-208e','Central 208e',now()+interval '60 days',true);
insert into private.ride_av_zones(id,environment,partner_id,name,areas,conditions,fare_cents)
 values(pg_temp.key('live_zone'),'live',pg_temp.key('live_partner'),'Zona real',array['Área real 208e','Outra área real 208e'],'Sem chuva',3000);
select is(private.ride_modality_issue('live','autonomous','Área real 208e','Outra área real 208e',now()+interval '2 hours'),'not_authorized',
 'ao vivo o veículo autônomo segue recusado mesmo com parceiro, zona e áreas reais');
select tests.authenticate_as('client_a');
select is((public.ride_av_zones()->>'available')::boolean,false,'ao vivo o veículo autônomo aparece indisponível');
select throws_ok($$select public.ride_av_request('Área real 208e','Outra área real 208e',null,gen_random_uuid())$$,'P0001','ride_modality_unavailable',
 'ao vivo o pedido é recusado pela porta de modalidades');
select throws_ok($$select public.ride_request_modality('autonomous','Área real 208e','Outra área real 208e')$$,'P0001','ride_modality_unavailable',
 'ao vivo a porta única de modalidades recusa o veículo autônomo');
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_save_ride_av_partner(%L,'Outra frota','Parceiro','ficticio-contrato','APOL-2','AUT-2','Central',now()+interval '30 days',true)$$,
 gen_random_uuid()),'P0001','ride_registry_evidence_required','ao vivo o parceiro não é ligado com contrato de ensaio');
select throws_ok(format($$select public.admin_save_ride_av_partner(%L,'Outra frota','Parceiro','CONTRATO-2','APOL-2','AUT-2','Central','infinity',true)$$,
 gen_random_uuid()),'P0001','ride_registry_evidence_required','ao vivo o parceiro não é ligado sem validade finita');
select throws_ok(format($$select public.admin_ride_av_rehearse_event(%L,'accepted','x-1')$$,gen_random_uuid()),'P0001','not_allowed',
 'ao vivo o financeiro não faz o papel do parceiro');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_av_trips),0,'nenhuma viagem nasce ao vivo');
update private.ride_deployment set environment='simulation';

-- ─── Permissões ─────────────────────────────────────────────────────────────────────────────
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
select pg_temp.hours(interval '-1 hour',interval '3 hours');
select tests.authenticate_anon();
select throws_ok($$select public.ride_av_zones()$$,'42501',null,'visitante anônimo não lista zonas');
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())$$,'42501',null,'visitante anônimo não pede viagem');
select throws_ok($$select public.ride_av_partner_event(gen_random_uuid(),'e-1',gen_random_uuid(),'accepted',now())$$,'42501',null,
 'visitante anônimo não envia evento do parceiro');
select throws_ok($$select public.admin_ride_av_registry()$$,'42501',null,'visitante anônimo não lê o cadastro');
select tests.authenticate_service();
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())$$,'42501',null,'a chave de serviço não pede viagem em nome de pessoa');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_av_partner_event(md5('ride_av:partner:ensaio')::uuid,'e-1',gen_random_uuid(),'accepted',now())$$,'42501',null,
 'a pessoa não envia evento em nome do parceiro');
select throws_ok($$select public.admin_ride_av_registry()$$,'P0001','not_allowed','cliente não lê o cadastro de parceiros');
select throws_ok(format($$select public.admin_save_ride_av_zone(%L,md5('ride_av:partner:ensaio')::uuid,'Zona x',array['Saúde'],null,null,'Sem chuva',null,1000,true)$$,
 gen_random_uuid()),'P0001','not_allowed','cliente não cadastra zona');
select throws_ok($$select * from private.ride_av_trips$$,'42501',null,'cliente não lê a tabela de viagens');
select tests.clear_authentication();

-- ─── Cadastro no ensaio ─────────────────────────────────────────────────────────────────────
select tests.authenticate_as('admin');
select is((public.admin_save_ride_av_partner(pg_temp.key('p2'),' Frota dois ','Parceiro dois','ficticio-208e','ficticio-208e-seguro','ficticio-208e-aut',
 'Central 208e',now()+interval '1 year',false))->>'name','Frota dois','o financeiro cadastra outro parceiro fictício');
select is((public.admin_save_ride_av_partner(pg_temp.key('p2'),'Frota dois','Parceiro dois','ficticio-208e','ficticio-208e-seguro','ficticio-208e-aut',
 'Central 208e',now()+interval '1 year',false))->>'id',pg_temp.key('p2')::text,'repetir o cadastro devolve o mesmo parceiro');
select is(pg_temp.audits('ride.av_partner_saved',pg_temp.key('p2')::text),1,'a repetição idêntica não grava outra auditoria');
select throws_ok(format($$select public.admin_save_ride_av_partner(%L,'Frota dois','P','ficticio','ficticio','ficticio','Central','infinity',true)$$,gen_random_uuid()),
 'P0001','ride_registry_duplicate','dois parceiros com o mesmo nome são recusados');
select throws_ok(format($$select public.admin_save_ride_av_zone(%L,%L,'Zona fora',array['Fora da praça'],null,null,'Sem chuva',null,1000,true)$$,
 gen_random_uuid(),pg_temp.key('p2')),'P0001','invalid_input','a zona só cobre áreas da praça');
select throws_ok(format($$select public.admin_save_ride_av_zone(%L,%L,'Zona hora',array['Saúde'],time '08:00',null,'Sem chuva',null,1000,true)$$,
 gen_random_uuid(),pg_temp.key('p2')),'P0001','invalid_input','o horário da zona tem início e fim');
select is((public.admin_save_ride_av_zone(pg_temp.key('z2'),pg_temp.key('p2'),'Zona dois',array['Jabaquara','Saúde','Saúde'],time '22:00',time '06:00',
 'Só com tempo seco',null,1800,true))->'areas','["Jabaquara","Saúde"]'::jsonb,'a zona guarda a lista de áreas sem repetição');
select is(pg_temp.audits('ride.av_zone_saved',pg_temp.key('z2')::text),1,'o cadastro da zona é auditado');
select is(jsonb_array_length(public.admin_ride_av_registry()->'partners'),2,'o financeiro vê os parceiros do ensaio');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select is((select count(*)::int from jsonb_array_elements(public.ride_av_zones()->'zones')),1,'a zona de parceiro desligado não aparece para a pessoa');
select is((public.ride_av_zones()->>'available')::boolean,true,'no ensaio o veículo autônomo aparece disponível');
select tests.clear_authentication();

-- ─── Ensaio 1: limite da zona e do horário ─────────────────────────────────────────────────
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_av_request('Saúde','Jabaquara',null,gen_random_uuid())$$,'P0001','ride_av_outside_zone',
 'destino fora da zona autorizada é recusado');
select throws_ok($$select public.ride_av_request('Saúde','Fora da praça',null,gen_random_uuid())$$,'P0001','ride_modality_unavailable',
 'destino fora da praça é recusado pela porta de modalidades');
select throws_ok($$select public.ride_av_request('Saúde','Saúde',null,gen_random_uuid())$$,'P0001','invalid_input','origem igual ao destino é recusada');
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',now()+interval '30 days',gen_random_uuid())$$,'P0001','invalid_input',
 'pedido para mais de sete dias à frente é recusado');
select tests.clear_authentication();
select pg_temp.hours(interval '2 hours',interval '4 hours');
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())$$,'P0001','ride_av_outside_hours',
 'pedido fora do horário da zona é recusado');
select tests.clear_authentication();
select pg_temp.hours(interval '-1 hour',interval '3 hours');
update private.ride_av_zones set paused_reason='Chuva forte informada pelo parceiro (ensaio)' where id=md5('ride_av:zone:ensaio')::uuid;
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())$$,'P0001','ride_av_conditions_unmet',
 'condição fora do envelope suspende a zona');
select tests.clear_authentication();
update private.ride_av_zones set paused_reason=null where id=md5('ride_av:zone:ensaio')::uuid;
select is((select count(*)::int from private.ride_av_trips),0,'nenhuma viagem nasce de pedido recusado');

-- ─── Ensaio 2: recusa do passageiro e alternativa com motorista ────────────────────────────
select is(pg_temp.ask('client_a','refuse'),'awaiting_confirmation','o pedido dentro da zona espera a confirmação explícita');
select is(pg_temp.ask('client_a','refuse'),'awaiting_confirmation','repetir o pedido com a mesma chave devolve a mesma viagem');
select is((select count(*)::int from private.ride_av_trips where passenger_id=tests.uid('client_a')),1,'a repetição não cria outra viagem');
select tests.authenticate_as('client_a');
select throws_ok(format($$select public.ride_av_request('Saúde','Vila Mariana',now()+interval '1 hour',%L)$$,pg_temp.key('refuse')),'P0001','idempotency_conflict',
 'a mesma chave com outro horário é conflito');
select is((public.ride_av_trip(pg_temp.id('refuse'))->>'driver_on_board')::boolean,false,'a viagem diz que não há motorista a bordo');
select is((public.ride_av_trip(pg_temp.id('refuse'))->'partner'->>'insurance_ref'),'ficticio-o17-e6c-seguro','a viagem mostra o seguro do parceiro');
select is((public.ride_av_trip(pg_temp.id('refuse'))->>'fare_cents')::int,2500,'a tarifa fictícia é registrada em centavos');
select throws_ok(format($$select public.ride_av_confirm(%L,false,gen_random_uuid())$$,pg_temp.id('refuse')),'P0001','ride_av_confirmation_required',
 'sem o aceite explícito de viagem sem motorista não há confirmação');
select is((public.ride_av_decline(pg_temp.id('refuse'),'Prefiro motorista',pg_temp.key('refuse-d')))->>'state','declined','a pessoa recusa o veículo autônomo');
select is((public.ride_av_decline(pg_temp.id('refuse'),'Prefiro motorista',pg_temp.key('refuse-d')))->>'state','declined','repetir a recusa devolve a mesma resposta');
select throws_ok(format($$select public.ride_av_decline(%L,'Outro motivo',%L)$$,pg_temp.id('refuse'),pg_temp.key('refuse-d')),'P0001','idempotency_conflict',
 'a mesma chave de recusa com outro motivo é conflito');
select is(public.ride_av_trip(pg_temp.id('refuse'))->'alternative'->>'kind','driver','a recusa oferece a alternativa com motorista');
select is((public.ride_av_trip(pg_temp.id('refuse'))->'alternative'->>'available')::boolean,true,'a alternativa com motorista segue o caminho normal de cotação');
select is(public.ride_av_trip(pg_temp.id('refuse'))->'alternative'->>'origin','Saúde','a alternativa leva a mesma origem');
select throws_ok(format($$select public.ride_av_confirm(%L,true,gen_random_uuid())$$,pg_temp.id('refuse')),'P0001','ride_av_state_invalid',
 'viagem recusada não é confirmada depois');
select tests.clear_authentication();
select is(pg_temp.ev('refuse','r-1','accepted',1),'closed','evento do parceiro em viagem recusada é registrado e não aplicado');
select is((pg_temp.trip('refuse')).state,'declined','a viagem recusada continua recusada');
select is(pg_temp.ask('client_a','expire'),'awaiting_confirmation','outro pedido espera confirmação');
select is(pg_temp.ev('expire','x-1','accepted',1),'not_confirmed','o parceiro não move viagem que a pessoa não confirmou');
update private.ride_av_trips set confirm_by=now()-interval '1 second' where id=pg_temp.id('expire');
select tests.authenticate_as('client_a');
select throws_ok(format($$select public.ride_av_confirm(%L,true,gen_random_uuid())$$,pg_temp.id('expire')),'P0001','requote_required',
 'confirmação depois do prazo pede novo pedido');
select tests.authenticate_as('client_b');
select throws_ok(format($$select public.ride_av_trip(%L)$$,pg_temp.id('refuse')),'P0001','not_allowed','outra pessoa não lê a viagem');
select throws_ok(format($$select public.ride_av_confirm(%L,true,gen_random_uuid())$$,pg_temp.id('expire')),'P0001','not_allowed','outra pessoa não confirma a viagem');
select throws_ok(format($$select public.ride_av_decline(%L,null,gen_random_uuid())$$,pg_temp.id('expire')),'P0001','not_allowed','outra pessoa não recusa a viagem');
select is(public.ride_av_my_trips(),'[]'::jsonb,'outra pessoa não vê as viagens da primeira');
select tests.clear_authentication();

-- ─── Ensaio 3: interrupção segura e recuperação assistida ──────────────────────────────────
select is(pg_temp.ask('client_a','stop'),'awaiting_confirmation','pedido para o ensaio de interrupção');
select is(pg_temp.confirm('client_a','stop','stop-c'),'confirmed','a pessoa confirma a viagem sem motorista');
select is(pg_temp.confirm('client_a','stop','stop-c'),'confirmed','repetir a confirmação devolve a mesma resposta');
select is(pg_temp.ev('stop','s-1','accepted',1),'applied','o parceiro aceita');
select is(pg_temp.ev('stop','s-1','accepted',1),'applied','o mesmo evento repetido devolve o mesmo resultado');
select is((select count(*)::int from private.ride_av_events where trip_id=pg_temp.id('stop')),1,'a repetição não grava outro evento');
select tests.authenticate_service();
select throws_ok(format($$select public.ride_av_partner_event(md5('ride_av:partner:ensaio')::uuid,'s-1',%L,'arriving',now()+interval '1 second')$$,pg_temp.id('stop')),
 'P0001','idempotency_conflict','o mesmo id de evento com outro conteúdo é conflito');
select throws_ok(format($$select public.ride_av_partner_event(%L,'s-x',%L,'arriving',now()+interval '1 second')$$,pg_temp.key('p2'),pg_temp.id('stop')),
 'P0001','not_allowed','outro parceiro não move a viagem');
select throws_ok(format($$select public.ride_av_partner_event(md5('ride_av:partner:ensaio')::uuid,'s-y',%L,'teleport',now())$$,pg_temp.id('stop')),
 'P0001','invalid_input','tipo de evento desconhecido é recusado');
select tests.clear_authentication();
select is(pg_temp.ev('stop','s-3','in_trip',30),'applied','o veículo inicia a viagem (evento chega antes do de chegada)');
select is(pg_temp.ev('stop','s-2','arriving',10),'stale','o evento de chegada atrasado é registrado e não aplicado');
select is((pg_temp.trip('stop')).state,'in_trip','o evento fora de ordem não faz a viagem voltar');
select is(pg_temp.ev('stop','s-4','assisted_recovery',40),'ignored','recuperação assistida sem parada segura não é aplicada');
select is(pg_temp.ev('stop','s-5','safe_stop',50,'Obstáculo na via (ensaio)'),'applied','o veículo faz parada segura');
select is((select count(*)::int from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id
 where c.trip_id=pg_temp.id('stop') and s.kind='ride_av_remote_support' and s.resolved_at is null),1,'a parada segura abre atendimento humano remoto');
select tests.authenticate_as('client_a');
select is(public.ride_av_trip(pg_temp.id('stop'))->'support'->>'channel','Central remota de ensaio (dados fictícios)','a pessoa vê o canal de suporte remoto');
select is(public.ride_av_trip(pg_temp.id('stop'))->'alternative'->>'kind','driver','na parada segura a pessoa vê a alternativa com motorista');
select tests.clear_authentication();
select is(pg_temp.ev('stop','s-6','assisted_recovery',60),'applied','a central faz a recuperação assistida');
select is(pg_temp.ev('stop','s-7','safe_stop',55),'stale','parada antiga chegando depois não reabre o caso');
select is(pg_temp.ev('stop','s-8','completed',70),'applied','a viagem termina depois da recuperação');
select is(pg_temp.ev('stop','s-9','in_trip',80),'closed','evento depois do fim é registrado e não aplicado');
select tests.authenticate_as('client_a');
select is((select string_agg(e->>'kind',',') from jsonb_array_elements(public.ride_av_trip(pg_temp.id('stop'))->'events') e),
 'accepted,in_trip,safe_stop,assisted_recovery,completed','a linha do tempo mostra só os eventos aplicados, em ordem');
select throws_ok(format($$select public.ride_av_decline(%L,null,gen_random_uuid())$$,pg_temp.id('stop')),'P0001','ride_av_state_invalid','viagem encerrada não é recusada');
select tests.clear_authentication();
-- Encerrar pelo painel dedicado segue a regra da fila geral: só quem está de plantão (DD131).
select tests.create_user('support_backup_208e');
insert into public.admins(user_id) values(tests.uid('support_backup_208e'));
insert into private.ride_pilot(id,period,approved_ref,budget_cents) values(md5('208e:pilot')::uuid,tstzrange(now()-interval '3 hours',now()+interval '1 day'),'fixture-208e',10000);
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_resolve_ride_av_support(%L,'assisted')$$,pg_temp.id('stop')),'P0001','ride_support_off_duty','fora do plantão o admin não encerra a parada segura');
select tests.clear_authentication();
insert into private.ride_coverage(id,pilot,period,lead_id,backup_id) values(md5('208e:coverage')::uuid,md5('208e:pilot')::uuid,
 tstzrange(now()-interval '2 hours',now()+interval '2 hours'),tests.uid('admin'),tests.uid('support_backup_208e'));
insert into private.ride_support_channels values(md5('208e:coverage')::uuid,'email','plantao@example.test','Equipe de ensaio','TEST-208e');
select tests.authenticate_as('admin');
select throws_ok(format($$select public.admin_resolve_ride_av_support(%L,'fixed')$$,pg_temp.id('stop')),'P0001','invalid_input','código de atendimento desconhecido é recusado');
select is(public.admin_resolve_ride_av_support(pg_temp.id('stop'),'assisted')->'support'->>'code','assisted','o atendimento remoto é encerrado como assistido');
select is(public.admin_resolve_ride_av_support(pg_temp.id('stop'),'assisted')->'support'->>'code','assisted','encerrar de novo com o mesmo código devolve a viagem');
select throws_ok(format($$select public.admin_resolve_ride_av_support(%L,'escalated')$$,pg_temp.id('stop')),'P0001','ride_support_closed','atendimento encerrado não muda de código');
select is(pg_temp.audits('ride.av_support_resolved',pg_temp.id('stop')::text),1,'o encerramento é auditado uma vez');
select tests.clear_authentication();

-- ─── Ensaio 4: a pessoa sai na parada segura, pelo papel de parceiro do ensaio ─────────────
select is(pg_temp.ask('client_a','leave'),'awaiting_confirmation','pedido para o ensaio de saída');
select is(pg_temp.confirm('client_a','leave','leave-c'),'confirmed','confirmada');
select tests.authenticate_as('admin');
select is(public.admin_ride_av_rehearse_event(pg_temp.id('leave'),'in_trip','l-1')->>'state','in_trip','no ensaio o financeiro faz o papel do parceiro');
select is(public.admin_ride_av_rehearse_event(pg_temp.id('leave'),'in_trip','l-1')->'last_event'->>'replay','true','o mesmo evento de ensaio é repetição');
select is(public.admin_ride_av_rehearse_event(pg_temp.id('leave'),'safe_stop','l-2','Sensor (ensaio)')->>'state','safe_stop','parada segura de ensaio');
select is(pg_temp.audits('ride.av_rehearsal_event',pg_temp.id('leave')::text),2,'cada evento de ensaio é auditado uma vez');
select tests.authenticate_as('client_a');
select is(public.ride_av_decline(pg_temp.id('leave'),'Quero sair aqui',pg_temp.key('leave-d'))->>'declined_from','safe_stop','a pessoa sai na parada segura');
select is((public.ride_av_trip(pg_temp.id('leave'))->'alternative'->>'available')::boolean,true,'e recebe a alternativa com motorista');
select is(jsonb_array_length(public.ride_av_my_trips()),4,'a pessoa vê as próprias viagens');
select tests.clear_authentication();
select is((select count(*)::text from public.ride_legs),current_setting('t208e.legs'),
 'nenhum trecho de corrida nem motorista da rede é criado para a frota do parceiro');

-- ─── Eventos fora de ordem: a parada segura e o fim nunca se perdem ───────────────────────
select is(pg_temp.ask('client_b','oo-stop'),'awaiting_confirmation','pedido para o ensaio de parada adiantada');
select is(pg_temp.confirm('client_b','oo-stop','oo-stop-c'),'confirmed','confirmada');
select is(pg_temp.ev('oo-stop','a-2','safe_stop',50,'Obstáculo (ensaio)'),'applied','a parada segura que chega antes do início da viagem é aplicada');
select is(pg_temp.ev('oo-stop','a-1','in_trip',30),'stale','o início da viagem, mais antigo, chega depois e não desfaz a parada');
select is((pg_temp.trip('oo-stop')).state,'safe_stop','a viagem fica na parada segura');
select is((select count(*)::int from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id
 where c.trip_id=pg_temp.id('oo-stop') and s.resolved_at is null),1,'e o atendimento humano remoto é aberto');
select is(pg_temp.ev('oo-stop','a-2','safe_stop',50,'Obstáculo (ensaio)'),'applied','a repetição da parada responde aplicada');
select is(pg_temp.ev('oo-stop','a-3','completed',90),'applied','depois da parada o parceiro pode encerrar a viagem');
select is(pg_temp.ask('client_b','oo-end'),'awaiting_confirmation','pedido para o ensaio de fim adiantado');
select is(pg_temp.confirm('client_b','oo-end','oo-end-c'),'confirmed','confirmada');
select is(pg_temp.ev('oo-end','b-3','completed',70),'applied','o fim que chega antes do início da viagem é aplicado');
select is(pg_temp.ev('oo-end','b-2','in_trip',30),'closed','o início atrasado não reabre a viagem');
select is((pg_temp.trip('oo-end')).state,'completed','a viagem termina, sem ficar presa em viagem');
select is(pg_temp.ev('oo-end','b-3','completed',70),'applied','a nova tentativa do parceiro responde o mesmo');
select is(pg_temp.ev('oo-stop','a-4','in_trip',95),'closed','nada move uma viagem encerrada');

-- ─── Portão fechado ────────────────────────────────────────────────────────────────────────
update private.ride_network set module_enabled=false where environment='simulation';
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_av_zones()$$,'P0001','ride_feature_disabled','com o módulo fechado não há zonas');
select throws_ok($$select public.ride_av_request('Saúde','Vila Mariana',null,gen_random_uuid())$$,'P0001','ride_feature_disabled','com o módulo fechado não há pedido');
select tests.clear_authentication();

select * from finish();
rollback;
