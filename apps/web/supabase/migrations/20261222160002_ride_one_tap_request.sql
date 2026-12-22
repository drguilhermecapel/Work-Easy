-- Plan CP-05: ask for a ride in one tap. The edge function ride-request chains the functions that already exist
-- (prepare, measure, choose, quote, consent) with one key of the client, so a repeated call finds what the first one
-- left instead of starting over. None of them changes here. Two new functions hold what the tap adds:
--   ride_request_begin    the notice accepted, no other ride under way, the areas and the route case;
--   ride_request_confirm  the price ceiling and the consent, in one transaction.

-- The text in copy/corrida/tela.ts (avisoCorrida). A new text takes a new version there and here.
create function private.ride_notice_version() returns text language sql immutable set search_path = '' as $$ select '2026-12'::text $$;

-- An immediate ride of this person still running, asked for with another key. A search that nobody answered stops
-- counting when its time has passed; a ride with a driver counts until it ends.
create function private.ride_other_open(p_user uuid, p_key uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.rides r join public.ride_legs l on l.ride_id = r.id join private.ride_quotes q on q.id = r.quote_id
     where r.passenger_id = p_user and r.environment = private.ride_env() and r.booking_id is null and r.scheduled_at is null
       and l.status not in ('completed', 'cancelled') and (l.status <> 'requested' or upper(l.slot) > now())
       and not (q.actor_id = p_user and q.request_key = p_key))
$$;

create function public.ride_request_begin(p_key uuid, p_origin jsonb, p_destination jsonb, p_notice text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.require_ride_feature('quote');
  v_areas jsonb;
begin
  perform private.require_ride_feature('dispatch');
  if p_key is null or not private.valid_ride_point(p_origin) or not private.valid_ride_point(p_destination) then
    raise exception 'invalid_point';
  end if;
  if private.ride_other_open(u, p_key) then raise exception 'ride_already_requested'; end if;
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

-- {"status": "requested", "ride_id"}, {"status": "price_changed", "total_cents"} (nothing accepted) or
-- {"status": "other_screen"} (somebody else pays or has to agree). p_expected_cents is only a ceiling: the price is
-- always the one of the quote.
create function public.ride_request_confirm(p_quote uuid, p_expected_cents int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := private.require_ride_feature('quote');
  q private.ride_quotes;
begin
  -- One confirmation of this person at a time, so two keys cannot open two rides
  perform pg_advisory_xact_lock(hashtextextended('ride-passenger:' || u::text, 0));
  select * into q from private.ride_quotes where id = p_quote and actor_id = u and environment = private.ride_env();
  if not found or q.booking_id is not null or q.existing_ride_id is not null then raise exception 'not_allowed'; end if;
  if q.status <> 'requested' then
    if q.required_users <> array[u] or private.ride_quote_view(q, u) ->> 'total_cents' is null then
      return '{"status": "other_screen"}';
    end if;
    if private.ride_other_open(u, q.request_key) then raise exception 'ride_already_requested'; end if;
    if p_expected_cents is null or q.total_cents > p_expected_cents then
      return jsonb_build_object('status', 'price_changed', 'total_cents', q.total_cents);
    end if;
  end if;
  return public.ride_consent(p_quote, true);
end $$;

revoke all on function private.ride_notice_version(), private.ride_other_open(uuid, uuid),
  public.ride_request_begin(uuid, jsonb, jsonb, text), public.ride_request_confirm(uuid, int) from public, anon, authenticated, service_role;
grant execute on function public.ride_request_begin(uuid, jsonb, jsonb, text), public.ride_request_confirm(uuid, int) to authenticated;
