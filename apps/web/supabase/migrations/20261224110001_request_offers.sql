-- Call now (plan SC-12): an urgent request offered to several providers at once; the first who accepts takes it.
--
-- 1. The call is an ordinary request plus offers, so nothing is lost when nobody accepts: the request stays open for
--    proposals. Up to 10 providers, 5 at once and 5 more after a minute, for 5 minutes in all.
-- 2. Only who chose closed prices (services.instant_booking, SC-11) and has a free hour in the next two is called, and
--    never above the highest price the client saw before calling.
-- 3. The provider accepts and says in how many minutes they arrive (30, 60 or 90). The booking is created accepted.
-- 4. The provider reads their own offers only; the client reads counts, and the name once someone accepted.
-- 5. call_now_enabled starts off, and only counts with instant_booking_enabled on: both wait for the lawyer's answer.

insert into public.platform_settings (key, value) values ('call_now_enabled', 'false'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint call_now_flag_boolean
  check (key <> 'call_now_enabled' or jsonb_typeof(value) = 'boolean');

create table public.request_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  provider_id uuid not null references public.providers (id) on delete cascade,
  service_id uuid references public.services (id) on delete set null,
  price_cents integer not null check (price_cents > 0),
  duration_minutes integer not null check (duration_minutes between 5 and 1440),
  -- waiting: chosen for the second wave and not told yet
  status text not null default 'waiting' check (status in ('waiting', 'offered', 'accepted', 'declined', 'expired')),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  expires_at timestamptz not null,
  unique (request_id, provider_id)
);
create unique index request_offers_one_accepted on public.request_offers (request_id) where status = 'accepted';
create index request_offers_live on public.request_offers (expires_at) where status in ('waiting', 'offered');
create index request_offers_provider_idx on public.request_offers (provider_id, status);
create index request_offers_service_idx on public.request_offers (service_id);
comment on table public.request_offers is 'Plan SC-12: providers called for an urgent request. Written only by its functions; kept for 90 days.';

alter table public.request_offers enable row level security;
revoke all on public.request_offers from public, anon, authenticated;
grant select on public.request_offers to authenticated;
create policy request_offers_select_own on public.request_offers
  for select to authenticated using (provider_id = (select auth.uid()) and status <> 'waiting');

create function private.call_now_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.setting_bool('call_now_enabled', false) and private.setting_bool('instant_booking_enabled', false)
$$;

-- The cheapest closed-price service of each provider who can be called now. A visitor has no p_client.
create function private.call_now_candidates(p_occupation text, p_neighborhood uuid, p_client uuid)
returns table (provider_id uuid, service_id uuid, price_cents integer, duration_minutes integer)
language sql stable security definer set search_path = '' as $$
  select pr.id, s.id, s.price_min_cents, s.duration_minutes
    from public.providers pr
    cross join lateral (
      select * from public.services sv
       where sv.provider_id = pr.id and sv.occupation_slug = p_occupation and sv.active and sv.instant_booking
       order by sv.price_min_cents, sv.id limit 1) s
   where pr.id is distinct from p_client
     and private.instant_provider_open(pr.id, p_occupation, p_client)
     and private.provider_serves(pr.id, p_neighborhood)
     and exists (
       select 1
         from (select distinct private.market_date(at, 'sao-paulo') as day
                 from unnest(array[now(), now() + interval '2 hours']) as at) d
         cross join lateral unnest(public.available_slots(pr.id, d.day, s.duration_minutes)) as x(slot)
        where lower(x.slot) <= now() + interval '2 hours'
          and not exists (select 1 from public.shifts h
                           where h.provider_id = pr.id and h.status in ('assigned', 'checked_in') and h.period && x.slot))
$$;

