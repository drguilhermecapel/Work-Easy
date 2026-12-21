-- FD-09 (docs/operacao/plano/FD-09.md; plan decision 11 in docs/operacao/26-plano-leigo-corrida-mundo.md), part 2 of 2:
-- nobody is left without a notice for lack of one channel, the notice leaves in seconds and one tap opens the item.
--
-- Everything here sits behind the internal switch notify_failover_enabled (starts off). While it is off,
-- private.notify queues exactly what it queued before (one channel, no fallback, no route), the four new
-- templates are not queued, the insert trigger calls nothing and notification_opened records nothing.
--
-- With the switch on:
--   * private.notify queues the channel order of the person: push (seam below, FD-10), WhatsApp when the
--     phone is confirmed, e-mail when the address is confirmed. The first goes to `channel`, the rest to
--     `next_channels`; notify-dispatch moves on to the next one in the same run when a channel has no
--     credential, no contact or fails for good, and marks 'skipped' only when the list is over.
--     The daily cap still counts one per notice, on the destination of the first channel (as before).
--   * `route` keeps the in-app path of the item (closed list, mirrored by routeFor in
--     supabase/functions/_shared/notifications.ts): /pedidos/:id, /atendimentos/:id, /pro/pedidos,
--     /pro/cadastro, /corridas. The e-mail links to the site address plus this path; the WhatsApp URL
--     button and the device notice will use it too.
--   * an insert into public.notifications calls notify-dispatch right away through pg_net, with the same
--     Vault secrets as the one-minute job (private.dispatch_notifications), which stays as the fallback.
--   * cadastro_aprovado, cadastro_pendencia, cadastro_recusado and pedido_expirado are queued, once each.
--   * public.notification_opened(p_id) lets the owner of a notice record that it was opened.
-- The day of the daily cap comes from private.sp_date, as before: no time zone is written in this file
-- (test/web/market.test.ts).

-- ---------------------------------------------------------------------------
-- Switch
-- ---------------------------------------------------------------------------

insert into public.platform_settings (key, value, internal) values ('notify_failover_enabled', 'false'::jsonb, true)
on conflict (key) do nothing;

alter table public.platform_settings add constraint notify_failover_flag_boolean
  check (key <> 'notify_failover_enabled' or jsonb_typeof(value) = 'boolean');

-- ---------------------------------------------------------------------------
-- Columns and templates
-- ---------------------------------------------------------------------------

alter table public.notifications
  add column next_channels public.notification_channel[] not null default '{}',
  add column route text,
  add column opened_at timestamptz;

-- The closed list of in-app paths; anything else is refused at rest as well as by notify-dispatch.
alter table public.notifications add constraint notifications_route_check check (
  route is null or route ~ ('^/(pedidos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                            '|atendimentos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                            '|pro/pedidos|pro/cadastro|corridas)$'));

alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado'));

-- ---------------------------------------------------------------------------
-- Route of a notice (mirror of routeFor in _shared/notifications.ts)
-- ---------------------------------------------------------------------------

