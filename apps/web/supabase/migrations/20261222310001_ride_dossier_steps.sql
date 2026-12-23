-- Plan DM-11: the registration of a driver in steps. The dossier (20261127000601) stays as it is; this adds
--  * the date by which the answer is expected, in business days, with the same term of the other registrations
--    (platform_settings.provider_review_sla_days, starts at 3). A forecast, never a promise;
--  * which documents were refused. Reopening keeps the accepted ones, so the driver sends again only what was refused;
--  * the notice of the result, behind notify_failover_enabled as every other notice of a registration;
--  * the queue of the administrators with its dates, and the signal L05 of the daily e-mail.

alter table private.ride_dossiers
  add column submitted_at timestamptz,
  add column due_on date,
  add column rejected_kinds text[] not null default '{}' check (rejected_kinds <@ array['driver_photo', 'vehicle_photo',
    'driver_license', 'municipal_permit', 'vehicle_license', 'vehicle_certificate', 'insurance']);

-- 1. Entering review writes the dates; the refusal of before is over ------------------------------------------
create function private.stamp_ride_dossier() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.submitted_at := now();
  new.due_on := private.next_review_date();
  new.rejected_kinds := '{}';
  new.rejection_reason := null;
  return new;
end $$;
create trigger ride_dossier_dates before update of status on private.ride_dossiers
  for each row when (new.status = 'submitted' and old.status is distinct from new.status) execute function private.stamp_ride_dossier();
-- Already in review: the date counts from today, so nobody opens the screen to a date already past
update private.ride_dossiers set submitted_at = now(), due_on = private.next_review_date() where status = 'submitted';

-- 2. The administrator says which documents to send again -----------------------------------------------------
-- An empty list is a refusal of the written data only. ride_decide_dossier checks who may refuse, and what.
create function public.ride_return_dossier(p_dossier uuid, p_kinds text[], p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform public.ride_decide_dossier(p_dossier, false, null, null, null, p_reason);
  update private.ride_dossiers set rejected_kinds = array(select distinct k from unnest(coalesce(p_kinds, '{}')) k order by k)
   where id = p_dossier;
  return true;
exception when check_violation then raise exception 'invalid_input';
end $$;

-- 3. The driver opens the refused dossier again, with the accepted documents in place --------------------------
create function private.ride_dossier_reopens(d private.ride_dossiers) returns boolean
language sql stable security definer set search_path = '' as $$
  select d.status = 'rejected' and d.expires_at > now()
     and d.privacy_version = (select privacy_version from private.ride_dossier_policy)
     and not exists (select from private.ride_dossiers o where o.driver_id = d.driver_id and o.id <> d.id
                      and (o.status in ('draft', 'submitted', 'approved') or o.created_at > d.created_at))
$$;

create function public.ride_reopen_dossier(p_dossier uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); v_category text; d private.ride_dossiers;
begin
  if not private.active_ride_dossier_actor() or not private.ride_dossier_open() then raise exception 'not_allowed'; end if;
  select vehicle into v_category from public.ride_drivers where id = u and environment = 'live' for update;
  if not found then raise exception 'not_allowed'; end if;
  select * into d from private.ride_dossiers where id = p_dossier and driver_id = u for update;
  if not found then raise exception 'not_allowed'; end if;
  -- A repeated tap after a lost answer
  if d.status = 'draft' and d.expires_at > now() then return true; end if;
  if not private.ride_dossier_reopens(d) then raise exception 'invalid_transition'; end if;
  if exists (select from public.ride_legs where driver_id = u and status in ('accepted', 'arriving', 'boarded', 'unknown')) then
    raise exception 'driver_has_active_ride';
  end if;
  -- As a new dossier (ride_begin_dossier): out of the streets until the answer, and kept for the approved term from now on
  update public.ride_drivers set status = 'pending', online = false, valid_until = null, updated_at = now() where id = u;
  delete from private.ride_driver_credentials where driver_id = u;
  update private.ride_dossier_files set replaced = true where dossier_id = d.id and not replaced and kind = any (d.rejected_kinds);
  update private.ride_dossiers set status = 'draft', vehicle_category = v_category, reviewed_at = null,
      expires_at = now() + make_interval(days => (select retention_days from private.ride_dossier_policy))
    where id = d.id;
  return true;
end $$;

-- 4. Readings ---------------------------------------------------------------------------------------------------
create function public.ride_dossier_due() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d private.ride_dossiers;
begin
  if not private.active_ride_dossier_actor() then raise exception 'not_allowed'; end if;
  if not private.ride_dossier_open() then return null; end if;
  select * into d from private.ride_dossiers where driver_id = auth.uid() and status <> 'superseded' and expires_at > now()
    order by created_at desc limit 1;
  if not found then return null; end if;
  return jsonb_build_object('due_on', case when d.status = 'submitted' then d.due_on end,
    'late', d.status = 'submitted' and d.due_on < private.sp_date(now()),
    'refused', to_jsonb(d.rejected_kinds), 'can_reopen', private.ride_dossier_reopens(d));
end $$;

create function public.ride_dossier_queue() returns table (driver_id uuid, due_on date, late boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.active_ride_dossier_actor() or not public.is_admin() then raise exception 'not_allowed'; end if;
  return query select d.driver_id, d.due_on, d.due_on < private.sp_date(now()) from private.ride_dossiers d
    where d.status = 'submitted' and d.expires_at > now() and private.ride_dossier_open() order by d.due_on, d.submitted_at;
end $$;

revoke all on function private.stamp_ride_dossier(), private.ride_dossier_reopens(private.ride_dossiers),
  public.ride_return_dossier(uuid, text[], text), public.ride_reopen_dossier(uuid), public.ride_dossier_due(), public.ride_dossier_queue()
  from public, anon, authenticated, service_role;
grant execute on function public.ride_return_dossier(uuid, text[], text), public.ride_reopen_dossier(uuid), public.ride_dossier_due(),
  public.ride_dossier_queue() to authenticated;

-- 5. The notice of the result. The reason stays in the app ----------------------------------------------------
alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado', 'ocupacao_liberada',
  'corrida_aceita', 'corrida_chegou', 'corrida_concluida',
  'motorista_aprovado', 'motorista_pendencia'));
