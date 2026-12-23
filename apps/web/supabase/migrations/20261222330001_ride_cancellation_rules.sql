/* Plan DM-13: cancelling, waiting and the passenger who does not come, by a rule of the market.
 *
 *   * Without a rule in the market nothing changes: every cancelled ride that had a driver goes to the manual review.
 *   * With one, the server works out the amount by itself and keeps what it was based on. The manual review
 *     (private.ride_interruption_costs) opens only when somebody contests it, by asking for help about that ride.
 *   * A ride keeps the rule that held when its driver accepted it.
 *   * The live environment only takes amounts of zero (plan: no fee at the start). To lift that check there must be a way to
 *     charge, the answer of the lawyer, and no screen that cancels without showing the amount.
 *   * The rule of a market is a domain of the release console (DD132): one administrator proposes and another approves.
 */

create table private.ride_cancellation_rules (
  id uuid primary key default gen_random_uuid(),
  environment text not null,
  market text not null,
  enabled boolean not null default true,
  -- Fee of the passenger who gives up later than this, with the driver already on the way
  free_seconds_after_accept int not null default 300 check (free_seconds_after_accept between 0 and 3600),
  fee_cents_after_free int not null default 0 check (fee_cents_after_free between 0 and 5000),
  -- From the arrival, or from the time agreed when the driver came earlier
  no_show_after_seconds int not null check (no_show_after_seconds between 180 and 1200),
  no_show_fee_cents int not null default 0 check (no_show_fee_cents between 0 and 5000),
  driver_share_bps int not null default 10000 check (driver_share_bps between 0 and 10000),
  valid_from timestamptz not null default clock_timestamp(),
  evidence_ref text check (evidence_ref is null or length(trim(evidence_ref)) between 1 and 160),
  unique (environment, market, valid_from),
  foreign key (environment, market) references private.ride_markets (environment, code),
  constraint ride_cancellation_live_free check (environment <> 'live' or (fee_cents_after_free = 0 and no_show_fee_cents = 0))
);
create table private.ride_cancellation_fees (
  leg_id uuid primary key references public.ride_legs (id),
  rule_id uuid not null references private.ride_cancellation_rules (id),
  cancelled_by text not null check (cancelled_by in ('passenger', 'driver', 'no_show')),
  fee_cents int not null check (fee_cents >= 0),
  driver_cents int not null check (driver_cents between 0 and fee_cents),
  -- Times, status and distance; never a point of the map
  basis jsonb not null,
  created_at timestamptz not null default now()
);
create index ride_cancellation_fees_rule_idx on private.ride_cancellation_fees (rule_id);
alter table private.ride_cancellation_rules enable row level security;
alter table private.ride_cancellation_fees enable row level security;
revoke all on private.ride_cancellation_rules, private.ride_cancellation_fees from public, anon, authenticated, service_role;

create function private.ride_cancellation_accepted_at(l public.ride_legs) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(e.at) from private.ride_events e where e.leg_id = l.id and e.actor_id = l.driver_id and e.from_status = 'requested' and e.to_status = 'accepted'
$$;
-- In plpgsql on purpose: returning the whole row of a subquery from an SQL function crashes PostgreSQL 16
create function private.ride_cancellation_rule(l public.ride_legs) returns private.ride_cancellation_rules
language plpgsql stable security definer set search_path = '' as $$
declare r private.ride_cancellation_rules;
begin
  select x.* into r from private.ride_cancellation_rules x
    where x.environment = l.environment and x.market = (private.ride_market_for(l.environment, l.origin, l.destination)).code
      and x.valid_from <= private.ride_cancellation_accepted_at(l) order by x.valid_from desc limit 1;
  if r.enabled then return r; end if;
  return null;
end $$;
-- From when the passenger counts as absent; null before the driver marks the arrival
create function private.ride_no_show_at(l public.ride_legs, r private.ride_cancellation_rules) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select greatest(a.arrived_at, l.pickup_at) + make_interval(secs => r.no_show_after_seconds) from private.ride_pickup_arrivals a where a.leg_id = l.id
$$;
-- Metres between the driver and the pickup, by the same reading as "near" in driver_navigation; null without a recent position
create function private.ride_pickup_meters(l public.ride_legs) returns int
language sql stable security definer set search_path = '' as $$
  select round(private.ride_point_distance(jsonb_build_object('lat', p.lat, 'lng', p.lng), private.ride_pickup_point(l.route_case_id)))::int
    from private.ride_driver_positions p
    where p.driver_id = l.driver_id and p.environment = l.environment and p.accuracy_m <= 100 and p.seen_at > now() - interval '45 seconds'
