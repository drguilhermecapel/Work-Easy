-- Plan CP-07: the driver on the way, as the passenger sees it, and the three notices of a ride.
--   ride_trip_view     one light reading for the screen: state, forecast, arrival at the pickup and who comes. It has
--                      no position (that is CP-08) and applies the same rules as the functions it calls;
--   arrival            marking the arrival at the pickup now tells the passenger's screen and records a notice;
--   emit_ride_notice   accepted, arrived and finished get a text of their own. Who receives stays the same: only the
--                      person who asked for it (ride_passenger_updates), and only with the channel open.

alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado',
  'ocupacao_liberada', 'corrida_aceita', 'corrida_chegou', 'corrida_concluida'));

create function public.ride_trip_view(p_leg uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.ride_legs := private.safety_leg(p_leg, array['passenger']);
begin
  return public.ride_progress(p_leg) - 'position' || jsonb_build_object(
    'arrived_at', case when l.status = 'arriving' then (select a.arrived_at from private.ride_pickup_arrivals a where a.leg_id = l.id) end,
    'driver', public.ride_trip_driver_identity(p_leg));
end $$;
revoke all on function public.ride_trip_view(uuid) from public, anon, authenticated, service_role;
grant execute on function public.ride_trip_view(uuid) to authenticated;

create or replace function private.emit_ride_notice(l public.ride_legs, p_event text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
  v_ride public.rides;
begin
  select * into v_ride from public.rides where id = l.ride_id;
  for uid in select distinct id from (select v_ride.passenger_id as id union select l.payer_id) t where private.ride_active_user(id) loop
    insert into private.ride_passenger_notices values (l.id, uid, p_event, now()) on conflict do nothing;
    if found
      -- What the passenger just did, or already sees, is not sent to them outside the app: asking, getting in and, on
      -- an immediate ride, the driver setting off right after accepting. Another payer still receives every event.
      and not (uid = v_ride.passenger_id and (p_event in ('requested', 'boarded') or (p_event = 'arriving' and v_ride.scheduled_at is null)))
      and exists (select from private.ride_notice_preferences where owner_id = uid and forward_updates)
      and exists (select from private.ride_passenger_contact where environment = l.environment and external_enabled) then
      perform private.notify(uid, case
        when uid <> v_ride.passenger_id then 'atualizacao_corrida'
        when p_event = 'accepted' then 'corrida_aceita'
        when p_event = 'at_pickup' then 'corrida_chegou'
        when p_event = 'completed' then 'corrida_concluida'
        else 'atualizacao_corrida' end, '{}');
    end if;
  end loop;
end $$;

create function private.notice_ride_at_pickup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  l public.ride_legs;
begin
  select * into l from public.ride_legs where id = new.leg_id;
  perform private.emit_ride_notice(l, 'at_pickup');
  perform private.bump_inbox(array[l.payer_id, (select r.passenger_id from public.rides r where r.id = l.ride_id)], 'rides');
  return null;
end $$;
revoke all on function private.notice_ride_at_pickup() from public, anon, authenticated, service_role;
create trigger zz_ride_at_pickup_notice after insert on private.ride_pickup_arrivals
  for each row execute function private.notice_ride_at_pickup();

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
    when p_template = 'pedido_novo'
         and lower(p_params ->> 'request_id') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then '/pro/pedidos?pedido=' || lower(p_params ->> 'request_id')
    when p_template in ('pedido_novo', 'ocupacao_liberada') then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template in ('atualizacao_corrida', 'corrida_aceita', 'corrida_chegou', 'corrida_concluida') then '/corridas'
  end;
$$;
