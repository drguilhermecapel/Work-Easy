-- PAR-507 postpaid collection: real RPC journeys, all fictitious and rolled back.
-- PAR-507 (O17 etapa 5): fatura mensal por centro de custo, contestação por item e exportação,
-- sobre 20261127110505. Dados fictícios, sem rede. As competências são relativas ao mês corrente
-- de São Paulo: M = três meses atrás, M+1 = dois meses atrás, M+2 = mês passado. Os eventos da
-- etapa 4 nascem agora e o roteiro os reposiciona nesses meses, então nada depende do dia em que
-- o teste roda.
begin;
select no_plan();
select tests.setup_fixture();
-- Runs one expression and answers its value, or {"error": code} when it raises, so a refused call is a failed assertion and not an aborted file.
create function pg_temp.attempt(p_sql text) returns jsonb language plpgsql as $f$
declare r jsonb;
begin
 execute 'select to_jsonb(('||p_sql||'))' into r;
 return r;
exception when others then return jsonb_build_object('error',sqlerrm);
end $f$;
grant execute on function pg_temp.attempt(text) to authenticated,anon,service_role;
update private.ride_network set module_enabled=true,quote_enabled=true,dispatch_enabled=true where environment='simulation';
create temp table t(k text primary key,v text not null);
grant select,insert on t to authenticated,anon;
grant select on t to service_role;
create function pg_temp.g(p text) returns text language sql stable as $$select t.v from t where t.k=p$$;
create function pg_temp.u(p text) returns uuid language sql stable as $$select t.v::uuid from t where t.k=p$$;
create function pg_temp.n(p text) returns int language sql stable as $$select t.v::int from t where t.k=p$$;
create function pg_temp.d(p text) returns date language sql stable as $$select t.v::date from t where t.k=p$$;
create function pg_temp.trip() returns jsonb language sql immutable as $$select '[{"origin":"Saúde","destination":"Jabaquara","payer":"passenger"}]'::jsonb$$;
grant execute on function pg_temp.g(text),pg_temp.u(text),pg_temp.n(text),pg_temp.d(text),pg_temp.trip() to authenticated,anon;
-- Atalhos do roteiro, executados como dono do teste.
-- Meio-dia (São Paulo) de um dia da competência guardada em t.
create function pg_temp.noon(p_month text,p_day int) returns timestamptz language sql stable as $$
 select ((pg_temp.d(p_month)+(p_day-1))::timestamp+interval '12 hours') at time zone 'America/Sao_Paulo'$$;
create function pg_temp.save_program(p_key text,p_account text,p_label text,p_budget int,p_value int,p_excess text) returns void language plpgsql as $$
begin
 insert into t values(p_key,gen_random_uuid()::text);
 perform tests.authenticate_as('admin');
 perform public.admin_save_ride_voucher_program(pg_temp.u(p_key),pg_temp.u(p_account),p_label,p_budget,p_value,null,null,null,null,
   now()-interval '1 hour',now()+interval '10 days',p_excess,false,'ficticio-o17-e5 verba','ficticio-o17-e5 contrato',true);
 perform tests.clear_authentication();
end $$;
-- Viagem pelo perfil profissional: cotação, aceite, conclusão e uso do voucher (quando há forma de pagamento).
create function pg_temp.work_trip(p_key text,p_user text,p_program text,p_cc text,p_method text,p_legs jsonb default null) returns void language plpgsql as $$
declare v jsonb; leg uuid;
begin
 perform tests.authenticate_as(p_user);
 v:=public.ride_quote_funded(gen_random_uuid(),null,coalesce(p_legs,pg_temp.trip()),pg_temp.u(p_program),pg_temp.u(p_cc));
 perform public.ride_consent((v->>'id')::uuid,true);
 perform tests.clear_authentication();
 select l.id into strict leg from public.ride_legs l where l.source_quote_id=(v->>'id')::uuid;
 insert into t values('l_'||p_key,leg::text);
 if p_method is null then return; end if;
 update public.ride_legs set driver_id=tests.uid('provider_c'),status='completed' where id=leg;
 perform tests.authenticate_as(p_user);
 insert into t select 'o_'||p_key,public.ride_redeem_voucher(leg,p_method)->>'order_id';
 perform tests.clear_authentication();
