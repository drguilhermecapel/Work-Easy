-- O18: preparação em lote e congelamento pelo administrador de um banco de ensaio.
begin;
select no_plan();
select tests.setup_fixture();

create function pg_temp.key(label text) returns uuid language sql immutable as $$
  select md5('ensaio-o18/' || label)::uuid
$$;
-- Os textos editoriais ficam em lib/o17FirstWindow.ts. O contrato do banco aceita texto da equipe.
create function pg_temp.capabilities(market text) returns jsonb language sql stable security definer as $$
  select jsonb_agg(jsonb_build_object('par', id, 'subcapability', case
    when id = 'PAR-402' then 'Conciliar o Pix no corredor de ensaio'
    when id = 'PAR-105' and market = 'transporte_prestador' then 'Comparar o transporte com o deslocamento próprio'
    else title end) order by id)
  from private.o17_pars where id ~ '^PAR-(10[1-7]|20[12367]|30[1-8]|40[12678])$'
$$;
create function pg_temp.prepare(label text, market text default 'corrida_avulsa', platform text default 'todas')
returns jsonb language sql as $$
  select public.admin_o17_prepare_first_window(pg_temp.key(label), market, platform, pg_temp.capabilities(market))
$$;
-- O mesmo ato sintético pode ser repetido após uma perda de resposta.
create function pg_temp.freeze(market text) returns jsonb language sql as $$
  select public.admin_o17_freeze_criteria(pg_temp.key('congelar/' || market), 'BR', 'São Paulo', market,
    'ficticio-o18/' || market || '/saude-jabaquara/turno-1/economico/pix')
$$;
grant execute on function pg_temp.key(text), pg_temp.capabilities(text), pg_temp.prepare(text,text,text),
  pg_temp.freeze(text) to authenticated;

select ok(has_function_privilege('authenticated', 'public.admin_o17_prepare_first_window(uuid,text,text,jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.admin_o17_prepare_first_window(uuid,text,text,jsonb)', 'execute')
  and not has_function_privilege('service_role', 'public.admin_o17_prepare_first_window(uuid,text,text,jsonb)', 'execute'),
  'a preparação em lote exige sessão de pessoa autenticada');
select tests.authenticate_as('client_a');
select throws_ok($$select pg_temp.prepare('cliente')$$, 'P0001', 'not_allowed',
  'um cliente autenticado não prepara o turno');
select tests.clear_authentication();
select tests.authenticate_as('admin');
do $$begin
  if public.admin_o17_scoreboard()->>'environment' is distinct from 'simulation' then
    raise exception 'O ensaio requer a implantação de simulação';
  end if;
end$$;

select throws_ok($$select public.admin_o17_prepare_first_window(pg_temp.key('curta'),
  'corrida_avulsa','todas', pg_temp.capabilities('corrida_avulsa') - 24)$$, 'P0001', 'invalid_input',
  'rejeita um lote de 24 PAR antes de criar critérios');
select throws_ok($$select public.admin_o17_prepare_first_window(pg_temp.key('duplicado'),
  'corrida_avulsa','todas', jsonb_set(pg_temp.capabilities('corrida_avulsa'),'{24,par}','"PAR-101"'))$$,
  'P0001', 'invalid_input', 'rejeita um lote de 25 linhas com PAR duplicado');

-- Uma linha personalizada no último PAR precisa sobreviver à tentativa de preparo integral.
select set_config('ensaio_o18.custom_id', public.admin_o17_save_criterion(pg_temp.key('personalizado'), null,
  'PAR-408','Rascunho local do Financeiro','BR','São Paulo','corrida_avulsa','todas','car')->>'id', true);
select throws_ok($$select pg_temp.prepare('conflito')$$, 'P0001', 'o17_pilot_draft_conflict',
  'uma subcapacidade personalizada exige revisão antes de completar o lote');
select results_eq(
  $$select c->>'id', c->>'subcapability' from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j,
    jsonb_array_elements(j->'criteria') c$$,
  $$select current_setting('ensaio_o18.custom_id'), 'Rascunho local do Financeiro'::text$$,
  'o conflito preserva o texto e o ID originais e não deixa as outras 24 linhas');
select public.admin_o17_exclude_criterion(pg_temp.key('excluir'), current_setting('ensaio_o18.custom_id')::uuid,
  'Exclusão deliberada no ensaio');
select throws_ok($$select pg_temp.prepare('excluido')$$, 'P0001', 'o17_pilot_draft_conflict',
  'uma exclusão explícita no PAR precisa de revisão e não é revertida pelo lote');
select public.admin_o17_remove_criterion(pg_temp.key('retirar-personalizado'), current_setting('ensaio_o18.custom_id')::uuid);

-- O teto do denominador vale na cidade e mercado inteiros, inclusive para outra plataforma/modalidade.
select set_config('ensaio_o18.another_slice', public.admin_o17_save_criterion(pg_temp.key('taxi-ios'), null,
  'PAR-603','Taxímetro da praça','BR','São Paulo','corrida_avulsa','ios','taxi')->>'id', true);