alter table public.notifications drop constraint notifications_route_check;
alter table public.notifications add constraint notifications_route_check check (
  route is null or route ~ ('^/(pedidos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                            '|atendimentos/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
                            '|pro/pedidos([?]pedido=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?'
                            '|pro/cadastro|corridas|motorista)$'));

create or replace function private.notification_route(p_template text, p_params jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_template in ('proposta_recebida', 'pedido_expirado')
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pedidos/' || lower(p_params ->> 'request_id')
    when p_template in ('atendimento_confirmado', 'lembrete_atendimento', 'agendamento_solicitado', 'pagamento_recebido')
         and lower(p_params ->> 'booking_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/atendimentos/' || lower(p_params ->> 'booking_id')
    when p_template = 'pedido_novo'
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pro/pedidos?pedido=' || lower(p_params ->> 'request_id')
    when p_template in ('pedido_novo', 'ocupacao_liberada') then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template in ('motorista_aprovado', 'motorista_pendencia') then '/motorista'
    when p_template in ('atualizacao_corrida', 'corrida_aceita', 'corrida_chegou', 'corrida_concluida') then '/corridas'
  end;
$$;

create function private.notify_ride_dossier() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.setting_bool('notify_failover_enabled', false) then
    perform private.notify_once(new.driver_id, case when new.status = 'approved' then 'motorista_aprovado' else 'motorista_pendencia' end,
      jsonb_build_object('dossier_id', new.id), 'dossier_id', interval '1 hour');
  end if;
  return null;
end $$;
revoke all on function private.notify_ride_dossier() from public, anon, authenticated, service_role;
create trigger ride_dossier_result after update of status on private.ride_dossiers
  for each row when (new.status in ('approved', 'rejected') and old.status is distinct from new.status) execute function private.notify_ride_dossier();

-- 6. The daily e-mail: same signals as 20261222300001, plus L05 -----------------------------------------------
CREATE OR REPLACE FUNCTION private.ops_daily_counts(p_now timestamp with time zone DEFAULT now())
 RETURNS TABLE(id text, label text, occurrences bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select * from (values
    ('S01', 'Eventos de pagamento não concluídos há mais de 10 min',
      (select count(*) from public.payment_events
        where processed_at is null and created_at < p_now - interval '10 minutes')),
    ('S03', 'Falhas e não verificados do webhook (2 dias)',
      (select count(*) from public.audit_log
        where action in ('payment_event.failed', 'payment_event.unverified') and at > p_now - interval '2 days')),
    ('S06', 'Pago com atendimento que não avançou',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status in ('received', 'confirmed') and b.status in ('requested', 'accepted', 'canceled'))),
    ('S07', 'Cobrança pendente vencida com atendimento aceito',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status = 'pending' and b.status = 'accepted' and p.due_date < private.sp_date(p_now))),
    ('S10', 'Conta de recebimento presa',
      (select count(*) from public.provider_payment_accounts a
        where a.status in ('creating', 'key_not_stored', 'key_not_returned')
           or (a.status = 'active' and a.api_key_secret_id is null))),
    ('S16', 'Avisos que falharam nas últimas 24 horas',
      (select count(*) from public.notifications where status = 'failed' and created_at > p_now - interval '24 hours')),
    ('S17', 'Avisos presos em envio',
      (select count(*) from public.notifications
        where status = 'sending' and (claimed_at is null or claimed_at < p_now - interval '10 minutes'))),
    ('S18', 'Avisos na fila vencidos há mais de 5 min',
      (select count(*) from public.notifications where status = 'queued' and scheduled_for < p_now - interval '5 minutes')),
    ('S20', 'Fila vencida e nenhuma chamada do despachante em 10 min',
      (select case when exists (select 1 from public.notifications
                                 where status = 'queued' and scheduled_for < p_now - interval '5 minutes')
                    and not exists (select 1 from private.notify_dispatch_http_responses()
                                     where created > p_now - interval '10 minutes')
                   then 1 else 0 end::bigint)),
    ('S20b', 'Respostas do despachante com erro (24 h)',
      (select count(*) from private.notify_dispatch_http_responses()
        where created > p_now - interval '24 hours'
          and (status_code is distinct from 200 or timed_out or transport_error))),
    ('S21', 'Chaves do despachante ausentes no cofre (de 2)',
      (select 2 - count(*) from vault.secrets where name in ('notify_dispatch_url', 'cron_secret'))),
    -- Launch signals. L01: the date shown to the person has passed. While the review waits for the person there is
    -- no date and it does not count; without a date and with nothing to wait for (a switch or a policy changed), it does.
    ('L01', 'Cadastro com a previsão de resposta vencida',
      (select count(*) from public.providers where status = 'pending_review'
          and (review_due_at < private.sp_date(p_now) or (review_due_at is null and not private.review_waits_for_provider(id))))),
    ('L02', 'Pedido aberto sem proposta há mais de 2 h',
      (select count(*) from public.requests r
        where r.status = 'open' and r.created_at < p_now - interval '2 hours'
          and not exists (select 1 from public.proposals pr where pr.request_id = r.id))),
    ('L03', 'Disputa aberta há mais de 24 h',
      (select count(*) from public.bookings b
        where b.status = 'disputed'
          and coalesce((select max(e.at) from public.booking_events e
                         where e.booking_id = b.id and e.to_status = 'disputed'), b.created_at) < p_now - interval '24 hours')),
    -- The ceilings are the free daily plans of the providers, checked on 2026-12-23. A router of ours has no ceiling
    ('L04', 'Serviço de mapas perto do limite grátis ou falhando (hoje e ontem)',
      (select count(*) from private.ride_provider_usage u
        left join (values ('openrouteservice', 'route', 2000), ('openrouteservice', 'matrix', 500), ('geoapify', 'geocode', 3000)) as plan(provider, kind, ceiling)
          using (provider, kind)
        where u.day >= private.sp_date(p_now) - 1
          and (u.calls >= plan.ceiling * 0.8 or (u.failures >= 10 and u.failures * 5 >= u.calls)))),
    ('L05', 'Cadastro de motorista com a previsão de resposta vencida',
      (select count(*) from private.ride_dossiers d
        where d.status = 'submitted' and d.expires_at > p_now and d.due_on < private.sp_date(p_now)))
  ) as signals(id, label, occurrences);
$function$;