end $$;
-- O instante em que o dinheiro se moveu, para simular competências passadas.
create function pg_temp.move(p_order text,p_action text,p_at timestamptz) returns void language sql as $$
 update private.ride_order_events set at=p_at where order_id=pg_temp.u(p_order) and action=p_action$$;
create function pg_temp.frozen(p_invoice text) returns text language sql stable as $$
 select (select to_jsonb(i)::text from private.ride_invoices i where i.id=pg_temp.u(p_invoice))
   ||(select jsonb_agg(to_jsonb(l) order by l.id)::text from private.ride_invoice_lines l where l.invoice_id=pg_temp.u(p_invoice))$$;
-- O livro da etapa 4 para as mesmas operações das linhas cobradas de uma fatura.
create function pg_temp.ledger(p_invoice text) returns bigint language sql stable as $$
 select sum(fe.benefit_delta) from private.ride_invoice_lines l join private.ride_order_events ev on ev.id=l.event_id
 join private.ride_financial_events fe on fe.leg_id=l.leg_id and fe.operation_id=ev.operation_id and fe.benefit_delta<>0
 where l.invoice_id=pg_temp.u(p_invoice) and l.billable$$;
insert into public.ride_drivers(id,environment,vehicle,status,valid_until,reviewed_by,online)
 values(tests.uid('provider_c'),'simulation','sedan','approved',private.sp_date(now())+30,tests.uid('admin'),true);
insert into private.ride_method_releases(environment,origin,destination,method,evidence_ref,validity,card_brands,acquirer_profile_ref)
 select 'simulation','Saúde','Jabaquara',m,'ensaio 205c2',tstzrange(now()-interval '1 day',now()+interval '1 day'),
  case when m='card' then array['VISA'] else '{}'::text[] end,case when m='card' then 'conta hospedada TESTE' end from unnest(array['card','pix','benefit']) m;
insert into t select 'c',private.ride_month(now())::text;
insert into t select 'm',(pg_temp.d('c')-interval '3 months')::date::text;
insert into t select 'n',(pg_temp.d('c')-interval '2 months')::date::text;
insert into t select 'l',(pg_temp.d('c')-interval '1 month')::date::text;
insert into t select 'p',(pg_temp.d('c')-interval '4 months')::date::text;

-- Tarifa de referência do trecho, lida de uma cotação comum.
select tests.authenticate_as('provider_c');
insert into t select 'x',public.ride_quote(gen_random_uuid(),null,null,pg_temp.trip())->>'total_cents';
select tests.clear_authentication();
select ok(pg_temp.n('x')>1000,'a tarifa do ensaio permite voucher parcial e estorno parcial');
insert into t select 'part',(pg_temp.n('x')-500)::text;
insert into t select 'name_b',full_name from public.profiles where id=tests.uid('client_b');

