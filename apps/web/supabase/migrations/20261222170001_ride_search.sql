-- Plan CP-06: the passenger's screen while the ride looks for a driver. No table and no change in the dispatch.
--   ride_search_view  what the screen needs after opening again: how long it has been, the two points and the option;
--   ride_search_stop  ends the search only while nobody accepted. ride_transition('cancelled') also cancels a ride
--                     that a driver took a moment before, which a search that ends by itself must never do.

-- The leg of a search of this person: immediate, on its own, a single leg that they pay themselves.
create function private.ride_search_leg(p_user uuid, p_leg uuid) returns public.ride_legs
language sql stable security definer set search_path = '' as $$
  select l from public.ride_legs l join public.rides r on r.id = l.ride_id
   where l.id = p_leg and l.environment = private.ride_env() and r.passenger_id = p_user and l.payer_id = p_user
     and r.booking_id is null and r.scheduled_at is null
     and not exists (select from public.ride_legs other where other.ride_id = r.id and other.id <> l.id)
$$;

create function public.ride_search_view(p_leg uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  l public.ride_legs;
begin
  if not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
  l := private.ride_search_leg(u, p_leg);
  if l.id is null then raise exception 'not_allowed'; end if;
  return jsonb_build_object(
    'status', l.status,
    'seconds', (select greatest(0, floor(extract(epoch from now() - r.created_at)))::int from public.rides r where r.id = l.ride_id),
    'fare_cents', l.fare_cents,
    'option', (select f.class_code from private.ride_route_preferences f where f.route_id = l.route_case_id)
  ) || public.ride_leg_points(l.id);
end $$;

-- The state after the call: 'cancelled' when the search ended (now or before), or the state of a ride that a driver
-- already took, left as it is. Repeating the call is harmless.
create function public.ride_search_stop(p_leg uuid, p_key uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  v_status text;
begin
  if p_key is null or not private.ride_active_user(u) or (private.ride_search_leg(u, p_leg)).id is null then raise exception 'not_allowed'; end if;
  -- The same lock as the acceptance: one of the two comes first, and the other sees it
  select status into v_status from public.ride_legs where id = p_leg for update;
  if v_status <> 'requested' then return v_status; end if;
  return public.ride_transition(p_leg, 'cancelled', p_key) ->> 'status';
end $$;

revoke all on function private.ride_search_leg(uuid, uuid), public.ride_search_view(uuid), public.ride_search_stop(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_search_view(uuid), public.ride_search_stop(uuid, uuid) to authenticated;

-- Three steps of the ride journey: a driver accepted, nobody did, the person cancelled.
create or replace function private.journey_step_allowed(p_journey text, p_step text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_journey, p_step) in (
    ('pedido', 'jornada'), ('pedido', 'enviado'),
    ('corrida', 'jornada'), ('corrida', 'preco'), ('corrida', 'pedida'),
    ('corrida', 'motorista'), ('corrida', 'sem_motorista'), ('corrida', 'busca_cancelada'),
    ('entrar', 'jornada'), ('entrar', 'codigo_enviado'), ('entrar', 'entrou'),
    ('cadastro', 'jornada'), ('cadastro', 'enviado'),
    ('resposta', 'jornada'), ('resposta', 'pedido_visto'), ('resposta', 'proposta_enviada')
  );
$$;