$$;

-- What cancelling now costs. The preview and what is stored both come from here. `l` as it was before the cancellation
create function private.ride_cancellation_due(l public.ride_legs, r private.ride_cancellation_rules, p_by text) returns private.ride_cancellation_fees
language plpgsql stable security definer set search_path = '' as $$
declare
  f private.ride_cancellation_fees;
  v_accepted timestamptz := private.ride_cancellation_accepted_at(l);
  v_free timestamptz := v_accepted + make_interval(secs => r.free_seconds_after_accept);
begin
  f.leg_id := l.id;
  f.rule_id := r.id;
  f.cancelled_by := p_by;
  f.created_at := now();
  f.fee_cents := least(l.fare_cents, case p_by when 'no_show' then r.no_show_fee_cents
    -- A driver who did not leave yet lost nothing
    when 'passenger' then case when l.status = 'arriving' and now() > v_free then r.fee_cents_after_free else 0 end else 0 end);
  f.driver_cents := f.fee_cents::bigint * r.driver_share_bps / 10000;
  f.basis := jsonb_build_object('at', now(), 'status', l.status, 'accepted_at', v_accepted, 'free_until', v_free,
    'arrived_at', (select a.arrived_at from private.ride_pickup_arrivals a where a.leg_id = l.id),
    'no_show_at', private.ride_no_show_at(l, r), 'pickup_meters', private.ride_pickup_meters(l));
  return f;
end $$;

-- Before: every cancelled ride with a driver opened the manual review. Now only what no rule covers: a market without one,
-- a ride that stopped halfway, or a cancellation by the team or by the system
create or replace function private.open_ride_cost_review() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r private.ride_cancellation_rules;
  v_by text;
begin
  if new.status = 'cancelled' and old.status in ('accepted', 'arriving') and old.driver_id is not null then
    v_by := case when auth.uid() = old.driver_id then 'driver'
      when auth.uid() = new.payer_id or exists (select from public.rides x left join public.bookings b on b.id = x.booking_id
        where x.id = new.ride_id and auth.uid() in (x.passenger_id, b.client_id)) then 'passenger' end;
    if v_by is not null then r := private.ride_cancellation_rule(old); end if;
    if r.id is not null then
      -- ride_no_show stores its own before this
      insert into private.ride_cancellation_fees select (private.ride_cancellation_due(old, r, v_by)).* on conflict (leg_id) do nothing;
      return new;
    end if;
  end if;
  insert into private.ride_interruption_costs(leg_id,live_release_ref) values(new.id,private.ride_cost_release(new.id))
    on conflict(leg_id) do update set live_release_ref=coalesce(private.ride_interruption_costs.live_release_ref,excluded.live_release_ref);
  return new;
end $$;

-- Whoever asks for help about a ride settled by the rule contests it: the manual review opens, with the basis in it
create function private.contest_ride_cancellation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f private.ride_cancellation_fees;
begin
  select * into f from private.ride_cancellation_fees where leg_id = new.leg_id;
  if found and new.reason in ('price', 'payment', 'no_show') then
    insert into private.ride_interruption_costs (leg_id, live_release_ref) values (new.leg_id, private.ride_cost_release(new.leg_id)) on conflict (leg_id) do nothing;
  end if;
  return null;
end $$;
create trigger ride_cancellation_contested after insert on private.ride_help for each row execute function private.contest_ride_cancellation();