-- What the client sees before calling: the price range, or nothing when nobody can be called. Never how many.
create function public.call_now_range(p_occupation text, p_neighborhood uuid)
returns table (price_min_cents integer, price_max_cents integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.call_now_on() then
    return;
  end if;
  return query
    select min(c.price_cents), max(c.price_cents)
      from private.call_now_candidates(p_occupation, p_neighborhood, (select auth.uid())) c
    having count(*) > 0;
end $$;

-- Tells the providers of one wave. Marking and telling are one step, so nobody is told twice.
create function private.send_request_offers(p_request uuid, p_limit integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_providers uuid[];
  v_provider uuid;
begin
  with chosen as (
    select o.id from public.request_offers o
     where o.request_id = p_request and o.status = 'waiting' and o.expires_at > now()
     order by o.id limit p_limit for update skip locked), sent as (
    update public.request_offers o set status = 'offered', sent_at = now()
      from chosen where o.id = chosen.id returning o.provider_id)
  select coalesce(array_agg(provider_id), '{}') into v_providers from sent;
  foreach v_provider in array v_providers loop
    -- One message per person: the general notice of the same request gives way to the call
    update public.notifications n set status = 'skipped', error = 'called now'
     where n.user_id = v_provider and n.template = 'pedido_novo' and n.status = 'queued'
       and n.params ->> 'request_id' = p_request::text;
    perform private.notify(v_provider, 'chamado_agora', jsonb_build_object('request_id', p_request));
  end loop;
  perform private.bump_inbox(v_providers, 'requests');
  return cardinality(v_providers);
end $$;

create function public.call_now(p_request uuid, p_max_price_cents integer) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_request public.requests;
  v_picked integer;
begin
  if not private.call_now_on() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  select * into v_request from public.requests where id = p_request and client_id = v_uid for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_request.status <> 'open' or v_request.expires_at <= now() then
    raise exception 'request_not_open' using errcode = 'P0001';
  end if;
  -- One call per request; the same tap again answers how many were told
  if exists (select 1 from public.request_offers o where o.request_id = p_request) then
    return (select count(*)::int from public.request_offers o where o.request_id = p_request and o.sent_at is not null);
  end if;
  -- Two calls of the same person at the same instant are counted one after the other
  perform 1 from public.profiles where id = v_uid and deleted_at is null for no key update;
  if private.instant_commitments(v_uid) >= 3 then
    raise exception 'booking_limit' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.request_offers o join public.requests r on r.id = o.request_id
              where r.client_id = v_uid and o.status in ('waiting', 'offered') and o.expires_at > now())
     or (select count(distinct o.request_id) from public.request_offers o join public.requests r on r.id = o.request_id
          where r.client_id = v_uid and o.created_at > now() - interval '24 hours') >= 5 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.request_offers (request_id, provider_id, service_id, price_cents, duration_minutes, expires_at)
  select p_request, c.provider_id, c.service_id, c.price_cents, c.duration_minutes, now() + interval '5 minutes'
    from private.call_now_candidates(v_request.occupation_slug, v_request.neighborhood_id, v_uid) c
   where c.price_cents <= p_max_price_cents
     -- A provider with an unanswered call is not interrupted by another, nor called more than 20 times a day
     and not exists (select 1 from public.request_offers o
                      where o.provider_id = c.provider_id and o.status = 'offered' and o.expires_at > now())
     and (select count(*) from public.request_offers o
           where o.provider_id = c.provider_id and o.sent_at > now() - interval '1 day') < 20
   order by random() limit 10;
  get diagnostics v_picked = row_count;
  if v_picked > 0 then
    perform private.audit('request.called', 'request', p_request::text, jsonb_build_object('picked', v_picked));
  end if;
  return private.send_request_offers(p_request, 5);
end $$;

-- The commission the booking will carry, by the rules of private.set_booking_fee, told before the provider accepts
create function private.offer_fee_cents(p_provider uuid, p_occupation text, p_price_cents integer) returns integer
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select private.service_fee_cents(jsonb_populate_record(null::public.bookings, jsonb_build_object(
             'origin', 'platform', 'provider_id', p_provider, 'occupation_slug', p_occupation, 'price_cents', p_price_cents,
             'service_fee_policy_version', a.version, 'service_fee_agreed_at', a.accepted_at,
             'service_fee_offered', private.service_commission_available(p_occupation, a.version, statement_timestamp()),
             'service_fee_covered_by_pro', a.applies_from > a.accepted_at and a.applies_from > statement_timestamp())))
      from private.service_commission_agreements a
     where a.provider_id = p_provider and a.occupation_slug = p_occupation
       and a.version = private.agreed_service_commission(p_provider, p_occupation, statement_timestamp())), 0)
$$;

