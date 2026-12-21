-- Plan CP-02: the address switches of decision 18, the anonymous limit of the visitor's search, and Casa and
-- Trabalho on the person's own favorites. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
create temp table search_test as select tests.uid('client_a') as a, tests.uid('client_b') as b;
grant select on search_test to authenticated, anon, service_role;

-- ── Switches ──
select is((select value from public.platform_settings where key = 'ride_address'),
          '{"autosearch": false, "reverse": false, "guest": false}'::jsonb, 'as três chaves de endereço nascem desligadas');
select throws_ok($$update public.platform_settings set value = '{"autosearch": "sim"}' where key = 'ride_address'$$,
                 '23514', null, 'só aceita verdadeiro ou falso');
select throws_ok($$update public.platform_settings set value = '{"outra": true}' where key = 'ride_address'$$,
                 '23514', null, 'não aceita chave desconhecida');

-- ── Who calls what ──
select tests.authenticate_anon();
select throws_ok($$select public.ride_public_gate(repeat('a', 64))$$, '42501', null, 'o visitante não chama o limite direto');
select throws_ok($$select public.ride_address_reverse_allowed()$$, '42501', null, 'o visitante não lê a chave do nome de rua');
select tests.clear_authentication();
select tests.authenticate_as('client_a');
select throws_ok($$select public.ride_public_gate(repeat('a', 64))$$, '42501', null, 'a conta não chama o limite direto');
select tests.clear_authentication();

-- ── Anonymous limit ──
update private.ride_network set module_enabled = false, quote_enabled = false, external_apps_enabled = true where environment = 'simulation';

select tests.authenticate_service();
select throws_ok($$select public.ride_public_gate(repeat('a', 64))$$, 'P0001', 'not_allowed', 'com a chave do visitante desligada, não há busca');
select is(public.ride_address_reverse_allowed(), false, 'nome de rua desligado por padrão');
select tests.clear_authentication();

update public.platform_settings set value = '{"autosearch": false, "reverse": true, "guest": true}' where key = 'ride_address';

select tests.authenticate_service();
select is(public.ride_address_reverse_allowed(), true, 'a chave do nome de rua é lida pela função de borda');
select throws_ok($$select public.ride_public_gate('1.2.3.4')$$, 'P0001', 'invalid_input', 'só aceita o resumo de 64 caracteres, nunca o endereço');
select throws_ok($$select public.ride_public_gate(null)$$, 'P0001', 'invalid_input', 'sem resumo não há busca');
select is(public.ride_public_gate(repeat('a', 64)), 'ok', 'a primeira busca do visitante passa');
select lives_ok($$select public.ride_public_gate(repeat('a', 64)) from generate_series(2, 30)$$, 'até 30 buscas por dia passam');
select throws_ok($$select public.ride_public_gate(repeat('a', 64))$$, 'P0001', 'rate_limited', 'a 31ª busca do mesmo resumo é recusada');
select is(public.ride_public_gate(repeat('b', 64)), 'ok', 'outro resumo conta à parte');
select tests.clear_authentication();

create function pg_temp.total_today() returns int language sql stable security definer as
  $$select calls from private.ride_public_usage where bucket = '*' and day = private.sp_date(now())$$;
select is(pg_temp.total_today(), 31, 'o total do serviço conta só as buscas que passaram');

-- Old rows go away; at the global ceiling the answer is 'capped', not an error.
insert into private.ride_public_usage (bucket, day, calls) values (repeat('c', 64), private.sp_date(now()) - 5, 3);
update private.ride_public_usage set calls = 2000 where bucket = '*' and day = private.sp_date(now());
select tests.authenticate_service();
select is(public.ride_public_gate(repeat('d', 64)), 'capped', 'no teto diário do serviço, a resposta é "capped"');
select tests.clear_authentication();
select is((select count(*)::int from private.ride_public_usage where day < private.sp_date(now()) - 1), 0, 'linhas de dias antigos são apagadas');
select is((select count(*)::int from private.ride_public_usage where bucket = repeat('d', 64)), 0, 'no teto, o resumo não é guardado');

