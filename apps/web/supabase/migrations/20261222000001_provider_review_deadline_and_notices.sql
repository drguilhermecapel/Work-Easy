-- Plan QT-05: the server writes the date by which a registration is expected to be answered, and one notice is added.
--  * providers.submitted_at and providers.review_due_at are written when the registration enters review: business days
--    (Saturday and Sunday skipped, holidays not), provider_review_sla_days of them (starts at 3). It is a forecast.
--  * While a refused document waits for the person, there is no date. When the last
--    one is sent again, a new date is written.
--  * ocupacao_liberada: one notice when an occupation starts to receive requests. "Approved" and "something to fix"
--    already exist (FD-09); the three share the internal switch notify_failover_enabled, still off.
--  * The daily e-mail to the administrators counts the registrations whose date has passed (signal L01).

insert into public.platform_settings (key, value, internal)
values ('provider_review_sla_days', '3'::jsonb, true)
on conflict (key) do nothing;
alter table public.platform_settings add constraint provider_review_sla_days_range
  check (key <> 'provider_review_sla_days' or value in ('1', '2', '3', '4', '5', '6', '7', '8', '9', '10'));

alter table public.providers add column submitted_at timestamptz, add column review_due_at date;
comment on column public.providers.review_due_at is
  'Expected answer date in São Paulo. Null while the review waits for the person; read it only with status pending_review.';

-- 1. Dates ----------------------------------------------------------------------
create function private.add_business_days(p_from date, p_days int) returns date
language plpgsql immutable set search_path = '' as $$
declare
  v_day date := p_from;
  v_left int := p_days;
begin
  while v_left > 0 loop
    v_day := v_day + 1;
    if extract(isodow from v_day) < 6 then v_left := v_left - 1; end if;
  end loop;
  return v_day;
end $$;

create function private.next_review_date() returns date
language sql stable security definer set search_path = '' as $$
  select private.add_business_days(private.sp_date(now()), private.setting_int('provider_review_sla_days', 3))
$$;

-- A document the review refused and the person has not sent again. A refused registry number does not count: the app
-- has no field to correct it yet, so that registration keeps its date and stays visible to the team. The tax registration does not hold the review when
-- it is asked for later (progressive_verification_enabled), and a step no occupation asks for does not either.
create function private.review_waits_for_provider(p_provider uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
        select from (select distinct unnest(p.verification) as step
                       from public.provider_occupations po
                       join public.occupation_policies p on p.occupation_slug = po.occupation_slug
                      where po.provider_id = p_provider) required
         cross join lateral unnest(case when required.step = 'documento_selfie' then array['documento', 'selfie']
                                        else array[null::text] end) as half(part)
         where private.verification_document_state(p_provider, required.step, half.part) ->> 'state' = 'rejected'
           and not (private.verification_stage(required.step) = 'repasse'
                    and private.setting_bool('progressive_verification_enabled', false)))
$$;

-- 2. Entering review writes both dates, whoever changes the status ------------
create function private.stamp_provider_review() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.submitted_at := now();
  new.review_due_at := case when private.review_waits_for_provider(new.id) then null else private.next_review_date() end;
  return new;
end $$;
create trigger providers_80_review_dates_insert before insert on public.providers
  for each row when (new.status = 'pending_review') execute function private.stamp_provider_review();
create trigger providers_80_review_dates_update before update of status on public.providers
  for each row when (new.status = 'pending_review' and old.status is distinct from new.status)
  execute function private.stamp_provider_review();

-- The owner may update the row (20261019000003), but not these dates
create or replace function private.guard_provider_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_client_context() and (
       new.id is distinct from old.id
       or new.status is distinct from old.status
       or new.plan is distinct from old.plan
       or new.submitted_at is distinct from old.submitted_at
       or new.review_due_at is distinct from old.review_due_at
     ) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- 3. A refusal takes the date away; the last correction brings a new one ------------
create function private.refresh_review_date() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Two corrections at the same time: the second waits here and then sees the first
  perform from public.providers p
    where p.id = case when tg_op = 'DELETE' then old.provider_id else new.provider_id end and p.status = 'pending_review'
      for update;
  if not found then return null; end if;
  update public.providers p
     set review_due_at = case when private.review_waits_for_provider(p.id) then null
                              else coalesce(p.review_due_at, private.next_review_date()) end
   where p.id = case when tg_op = 'DELETE' then old.provider_id else new.provider_id end
     and p.status = 'pending_review'
     and (p.review_due_at is null) is distinct from private.review_waits_for_provider(p.id);
  return null;
end $$;
create trigger provider_documents_review_date after insert or delete or update of status on public.provider_documents
  for each row execute function private.refresh_review_date();
create trigger provider_occupations_review_date after insert or delete or update of occupation_slug on public.provider_occupations
  for each row execute function private.refresh_review_date();

-- Registrations already in review: the date counts from today, so nobody opens the screen to a date already past
update public.providers p
   set submitted_at = coalesce((select max(a.at) from public.audit_log a
                                 where a.action = 'provider.submitted' and a.entity_id = p.id::text), p.created_at),
       review_due_at = case when private.review_waits_for_provider(p.id) then null else private.next_review_date() end
 where p.status = 'pending_review';

-- 4. The notice of a released occupation ------------------------------------------
alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado',
  'ocupacao_liberada'));

create or replace function private.notification_route(p_template text, p_params jsonb)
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
    when p_template in ('pedido_novo', 'ocupacao_liberada') then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template = 'atualizacao_corrida' then '/corridas'
  end;
$$;

-- An occupation receives requests when it and the registration are both approved: whichever comes last queues it.
create function private.notify_occupation_released() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_provider uuid := case when tg_table_name = 'providers' then (to_jsonb(new) ->> 'id')::uuid
                          else (to_jsonb(new) ->> 'provider_id')::uuid end;
  v_slug text;
begin
  if not private.setting_bool('notify_failover_enabled', false)
     or private.provider_status_of(v_provider) is distinct from 'approved' then
    return null;
  end if;
  for v_slug in
    select po.occupation_slug from public.provider_occupations po
     where po.provider_id = v_provider and po.approved
       and (tg_table_name = 'providers' or po.occupation_slug = to_jsonb(new) ->> 'occupation_slug')
     order by po.is_primary desc, po.occupation_slug
  loop
    perform private.notify_once(v_provider, 'ocupacao_liberada',
      jsonb_build_object('provider_id', v_provider, 'occupation_slug', v_slug), 'occupation_slug', interval '1 day');
  end loop;
  return null;
end $$;
-- Reinstating a suspended account is not a new release (same rule as cadastro_aprovado)
create trigger providers_notify_released after update of status on public.providers
  for each row when (new.status = 'approved' and old.status in ('draft', 'pending_review'))
  execute function private.notify_occupation_released();
create trigger provider_occupations_notify_released after update of approved on public.provider_occupations
  for each row when (new.approved and not old.approved) execute function private.notify_occupation_released();

-- 5. The daily e-mail: same counts as 20261221100003, except for L01 ------------
create or replace function private.ops_daily_counts(p_now timestamptz default now())
returns table (id text, label text, occurrences bigint)
language sql
stable
security definer
set search_path = ''
as $$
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
                         where e.booking_id = b.id and e.to_status = 'disputed'), b.created_at) < p_now - interval '24 hours'))
  ) as signals(id, label, occurrences);
$$;

revoke all on function private.add_business_days(date, int), private.next_review_date(),
  private.review_waits_for_provider(uuid), private.stamp_provider_review(), private.refresh_review_date(),
  private.notify_occupation_released()
  from public, anon, authenticated, service_role;
