begin;
select plan(6);

insert into private.notify_dispatch_http_requests (id, requested_at)
values (-21401, now() - interval '1 minute'),
       (-21402, now() - interval '1 minute'),
       (-21403, now() - interval '25 hours'),
       (-21404, now() - interval '1 minute');

insert into net._http_response (id, status_code, timed_out, error_msg, created)
values (-21401, 200, false, null, now()),
       (-21402, null, true, 'synthetic transport error', now()),
       (-21404, 403, false, null, now() - interval '2 minutes'),
       (-21405, 503, false, null, now());

select results_eq(
  $$select id, status_code, timed_out, transport_error
      from private.notify_dispatch_http_responses() where id < 0 order by id$$,
  $$values (-21402::bigint, null::integer, true, true), (-21401::bigint, 200, false, false)$$,
  'the report omits foreign and stale responses and reports the transport failure');

select ok(not exists (
  select 1 from unnest(array['anon','authenticated','service_role']) as api(role_name)
   where has_table_privilege(role_name, 'private.notify_dispatch_http_requests', 'select')
      or has_function_privilege(role_name, 'private.notify_dispatch_http_responses()', 'execute')
), 'API roles cannot read dispatcher diagnostics');

select private.dispatch_notifications();
select ok(not exists (select from private.notify_dispatch_http_requests where id = -21403),
          'the job expires old request IDs even without work to send');
select ok(exists (select from private.notify_dispatch_http_requests where id = -21401),
          'the job retains recent request IDs');

select vault.create_secret('https://notify-dispatch.invalid/', 'notify_dispatch_url');
select vault.create_secret('local-notify-fixture', 'cron_secret');
insert into public.notifications (channel, template, scheduled_for)
values ('email', 'proposta_recebida', now() - interval '10 minutes');

-- pg_net starts HTTP calls only after commit. This transaction is rolled back.
select lives_ok('select private.dispatch_notifications()', 'the job enqueues an HTTP request');
select is((select count(*) from private.notify_dispatch_http_requests r
             join net.http_request_queue q on q.id = r.id
            where q.url = 'https://notify-dispatch.invalid/'),
          1::bigint, 'the job records the ID returned by pg_net');

select * from finish();
rollback;
