-- pg_net is shared with mobility and other jobs. Keep only the request ID
-- and enqueue time so the operations report can identify this dispatcher.
-- Match pg_net's unlogged queue and response tables so a crash recovery
-- cannot associate a reused ID with an older request.
create unlogged table private.notify_dispatch_http_requests (
  id bigint primary key,
  requested_at timestamptz not null default now()
);

create index notify_dispatch_http_requests_requested_at_idx
  on private.notify_dispatch_http_requests (requested_at);

alter table private.notify_dispatch_http_requests enable row level security;
revoke all on private.notify_dispatch_http_requests from public, anon, authenticated, service_role;

create function private.notify_dispatch_http_responses()
returns table (id bigint, status_code integer, timed_out boolean, transport_error boolean, created timestamptz)
language sql stable
set search_path = ''
as $$
  select response.id, response.status_code, response.timed_out,
         response.error_msg is not null, response.created
    from private.notify_dispatch_http_requests request
    join net._http_response response
      on response.id = request.id and response.created >= request.requested_at;
$$;

revoke all on function private.notify_dispatch_http_responses() from public, anon, authenticated, service_role;

create or replace function private.dispatch_notifications()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
  v_request_id bigint;
begin
  delete from private.notify_dispatch_http_requests where requested_at <= now() - interval '24 hours';

  if not exists (
    select 1 from public.notifications n
     where (n.status = 'queued' and n.scheduled_for <= now())
        or (n.status = 'sending' and (n.claimed_at is null or n.claimed_at < now() - interval '10 minutes'))
  ) then
    return;
  end if;
  select ds.decrypted_secret into v_url from vault.decrypted_secrets ds where ds.name = 'notify_dispatch_url';
  select ds.decrypted_secret into v_secret from vault.decrypted_secrets ds where ds.name = 'cron_secret';
  if v_url is null or v_secret is null then
    return;
  end if;

  v_request_id := net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_secret),
    body := '{}'::jsonb
  );
  insert into private.notify_dispatch_http_requests (id) values (v_request_id)
  on conflict (id) do update set requested_at = excluded.requested_at;
end;
$$;