create function private.notification_route(p_template text, p_params jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_template in ('proposta_recebida', 'pedido_expirado')
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pedidos/' || lower(p_params ->> 'request_id')
    when p_template in ('atendimento_confirmado', 'lembrete_atendimento', 'agendamento_solicitado', 'pagamento_recebido')
         and lower(p_params ->> 'booking_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/atendimentos/' || lower(p_params ->> 'booking_id')
    when p_template = 'pedido_novo' then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template = 'atualizacao_corrida' then '/corridas'
  end;
$$;
revoke all on function private.notification_route(text, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- private.notify: channel order (switch on) or the previous behaviour (switch off)
-- ---------------------------------------------------------------------------

-- Queues one message for a user. Only the contacts confirmed by Auth (one-time code) are used:
-- profiles.phone is typed by the user and is informative only. A destination that already got
-- notification_daily_cap messages today gets nothing more; a notice counts once, whatever channel
-- delivers it in the end.
create or replace function private.notify(
  p_user uuid,
  p_template text,
  p_params jsonb,
  p_scheduled_for timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_email text;
  v_failover boolean;
  v_channels public.notification_channel[] := '{}';
  v_destination text;
begin
  if p_user is null then
    return;
  end if;
  select case when u.phone_confirmed_at is not null then nullif(u.phone, '') end,
         case when u.email_confirmed_at is not null then nullif(u.email, '') end
    into v_phone, v_email
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.id = p_user and p.deleted_at is null;

  if v_phone is null and v_email is null then
    return;
  end if;

  if private.setting_int('notification_daily_cap', 50) <= 0 then
    return;
  end if;

  v_failover := private.setting_bool('notify_failover_enabled', false);
  if v_failover then
    -- Seam for FD-10: when a table of active devices exists, 'push' comes first here for a person with an
    -- active device. Until then the order starts at WhatsApp.
    if v_phone is not null then
      v_channels := v_channels || 'whatsapp'::public.notification_channel;
    end if;
    if v_email is not null then
      v_channels := v_channels || 'email'::public.notification_channel;
    end if;
  else
    v_channels := array[case when v_phone is not null then 'whatsapp' else 'email' end::public.notification_channel];
  end if;

  -- The destination of the first channel (WhatsApp exactly when there is a confirmed phone, as before).
  -- When 'push' can come first (FD-10), its key must name the person, not a phone or address.
  v_destination := v_channels[1]::text || ':' || lower(coalesce(v_phone, v_email));

  -- Count and check in one statement: two concurrent writers cannot both pass the cap.
  insert into private.notification_daily_counts as c (day, recipient_key, sent)
  values (private.sp_date(now()), encode(sha256(convert_to(v_destination, 'UTF8')), 'hex'), 1)
  on conflict (day, recipient_key) do update set sent = c.sent + 1
  where c.sent < private.setting_int('notification_daily_cap', 50);
  if not found then
    return;
  end if;

  if v_failover then
    insert into public.notifications (user_id, phone, email, channel, next_channels, route, template, params, scheduled_for)
    values (p_user, v_phone, v_email, v_channels[1], v_channels[2:], private.notification_route(p_template, p_params),
            p_template, coalesce(p_params, '{}'), coalesce(p_scheduled_for, now()));
  else
    insert into public.notifications (user_id, phone, email, channel, template, params, scheduled_for)
    values (p_user, v_phone, v_email, v_channels[1], p_template,
            coalesce(p_params, '{}'), coalesce(p_scheduled_for, now()));
  end if;
end;
$$;

-- Queues a notice unless the same user already got this template about the same entity (p_key names it in
-- the params) within p_window (null: ever). The advisory lock keeps two concurrent writers from both passing.
create function private.notify_once(p_user uuid, p_template text, p_params jsonb, p_key text, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('notify_once:' || p_template || ':' || p_user::text || ':'
                                                 || coalesce(p_params ->> p_key, ''), 0));
  if exists (select 1 from public.notifications n
              where n.user_id = p_user
                and n.template = p_template
                and n.params ->> p_key is not distinct from p_params ->> p_key
                and (p_window is null or n.created_at > now() - p_window)) then
    return;
  end if;
  perform private.notify(p_user, p_template, p_params);
end;
$$;
revoke all on function private.notify_once(uuid, text, jsonb, text, interval) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The four new templates
-- ---------------------------------------------------------------------------

-- Approved (first approval, from draft or review: reinstating a suspended account is not a new approval)
-- or refused (suspended without ever being approved). The texts carry no reason: the admin's words stay in
-- the app and in the audit log.
create function private.notify_provider_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.setting_bool('notify_failover_enabled', false) then
    return null;
  end if;
  if new.status = 'approved' and old.status in ('draft', 'pending_review') then
    perform private.notify_once(new.id, 'cadastro_aprovado', jsonb_build_object('provider_id', new.id), 'provider_id', null);
  elsif new.status = 'suspended' and old.status in ('draft', 'pending_review') then
    perform private.notify_once(new.id, 'cadastro_recusado', jsonb_build_object('provider_id', new.id), 'provider_id',
                                interval '1 day');
  end if;
  return null;
end;
$$;
revoke all on function private.notify_provider_review() from public, anon, authenticated, service_role;

create trigger providers_notify_review
  after update of status on public.providers
  for each row when (old.status is distinct from new.status)
  execute function private.notify_provider_review();

-- Something to fix: a document or a professional registry was rejected. One notice per provider per hour,
-- so a review that rejects several items at once sends one message.
create function private.notify_provider_pending()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.setting_bool('notify_failover_enabled', false) then
    return null;
  end if;
  perform private.notify_once(new.provider_id, 'cadastro_pendencia', jsonb_build_object('provider_id', new.provider_id),
                              'provider_id', interval '1 hour');
  return null;
end;
$$;
revoke all on function private.notify_provider_pending() from public, anon, authenticated, service_role;

create trigger provider_documents_notify_pending
  after update of status on public.provider_documents
  for each row when (new.status = 'rejected' and old.status is distinct from 'rejected')
  execute function private.notify_provider_pending();

create trigger provider_occupations_notify_pending
  after update of registry_status on public.provider_occupations
  for each row when (new.registry_status = 'rejected' and old.registry_status is distinct from 'rejected')
  execute function private.notify_provider_pending();

-- A request reached its deadline: only private.expire_stale moves a request from open to closed.
create function private.notify_request_expired()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.setting_bool('notify_failover_enabled', false) then
    return null;
  end if;
  perform private.notify_once(new.client_id, 'pedido_expirado',
                              jsonb_build_object('request_id', new.id, 'occupation_slug', new.occupation_slug),
                              'request_id', null);
  return null;
end;
$$;
revoke all on function private.notify_request_expired() from public, anon, authenticated, service_role;

create trigger requests_notify_expired
  after update of status on public.requests
  for each row when (old.status = 'open' and new.status = 'closed')
  execute function private.notify_request_expired();

-- ---------------------------------------------------------------------------
-- Sending right away
-- ---------------------------------------------------------------------------

-- After a statement that queued something due now, ask pg_net to call notify-dispatch (once per transaction;
-- pg_net sends after the commit, so the dispatcher sees the rows). A failure here never stops the insert:
-- the one-minute job is still there.
create function private.dispatch_notifications_now()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.setting_bool('notify_failover_enabled', false) then
    return null;
  end if;
  if coalesce(current_setting('workeasy.notify_dispatch_called', true), '') = 'on' then
    return null;
  end if;
  if not exists (select 1 from queued q where q.status = 'queued' and q.scheduled_for <= now()) then
    return null;
  end if;
  perform set_config('workeasy.notify_dispatch_called', 'on', true);
  begin
    perform private.dispatch_notifications();
  exception when others then
    raise warning 'notify-dispatch call failed (the one-minute job will send): %', sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function private.dispatch_notifications_now() from public, anon, authenticated, service_role;

create trigger notifications_dispatch_now
  after insert on public.notifications
  referencing new table as queued
  for each statement
  execute function private.dispatch_notifications_now();

-- ---------------------------------------------------------------------------
-- Opened
-- ---------------------------------------------------------------------------

-- The owner of a notice records that it was opened (the first time counts). Base for escalating later.
create function public.notification_opened(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not private.setting_bool('notify_failover_enabled', false) then
    return false;
  end if;
  update public.notifications n
     set opened_at = coalesce(n.opened_at, now())
   where n.id = p_id and n.user_id = (select auth.uid());
  return found;
end;
$$;
revoke all on function public.notification_opened(uuid) from public, anon, authenticated;
grant execute on function public.notification_opened(uuid) to authenticated;