-- Duas empresas conferidas pela operação; A tem dois centros de custo, um gestor e duas pessoas que viajam.
select tests.authenticate_as('client_a');
insert into t select 'org',public.ride_create_organization('Empresa de ensaio A',gen_random_uuid())::text;
insert into t select 'family',public.ride_create_family('Família de ensaio',10000,'pix',gen_random_uuid())::text;
select tests.authenticate_as('provider_d');
insert into t select 'org_b',public.ride_create_organization('Empresa de ensaio B',gen_random_uuid())::text;
select tests.authenticate_as('admin');
select ok(public.admin_verify_ride_account(pg_temp.u('org'),'ficticio-o17-e5 contrato A',now()+interval '30 days'),'a operação confere a empresa A');
select ok(public.admin_verify_ride_account(pg_temp.u('org_b'),'ficticio-o17-e5 contrato B',now()+interval '30 days'),'a operação confere a empresa B');
select tests.authenticate_as('client_a');
insert into t select 'cc1',public.ride_save_cost_center(pg_temp.u('org'),'VENDAS','Vendas',true)::text;
insert into t select 'cc2',public.ride_save_cost_center(pg_temp.u('org'),'VISITAS','Visitas técnicas',true)::text;
insert into t select 'inv_b',public.ride_invite_member(pg_temp.u('org'),'client_b@test.local','member',60,gen_random_uuid())->>'token';
insert into t select 'inv_pb',public.ride_invite_member(pg_temp.u('org'),'provider_b@test.local','member',60,gen_random_uuid())->>'token';
insert into t select 'inv_pa',public.ride_invite_member(pg_temp.u('org'),'provider_a@test.local','manager',60,gen_random_uuid())->>'token';
select tests.authenticate_as('client_b');
select is(public.ride_join_account(pg_temp.g('inv_b'),true),'accepted','colaboradora entra na empresa A');
select tests.authenticate_as('provider_b');
select is(public.ride_join_account(pg_temp.g('inv_pb'),true),'accepted','colaborador entra na empresa A');
select tests.authenticate_as('provider_a');
select is(public.ride_join_account(pg_temp.g('inv_pa'),true),'accepted','gestor entra na empresa A');
select tests.authenticate_as('provider_d');
insert into t select 'inv_e',public.ride_invite_member(pg_temp.u('org_b'),'provider_e@test.local','manager',60,gen_random_uuid())->>'token';
select tests.authenticate_as('provider_e');
select is(public.ride_join_account(pg_temp.g('inv_e'),true),'accepted','gestor entra na empresa B');
select tests.clear_authentication();
select pg_temp.save_program('p_main','org','Viagens a trabalho',pg_temp.n('x')*20,pg_temp.n('x')*2,'none');
select pg_temp.save_program('p_part','org','Voucher parcial',pg_temp.n('x')*20,pg_temp.n('part'),'rider');

insert into t values('contract',gen_random_uuid()::text);
insert into private.ride_org_billing_contracts(id,account_id,environment,customer,contract_ref,fiscal_ref,psp_ref,evidence_ref,due_days,credit_limit_cents,valid_until,enabled)
 values(pg_temp.u('contract'),pg_temp.u('org'),'simulation','cus_corporate','ficticio-o17-e5 verba','fiscal de ensaio','psp de ensaio','contrato de ensaio',15,pg_temp.n('x')*10,now()+interval '1 year',true);
select lives_ok($$insert into private.ride_voucher_program_billing(program_id,contract_id) values(pg_temp.u('p_main'),pg_temp.u('contract'))$$,
 'o programa sem vouchers pode ser contratado antes do primeiro compromisso');
insert into private.ride_voucher_program_billing values(pg_temp.u('p_part'),pg_temp.u('contract'));

select pg_temp.work_trip('1','client_b','p_main','cc1','pix');
select pg_temp.work_trip('2','provider_b','p_part','cc2','card');
select pg_temp.work_trip('3','client_b','p_main','cc1','pix');
select is((select count(*) from private.ride_voucher_billing where contract_id=pg_temp.u('contract')),3::bigint,'cada compromisso congela o contrato que já estava vinculado');
select throws_ok($$delete from private.ride_voucher_program_billing where program_id=pg_temp.u('p_main')$$,'P0001','ride_invoice_program_frozen','não se retira o contrato de um programa já usado');
select throws_ok($$update private.ride_org_billing_contracts set customer='cus_outro' where id=pg_temp.u('contract')$$,'P0001','ride_invoice_contract_frozen','trocar o cadastro não redireciona obrigações');
select throws_ok($$update private.ride_voucher_programs set funding_ref='nova verba' where id=pg_temp.u('p_main')$$,'P0001','ride_invoice_program_frozen','a referência de custeio permanece ligada ao contrato');

