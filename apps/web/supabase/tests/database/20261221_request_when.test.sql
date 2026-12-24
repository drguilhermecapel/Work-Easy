-- Plan SC-05: the structured "when" of a request. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

select tests.authenticate_as('client_a');
select lives_ok($$insert into public.requests (occupation_slug, neighborhood_id, description, wanted_day, wanted_period)
                  values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Pedido de ensaio do quando', '2026-12-26', 'tarde')$$,
                'o cliente cria o pedido com dia e período');
select throws_ok($$insert into public.requests (occupation_slug, neighborhood_id, description, wanted_period)
                   values ('t-reparo', tests.neighborhood('t-bairro-1'), 'Pedido de ensaio com período errado', 'madrugada')$$,
                 '23514', null, 'período fora da lista é recusado');
select lives_ok($$update public.requests set wanted_day = '2026-12-27', wanted_period = 'manha'
                  where description = 'Pedido de ensaio do quando'$$, 'com o pedido aberto, o cliente muda o dia');
select is((select wanted_day from public.requests where description = 'Pedido de ensaio do quando'), '2026-12-27'::date,
          'o dia novo ficou gravado');
select lives_ok($$update public.requests set status = 'canceled' where description = 'Pedido de ensaio do quando'$$,
                'o cliente cancela o pedido');
select throws_ok($$update public.requests set wanted_day = '2026-12-28' where description = 'Pedido de ensaio do quando'$$,
                 'P0001', 'invalid_transition', 'com o pedido fechado, o dia não muda');
select throws_ok($$update public.requests set wanted_period = 'noite' where description = 'Pedido de ensaio do quando'$$,
                 'P0001', 'invalid_transition', 'com o pedido fechado, o período não muda');
select tests.clear_authentication();

select * from finish();
rollback;
