-- FD-09 (migrations 20261221110001 and 20261221110002): channel order with fallback, direct link, the four
-- new templates, sending right away and the opened mark, all behind notify_failover_enabled (starts off).
-- Fixture contacts: client_a has a confirmed phone and e-mail, client_b only a confirmed e-mail.
begin;
select plan(46);
select has_function('tests', 'setup_fixture', 'test helpers are installed (run 00_helpers first)');
select tests.setup_fixture();

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated, anon, service_role;
insert into ids values ('req_a', md5('s232-req-a')::uuid), ('req_b', md5('s232-req-b')::uuid), ('req_x', md5('s232-req-x')::uuid);

-- ---------------------------------------------------------------------------
-- Switch, columns, enum
-- ---------------------------------------------------------------------------

select is((select value from public.platform_settings where key = 'notify_failover_enabled'), 'false'::jsonb,
          'the switch exists and starts off');
select ok((select internal from public.platform_settings where key = 'notify_failover_enabled'),
          'the switch is internal (admins only)');
select throws_ok($$update public.platform_settings set value = '"sim"' where key = 'notify_failover_enabled'$$, '23514', null,
                 'the switch is true or false');
select has_column('public', 'notifications', 'next_channels', 'notifications keep the channels still to try');
select has_column('public', 'notifications', 'route', 'notifications keep the in-app path of the item');
select has_column('public', 'notifications', 'opened_at', 'notifications keep when the notice was opened');
select ok('push' = any(enum_range(null::public.notification_channel)::text[]), 'push is a notification channel');

-- ---------------------------------------------------------------------------
-- Switch off: exactly as before
-- ---------------------------------------------------------------------------

delete from private.notification_daily_counts;
select private.notify(tests.uid('client_a'), 'proposta_recebida', jsonb_build_object('request_id', (select id from ids where name = 'req_a'), 'marker', 's232-off'));
select private.notify(tests.uid('client_b'), 'proposta_recebida', jsonb_build_object('request_id', (select id from ids where name = 'req_a'), 'marker', 's232-off'));
select results_eq(
  $$select channel::text, next_channels::text, route from public.notifications where params ->> 'marker' = 's232-off' order by channel$$,
  $$values ('email', '{}', null::text), ('whatsapp', '{}', null::text)$$,
  'switch off: one channel per notice, no fallback and no route, as before');

update public.providers set status = 'pending_review' where id = tests.uid('provider_c');
update public.providers set status = 'approved' where id = tests.uid('provider_c');
select is((select count(*)::int from public.notifications where template like 'cadastro_%'), 0,
          'switch off: no registration notice');
select is((select count(*)::int from private.notify_dispatch_http_requests where requested_at >= now()), 0,
          'switch off: an insert does not call the dispatcher');

-- ---------------------------------------------------------------------------
-- Switch on: channel order and route
-- ---------------------------------------------------------------------------

update public.platform_settings set value = 'true' where key = 'notify_failover_enabled';