-- A completed, accepted benefit refund is a credit only in its own later month.
select tests.authenticate_as('client_b');
insert into t select 'case',public.ride_request_order_review(pg_temp.u('o_1'),400,'Estorno parcial de ensaio',gen_random_uuid())::text;
select tests.authenticate_as('admin');
select public.ride_decide_order_review(pg_temp.u('case'),true,'Conferido no ensaio');
select public.ride_refund_order_source(pg_temp.u('case'),'benefit',0,'ENSAIO-212C');
select tests.clear_authentication();
select pg_temp.move('o_1','benefit',pg_temp.noon('m',5));
select pg_temp.move('o_2','benefit',pg_temp.noon('m',6));
select pg_temp.move('o_1','benefit_refund',pg_temp.noon('n',5));
select pg_temp.move('o_3','benefit',pg_temp.noon('l',5));
select tests.authenticate_as('admin');
insert into t select 'i_m',public.admin_close_ride_invoice(pg_temp.u('org'),pg_temp.d('m'),gen_random_uuid())::text;
insert into t select 'i_n',public.admin_close_ride_invoice(pg_temp.u('org'),pg_temp.d('n'),gen_random_uuid())::text;
insert into t select 'i_l',public.admin_close_ride_invoice(pg_temp.u('org'),pg_temp.d('l'),gen_random_uuid())::text;
select tests.clear_authentication();
select is((select total_cents from private.ride_invoices where id=pg_temp.u('i_m')),(pg_temp.n('x')+pg_temp.n('part'))::bigint,'o demonstrativo cobra apenas vouchers; o complemento pessoal fica fora');
select is((select total_cents from private.ride_invoices where id=pg_temp.u('i_n')),-400::bigint,'a competência seguinte é só crédito do estorno');
insert into t select 'frozen',pg_temp.frozen('i_m');
insert into t select 'ledger_before',(select count(*) from private.ride_financial_events)::text;