-- As before, with what the rule was based on beside the amount to decide
create or replace function private.ride_settlement_before_receiving(p_leg uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a private.ride_financial_accounts%rowtype;
  b private.ride_financial_balances%rowtype;
  pending jsonb;
begin
  if not exists (select 1 from public.ride_legs l join private.ride_deployment d
                on d.environment=l.environment where l.id=p_leg) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  select * into a from private.ride_financial_accounts where leg_id=p_leg;
  if not found then
    return jsonb_build_object('recognized',false,'review',(
      select jsonb_build_object('status',l.status,'environment',l.environment,'cost_cents',c.cost_cents,
        'evidence',c.evidence_ref,
        'cancellation',(select f.basis||jsonb_build_object('by',f.cancelled_by,'fee_cents',f.fee_cents) from private.ride_cancellation_fees f where f.leg_id=c.leg_id),'paid_cents',x.paid,'payable_cents',c.cost_cents-x.paid,
        'can_review',l.status='cancelled' and (case when l.environment='live'
          then coalesce(c.live_release_ref,private.ride_cost_release(p_leg)) is not null else n.module_enabled or c.cost_cents is not null end))
      from private.ride_interruption_costs c join public.ride_legs l on l.id=c.leg_id
      join private.ride_network n on n.environment=l.environment
      cross join lateral (select coalesce(sum(x.amount_cents),0) as paid from private.ride_cost_disbursements x where x.leg_id=c.leg_id) x
      where c.leg_id=p_leg));
  end if;
  select * into strict b from private.ride_financial_balances where leg_id=p_leg;
  select jsonb_build_object('operation_id',operation_id,'kind',kind,'amount_cents',amount_cents,'extras_cents',extras_cents)
    into pending from private.ride_financial_unknown where leg_id=p_leg;
  return jsonb_build_object('recognized',true,'environment',a.environment,'source',a.settlement_source,'fare_cents',a.fare_cents,
    'extras_cents',a.extras_cents,'fee_cents',a.fee_cents,'driver_cents',a.driver_cents,
    'cash_cents',b.cash_cents,'receivable_cents',b.receivable_cents,'driver_balance_cents',b.driver_balance_cents,
    'commission_cents',b.commission_cents,'disputed_cents',b.disputed_cents,'reversed_cents',b.reversed_cents,
    'reversed_extras_cents',b.reversed_extras_cents,'processing_cost_cents',b.processing_cost_cents,'net_paid_driver_cents',b.net_paid_driver_cents,'unknown',pending);
end;
$function$;

/** What the two screens say before the last tap; null when no rule covers the ride. */
create function public.ride_cancel_preview(p_leg uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  l public.ride_legs := private.safety_leg(p_leg, array['passenger', 'payer', 'driver']);
  r private.ride_cancellation_rules;
  f private.ride_cancellation_fees;
  v_driver boolean := l.driver_id is not distinct from auth.uid();
begin
  if l.status not in ('accepted', 'arriving') then return null; end if;
  r := private.ride_cancellation_rule(l);
  if r.id is null then return null; end if;
  f := private.ride_cancellation_due(l, r, case when v_driver then 'driver' else 'passenger' end);
  return jsonb_build_object('now', now(), 'fee_cents', f.fee_cents, 'later_cents', least(l.fare_cents, r.fee_cents_after_free),
    'free_until', case when r.fee_cents_after_free > 0 then f.basis -> 'free_until' end,
    'no_show_at', f.basis -> 'no_show_at', 'no_show_cents', least(l.fare_cents, r.no_show_fee_cents));
end $$;

/** The passenger did not come: only at the pickup, after the wait of the rule. */
create function public.ride_no_show(p_leg uuid, p_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.ride_legs;
  r private.ride_cancellation_rules;
  v_at timestamptz;
  v_answer jsonb;
begin
  if auth.uid() is null or p_leg is null or p_key is null then raise exception 'not_allowed'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_key::text, 0));
  if exists (select from private.ride_events where actor_id = auth.uid() and operation_key = p_key) then
    return private.ride_command(p_leg, 'cancelled', p_key);
  end if;
  select * into l from public.ride_legs where id = p_leg and driver_id = auth.uid() and environment = private.ride_env() for update;
  if not found or not private.ride_active_user(auth.uid()) then raise exception 'not_allowed'; end if;
  if l.status <> 'arriving' then raise exception 'invalid_ride_transition'; end if;
  r := private.ride_cancellation_rule(l);
  if r.id is null then raise exception 'ride_no_show_unavailable'; end if;
  v_at := private.ride_no_show_at(l, r);
  if v_at is null or now() < v_at then raise exception 'ride_no_show_too_soon'; end if;
  if coalesce(private.ride_pickup_meters(l), 1000000) > 150 then raise exception 'ride_no_show_far'; end if;
  insert into private.ride_cancellation_fees select (private.ride_cancellation_due(l, r, 'no_show')).*;
  v_answer := private.ride_command(p_leg, 'cancelled', p_key);
  insert into private.ride_driver_stops (leg_id, action, reason) values (p_leg, 'cancelled', 'passenger_absent') on conflict (leg_id) do nothing;
  return v_answer;
end $$;

-- ── The rule of a market in the release console ──
insert into private.ride_activation_domains (domain, label, position) values ('cancellation_rule', 'Espera e não comparecimento', 170);

create function private.ride_cancellation_state(p_market text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('market', m.code, 'enabled', coalesce(r.enabled, false), 'no_show_minutes', case when r.enabled then r.no_show_after_seconds / 60 end)
    from private.ride_markets m left join lateral (select x.* from private.ride_cancellation_rules x
      where x.environment = m.environment and x.market = m.code order by x.valid_from desc limit 1) r on true
    where m.environment = 'live' and m.code = p_market
$$;
create function private.ride_activation_state_cancellation_rule(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select private.ride_cancellation_state(p -> 'target' ->> 'market')
$$;
create function private.ride_activation_check_cancellation_rule(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o jsonb := private.ride_activation_state_cancellation_rule(p);
  v_minutes int := private.ride_price_field(p -> 'payload', 'no_show_minutes', 3, 20);
begin
  if o is null or exists (select from jsonb_object_keys(p -> 'target') k where k <> 'market')
     or exists (select from jsonb_object_keys(p -> 'payload') k where k <> 'no_show_minutes') then raise exception 'invalid_input'; end if;
  if (o ->> 'no_show_minutes')::int = v_minutes then raise exception 'ride_activation_no_change'; end if;
  return jsonb_build_object('target', jsonb_build_object('market', o -> 'market'), 'payload', jsonb_build_object('no_show_minutes', v_minutes),
    'after', o || jsonb_build_object('enabled', true, 'no_show_minutes', v_minutes, 'reason', p ->> 'evidence_ref'));
end $$;
create function private.ride_activation_apply_cancellation_rule(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  insert into private.ride_cancellation_rules (environment, market, no_show_after_seconds, evidence_ref)
    values ('live', p -> 'target' ->> 'market', (p -> 'payload' ->> 'no_show_minutes')::int * 60, p ->> 'evidence_ref');
  return private.ride_activation_state_cancellation_rule(p) || jsonb_build_object('reason', p ->> 'evidence_ref');
end $$;
-- Back to the manual review for the rides accepted from now on
create function private.ride_activation_disable_cancellation_rule(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare o jsonb := private.ride_activation_state_cancellation_rule(p);
begin
  if o is null then raise exception 'ride_activation_not_found'; end if;
  if (o ->> 'enabled')::boolean then
    insert into private.ride_cancellation_rules (environment, market, enabled, no_show_after_seconds)
      values ('live', o ->> 'market', false, (o ->> 'no_show_minutes')::int * 60);
  end if;
  return jsonb_build_object('target', jsonb_build_object('market', o -> 'market'), 'before', o, 'after', private.ride_activation_state_cancellation_rule(p));
end $$;
create function private.ride_activation_live_cancellation_rule(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.ride_cancellation_state(m.code) order by m.code), '[]') from private.ride_markets m where m.environment = 'live'
$$;

-- As before, with the new domain
create or replace function private.ride_domain_active(p_domain text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case p_domain
    when 'proximity' then (select count(*)::int from private.ride_market_dispatch d
      where d.environment = 'live' and d.mode = 'proximity' and (d.valid_until is null or d.valid_until > now()))
    when 'live_position' then (select count(*)::int from private.ride_market_dispatch d
      where d.environment = 'live' and d.share_from_accept and (d.share_until is null or d.share_until > now()))
    when 'tariff' then (select count(*)::int from private.ride_tariff_at(now()) t where t.id is not null)
    when 'class_surcharge' then (select count(*)::int from private.ride_class_policies a where a.environment = 'live' and a.valid_until > now() and a.surcharge_cents > 0)
    when 'cancellation_rule' then (select count(*)::int from private.ride_markets m where m.environment = 'live' and (private.ride_cancellation_state(m.code) ->> 'enabled')::boolean)
    when 'signal' then private.ride_domain_active_before_proximity('signal')
      + (select s.offer_details_enabled::int + s.public_share_enabled::int from private.ride_signal_settings s)
    else private.ride_domain_active_before_proximity(p_domain) end
$$;

revoke all on function private.ride_cancellation_accepted_at(public.ride_legs), private.ride_cancellation_rule(public.ride_legs),
  private.ride_no_show_at(public.ride_legs, private.ride_cancellation_rules), private.ride_pickup_meters(public.ride_legs),
  private.ride_cancellation_due(public.ride_legs, private.ride_cancellation_rules, text), private.contest_ride_cancellation(),
  private.ride_cancellation_state(text), private.ride_activation_state_cancellation_rule(jsonb), private.ride_activation_check_cancellation_rule(jsonb),
  private.ride_activation_apply_cancellation_rule(jsonb), private.ride_activation_disable_cancellation_rule(jsonb), private.ride_activation_live_cancellation_rule(jsonb)
  from public, anon, authenticated, service_role;
revoke all on function public.ride_cancel_preview(uuid), public.ride_no_show(uuid, uuid) from public, anon, service_role;
grant execute on function public.ride_cancel_preview(uuid), public.ride_no_show(uuid, uuid) to authenticated;
