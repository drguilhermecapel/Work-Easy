-- Plan LO-06: liquidity of the cell and the gate scoreboard. Only fictitious data; the cell here is t-reparo
-- in t-bairro-1, and the reference day is Monday 2026-12-21 (weeks of 07/12 and 14/12 are the last 2 closed).
begin;
select no_plan();
select tests.setup_fixture();

select tests.authenticate_anon();
select throws_ok($$select public.admin_liquidity_gates()$$, '42501', null, 'visitante não chama o placar');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select throws_ok($$select public.admin_liquidity_gates()$$, 'P0001', 'not_allowed', 'cliente não lê o placar');
select tests.clear_authentication();

-- Cell: t-bairro-1, with a fifth approved provider serving it (four come from the fixture).
update public.platform_settings set value = '["t-bairro-1"]' where key = 'pilot_neighborhoods';
insert into public.provider_occupations (provider_id, occupation_slug, is_primary, approved)
values (tests.uid('provider_b'), 't-reparo', false, true) on conflict do nothing;
insert into public.provider_neighborhoods (provider_id, neighborhood_id) values (tests.uid('provider_b'), tests.neighborhood('t-bairro-1'))
on conflict do nothing;

-- Two closed weeks, 8 valid requests each, 6 of them with a proposal within 2 hours (75%).
-- The read is what is tested here, not the limits on requests and proposals: their triggers stay off inside
-- this transaction, which is rolled back.
alter table public.requests disable trigger user;
alter table public.proposals disable trigger user;
insert into public.requests (client_id, occupation_slug, neighborhood_id, description)
select tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido de ensaio do placar ' || w || '-' || i
  from generate_series(1, 2) w, generate_series(1, 8) i;
create temp table gate_req as
  select r.id, split_part(r.description, ' ', 6) as tag,
         case when split_part(split_part(r.description, ' ', 6), '-', 1) = '1' then date '2026-12-15' else date '2026-12-08' end
           + time '12:00' + (split_part(split_part(r.description, ' ', 6), '-', 2)::int * interval '1 minute') as at
    from public.requests r where r.description like 'Pedido de ensaio do placar %';
update public.requests r set created_at = g.at at time zone 'America/Sao_Paulo' from gate_req g where g.id = r.id;
insert into public.proposals (request_id, provider_id, price_cents, message, created_at)
select g.id, tests.uid('provider_a'), 10000, 'Proposta de ensaio', (g.at + interval '1 hour') at time zone 'America/Sao_Paulo'
  from gate_req g where split_part(g.tag, '-', 2)::int <= 6;

create temp table board (v jsonb);
grant select, insert, delete on board to authenticated;
create function pg_temp.district(p_slug text) returns jsonb language sql stable as
  $$select x from board, jsonb_array_elements(v -> 'districts') x where x ->> 'district' = p_slug$$;
grant execute on function pg_temp.district(text) to authenticated;

select tests.authenticate_as('admin');
insert into board select public.admin_liquidity_gates('2026-12-21', array['t-reparo']);
select is((select (w ->> 'requests')::int from jsonb_array_elements(pg_temp.district('t-bairro-1') -> 'weeks') w where w ->> 'week' = '2026-12-14'),
          8, 'semana de 14/12: 8 pedidos válidos');
select is((select round(100.0 * (w ->> 'in_2h')::int / (w ->> 'requests')::int) from jsonb_array_elements(pg_temp.district('t-bairro-1') -> 'weeks') w
            where w ->> 'week' = '2026-12-14'), 75::numeric, '6 de 8 com proposta em 2 h dão 75%');
select is((pg_temp.district('t-bairro-1') ->> 'approved')::int, 5, '5 aprovados atendem o distrito');
select is((pg_temp.district('t-bairro-1') ->> 'ok')::boolean, true, 'duas semanas com 8 pedidos e 70% em 2 h: portão do distrito verde');
select is((select (c ->> 'requests_14d')::int from board, jsonb_array_elements(v -> 'cell') c), 16,
          'a célula conta os pedidos dos últimos 14 dias (08/12 a 21/12: as duas semanas)');
select ok((select jsonb_typeof(v -> 'city') = 'object' and jsonb_typeof(v -> 'country') = 'object' from board), 'traz os dados de cidade e país');
delete from board;
select tests.clear_authentication();