select throws_ok($$select pg_temp.prepare('mistura')$$, 'P0001', 'o17_pilot_draft_conflict',
  'um critério de táxi no iOS impede acrescentar 25 de carro no mesmo mercado');
select results_eq(
  $$select c->>'id' from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j,
    jsonb_array_elements(j->'criteria') c$$,
  $$select current_setting('ensaio_o18.another_slice')$$,
  'recusar um total de 26 preserva o outro recorte e não insere parte do lote');
select public.admin_o17_remove_criterion(pg_temp.key('retirar-taxi'), current_setting('ensaio_o18.another_slice')::uuid);

select set_config('ensaio_o18.pix', public.admin_o17_save_criterion(pg_temp.key('pix-previo'), null,
  'PAR-402','Conciliar o Pix no corredor de ensaio','BR','São Paulo','corrida_avulsa','todas','car')->>'id', true);
select ok(pg_temp.prepare('avulsa') @> '{"added":24,"existing":1}', 'completa um rascunho existente com 24 novos PAR');
select ok(pg_temp.prepare('avulsa') @> '{"added":24,"existing":1}', 'a mesma chave recupera o resultado original');
select ok(pg_temp.prepare('avulsa-outra-chave') @> '{"added":0,"existing":25}',
  'uma segunda preparação do mesmo recorte preserva as 25 linhas');
select throws_ok($$select pg_temp.prepare('avulsa', 'transporte_prestador')$$, 'P0001', 'idempotency_conflict',
  'reaproveitar a chave com outro mercado não altera nenhum deles');
select ok(pg_temp.prepare('vinculada', 'transporte_prestador') @> '{"added":25,"existing":0}',
  'o transporte vinculado recebe os seus próprios 25 critérios');
select is((select c->>'id' from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j,
  jsonb_array_elements(j->'criteria') c where j->>'market' = 'corrida_avulsa' and c->>'par_id' = 'PAR-402'),
  current_setting('ensaio_o18.pix'), 'o critério Pix existente mantém seu ID após as reaplicações');
select is((select count(distinct c->>'subcapability')::int
  from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j,
       jsonb_array_elements(j->'criteria') c where c->>'par_id' = 'PAR-105'), 2,
  'o texto específico do deslocamento vinculado não é substituído pelo da avulsa');
select is((select count(*)::int from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j
  where j->'freeze' = 'null'::jsonb), 2, 'a preparação deixa as duas jornadas em rascunho');

select results_eq(
  $$select market, (pg_temp.freeze(market)->>'criteria')::int
    from (values ('corrida_avulsa'),('transporte_prestador')) markets(market) order by market$$,
  $$values ('corrida_avulsa'::text,25),('transporte_prestador'::text,25)$$,
  'cada mercado congela seus próprios 25 critérios pelo ato específico');
select throws_ok($$select pg_temp.prepare('apos-congelamento')$$, 'P0001', 'o17_criteria_frozen',
  'com chave nova a jornada congelada não volta a rascunho');
select ok(pg_temp.prepare('avulsa') @> '{"added":24,"existing":1}',
  'repetir a chave original após congelar ainda responde à operação original');
select results_eq(
  $$select j->>'market', (j->>'denominator')::int, (j->'freeze'->>'criteria')::int,
           (j->>'excluded')::int, (j->>'live_proofs')::int, (j->>'available')::int, (j->>'first_trips')::int
    from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j order by 1$$,
  $$values ('corrida_avulsa'::text,25,25,0,0,0,0), ('transporte_prestador'::text,25,25,0,0,0,0)$$,
  'cada jornada tem 25 critérios congelados, zero exclusões, provas reais, habilitações e primeiras viagens');
select is((select count(distinct (j->>'market', c->>'par_id'))::int
  from jsonb_array_elements(public.admin_o17_scoreboard()->'journeys') j,
       jsonb_array_elements(j->'criteria') c
  where c->>'country' = 'BR' and c->>'city' = 'São Paulo' and c->>'modality' = 'car'
    and c->>'platform' = 'todas' and (c->>'frozen')::boolean
    and j->'freeze'->>'reference' = 'ficticio-o18/' || (j->>'market') || '/saude-jabaquara/turno-1/economico/pix'
    and c->>'par_id' ~ '^PAR-(10[1-7]|20[12367]|30[1-8]|40[12678])$'),
  50, 'ambos os denominadores mantêm os 25 PAR do carro econômico para o mesmo corredor, turno e Pix');
select is((select count(*)::int from jsonb_array_elements(public.admin_o17_scoreboard()->'pars') p
  where (p->>'accepted')::boolean), 0, 'o preparo e os atos de congelamento não registram aceites técnicos');
select is(public.admin_o17_scoreboard()->>'score', '0/47', 'o placar global conserva 0/47');

select tests.clear_authentication();
select * from finish();
rollback;
