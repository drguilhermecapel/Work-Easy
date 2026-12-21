-- Plan LO-05: the "Hoje" read of the administration. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

select tests.authenticate_anon();
select throws_ok($$select public.admin_today()$$, '42501', null, 'visitante não chama o Hoje');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_today()$$, 'P0001', 'not_allowed', 'cliente não lê o Hoje');
select tests.clear_authentication();

-- A request that has waited 3 hours without a proposal, and a fresh one.
select tests.authenticate_as('client_a');
insert into public.requests (occupation_slug, neighborhood_id, description)
values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Torneira pingando na cozinha de ensaio');
insert into public.requests (occupation_slug, neighborhood_id, description)
values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Pedido recente de ensaio, ainda novo');
select tests.clear_authentication();
update public.requests set created_at = now() - interval '3 hours' where description = 'Torneira pingando na cozinha de ensaio';
create temp table today_ids as select id, description from public.requests where description like '%de ensaio%';
grant select on today_ids to authenticated;
create temp table today (v jsonb);
grant select, insert on today to authenticated;

select tests.authenticate_as('admin');
insert into today select public.admin_today();
select is((select count(*)::int from today, jsonb_object_keys(v -> 'counts')), 8, 'no máximo 8 contadores');
select ok((select (v -> 'requests') @> jsonb_build_array(jsonb_build_object('id', (select id from today_ids where description like 'Torneira%'))) from today),
          'o pedido de 3 horas sem proposta aparece na lista');
select ok(not (select (v -> 'requests') @> jsonb_build_array(jsonb_build_object('id', (select id from today_ids where description like 'Pedido recente%'))) from today),
          'o pedido recente ainda não aparece');
select ok((select (v -> 'counts' ->> 'requests_without_proposal')::int >= 1 from today), 'o contador soma o pedido parado');
select ok((select v -> 'requests' -> 0 ?& array['occupation_name', 'neighborhood', 'created_at', 'urgent'] from today),
          'cada pedido traz ocupação, bairro, idade e urgência');
select ok((select not (v -> 'requests' -> 0 ? 'client_id') and not (v -> 'requests' -> 0 ? 'description') from today),
          'a lista não traz cliente nem descrição');
select ok((select jsonb_typeof(v -> 'rides_on') = 'boolean' from today), 'diz se as corridas estão ligadas');
select tests.clear_authentication();

-- A proposal takes the request off the list.
select tests.authenticate_as('provider_a');
select lives_ok($$insert into public.proposals (request_id, price_cents, message)
                  values ((select id from today_ids where description like 'Torneira%'), 12000, 'Posso ir amanhã')$$, 'um profissional responde');
select tests.clear_authentication();
select tests.authenticate_as('admin');
select ok(not (public.admin_today() -> 'requests') @> jsonb_build_array(jsonb_build_object('id', (select id from today_ids where description like 'Torneira%'))),
          'com proposta, o pedido sai da lista');
select tests.clear_authentication();

select * from finish();
rollback;
