-- Plan CP-10: a ride with an open Pix blocks the next request.
--
--   private.ride_unpaid_leg(user)   the finished ride this person still has to pay by Pix, or null
--   private.ride_held_by_pix(user)  whether it holds their next request
--   ride_dashboard()                gains `unpaid_leg`, so that the screen opens on the payment
--   ride_request_begin              refuses before any route is measured
--   trigger on public.ride_legs     the rule itself, for every way of asking for a ride
--
-- Only what the person can pay right now counts. A charge in review, cancelled, already sent without an answer of
-- the provider, or waiting for a voucher is not theirs to solve, and does not hold them. The rules of charging do
-- not change: nothing here creates a charge, and with the payments of the environment off there is nothing to owe.

-- One read per request and per panel, always by passenger
create index if not exists rides_passenger_idx on public.rides (passenger_id);

create function private.ride_unpaid_leg(p_user uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select l.id
    from public.rides r join public.ride_legs l on l.ride_id = r.id
   where r.passenger_id = p_user and l.payer_id = p_user and r.booking_id is null
     and r.environment = private.ride_env() and l.environment = r.environment
     and l.status = 'completed' and l.fare_cents > 0
     and case
       -- Paid by orders (split, tip or card, on the full page): only the fare asked for by Pix
       when exists (select from private.ride_order_plans p where p.leg_id = l.id) then
         exists (select from private.ride_payment_orders o where o.leg_id = l.id and o.payer = p_user
           and o.component = 'fare' and o.method = 'pix' and (o.status in ('open', 'pending') or (o.status = 'unknown'
             and not exists (select from private.ride_order_psp s where s.order_id = o.id and s.sent))))
       when l.environment = 'live' then coalesce(
         (select c.state = 'pending' or (c.state = 'unknown' and not c.send_claimed and private.ride_live_psp_permitted(l))
            from private.ride_live_charges c where c.leg_id = l.id),
         private.ride_live_psp_permitted(l) and private.ride_voucher_refusal(l.id, p_user) is null)
       else not exists (select from private.ride_leg_receiving g where g.leg_id = l.id and g.beneficiary = 'fleet')
         and coalesce(
           (select c.state = 'pending' from private.ride_sandbox_charges c where c.leg_id = l.id and (c.state <> 'unknown' or c.send_claimed)),
           exists (select from private.ride_sandbox_psp where enabled)
             and exists (select from private.ride_network n where n.environment = 'simulation' and n.module_enabled)
             and exists (select from private.ride_sandbox_customers c where c.payer_id = p_user)
             and private.ride_voucher_refusal(l.id, p_user) is null)
     end
   order by l.pickup_at desc, l.id
   limit 1
$$;

-- Prepared and never sent: the provider refused or did not answer. The screen offers the payment again, but our
-- failure to make the charge does not keep the person without a car.
create function private.ride_held_by_pix(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select from (select private.ride_unpaid_leg(p_user) as leg) u where u.leg is not null
    and not exists (select from private.ride_live_charges c where c.leg_id = u.leg and c.state = 'unknown')
    and not exists (select from private.ride_sandbox_charges c where c.leg_id = u.leg and c.state = 'unknown')
    and not exists (select from private.ride_payment_orders o where o.leg_id = u.leg and o.payer = p_user
      and o.component = 'fare' and o.status = 'unknown'))
$$;

create or replace function public.ride_dashboard() returns jsonb
language sql stable security definer set search_path = '' as $$
  select d.panel || jsonb_build_object('external_direct', private.ride_external_direct_on(), 'now', clock_timestamp(),
      'offers', private.ride_offers_shown(d.panel -> 'offers'), 'unpaid_leg', private.ride_unpaid_leg(auth.uid()))
    from (select private.ride_dashboard_before_external_direct() as panel) d
$$;

create or replace function public.ride_request_begin(p_key uuid, p_origin jsonb, p_destination jsonb, p_notice text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.require_ride_feature('quote');
  v_areas jsonb;
begin
  perform private.require_ride_feature('dispatch');
  if p_key is null or not private.valid_ride_point(p_origin) or not private.valid_ride_point(p_destination) then
    raise exception 'invalid_point';
  end if;
  if private.ride_other_open(u, p_key) then raise exception 'ride_already_requested'; end if;
  if private.ride_held_by_pix(u) then raise exception 'ride_payment_pending'; end if;
  if p_notice = private.ride_notice_version() then
    insert into public.consents (user_id, purpose, version, granted) values (u, 'ride_notice', p_notice, true);
  elsif not coalesce((select c.granted from public.consents c
      where c.user_id = u and c.purpose = 'ride_notice' and c.version = private.ride_notice_version() order by c.at desc limit 1), false) then
    raise exception 'ride_notice_required';
  end if;
  v_areas := public.ride_geocode_areas(jsonb_build_array(p_origin, p_destination));
  if v_areas ->> 0 is null or v_areas ->> 1 is null then raise exception 'route_unavailable'; end if;
  return jsonb_build_object('route', public.ride_prepare_route(p_key, null, v_areas ->> 0, v_areas ->> 1, p_origin, p_destination, null) -> 'id',
    'origin', v_areas -> 0, 'destination', v_areas -> 1);
end $$;

-- A new ride of the person, asked for on any screen. A leg that replaces another one belongs to a ride already
-- agreed, and a ride of a booking belongs to the work: neither is held.
create function private.guard_unpaid_ride() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v public.rides;
begin
  select * into strict v from public.rides where id = new.ride_id;
  if v.booking_id is null and private.ride_held_by_pix(v.passenger_id) then
    raise exception 'ride_payment_pending';
  end if;
  return new;
end $$;
create trigger ride_unpaid_guard before insert on public.ride_legs
  for each row when (new.status = 'requested' and new.replaces_id is null) execute function private.guard_unpaid_ride();

revoke all on function private.ride_unpaid_leg(uuid), private.ride_held_by_pix(uuid), private.guard_unpaid_ride() from public, anon, authenticated, service_role;
