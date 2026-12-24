/* Plan DM-12: the prices of the rides, on a screen.
 *
 *   * "tariff": a new version of the prices of the live environment, with a start ahead. The table keeps every version, and
 *     a quote or a ride keeps the one it was made with, so nothing already offered changes.
 *   * "class_surcharge": how much a class of car adds, in one area. It holds from the approval on.
 *   * Both are domains of the release console (DD132): one administrator proposes and another approves. The reason goes
 *     where the other domains keep the reference of the evidence. A version that did not start yet is cancelled by one.
 *   * The price is one for the whole environment: a proposal that names a market is refused until the quotes read it.
 */

insert into private.ride_activation_domains (domain, label, position) values
  ('tariff', 'Preço das corridas', 150), ('class_surcharge', 'Adicional por tipo de carro', 160);

-- A whole number of the payload, within what a price may be; anything else is a typing error
create function private.ride_price_field(p jsonb, p_field text, p_from int, p_to int) returns int
language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  if jsonb_typeof(p -> p_field) is distinct from 'number' then raise exception 'invalid_input'; end if;
  v := (p ->> p_field)::numeric;
  if v <> trunc(v) or v not between p_from and p_to then raise exception 'invalid_input'; end if;
  return v::int;
end $$;

-- ── A version of the prices ──
create function private.ride_tariff_view(t private.ride_tariffs) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('valid_from', private.ride_activation_ts(t.valid_from), 'base_cents', t.base_cents, 'km_cents', t.km_cents,
    'minute_cents', t.minute_cents, 'minimum_cents', t.minimum_cents, 'commission_bps', t.commission_bps,
    -- 5 km and 15 minutes, by the sum of the quote
    'example_cents', greatest(t.minimum_cents, t.base_cents + 5 * t.km_cents + 15 * t.minute_cents))
$$;
create function private.ride_tariff_target(p jsonb) returns timestamptz language plpgsql stable set search_path = '' as $$
declare v timestamptz;
begin
  if jsonb_typeof(p) is distinct from 'object' or exists (select from jsonb_object_keys(p) k where k <> 'valid_from')
     or jsonb_typeof(p -> 'valid_from') is distinct from 'string' or length(p ->> 'valid_from') > 40 then raise exception 'invalid_input'; end if;
  begin v := (p ->> 'valid_from')::timestamptz; exception when others then raise exception 'invalid_input'; end;
  if not isfinite(v) then raise exception 'invalid_input'; end if;
  return v;
end $$;
-- The version that holds until the new one starts
create function private.ride_tariff_at(p_at timestamptz) returns private.ride_tariffs language sql stable security definer set search_path = '' as $$
  select t from private.ride_tariffs t where t.environment = 'live' and t.valid_from < p_at order by t.valid_from desc limit 1
