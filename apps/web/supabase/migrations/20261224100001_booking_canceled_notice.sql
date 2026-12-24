-- Notice when an agreed booking is canceled (gap found in DD181, closed in DD224). Until now the database only
-- dropped the reminder, so a provider could travel to a job the client had canceled.
--   * who canceled is not told; the other party is. Canceled by neither of them (refund, administration): both are.
--   * only a booking that was agreed and is not over yet. A request not answered yet stays as before.
--   * the deletion of an account keeps its own notice (booking_canceled_by_deletion).
--   * messages about the booking still in the queue are dropped: "confirmed" must never arrive after "canceled".
-- The reason is free text and stays in the app.

alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado', 'ocupacao_liberada',
  'corrida_aceita', 'corrida_chegou', 'corrida_concluida',
  'motorista_aprovado', 'motorista_pendencia', 'atendimento_cancelado'));

create or replace function private.notification_route(p_template text, p_params jsonb)
returns text
language sql immutable
set search_path = ''
as $$
  select case
    when p_template in ('proposta_recebida', 'pedido_expirado')
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pedidos/' || lower(p_params ->> 'request_id')
    when p_template in ('atendimento_confirmado', 'lembrete_atendimento', 'agendamento_solicitado', 'pagamento_recebido',
                        'atendimento_cancelado')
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

create or replace function private.notify_booking_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_params jsonb;
  v_user uuid;
begin
  if new.status = 'accepted' and (tg_op = 'INSERT' or old.status is distinct from 'accepted') then
    v_params := jsonb_build_object(
      'booking_id', new.id,
      'starts_at', lower(new.period),
      'occupation_slug', new.occupation_slug,
      'provider_name', (select p.display_name from public.providers p where p.id = new.provider_id));
    foreach v_user in array array[new.client_id, new.provider_id] loop
      perform private.notify(v_user, 'atendimento_confirmado', v_params);
      if lower(new.period) - interval '24 hours' > now() then
        perform private.notify(v_user, 'lembrete_atendimento', v_params, lower(new.period) - interval '24 hours');
      end if;
    end loop;
  elsif tg_op = 'UPDATE' and new.status = 'canceled' and old.status is distinct from 'canceled' then
    update public.notifications n
       set status = 'skipped', error = 'booking canceled'
     where n.status = 'queued'
       and n.template in ('lembrete_atendimento', 'atendimento_confirmado', 'agendamento_solicitado')
       and n.params ->> 'booking_id' = new.id::text;

    if old.status in ('accepted', 'paid', 'in_progress') and upper(new.period) > now()
       and not (private.is_service_role() and new.canceled_reason is not distinct from 'cancelada pela exclusão da conta') then
      v_params := jsonb_build_object(
        'booking_id', new.id,
        'starts_at', lower(new.period),
        'occupation_slug', new.occupation_slug);
      foreach v_user in array array[new.client_id, new.provider_id] loop
        if v_user is distinct from auth.uid() then
          perform private.notify(v_user, 'atendimento_cancelado', v_params);
        end if;
      end loop;
    end if;
  end if;
  return null;
end;
$$;
