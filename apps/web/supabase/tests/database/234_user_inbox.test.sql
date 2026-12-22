-- Plan FD-07: the revision box behind the live screens. Who reads it, who is told of each change, and that a failure
-- in the notice never stops the business write.
begin;
select no_plan();
select tests.setup_fixture();
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon, service_role;

create function pg_temp.told(p_topic text) returns text[] language sql as $$
  select coalesce(array_agg(replace(u.email, '@test.local', '') order by u.email), '{}')
    from public.user_inbox i join auth.users u on u.id = i.user_id where i.topic = p_topic;
$$;

-- ---------------------------------------------------------------- switch and shape
select is((select value from public.platform_settings where key = 'live_updates_enabled'), 'false'::jsonb, 'the switch starts off');
select ok((select not internal from public.platform_settings where key = 'live_updates_enabled'), 'the app reads the switch');
select throws_ok($$update public.platform_settings set value = '"sim"' where key = 'live_updates_enabled'$$, '23514', null,
                 'the switch is a boolean');
select is((select array_agg(column_name::text order by column_name::text) from information_schema.columns
            where table_schema = 'public' and table_name = 'user_inbox'),
          array['revision', 'topic', 'updated_at', 'user_id'], 'the message has nothing but person, topic, revision and date');
select ok(not exists (select 1 from pg_publication where pubname = 'supabase_realtime')
          or exists (select 1 from pg_publication_tables
                      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'user_inbox'),
          'the table is in the realtime publication');

insert into public.requests (client_id, occupation_slug, neighborhood_id, description)
values (tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido com a chave desligada');
select is((select count(*)::int from public.user_inbox), 0, 'with the switch off nothing is written');

update public.platform_settings set value = 'true' where key = 'live_updates_enabled';

-- ---------------------------------------------------------------- who is told
insert into public.requests (client_id, occupation_slug, neighborhood_id, description)
values (tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Torneira pingando na cozinha');
insert into ids select 'req', id from public.requests where description = 'Torneira pingando na cozinha';
select is((select array_agg(i.user_id order by i.user_id) from public.user_inbox i where i.topic = 'requests'),
          (select array_agg(x order by x) from (select tests.uid('client_a') as x
             union select c.id from private.request_candidates((select id from ids where name = 'req')) as c(id)) s),
          'a request tells the client and exactly who may answer it');
select ok(not ('client_b' = any (pg_temp.told('requests'))), 'another client is not told');
select ok(not ('provider_b' = any (pg_temp.told('requests'))), 'a provider of another trade and area is not told');

update public.requests set last_renotify_at = now() where id = (select id from ids where name = 'req');
select is((select revision from public.user_inbox where user_id = tests.uid('client_a') and topic = 'requests'), 1::bigint,
          'an internal column does not ring');
update public.requests set urgent = true where id = (select id from ids where name = 'req');
select is((select revision from public.user_inbox where user_id = tests.uid('client_a') and topic = 'requests'), 2::bigint,
          'an edit raises the revision');

insert into public.proposals (request_id, provider_id, price_cents)
values ((select id from ids where name = 'req'), tests.uid('provider_c'), 12000);
select is(pg_temp.told('proposals'), array['client_a', 'provider_c'], 'a proposal tells the client and its author');

insert into ids values ('booking', tests.make_booking('provider_c', 'client_a', 't-reparo', tests.sp_period('2030-06-03 09:00')));
select is(pg_temp.told('bookings'), array['client_a', 'provider_c'], 'a booking tells both sides');

insert into public.payments (booking_id, provider_id, payer_id, asaas_payment_id, method, amount_cents, status)
values ((select id from ids where name = 'booking'), tests.uid('provider_c'), tests.uid('client_a'), 'pay_inbox', 'pix', 10000, 'pending');
select is(pg_temp.told('payments'), array['client_a', 'provider_c'], 'a charge tells both sides');
update public.payments set status = 'received' where asaas_payment_id = 'pay_inbox';
select ok((select revision >= 2 from public.user_inbox where user_id = tests.uid('client_a') and topic = 'payments'),
          'and so does its confirmation');

update public.providers set bio = 'Texto novo' where id = tests.uid('provider_d');
select is(pg_temp.told('provider'), '{}'::text[], 'a new text on the page does not ring');
update public.providers set status = 'suspended' where id = tests.uid('provider_d');
select is(pg_temp.told('provider'), array['provider_d'], 'a new status tells only the provider');

-- ---------------------------------------------------------------- who reads
select tests.authenticate_as('client_a');
select is((select count(*)::int from public.user_inbox where user_id <> auth.uid()), 0, 'a person never reads the box of another');
select ok(exists (select 1 from public.user_inbox), 'and reads their own');
select throws_ok($$insert into public.user_inbox (user_id, topic) values (auth.uid(), 'notices')$$, '42501', null, 'the API does not insert');
select throws_ok($$update public.user_inbox set revision = 99$$, '42501', null, 'the API does not update');
select throws_ok($$delete from public.user_inbox$$, '42501', null, 'the API does not delete');
select throws_ok($$select private.bump_inbox(array[auth.uid()], 'notices')$$, '42501', null, 'the API does not ring');
select tests.authenticate_anon();
select throws_ok($$select * from public.user_inbox$$, '42501', null, 'a visitor reads nothing');
select tests.clear_authentication();

-- ---------------------------------------------------------------- limits and failure
select lives_ok($$select private.bump_inbox(array[gen_random_uuid(), null], 'rides')$$, 'an account that is gone is ignored');
select is(pg_temp.told('rides'), '{}'::text[], 'and leaves no row');
select lives_ok($$select private.bump_inbox(array[tests.uid('client_a')], 'assunto-que-nao-existe')$$, 'a topic outside the list does not raise');
select ok((select prosrc from pg_proc where oid = 'private.inbox_request_changed()'::regprocedure) ~ 'limit 200', 'one event tells at most 200 providers');

create function pg_temp.broken() returns trigger language plpgsql as $$ begin raise exception 'caixa quebrada'; end $$;
create trigger broken before insert or update on public.user_inbox for each row execute function pg_temp.broken();
select lives_ok(format($$insert into public.requests (client_id, occupation_slug, neighborhood_id, description)
                         values (%L, 't-reparo', %L, 'Pedido com a caixa quebrada')$$, tests.uid('client_b'), tests.neighborhood('t-bairro-1')),
                'a broken box does not stop the request');
select is((select count(*)::int from public.requests where description = 'Pedido com a caixa quebrada'), 1, 'which is saved');

select * from finish();
rollback;