$$;
create function private.ride_activation_state_tariff(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t private.ride_tariffs := private.ride_tariff_at(private.ride_tariff_target(p -> 'target'));
begin return case when t.id is not null then private.ride_tariff_view(t) end; end $$;
create function private.ride_activation_check_tariff(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_from timestamptz := private.ride_tariff_target(p -> 'target');
  c jsonb := p -> 'payload';
  n private.ride_tariffs;
  o private.ride_tariffs;
begin
  if exists (select from jsonb_object_keys(c) k where k not in ('base_cents', 'km_cents', 'minute_cents', 'minimum_cents', 'commission_bps')) then
    raise exception 'invalid_input'; end if;
  n.environment := 'live';
  n.valid_from := v_from;
  n.base_cents := private.ride_price_field(c, 'base_cents', 0, 10000);
  n.km_cents := private.ride_price_field(c, 'km_cents', 0, 5000);
  n.minute_cents := private.ride_price_field(c, 'minute_cents', 0, 1000);
  n.minimum_cents := private.ride_price_field(c, 'minimum_cents', 1, 20000);
  n.commission_bps := private.ride_price_field(c, 'commission_bps', 0, 1000);
  if n.commission_bps not in (0, 1000) then raise exception 'invalid_input'; end if;
  -- The proposal ends when the price should start
  if (p ->> 'valid_until')::timestamptz is distinct from v_from then raise exception 'invalid_input'; end if;
  if v_from < now() + interval '10 minutes' then raise exception 'ride_tariff_too_soon'; end if;
  if exists (select from private.ride_tariffs t where t.environment = 'live' and t.valid_from = v_from) then raise exception 'ride_tariff_date_taken'; end if;
  o := private.ride_tariff_at(v_from);
  if (n.base_cents, n.km_cents, n.minute_cents, n.minimum_cents, n.commission_bps)
     = (o.base_cents, o.km_cents, o.minute_cents, o.minimum_cents, o.commission_bps) then raise exception 'ride_activation_no_change'; end if;
  return jsonb_build_object('target', jsonb_build_object('valid_from', private.ride_activation_ts(v_from)),
    'payload', private.ride_tariff_view(n) - 'valid_from' - 'example_cents', 'after', private.ride_tariff_view(n) || jsonb_build_object('reason', p ->> 'evidence_ref'));
end $$;
create function private.ride_activation_apply_tariff(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_from timestamptz := private.ride_tariff_target(p -> 'target');
  c jsonb := p -> 'payload';
  o private.ride_tariffs := private.ride_tariff_at(v_from);
  n private.ride_tariffs;
begin
  insert into private.ride_tariffs (environment, valid_from, base_cents, km_cents, minute_cents, minimum_cents, commission_bps)
    values ('live', v_from, (c ->> 'base_cents')::int, (c ->> 'km_cents')::int, (c ->> 'minute_cents')::int, (c ->> 'minimum_cents')::int, (c ->> 'commission_bps')::int)
    returning * into n;
  -- Luggage, toll and the like belong to a version: without this they would vanish from the order on that day
  insert into private.ride_extra_prices (tariff_id, code, label, cents)
    select n.id, e.code, e.label, e.cents from private.ride_extra_prices e where e.tariff_id = o.id;
  return private.ride_tariff_view(n) || jsonb_build_object('reason', p ->> 'evidence_ref');
end $$;
-- Only what did not start: nothing can have been quoted with it, and the price of today goes on
create function private.ride_activation_disable_tariff(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_from timestamptz := private.ride_tariff_target(p -> 'target');
  t private.ride_tariffs;
begin
  select * into t from private.ride_tariffs where environment = 'live' and valid_from = v_from for update;
  if not found then raise exception 'ride_activation_not_found'; end if;
  if t.valid_from <= now() then raise exception 'ride_tariff_started'; end if;
  delete from private.ride_extra_prices where tariff_id = t.id;
  delete from private.ride_tariffs where id = t.id;
  return jsonb_build_object('target', jsonb_build_object('valid_from', private.ride_activation_ts(v_from)), 'before', private.ride_tariff_view(t),
    'after', private.ride_activation_state_tariff(jsonb_build_object('target', jsonb_build_object('valid_from', private.ride_activation_ts(v_from)))));
end $$;
-- The 20 last versions, the newest first, with who changed it and why; one written by a script has neither
create function private.ride_activation_live_tariff(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.ride_tariff_view(t) || jsonb_build_object('started', t.valid_from <= now(), 'reason', h.evidence_ref,
      'proposer_label', (select f.full_name from public.profiles f where f.id = h.proposer),
      'approver_label', (select f.full_name from public.profiles f where f.id = h.approver),
      'decided_at', private.ride_activation_ts(h.decided_at)) order by t.valid_from desc), '[]')
    from (select x.* from private.ride_tariffs x where x.environment = 'live' order by x.valid_from desc limit 20) t
    left join lateral (select r.* from private.ride_activation_proposals r where r.domain = 'tariff' and r.status = 'approved'
      and r.target ->> 'valid_from' = private.ride_activation_ts(t.valid_from) order by r.decided_at desc limit 1) h on true
$$;

-- ── How much a class of car adds ──
create function private.ride_class_surcharge_state(p_area text, p_code text) returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('area', a.area, 'code', a.code, 'label', a.label, 'surcharge_cents', a.surcharge_cents)
    from private.ride_class_policies a where a.environment = 'live' and a.area = p_area and a.code = p_code and a.valid_until > now()
$$;
create function private.ride_activation_state_class_surcharge(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select private.ride_class_surcharge_state(p -> 'target' ->> 'area', p -> 'target' ->> 'code')
$$;
create function private.ride_activation_check_class_surcharge(p jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  o jsonb := private.ride_activation_state_class_surcharge(p);
  v_cents int := private.ride_price_field(p -> 'payload', 'surcharge_cents', 0, 20000);
begin
  if o is null or exists (select from jsonb_object_keys(p -> 'target') k where k not in ('area', 'code'))
     or exists (select from jsonb_object_keys(p -> 'payload') k where k <> 'surcharge_cents') then raise exception 'invalid_input'; end if;
  if (o ->> 'surcharge_cents')::int = v_cents then raise exception 'ride_activation_no_change'; end if;
  return jsonb_build_object('target', jsonb_build_object('area', o -> 'area', 'code', o -> 'code'), 'payload', jsonb_build_object('surcharge_cents', v_cents),
    'after', o || jsonb_build_object('surcharge_cents', v_cents, 'reason', p ->> 'evidence_ref'));
end $$;
create function private.ride_activation_apply_class_surcharge(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  update private.ride_class_policies set surcharge_cents = (p -> 'payload' ->> 'surcharge_cents')::int
    where environment = 'live' and area = p -> 'target' ->> 'area' and code = p -> 'target' ->> 'code';
  return private.ride_activation_state_class_surcharge(p) || jsonb_build_object('reason', p ->> 'evidence_ref');
end $$;
-- There is nothing to turn off: another amount, zero included, is another proposal
create function private.ride_activation_disable_class_surcharge(p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
begin raise exception 'invalid_input'; end $$;
create function private.ride_activation_live_class_surcharge(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.ride_class_surcharge_state(a.area, a.code) order by a.area, a.surcharge_cents, a.code), '[]')
    from private.ride_class_policies a where a.environment = 'live' and a.valid_until > now()
$$;

-- As before, with the two new domains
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
    when 'signal' then private.ride_domain_active_before_proximity('signal')
      + (select s.offer_details_enabled::int + s.public_share_enabled::int from private.ride_signal_settings s)
    else private.ride_domain_active_before_proximity(p_domain) end
$$;

revoke all on function private.ride_price_field(jsonb, text, int, int), private.ride_tariff_view(private.ride_tariffs), private.ride_tariff_target(jsonb),
  private.ride_tariff_at(timestamptz), private.ride_activation_state_tariff(jsonb), private.ride_activation_check_tariff(jsonb),
  private.ride_activation_apply_tariff(jsonb), private.ride_activation_disable_tariff(jsonb), private.ride_activation_live_tariff(jsonb),
  private.ride_class_surcharge_state(text, text), private.ride_activation_state_class_surcharge(jsonb), private.ride_activation_check_class_surcharge(jsonb),
  private.ride_activation_apply_class_surcharge(jsonb), private.ride_activation_disable_class_surcharge(jsonb), private.ride_activation_live_class_surcharge(jsonb)
  from public, anon, authenticated, service_role;
