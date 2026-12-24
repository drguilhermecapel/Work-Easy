-- Plan LO-07: the channel of a registration is recorded once, only from the list, and only the
-- administration reads it. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();

select tests.authenticate_anon();
select throws_ok($$select public.record_signup_source('portaria')$$, '42501', null, 'visitante não grava origem');
select tests.clear_authentication();

-- A recent registration: the fixture provider is created inside this transaction.
select tests.authenticate_as('provider_a');
select throws_ok($$select public.record_signup_source('anuncio')$$, 'P0001', 'invalid_input', 'origem fora da lista é recusada');
select throws_ok($$select public.record_signup_source(null)$$, 'P0001', 'invalid_input', 'origem vazia é recusada');
select is(public.record_signup_source('portaria'), true, 'a primeira origem é gravada');
select is(public.record_signup_source('escola'), false, 'a origem não muda depois de gravada');
select throws_ok($$select * from private.provider_signup_sources$$, '42501', null, 'o profissional não lê a tabela de origens');
select tests.clear_authentication();

select is((select source from private.provider_signup_sources where provider_id = tests.uid('provider_a')), 'portaria',
          'continua a primeira origem');

-- An old registration is no longer a registration: nothing is recorded.
update public.providers set created_at = now() - interval '3 days' where id = tests.uid('provider_b');
select tests.authenticate_as('provider_b');
select is(public.record_signup_source('indicacao'), false, 'cadastro com mais de 1 dia não grava origem');
select tests.clear_authentication();
select is((select count(*)::int from private.provider_signup_sources where provider_id = tests.uid('provider_b')), 0,
          'nada gravado para o cadastro antigo');

-- A client is not a provider: nothing to record.
select tests.authenticate_as('client_a');
select is(public.record_signup_source('comercio'), false, 'quem não é profissional não grava origem');
select tests.clear_authentication();

-- The queue shows the channel to the administration.
update public.providers set status = 'pending_review' where id = tests.uid('provider_a');
select tests.authenticate_as('admin');
select is((select signup_source from public.admin_provider_queue where provider_id = tests.uid('provider_a')), 'portaria',
          'a fila do admin mostra a origem');
select tests.clear_authentication();
select is(private.signup_source_of(tests.uid('provider_a')), null::text, 'fora do admin a função não devolve a origem');

select * from finish();
rollback;