select tests.authenticate_as('client_b');
select throws_ok($$select public.ride_open_invoice_payment(pg_temp.u('i_m'))$$,'P0001','not_allowed','quem só viaja não abre cobrança corporativa');
select tests.authenticate_as('provider_e');
select throws_ok($$select public.ride_open_invoice_payment(pg_temp.u('i_m'))$$,'P0001','not_allowed','gestor de outra empresa não abre nem recupera a cobrança');
select tests.authenticate_as('provider_a');
select throws_ok($$select public.admin_ride_invoice_collection(pg_temp.u('i_m'))$$,'P0001','not_allowed','gestor da empresa não ganha a consulta administrativa do PSP');
select is(public.ride_invoice(pg_temp.u('i_m'))#>>'{payment,status}','available','gestor lê disponibilidade da fatura contratada');
select throws_ok($$select public.ride_open_invoice_payment(pg_temp.u('i_l'))$$,'P0001','ride_invoice_period_order','não se pula o crédito de uma competência anterior');
select is(public.ride_open_invoice_payment(pg_temp.u('i_m'))->>'status','ready','gestor prepara a obrigação da empresa');
select is((public.ride_open_invoice_payment(pg_temp.u('i_m'))->>'amount_cents')::bigint,(pg_temp.n('x')+pg_temp.n('part'))::bigint,'repetir mantém o valor exato, sem complemento pessoal');
select is(public.ride_open_invoice_payment(pg_temp.u('i_n'))->>'status','credit','mês negativo não cria cobrança');
select is((public.ride_open_invoice_payment(pg_temp.u('i_n'))->>'credit_remaining')::int,400,'o crédito fica disponível uma vez para a próxima competência');
select is((public.ride_open_invoice_payment(pg_temp.u('i_l'))->>'amount_cents')::int,pg_temp.n('x')-400,'a próxima competência usa exatamente os 400 centavos');
select is((public.ride_open_invoice_payment(pg_temp.u('i_l'))->>'credit_remaining')::int,0,'repetir não deixa crédito para consumo duplo');
select tests.clear_authentication();
select is((select count(*) from private.ride_invoice_collections where account_id=pg_temp.u('org')),3::bigint,'uma única obrigação ou crédito por fatura');
select is(pg_temp.frozen('i_m'),pg_temp.g('frozen'),'a cobrança não altera nenhuma linha da fatura fechada');
select is((select count(*) from private.ride_financial_events),pg_temp.n('ledger_before')::bigint,'nenhum pagamento ou repasse de viagem é duplicado');
select is((select due_date from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),private.sp_date(now())+15,'vencimento contratado é congelado em São Paulo');

-- The processor bridge is isolated from signed-in clients and deployment mismatches.
set local role authenticated;
select throws_ok($$select public.ride_prepare_invoice_payment(pg_temp.u('i_m'),tests.uid('provider_a'),'simulation')$$,'42501',null,'o navegador não se faz passar pela ponte do PSP');
reset role;
set local role service_role;
select is(public.ride_prepare_invoice_payment(pg_temp.u('i_m'),tests.uid('provider_a'),'simulation')->>'customer','cus_corporate','o PSP recebe somente o cliente da empresa congelado');
select throws_ok($$select public.ride_find_invoice_payment(pg_temp.u('i_m'),'live')$$,'P0001','not_allowed','o ambiente vem da implantação, não do pedido');
select throws_ok($$select public.ride_prepare_invoice_payment(pg_temp.u('i_n'),tests.uid('provider_a'),'simulation')$$,'P0001','ride_invoice_no_payment','crédito não chega ao emissor de Pix');
select ok(public.ride_claim_invoice_send(pg_temp.u('i_m'),'simulation'),'uma tentativa obtém o envio');
select ok(not public.ride_claim_invoice_send(pg_temp.u('i_m'),'simulation'),'repetir não obtém segundo envio');
reset role;

create function pg_temp.fact(p_invoice text,p_payment text,p_status text,p_refund int default 0) returns jsonb language sql stable as $$
 select jsonb_build_object('payment',p_payment,'customer','cus_corporate','amount',c.amount_cents,'status',p_status,'refunded',p_refund,'pspFee',50,
  'invoice',case when p_status='pending' then 'https://sandbox.asaas.com/i/'||p_payment end)
 from private.ride_invoice_collections c where c.invoice_id=pg_temp.u(p_invoice)
$$;
-- Use the real bridge; the test-only fixture never calls a remote processor.
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','settling'))->>'status','settling','CONFIRMED ainda não é saldo disponível');
select is((select received_cents from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),0,'liquidação não credita recebível');
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','pending'))->>'status','settling','GET antigo não reabre link após liquidação');
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','paid'))->>'status','paid','RECEIVED credita a obrigação corporativa');
insert into t select 'events',(select count(*) from private.ride_invoice_collection_events where invoice_id=pg_temp.u('i_m'))::text;
select public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','paid'));
select is((select count(*) from private.ride_invoice_collection_events where invoice_id=pg_temp.u('i_m')),pg_temp.n('events')::bigint,'evento repetido não repete dinheiro nem movimento');
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','pending'))->>'status','paid','evento velho não reduz o valor recebido');
select is(public.ride_observe_invoice_payment(pg_temp.u('i_l'),'simulation',pg_temp.fact('i_l','pay_company_l','cancelled'))->>'status','cancelled','cancelamento confirmado permanece sem link');
select is(public.ride_observe_invoice_payment(pg_temp.u('i_l'),'simulation',pg_temp.fact('i_l','pay_company_l','pending'))->>'status','cancelled','GET antigo não reabre cobrança cancelada');
select is((select count(*) from private.ride_financial_events),pg_temp.n('ledger_before')::bigint,'receber a empresa não paga novamente o motorista');
select is(pg_temp.frozen('i_m'),pg_temp.g('frozen'),'a fatura continua idêntica após receber');

-- No retroactive billing: an unbound program that already reserved a grant cannot be linked.
select pg_temp.save_program('p_legacy','org','Verba anterior',pg_temp.n('x')*20,pg_temp.n('x')*2,'none');
select pg_temp.work_trip('old','client_b','p_legacy','cc1','pix');
insert into t select 'ledger_after_legacy',(select count(*) from private.ride_financial_events)::text;
select throws_ok($$insert into private.ride_voucher_program_billing values(pg_temp.u('p_legacy'),pg_temp.u('contract'))$$,'P0001','ride_invoice_program_frozen','nem o operador transforma voucher anterior em recebível novo');

-- Credit limit applies at reservation under the contract lock, including held vouchers.
update private.ride_org_billing_contracts set credit_limit_cents=1 where id=pg_temp.u('contract');
select throws_ok($$select pg_temp.work_trip('over_limit','client_b','p_main','cc1',null)$$,'P0001','ride_invoice_credit_limit','a obrigação não nasce acima do crédito aprovado');
update private.ride_org_billing_contracts set credit_limit_cents=pg_temp.n('x')*10 where id=pg_temp.u('contract');
update private.ride_org_billing_contracts set enabled=false where id=pg_temp.u('contract');
select throws_ok($$select pg_temp.work_trip('disabled','client_b','p_main','cc1',null)$$,'P0001','ride_invoice_contract_required','revogação impede novos compromissos sem converter em dívida pessoal');
select ok(not public.ride_claim_invoice_send(pg_temp.u('i_l'),'simulation'),'revogação impede envio novo');
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','paid'))->>'status','paid','revogar não impede conciliar o que já existe');
update private.ride_org_billing_contracts set enabled=true where id=pg_temp.u('contract');

-- A corporate cash refund never creates a second benefit refund, and freezes new
-- billing so the same cents cannot also be consumed as a later statement credit.
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','paid',200))->>'status','refunded','devolução comprovada é registrada no recebível corporativo');
select is((select refunded_cents from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),200,'devolução tem centavos monotônicos');
select public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_company_m','paid',100));
select is((select refunded_cents from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),200,'observação velha não retira devolução');
select ok(not private.ride_invoice_collection_allowed(pg_temp.u('contract')),'devolução pendente bloqueia compensação ou nova cobrança pelo contrato');
select throws_ok($$select pg_temp.work_trip('after_refund','client_b','p_main','cc1',null)$$,'P0001','ride_invoice_contract_required','nenhum voucher novo é criado antes da conferência de devolução corporativa');
select is((select count(*) from private.ride_financial_events),pg_temp.n('ledger_after_legacy')::bigint,'o estorno corporativo não cria movimento na viagem');
select is(pg_temp.frozen('i_m'),pg_temp.g('frozen'),'nem devolver altera fatura fechada');

-- A mismatch does not replace the payment identity or lend out an unverified URL.
select is(public.ride_observe_invoice_payment(pg_temp.u('i_m'),'simulation',pg_temp.fact('i_m','pay_other','pending'))->>'status','review','outra cobrança vai para conferência');
select is((select payment_id from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),'pay_company_m','identidade do pagamento original não muda');
select ok((select invoice_url is null from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),'o link divergente não é publicado');
select tests.authenticate_as('admin');
select is(public.admin_ride_invoice_collection(pg_temp.u('i_m'))->>'payment_id','pay_company_m','financeiro localiza a obrigação exata mesmo fora das listas recentes');
select ok(not (public.admin_ride_invoice_collection(pg_temp.u('i_m')) ?| array['member','origin','destination','lines']),'conferência administrativa não expõe viajantes nem localização');
select tests.clear_authentication();
select public.ride_observe_invoice_payment(pg_temp.u('i_l'),'simulation','{"status":"review","reason":"ambiguous_reference"}');
select public.ride_observe_invoice_payment(pg_temp.u('i_l'),'simulation',pg_temp.fact('i_l','pay_invalid','pending')||'{"customer":"cus_other"}');
select public.ride_observe_invoice_payment(pg_temp.u('i_l'),'simulation',pg_temp.fact('i_l','pay_company_l','paid'));
select is((select review_reason from private.ride_invoice_collections where invoice_id=pg_temp.u('i_l')),'ambiguous_reference','fato inválido e GET posterior não apagam duplicidade de referência');
select is((select received_cents from private.ride_invoice_collections where invoice_id=pg_temp.u('i_l')),0,'duplicidade não escolhe uma cobrança arbitrariamente para creditar');

select is((select count(*) from information_schema.role_table_grants where table_schema='private' and grantee in ('anon','authenticated','service_role','PUBLIC')
 and table_name in ('ride_org_billing_contracts','ride_voucher_program_billing','ride_voucher_billing','ride_invoice_collections','ride_invoice_collection_events')),0::bigint,'nenhum papel da API escreve diretamente recebível ou contrato');
select ok(not has_function_privilege('authenticated','public.ride_invoice_before_collection(uuid)','execute'),'a função anterior não vira caminho alternativo');
select ok(not exists(select from private.ride_org_billing_contracts where environment='live'),'a migração não cadastrou cliente ou contrato real');

-- Four eyes for live contracts. Only local fictitious fixtures are created here;
-- no production resource or processor request is made by this transaction.
select tests.create_user('billing_admin_b','Financeiro B');
insert into public.admins(user_id) values(tests.uid('billing_admin_b'));
insert into t values('org_live',gen_random_uuid()::text),('program_live',gen_random_uuid()::text),('contract_live',gen_random_uuid()::text);
insert into private.ride_accounts(id,environment,kind,owner_id,name,verification_ref,verified_until,verified_by,request_key,request_hash)
 values(pg_temp.u('org_live'),'live','organization',tests.uid('client_a'),'Empresa da fixture 212c','ORG-212C',now()+interval '1 year',tests.uid('admin'),gen_random_uuid(),'\x01');
insert into private.ride_voucher_programs(id,account_id,environment,label,budget_cents,ride_value_cents,validity,excess_payer,funding_ref,evidence_ref,enabled,created_by)
 values(pg_temp.u('program_live'),pg_temp.u('org_live'),'live','Programa da fixture',10000,1000,tstzrange(now(),now()+interval '1 month'),'none','CTR-212C','ORG-212C',false,tests.uid('admin'));
create function pg_temp.target() returns jsonb language sql stable as $$select jsonb_build_object('id',pg_temp.u('contract_live'),'account_id',pg_temp.u('org_live'))$$;
create function pg_temp.payload() returns jsonb language sql stable as $$select jsonb_build_object('customer','cus_live_fixture','contract_ref','CTR-212C',
 'fiscal_ref','FISC-212C','psp_ref','PSP-212C','due_days',15,'credit_limit_cents',10000,'programs',jsonb_build_array(pg_temp.u('program_live')))$$;
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_ride_activation_propose(gen_random_uuid(),'org_billing',pg_temp.target(),pg_temp.payload(),'ATO-212C',now()+interval '30 days')$$,
 'P0001','not_allowed','a empresa não aprova o próprio crédito ou contrato');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_propose(gen_random_uuid(),'org_billing',pg_temp.target(),pg_temp.payload()||'{"psp_ref":"teste-PSP"}','ATO-212C',now()+interval '30 days')$$,
 'P0001','ride_activation_evidence_required','homologação de ensaio não libera contrato live');