-- Without a saved list the whole region is measured as one place (DD246).
update public.platform_settings set value = '[]' where key = 'pilot_neighborhoods';
select tests.authenticate_as('admin');
delete from board;
insert into board select public.admin_liquidity_gates('2026-12-21', array['t-reparo']);
select is((select jsonb_array_length(v -> 'districts') from board), 1, 'sem lista gravada, uma linha só: a região');
select is((select v -> 'districts' -> 0 ->> 'district_name' from board), 'São Paulo e região', 'com o nome da região');
select is((select (v -> 'districts' -> 0 ->> 'approved')::int from board), 5, 'a região conta os aprovados de qualquer bairro');
select is((select (c ->> 'approved')::int from board, jsonb_array_elements(v -> 'cell') c), 5, 'a célula regional conta os cinco aprovados');
select is((pg_temp.district('grande-sao-paulo') ->> 'ok')::boolean, true, 'com demanda suficiente e cinco aptos, portão regional verde');
select tests.clear_authentication();

-- DD246: an approved provider with neither a base nor a legacy location cannot receive a request.
-- There are still five approved providers for t-reparo, but only four can serve the region.
delete from public.provider_neighborhoods where provider_id = tests.uid('provider_e');
update public.providers set base_neighborhood_id = null where id = tests.uid('provider_e');
select ok(not private.provider_serves(tests.uid('provider_e'), tests.neighborhood('t-bairro-1')),
          'sem lugar informado, o quinto aprovado não atende');
select tests.authenticate_as('admin');
delete from board;
insert into board select public.admin_liquidity_gates('2026-12-21', array['t-reparo']);
select is((pg_temp.district('grande-sao-paulo') ->> 'approved')::int, 4, 'distrito regional exclui aprovado sem localização');
select is((select (c ->> 'approved')::int from board, jsonb_array_elements(v -> 'cell') c), 4,
          'célula regional exclui aprovado sem localização');
select is((pg_temp.district('grande-sao-paulo') ->> 'ok')::boolean, false, 'mesmo com demanda suficiente, quatro aptos não liberam o portão');
select tests.clear_authentication();

-- The legacy form by itself is sufficient, even in a different neighborhood.
insert into public.provider_neighborhoods (provider_id, neighborhood_id)
values (tests.uid('provider_e'), tests.neighborhood('t-bairro-2'));
select ok(private.provider_serves(tests.uid('provider_e'), tests.neighborhood('t-bairro-1')),
          'uma localização legada basta para atender a região');
select tests.authenticate_as('admin');
delete from board;
insert into board select public.admin_liquidity_gates('2026-12-21', array['t-reparo']);
select is((pg_temp.district('grande-sao-paulo') ->> 'approved')::int, 5, 'distrito regional inclui o quinto com lugar legado');
select is((select (c ->> 'approved')::int from board, jsonb_array_elements(v -> 'cell') c), 5,
          'célula regional inclui o quinto com lugar legado');
select is((pg_temp.district('grande-sao-paulo') ->> 'ok')::boolean, true, 'o quinto com lugar legado libera a condição de oferta');
select tests.clear_authentication();

-- The new form (base only) also qualifies.
delete from public.provider_neighborhoods where provider_id = tests.uid('provider_e');
update public.providers set base_neighborhood_id = tests.neighborhood('t-bairro-2') where id = tests.uid('provider_e');
select tests.authenticate_as('admin');
delete from board;
insert into board select public.admin_liquidity_gates('2026-12-21', array['t-reparo']);
select is((pg_temp.district('grande-sao-paulo') ->> 'approved')::int, 5, 'distrito regional aceita lugar base sem bairro legado');
select is((select (c ->> 'approved')::int from board, jsonb_array_elements(v -> 'cell') c), 5,
          'célula regional aceita lugar base sem bairro legado');
select tests.clear_authentication();

-- Restore the named district and its fifth provider before testing a demand failure.
update public.platform_settings set value = '["t-bairro-1"]' where key = 'pilot_neighborhoods';
update public.providers set base_neighborhood_id = tests.neighborhood('t-bairro-1') where id = tests.uid('provider_e');
delete from board;

-- One request less in the last week: 7, and the gate closes.
delete from public.proposals where request_id = (select id from gate_req where tag = '1-8');
delete from public.requests where id = (select id from gate_req where tag = '1-8');
select tests.authenticate_as('admin');
insert into board select public.admin_liquidity_gates('2026-12-21', array['t-reparo']);
select is((pg_temp.district('t-bairro-1') ->> 'ok')::boolean, false, 'com 7 pedidos na semana, o portão do distrito fecha');
select tests.clear_authentication();

select * from finish();
rollback;