select private.notify(tests.uid('client_a'), 'proposta_recebida', jsonb_build_object('request_id', (select id from ids where name = 'req_a'), 'marker', 's232-on'));
select private.notify(tests.uid('client_b'), 'proposta_recebida', jsonb_build_object('request_id', (select id from ids where name = 'req_a'), 'marker', 's232-on'));
select is((select channel::text || ' > ' || next_channels::text from public.notifications
            where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_a')), 'whatsapp > {email}',
          'confirmed phone and e-mail: WhatsApp first, then e-mail');
select is((select channel::text || ' > ' || next_channels::text from public.notifications
            where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_b')), 'email > {}',
          'confirmed e-mail only: e-mail and nothing after it');
select is((select route from public.notifications where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_a')),
          '/pedidos/' || (select id from ids where name = 'req_a')::text, 'the notice keeps the path of the request');
select is((select count(*)::int from public.notifications where params ->> 'marker' = 's232-on' and channel = 'push'), 0,
          'no notice starts on the device channel before FD-10');

select is(private.notification_route('atendimento_confirmado', jsonb_build_object('booking_id', md5('x')::uuid)),
          '/atendimentos/' || md5('x')::uuid::text, 'a booking notice opens the booking');
select is(private.notification_route('pedido_novo', '{}'), '/pro/pedidos', 'a new request notice opens the provider requests');
select is(private.notification_route('pedido_novo', jsonb_build_object('request_id', upper(md5('x')::uuid::text))),
          '/pro/pedidos?pedido=' || md5('x')::uuid, 'with the request, it opens that request (QT-09)');
select is(private.notification_route('pedido_novo', '{"request_id": "x&next=/admin"}'), '/pro/pedidos', 'a request id that is not a uuid is left out');
select ok(private.journey_step_allowed('resposta', 'pedido_visto') and not private.journey_step_allowed('pedido', 'pedido_visto'),
          'seeing a request is a step of the answer journey only (QT-09)');
select is(private.notification_route('proposta_recebida', '{"request_id": "../admin"}'), null, 'an id that is not a uuid gives no route');
select is(private.notification_route('orcamento_respondido', '{}'), null, 'a template without a screen in the list gives no route');
select throws_ok(format($$insert into public.notifications (user_id, channel, template, route) values (%L, 'email', 'pedido_novo', '/admin')$$,
                        tests.uid('client_b')),
                 '23514', null, 'a path outside the closed list is refused at rest');

-- ---------------------------------------------------------------------------
-- The daily cap counts one per notice
-- ---------------------------------------------------------------------------

delete from private.notification_daily_counts;
update public.platform_settings set value = '2' where key = 'notification_daily_cap';
select private.notify(tests.uid('client_a'), 'lembrete_atendimento', '{"marker": "s232-cap"}');
select private.notify(tests.uid('client_a'), 'lembrete_atendimento', '{"marker": "s232-cap"}');
select private.notify(tests.uid('client_a'), 'lembrete_atendimento', '{"marker": "s232-cap"}');
select is((select count(*)::int from public.notifications where params ->> 'marker' = 's232-cap'), 2,
          'switch on: the cap still stops the third notice of the day');
select is((select count(*)::int from private.notification_daily_counts), 1,
          'one counter for the person: the fallback e-mail is not counted again');
select is((select sent from private.notification_daily_counts), 2, 'each notice counts once');
update public.platform_settings set value = '50' where key = 'notification_daily_cap';

-- ---------------------------------------------------------------------------
-- The four new templates, once each
-- ---------------------------------------------------------------------------

-- Approved: first approval only, and once
update public.providers set status = 'pending_review' where id = tests.uid('provider_c');
update public.providers set status = 'approved' where id = tests.uid('provider_c');
update public.providers set status = 'pending_review' where id = tests.uid('provider_c');
update public.providers set status = 'approved' where id = tests.uid('provider_c');
select is((select count(*)::int from public.notifications where template = 'cadastro_aprovado' and user_id = tests.uid('provider_c')), 1,
          'cadastro_aprovado is queued once');
select is((select route from public.notifications where template = 'cadastro_aprovado' and user_id = tests.uid('provider_c')), '/pro/cadastro',
          'the registration notice opens the registration screen');
update public.providers set status = 'suspended' where id = tests.uid('provider_c');
update public.providers set status = 'approved' where id = tests.uid('provider_c');
select is((select count(*)::int from public.notifications where template in ('cadastro_aprovado', 'cadastro_recusado') and user_id = tests.uid('provider_c')), 1,
          'suspending an approved account and reinstating it is neither a refusal nor a new approval');

-- Refused: suspended without ever being approved, once a day
update public.providers set status = 'draft' where id = tests.uid('provider_d');
update public.providers set status = 'suspended' where id = tests.uid('provider_d');
update public.providers set status = 'pending_review' where id = tests.uid('provider_d');
update public.providers set status = 'suspended' where id = tests.uid('provider_d');
select is((select count(*)::int from public.notifications where template = 'cadastro_recusado' and user_id = tests.uid('provider_d')), 1,
          'cadastro_recusado is queued once');

-- Something to fix: a rejected document or registry, one notice per review
insert into public.provider_documents (id, provider_id, step, storage_path) values
  (md5('s232-doc-1')::uuid, tests.uid('provider_e'), 'documento_selfie', tests.uid('provider_e')::text || '/s232-1.jpg'),
  (md5('s232-doc-2')::uuid, tests.uid('provider_e'), 'documento_selfie', tests.uid('provider_e')::text || '/s232-2.jpg');
update public.provider_documents set status = 'rejected', rejection_reason = 'Foto ilegível' where id = md5('s232-doc-1')::uuid;
update public.provider_documents set status = 'rejected', rejection_reason = 'Foto ilegível' where id = md5('s232-doc-2')::uuid;
update public.provider_documents set rejection_reason = 'Foto escura' where id = md5('s232-doc-2')::uuid;
select is((select count(*)::int from public.notifications where template = 'cadastro_pendencia' and user_id = tests.uid('provider_e')), 1,
          'two rejected documents in one review queue one cadastro_pendencia');
select ok(not exists (select 1 from public.notifications where template = 'cadastro_pendencia' and params::text like '%Foto%'),
          'the reason typed by the admin stays out of the notice');
update public.provider_occupations set registry_status = 'rejected' where provider_id = tests.uid('provider_b') and occupation_slug = 't-medico';
select is((select count(*)::int from public.notifications where template = 'cadastro_pendencia' and user_id = tests.uid('provider_b')), 1,
          'a rejected registry queues cadastro_pendencia');

-- Expired request: only the deadline closes it
insert into public.requests (id, client_id, occupation_slug, neighborhood_id, description)
values ((select id from ids where name = 'req_b'), tests.uid('client_b'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido de teste 232 que vence');
update public.requests set expires_at = now() - interval '1 minute' where id = (select id from ids where name = 'req_b');
select private.expire_stale();
select private.expire_stale();
update public.requests set status = 'open' where id = (select id from ids where name = 'req_b');
update public.requests set status = 'closed' where id = (select id from ids where name = 'req_b');
select is((select count(*)::int from public.notifications where template = 'pedido_expirado' and user_id = tests.uid('client_b')), 1,
          'pedido_expirado is queued once per request');
select is((select route || ' ' || (params ->> 'occupation_slug') from public.notifications
            where template = 'pedido_expirado' and user_id = tests.uid('client_b')),
          '/pedidos/' || (select id from ids where name = 'req_b')::text || ' t-reparo',
          'the expired notice opens the request and names its occupation');
insert into public.requests (id, client_id, occupation_slug, neighborhood_id, description)
values ((select id from ids where name = 'req_x'), tests.uid('client_a'), 't-reparo', tests.neighborhood('t-bairro-1'), 'Pedido de teste 232 cancelado');
update public.requests set status = 'canceled' where id = (select id from ids where name = 'req_x');
select is((select count(*)::int from public.notifications where template = 'pedido_expirado' and params ->> 'request_id' = (select id from ids where name = 'req_x')::text), 0,
          'a request that did not reach its deadline queues nothing');

-- ---------------------------------------------------------------------------
-- Sending right away
-- ---------------------------------------------------------------------------

select vault.create_secret('https://notify-dispatch-232.invalid/', 'notify_dispatch_url');
select vault.create_secret('local-notify-fixture', 'cron_secret');
-- Earlier inserts of this transaction already asked (with no secrets): start over, as a new transaction would
select set_config('workeasy.notify_dispatch_called', '', true);
select private.notify(tests.uid('client_b'), 'pedido_novo', '{"marker": "s232-now"}');
select private.notify(tests.uid('client_a'), 'pedido_novo', '{"marker": "s232-now"}');
select is((select count(*)::int from private.notify_dispatch_http_requests r
             join net.http_request_queue q on q.id = r.id
            where q.url = 'https://notify-dispatch-232.invalid/'), 1,
          'an insert asks pg_net to call the dispatcher, once per transaction');
select is((select q.headers ->> 'Authorization' from private.notify_dispatch_http_requests r
             join net.http_request_queue q on q.id = r.id
            where q.url = 'https://notify-dispatch-232.invalid/'), 'Bearer local-notify-fixture',
          'with the same secret as the one-minute job');
select set_config('workeasy.notify_dispatch_called', '', true);
select private.notify(tests.uid('client_b'), 'lembrete_atendimento', '{"marker": "s232-later"}', now() + interval '1 day');
select is((select count(*)::int from private.notify_dispatch_http_requests r
             join net.http_request_queue q on q.id = r.id
            where q.url = 'https://notify-dispatch-232.invalid/'), 1,
          'a notice for later does not call the dispatcher');
select is((select count(*)::int from cron.job where jobname = 'workeasy-dispatch-notifications'), 1,
          'the one-minute job stays as the fallback');

-- ---------------------------------------------------------------------------
-- Opened
-- ---------------------------------------------------------------------------

-- The ids are read before signing in: RLS would hide the other person's notice from the subquery
insert into ids select 'notice_a', id from public.notifications where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_a');
insert into ids select 'notice_b', id from public.notifications where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_b');
select tests.authenticate_as('client_a');
select is(public.notification_opened((select id from ids where name = 'notice_a')), true, 'the owner marks a notice as opened');
select is(public.notification_opened((select id from ids where name = 'notice_b')), false, 'nobody marks the notice of someone else');
select tests.clear_authentication();
select ok((select opened_at is not null from public.notifications where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_a'))
          and (select opened_at is null from public.notifications where params ->> 'marker' = 's232-on' and user_id = tests.uid('client_b')),
          'only the owner''s notice has opened_at');
select tests.authenticate_anon();
select throws_ok($$select public.notification_opened(gen_random_uuid())$$, '42501', null, 'anon cannot call notification_opened');
select tests.clear_authentication();

update public.platform_settings set value = 'false' where key = 'notify_failover_enabled';
select tests.authenticate_as('client_b');
select is(public.notification_opened((select id from ids where name = 'notice_b')), false, 'switch off: nothing is recorded');
select tests.clear_authentication();

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

select ok(not exists (
  select 1 from unnest(array['anon', 'authenticated']) as api(role_name)
   cross join unnest(array['private.notify_once(uuid,text,jsonb,text,interval)', 'private.notification_route(text,jsonb)',
                           'private.notify_provider_review()', 'private.notify_provider_pending()', 'private.notify_request_expired()',
                           'private.dispatch_notifications_now()']) as fn(signature)
   where has_function_privilege(role_name, fn.signature, 'execute')
), 'API roles cannot execute the new private functions');

select * from finish();
rollback;