select throws_ok($$select public.admin_ride_activation_propose(gen_random_uuid(),'org_billing',pg_temp.target(),pg_temp.payload()||'{"api_key":"not-a-secret"}','ATO-212C',now()+interval '30 days')$$,
 'P0001','invalid_input','o console nunca recebe segredo do PSP');
insert into t select 'billing_proposal',public.admin_ride_activation_propose(gen_random_uuid(),'org_billing',pg_temp.target(),pg_temp.payload(),'ATO-212C',now()+interval '30 days')->>'id';
select tests.clear_authentication();
select ok(not exists(select from private.ride_org_billing_contracts where id=pg_temp.u('contract_live')),'propor não cria autorização de cobrança');
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_activation_decide(gen_random_uuid(),pg_temp.u('billing_proposal'),true,null)$$,
 'P0001','ride_activation_own_proposal','quem propôs não aprova');
select tests.authenticate_as('billing_admin_b');
select is(public.admin_ride_activation_decide(gen_random_uuid(),pg_temp.u('billing_proposal'),true,null)->>'status','approved','outro administrador ativo aprova os mesmos dados');
select tests.clear_authentication();
select is((select contract_id from private.ride_voucher_program_billing where program_id=pg_temp.u('program_live')),pg_temp.u('contract_live'),'aprovação vincula o programa ainda virgem');
select ok(not private.ride_invoice_collection_allowed(pg_temp.u('contract_live')),'aprovar contrato não liga a rede, a cobrança ou a liberação financeira');
select tests.authenticate_as('admin');
select is(public.admin_ride_activation_disable(gen_random_uuid(),'org_billing',pg_temp.target(),'Suspender novas obrigações')->>'changed','true','um administrador desliga imediatamente');
select tests.clear_authentication();
select is((select enabled from private.ride_org_billing_contracts where id=pg_temp.u('contract_live')),false,'a suspensão fica no servidor');
select lives_ok($$select public.anonymize_user(tests.uid('client_a'))$$,'exclusão de titular não falha por contrato de cobrança sem uso');
select ok(not exists(select from private.ride_accounts where id=pg_temp.u('org_live'))
 and not exists(select from private.ride_org_billing_contracts where id=pg_temp.u('contract_live'))
 and not exists(select from private.ride_voucher_program_billing where program_id=pg_temp.u('program_live')),'cadastro sem compromisso acompanha a exclusão da empresa');