update private.ride_public_usage set calls = 1 where bucket = '*';
update private.ride_network set external_apps_enabled = false where environment = 'simulation';
select tests.authenticate_service();
select throws_ok($$select public.ride_public_gate(repeat('e', 64))$$, 'P0001', 'ride_feature_disabled', 'sem uso de corrida aqui, não há busca');
select tests.clear_authentication();

-- ── Casa and Trabalho ──
insert into private.ride_place_history (owner_id, category, point) values
  ((select a from search_test), 'favorite', '{"label":"Casa de ensaio","lat":-23.59,"lng":-46.64}'),
  ((select a from search_test), 'favorite', '{"label":"Outra casa de ensaio","lat":-23.58,"lng":-46.63}'),
  ((select a from search_test), 'recent', '{"label":"Lugar recente de ensaio","lat":-23.57,"lng":-46.62}'),
  ((select b from search_test), 'favorite', '{"label":"Favorito de outra pessoa","lat":-23.56,"lng":-46.61}');
create temp table places as select h.id, h.owner_id, h.point ->> 'label' as label from private.ride_place_history h
  where h.owner_id in ((select a from search_test), (select b from search_test));
grant select on places to authenticated;
create function pg_temp.tag_of(p_label text) returns text language sql stable security definer as
  $$select h.tag from private.ride_place_history h where h.point ->> 'label' = p_label$$;
grant execute on function pg_temp.tag_of(text) to authenticated;

grant select on places to anon;
select tests.authenticate_anon();
select throws_ok($$select public.ride_set_place_tag((select id from places where label = 'Casa de ensaio'), 'casa')$$,
                 '42501', null, 'sem conta não marca nada');
select tests.clear_authentication();

select tests.authenticate_as('client_a');
select lives_ok($$select public.ride_set_place_tag((select id from places where label = 'Casa de ensaio'), 'casa')$$, 'marca Casa num favorito próprio');
select is(pg_temp.tag_of('Casa de ensaio'), 'casa', 'a marca fica guardada');
select is((select e ->> 'tag' from jsonb_array_elements(public.ride_my_places()) e where e -> 'point' ->> 'label' = 'Casa de ensaio'),
          'casa', 'a lista da pessoa traz a marca');
select lives_ok($$select public.ride_set_place_tag((select id from places where label = 'Outra casa de ensaio'), 'casa')$$, 'Casa pode mudar de lugar');
select is(pg_temp.tag_of('Casa de ensaio'), null, 'a marca sai do favorito anterior');
select is(pg_temp.tag_of('Outra casa de ensaio'), 'casa', 'e vai para o novo, uma só por pessoa');
select throws_ok($$select public.ride_set_place_tag((select id from places where label = 'Lugar recente de ensaio'), 'trabalho')$$,
                 'P0001', 'not_found', 'um lugar recente não recebe marca');
select throws_ok($$select public.ride_set_place_tag((select id from places where label = 'Favorito de outra pessoa'), 'trabalho')$$,
                 'P0001', 'not_found', 'o favorito de outra pessoa não é marcado');
select throws_ok($$select public.ride_set_place_tag((select id from places where label = 'Casa de ensaio'), 'escola')$$,
                 'P0001', 'invalid_input', 'só Casa ou Trabalho');
select lives_ok($$select public.ride_set_place_tag((select id from places where label = 'Outra casa de ensaio'), null)$$, 'a marca pode ser tirada');
select is(pg_temp.tag_of('Outra casa de ensaio'), null, 'sem marca depois de tirar');
select tests.clear_authentication();
select is(pg_temp.tag_of('Favorito de outra pessoa'), null, 'o favorito da outra pessoa segue sem marca');

select throws_ok($$update private.ride_place_history set tag = 'casa' where point ->> 'label' = 'Lugar recente de ensaio'$$,
                 '23514', null, 'o banco recusa marca em lugar recente');

select * from finish();
rollback;
