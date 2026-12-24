-- Plan CP-03: "Avise-me quando chegar" keeps one rounded point per person and cell, and the anonymous list of
-- other apps follows both switches. Only fictitious data.
begin;
select no_plan();
select tests.setup_fixture();
create temp table interest_test as select tests.uid('client_a') as a, tests.uid('client_b') as b;
grant select on interest_test to authenticated, anon, service_role;
create function pg_temp.rows_of(p uuid) returns int language sql stable security definer as
  $$select count(*)::int from private.ride_area_interest where user_id = p$$;
create function pg_temp.cells_of(p uuid) returns text language sql stable security definer as
  $$select coalesce(string_agg(lat::text || ',' || lng::text, ' ' order by lat, lng), '') from private.ride_area_interest where user_id = p$$;
grant execute on function pg_temp.rows_of(uuid), pg_temp.cells_of(uuid) to authenticated, anon, service_role;

-- ── Avise-me ──
select throws_ok($$select public.ride_notify_me('{"lat":-23.5874,"lng":-46.6367}')$$, 'P0001', 'not_allowed', 'sem conta não guarda nada');

select tests.authenticate_as('client_a');
select is(public.ride_notify_me('{"lat":-23.58741,"lng":-46.63672}')->>'created', 'true', 'guarda o primeiro pedido');
select is(public.ride_notify_me('{"lat":-23.5851,"lng":-46.6401}')->>'created', 'false', 'o mesmo quarteirão arredondado não duplica');
select is(public.ride_notify_me('{"lat":-23.58741,"lng":-46.63672}')->>'lat', '-23.59', 'responde o ponto arredondado a 2 casas');
select is(pg_temp.rows_of((select a from interest_test)), 1, 'repetir não cria outra linha');
select is(pg_temp.cells_of((select a from interest_test)), '-23.59,-46.64', 'só 2 casas ficam guardadas');
select throws_ok($$select public.ride_notify_me('{"lat":"-23.5","lng":-46.6}')$$, 'P0001', 'invalid_input', 'texto no lugar de número é recusado');
select throws_ok($$select public.ride_notify_me('{"lat":-123.5,"lng":-46.6}')$$, 'P0001', 'invalid_input', 'latitude fora do mundo é recusada');
select throws_ok($$select public.ride_notify_me('[1,2]')$$, 'P0001', 'invalid_input', 'só um objeto com lat e lng');
select lives_ok($$select public.ride_notify_me('{"lat":-23.50,"lng":-46.60}')$$, 'região 2 de 5 aceita');
select lives_ok($$select public.ride_notify_me('{"lat":-23.51,"lng":-46.60}')$$, 'região 3 de 5 aceita');
select lives_ok($$select public.ride_notify_me('{"lat":-23.52,"lng":-46.60}')$$, 'região 4 de 5 aceita');
select lives_ok($$select public.ride_notify_me('{"lat":-23.53,"lng":-46.60}')$$, 'região 5 de 5 aceita');
select throws_ok($$select public.ride_notify_me('{"lat":-23.54,"lng":-46.60}')$$, 'P0001', 'rate_limited', 'a sexta região é recusada');
select is(public.ride_notify_me('{"lat":-23.50,"lng":-46.60}')->>'created', 'false', 'uma região já guardada continua aceita no limite');
select is(jsonb_array_length(public.ride_notify_me_status()), 5, 'a pessoa lê as próprias regiões');
select throws_ok($$select public.admin_ride_area_interest()$$, 'P0001', 'not_allowed', 'a contagem por região é só da administração');
select tests.clear_authentication();

select tests.authenticate_as('client_b');
select is(jsonb_array_length(public.ride_notify_me_status()), 0, 'outra pessoa não lê as regiões de ninguém');
select is(public.ride_notify_me('{"lat":-23.5874,"lng":-46.6367}')->>'created', 'true', 'outra pessoa na mesma região conta à parte');
select throws_ok($$select count(*) from private.ride_area_interest$$, '42501', null, 'a tabela não é lida diretamente');
select tests.clear_authentication();

select tests.authenticate_as('admin');
select is((select (e->>'people')::int from jsonb_array_elements(public.admin_ride_area_interest()) e
             where e->>'lat' = '-23.59' and e->>'lng' = '-46.64'), 2, 'a administração vê 2 pessoas na região');
select ok(public.admin_ride_area_interest()::text !~ (select a::text from interest_test), 'a contagem não diz quem');
select tests.clear_authentication();

select tests.authenticate_as('client_a');
select is(public.ride_notify_me_cancel(), 5, 'cancelar tira todas as regiões da pessoa');
select is(jsonb_array_length(public.ride_notify_me_status()), 0, 'depois de cancelar não sobra nada');
select tests.clear_authentication();

-- A deleted account leaves no cell behind.
update public.profiles set deleted_at = now() where id = (select b from interest_test);
select is(pg_temp.rows_of((select b from interest_test)), 0, 'conta apagada não deixa região guardada');

-- ── Other apps for a visitor ──
update private.ride_network set module_enabled = false, quote_enabled = false, external_apps_enabled = true where environment = 'simulation';
update private.ride_external_apps set enabled = true where environment = 'simulation' and code in ('uber', 'indrive');

select tests.authenticate_anon();
select is(public.ride_external_direct_public(), '[]'::jsonb, 'com a chave do visitante desligada, a lista vem vazia');
select tests.clear_authentication();

insert into public.platform_settings (key, value, internal) values ('ride_guest_external_enabled', 'true'::jsonb, true);
create temp table listed_apps as select string_agg(a.code, ',' order by a.position) as codes from private.ride_external_apps a
  where a.environment = 'simulation' and private.ride_external_app_listed(a);
grant select on listed_apps to anon, authenticated;
select tests.authenticate_anon();
select is((select string_agg(e->>'code', ',' order by o) from jsonb_array_elements(public.ride_external_direct_public()) with ordinality x(e, o)),
          (select codes from listed_apps),
          'com as duas chaves ligadas, o visitante lê os mesmos aplicativos, na mesma ordem');
select ok(not exists(select from jsonb_array_elements(public.ride_external_direct_public()) e
            where e->'estimate' is distinct from 'null'::jsonb), 'nunca há estimativa de preço');
select tests.clear_authentication();

update private.ride_network set external_apps_enabled = false where environment = 'simulation';
select tests.authenticate_anon();
select is(public.ride_external_direct_public(), '[]'::jsonb, 'com a entrada direta desligada, a lista some também para o visitante');
select throws_ok($$select public.ride_notify_me('{"lat":-23.5,"lng":-46.6}')$$, '42501', null, 'visitante não chama o Avise-me');
select tests.clear_authentication();

select * from finish();
rollback;