-- The provider's live calls: what, where and how much. Neither the client's name nor contact.
create function public.my_request_offers()
returns table (id uuid, request_id uuid, occupation_slug text, neighborhood_name text, description text,
               price_cents integer, fee_cents integer, duration_minutes integer, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.request_id, r.occupation_slug, n.name, r.description, o.price_cents,
         private.offer_fee_cents(o.provider_id, r.occupation_slug, o.price_cents), o.duration_minutes, o.expires_at
    from public.request_offers o
    join public.requests r on r.id = o.request_id and r.status = 'open'
    join public.neighborhoods n on n.id = r.neighborhood_id
   where o.provider_id = (select auth.uid()) and o.status = 'offered' and o.expires_at > now()
     and private.call_now_on()
   order by o.expires_at, o.id
$$;

create function public.accept_request_offer(p_offer uuid, p_arrival_minutes integer) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_offer public.request_offers;
  v_request public.requests;
  v_client public.profiles;
  v_period tstzrange;
  v_booking uuid;
begin
  if not private.call_now_on() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_arrival_minutes is null or p_arrival_minutes not in (30, 60, 90) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  select * into v_offer from public.request_offers where id = p_offer and provider_id = v_uid and status <> 'waiting';
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The request decides who was first. Then the client and the provider, in the order of the other bookings.
  select * into v_request from public.requests where id = v_offer.request_id for update;
  select * into v_offer from public.request_offers where id = p_offer for update;
  -- The same tap again (no answer the first time) gives the booking it already made
  if v_offer.status = 'accepted' then
    select b.id into v_booking from public.bookings b
     where b.request_id = v_request.id and b.provider_id = v_uid and b.proposal_id is null;
    return v_booking;
  end if;
  if v_request.status <> 'open' or v_offer.status <> 'offered' or v_offer.expires_at <= now() then
    raise exception 'request_not_open' using errcode = 'P0001';
  end if;
  select * into v_client from public.profiles where id = v_request.client_id and deleted_at is null for key share;
  if not found or not private.instant_provider_open(v_uid, v_request.occupation_slug, v_request.client_id) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.providers p where p.id = v_uid for no key update;

  v_period := tstzrange(date_trunc('minute', now()) + make_interval(mins => p_arrival_minutes),
                        date_trunc('minute', now()) + make_interval(mins => p_arrival_minutes + v_offer.duration_minutes));
  perform private.expire_booking_requests(v_uid);
  if exists (select 1 from public.time_off t where t.provider_id = v_uid and t.period && v_period)
     or exists (select 1 from public.shifts s
                 where s.provider_id = v_uid and s.status in ('assigned', 'checked_in') and s.period && v_period) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  update public.request_offers set status = 'accepted' where id = p_offer;
  update public.proposals set status = 'declined' where request_id = v_request.id and status = 'sent';
  -- The other offers end in the trigger below
  update public.requests set status = 'matched' where id = v_request.id;
  begin
    insert into public.bookings (client_id, provider_client_id, provider_id, occupation_slug, service_id, request_id,
                                 period, price_cents, status, origin)
    values (v_request.client_id, private.ensure_provider_client(v_uid, v_client), v_uid, v_request.occupation_slug,
            v_offer.service_id, v_request.id, v_period, v_offer.price_cents, 'accepted', 'platform')
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  perform private.audit('request_offer.accepted', 'request_offer', p_offer::text,
                        jsonb_build_object('booking_id', v_booking, 'request_id', v_request.id));
  return v_booking;
end $$;

-- When everyone told said no, the second wave goes at once
create function public.decline_request_offer(p_offer uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request uuid;
begin
  select o.request_id into v_request from public.request_offers o where o.id = p_offer and o.provider_id = auth.uid();
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.requests where id = v_request for update;
  update public.request_offers set status = 'declined' where id = p_offer and status = 'offered';
  if found and private.call_now_on() and not exists (
       select 1 from public.request_offers o where o.request_id = v_request and o.status = 'offered' and o.expires_at > now()) then
    perform private.send_request_offers(v_request, 5);
  end if;
end $$;

-- A request that is no longer open (accepted, canceled, closed) has no live offer, and those screens reread
create function private.end_request_offers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_providers uuid[];
begin
  with ended as (
    update public.request_offers set status = 'expired'
     where request_id = new.id and status in ('waiting', 'offered') returning provider_id)
  select coalesce(array_agg(provider_id), '{}') into v_providers from ended;
  if cardinality(v_providers) > 0 then
    perform private.bump_inbox(v_providers, 'requests');
    update public.notifications n set status = 'skipped', error = 'call ended'
     where n.user_id = any (v_providers) and n.template = 'chamado_agora' and n.status = 'queued'
       and n.params ->> 'request_id' = new.id::text;
  end if;
  return null;
end $$;
create trigger requests_60_end_offers after update of status on public.requests
  for each row when (old.status = 'open' and new.status <> 'open') execute function private.end_request_offers();

-- Every minute: ends what expired and tells the second wave of calls with more than a minute
create function private.advance_request_calls() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_request uuid;
begin
  update public.request_offers set status = 'expired' where status in ('waiting', 'offered') and expires_at <= now();
  if not private.call_now_on() then
    return;
  end if;
  for v_request in
    select r.id from public.requests r
     where r.status = 'open' and exists (
       select 1 from public.request_offers o
        where o.request_id = r.id and o.status = 'waiting' and o.created_at <= now() - interval '1 minute')
     order by r.id for update skip locked
  loop
    perform private.send_request_offers(v_request, 5);
  end loop;
end $$;

select cron.schedule('workeasy-request-calls', '* * * * *', 'select private.advance_request_calls()');
select cron.schedule('workeasy-request-offers-retention', '47 4 * * *',
  $$delete from public.request_offers where created_at < now() - interval '90 days'$$);

-- The wait of the client gains the call: how many were told, until when, and who accepted
create or replace function public.request_live_status(p_request uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_request public.requests := private.own_request(p_request);
  v_notified int;
  v_proposals int;
  v_eligible int;
begin
  select count(distinct n.user_id)::int into v_notified
    from public.notifications n
   where n.template = 'pedido_novo' and n.params ->> 'request_id' = v_request.id::text;
  select count(*)::int into v_proposals
    from public.proposals p
   where p.request_id = v_request.id and p.status in ('sent', 'accepted');
  -- Counted up to 4 only: the band says whether anyone can answer, not how many providers there are
  select count(*)::int into v_eligible from (select 1 from private.request_candidates(v_request.id) limit 4) c;
  return jsonb_build_object(
    'status', v_request.status,
    'expires_at', v_request.expires_at,
    'notified', v_notified,
    'proposals', v_proposals,
    'eligible', case when v_eligible = 0 then 'none' when v_eligible < 4 then 'few' else 'many' end,
    'renotify_after', greatest(v_request.created_at, coalesce(v_request.last_renotify_at, v_request.created_at)) + interval '1 day',
    'call', (
      select jsonb_build_object('told', count(o.sent_at), 'ends_at', max(o.expires_at),
               'live', v_request.status = 'open' and coalesce(bool_or(o.status in ('waiting', 'offered') and o.expires_at > now()), false),
               'booking', (select jsonb_build_object('id', b.id, 'first_name', split_part(btrim(pr.display_name), ' ', 1),
                                                     'arrives_by', lower(b.period), 'price_cents', b.price_cents)
                             from public.request_offers a
                             join public.bookings b on b.request_id = a.request_id and b.provider_id = a.provider_id and b.proposal_id is null
                             join public.providers pr on pr.id = a.provider_id
                            where a.request_id = v_request.id and a.status = 'accepted' and b.status <> 'canceled'))
        from public.request_offers o where o.request_id = v_request.id having count(*) > 0)
  );
end;
$$;

alter table public.notifications drop constraint notifications_template_check;
alter table public.notifications add constraint notifications_template_check check (template in (
  'proposta_recebida', 'atendimento_confirmado', 'lembrete_atendimento', 'pagamento_recebido', 'orcamento_respondido',
  'plantao_oferecido', 'agendamento_solicitado', 'shift_canceled_by_deletion', 'booking_canceled_by_deletion',
  'pedido_novo', 'atualizacao_corrida', 'alerta_operacional',
  'cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado', 'pedido_expirado', 'ocupacao_liberada',
  'corrida_aceita', 'corrida_chegou', 'corrida_concluida',
  'motorista_aprovado', 'motorista_pendencia', 'atendimento_cancelado', 'chamado_agora'));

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
    when p_template in ('pedido_novo', 'ocupacao_liberada', 'chamado_agora') then '/pro/pedidos'
    when p_template in ('cadastro_aprovado', 'cadastro_pendencia', 'cadastro_recusado') then '/pro/cadastro'
    when p_template in ('motorista_aprovado', 'motorista_pendencia') then '/motorista'
    when p_template in ('atualizacao_corrida', 'corrida_aceita', 'corrida_chegou', 'corrida_concluida') then '/corridas'
  end;
$$;


revoke all on function private.call_now_on(), private.call_now_candidates(text, uuid, uuid),
  private.offer_fee_cents(uuid, text, integer),
  private.send_request_offers(uuid, integer), private.end_request_offers(), private.advance_request_calls()
  from public, anon, authenticated, service_role;
revoke all on function public.call_now_range(text, uuid), public.call_now(uuid, integer), public.my_request_offers(),
  public.accept_request_offer(uuid, integer), public.decline_request_offer(uuid) from public, anon, authenticated, service_role;
-- A visitor sees the price range before signing in, as with instant_options
grant execute on function public.call_now_range(text, uuid) to anon, authenticated;
grant execute on function public.call_now(uuid, integer), public.my_request_offers(),
  public.accept_request_offer(uuid, integer), public.decline_request_offer(uuid) to authenticated;