select ok(exists(select from private.ride_invoice_collections where invoice_id=pg_temp.u('i_m')),'recebível com histórico continua disponível ao financeiro sem reatribuir a dívida pessoalmente');

-- A foreign-environment fixture exercises exact-ID reads without changing or
-- bypassing the deployment pin. All data remains local and is rolled back below.
insert into t values('foreign_org',gen_random_uuid()::text),('foreign_contract',gen_random_uuid()::text),('foreign_invoice',gen_random_uuid()::text);
insert into private.ride_accounts(id,environment,kind,owner_id,name,request_key,request_hash)
 values(pg_temp.u('foreign_org'),'live','organization',tests.uid('provider_e'),'Outra implantação da fixture',gen_random_uuid(),'\x02');
insert into private.ride_org_billing_contracts(id,account_id,environment,customer,contract_ref,fiscal_ref,psp_ref,evidence_ref,due_days,credit_limit_cents,valid_until,enabled)
 values(pg_temp.u('foreign_contract'),pg_temp.u('foreign_org'),'live','cus_foreign','CTR-FOREIGN','FISC-FOREIGN','PSP-FOREIGN','ATO-FOREIGN',15,1000,now()+interval '1 day',false);
insert into private.ride_invoices(id,account_id,environment,month,status,closed_at,closed_by,total_cents)
 values(pg_temp.u('foreign_invoice'),pg_temp.u('foreign_org'),'live',pg_temp.d('l'),'closed',now(),tests.uid('admin'),100);
insert into private.ride_invoice_collections(invoice_id,contract_id,account_id,environment,customer,contract_ref,fiscal_ref,psp_ref,
 statement_cents,credit_before,credit_used,credit_after,amount_cents,due_date,status,created_by)
 values(pg_temp.u('foreign_invoice'),pg_temp.u('foreign_contract'),pg_temp.u('foreign_org'),'live','cus_foreign','CTR-FOREIGN','FISC-FOREIGN','PSP-FOREIGN',
 100,0,0,0,100,private.sp_date(now())+15,'ready',tests.uid('admin'));
set local role service_role;
select is(public.ride_find_invoice_payment(pg_temp.u('foreign_invoice'),'simulation'),null::jsonb,'ensaio não encontra intenção de cobrança de outra implantação');
reset role;
select tests.authenticate_as('admin');
select throws_ok($$select public.admin_ride_invoice_collection(pg_temp.u('foreign_invoice'))$$,'P0001','not_allowed','a consulta administrativa também respeita o ambiente');
select tests.clear_authentication();
select * from finish();
rollback;

