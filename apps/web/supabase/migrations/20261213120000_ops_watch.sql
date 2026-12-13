-- GUI-118: monitoring that needs no outside account.
--  * public.report_client_error stores a scrubbed error report from the app, so errors are
--    recorded even without a Sentry DSN. No user, session, IP or request body is stored.
--  * private.ops_watch, every 5 minutes from pg_cron, opens the public site from Supabase
--    (outside GitHub) and e-mails the admins when two checks in a row fail, when the site
--    comes back, and when the app reports many errors in an hour.
--  * The e-mail goes through the existing outbox (public.notifications) and notify-dispatch.

-- ---------------------------------------------------------------------------
-- Error reports from the app
-- ---------------------------------------------------------------------------

create table private.client_errors (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  release text not null default '' check (char_length(release) <= 64),
  path text not null default '' check (char_length(path) <= 200),
  name text not null default '' check (char_length(name) <= 120),
  message text not null default '' check (char_length(message) <= 500),
  stack text not null default '' check (char_length(stack) <= 4000)
);
create index client_errors_occurred_idx on private.client_errors (occurred_at desc);
alter table private.client_errors enable row level security;
revoke all on private.client_errors from public, anon, authenticated, service_role;

-- Masks e-mail addresses and long digit runs (CPF, CNPJ, phone, card) that the browser-side
-- scrubbing may have missed.
create function private.scrub_report_text(p_text text, p_limit int)
returns text
language sql
immutable
set search_path = ''
as $$
  select left(
    regexp_replace(
      regexp_replace(coalesce(p_text, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '[email]', 'g'),
      '\d[\d .()/-]{9,}\d', '[número]', 'g'),
    p_limit);
$$;
revoke all on function private.scrub_report_text(text, int) from public, anon, authenticated, service_role;

create function public.report_client_error(
  p_release text,
  p_path text,
  p_name text,
  p_message text,
  p_stack text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Global cap: past 300 reports in the last hour the rest are dropped, so a loop in the
  -- app or abuse of this public endpoint cannot fill the table.
  if (select count(*) from private.client_errors where occurred_at > now() - interval '1 hour') >= 300 then
    return;
  end if;
  insert into private.client_errors (release, path, name, message, stack)
  values (
    left(regexp_replace(coalesce(p_release, ''), '[^A-Za-z0-9._-]', '', 'g'), 64),
    -- Only the path: the query string and the fragment can carry tokens or personal data.
    private.scrub_report_text(split_part(split_part(coalesce(p_path, ''), '?', 1), '#', 1), 200),
    private.scrub_report_text(p_name, 120),
    private.scrub_report_text(p_message, 500),
    private.scrub_report_text(p_stack, 4000)
  );
end;
$$;
revoke all on function public.report_client_error(text, text, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.report_client_error(text, text, text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Site checks and alerts
-- ---------------------------------------------------------------------------

create table private.site_probes (
  id bigint generated always as identity primary key,
  requested_at timestamptz not null default now(),
  request_id bigint,
  status_code int,
  ok boolean,
  checked_at timestamptz
);
create index site_probes_pending_idx on private.site_probes (id) where checked_at is null;
alter table private.site_probes enable row level security;
revoke all on private.site_probes from public, anon, authenticated, service_role;

create table private.ops_alerts (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('site_down', 'client_errors')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index ops_alerts_one_open_idx on private.ops_alerts (kind) where closed_at is null;
alter table private.ops_alerts enable row level security;
revoke all on private.ops_alerts from public, anon, authenticated, service_role;

alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional'));

-- Queues one e-mail per admin with a confirmed address. Always e-mail: the WhatsApp template
-- for this text is not approved. The text is fixed by the callers and has no personal data.
create function private.alert_admins(p_subject text, p_detail text)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  insert into public.notifications (user_id, email, channel, template, params)
  select a.user_id, u.email, 'email'::public.notification_channel, 'alerta_operacional',
         jsonb_build_object('assunto', p_subject, 'detalhe', p_detail)
    from public.admins a
    join auth.users u on u.id = a.user_id
    join public.profiles p on p.id = a.user_id
   where u.email_confirmed_at is not null
     and nullif(u.email, '') is not null
     and p.deleted_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function private.alert_admins(text, text) from public, anon, authenticated, service_role;

create function private.ops_watch(p_site_url text default 'https://workeasy.ia.br/.well-known/workeasy-release.json')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recent boolean[];
begin
  -- 1. pg_net answers after the transaction that asked: read the answers to earlier checks.
  update private.site_probes p
     set status_code = r.status_code,
         ok = (r.status_code = 200 and r.error_msg is null and coalesce(r.timed_out, false) = false),
         checked_at = now()
    from net._http_response r
   where p.checked_at is null
     and p.request_id = r.id
     -- pg_net reuses ids after a restart: only an answer newer than the check counts.
     and r.created >= p.requested_at;
  -- A check still without an answer after 3 minutes counts as a failure.
  update private.site_probes
     set ok = false, checked_at = now()
   where checked_at is null
     and requested_at < now() - interval '3 minutes';

  -- 2. Site alert: two failed checks in a row open it, one good check closes it.
  select array_agg(s.ok order by s.id desc)
    into v_recent
    from (select id, ok from private.site_probes where checked_at is not null order by id desc limit 2) s;
  if v_recent = array[false, false]
     and not exists (select 1 from private.ops_alerts where kind = 'site_down' and closed_at is null) then
    insert into private.ops_alerts (kind) values ('site_down');
    perform private.alert_admins(
      'Site do WorkEasy fora do ar',
      'Duas verificações seguidas do site, feitas a partir do Supabase com 5 minutos de intervalo, falharam. Confira o monitor do site e a última publicação.');
  elsif v_recent[1] is true
     and exists (select 1 from private.ops_alerts where kind = 'site_down' and closed_at is null) then
    update private.ops_alerts set closed_at = now() where kind = 'site_down' and closed_at is null;
    perform private.alert_admins(
      'Site do WorkEasy voltou a responder',
      'A verificação mais recente do site, feita a partir do Supabase, respondeu normalmente.');
  end if;

  -- 3. Error alert: 20 or more reports in the last hour, at most once every 6 hours.
  if (select count(*) from private.client_errors where occurred_at > now() - interval '1 hour') >= 20
     and not exists (select 1 from private.ops_alerts
                      where kind = 'client_errors' and opened_at > now() - interval '6 hours') then
    insert into private.ops_alerts (kind, closed_at) values ('client_errors', now());
    perform private.alert_admins(
      'Muitos erros no app WorkEasy',
      'O app registrou 20 ou mais erros na última hora. Os relatos estão na tabela private.client_errors.');
  end if;

  -- 4. Next check. The answer is read on the next run.
  if p_site_url is not null then
    insert into private.site_probes (request_id)
    values (net.http_get(url := p_site_url, timeout_milliseconds := 10000));
  end if;

  -- 5. Retention.
  delete from private.client_errors where occurred_at < now() - interval '30 days';
  delete from private.site_probes where requested_at < now() - interval '7 days';
  delete from private.ops_alerts where opened_at < now() - interval '180 days';
end;
$$;
revoke all on function private.ops_watch(text) from public, anon, authenticated, service_role;

select cron.schedule('workeasy-ops-watch', '*/5 * * * *', 'select private.ops_watch()');
