-- Independent review of the plan's packages (DD231): what it found in the database.

-- 1. The day a request was made is the server's -------------------------------
-- The daily limit and the wait before telling providers again are counted from created_at, which the client could write.
create function private.guard_request_created_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_client_context() then
    if tg_op = 'INSERT' then
      new.created_at := now();
    elsif new.created_at is distinct from old.created_at then
      raise exception 'not_allowed' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_request_created_at() from public, anon, authenticated;
create trigger requests_00_created_at before insert or update on public.requests
  for each row execute function private.guard_request_created_at();

-- 2. One client does not use up a provider's notices ----------------------------
-- Still 10 notices of new requests a day for each provider, of which at most 3 about the same client.
create function private.new_request_notice_fits(p_provider uuid, p_client uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) < 10
     and count(*) filter (where exists (select 1 from public.requests r
                                         where r.id::text = n.params ->> 'request_id' and r.client_id = p_client)) < 3
    from public.notifications n
   where n.user_id = p_provider and n.template = 'pedido_novo' and n.created_at > now() - interval '1 day'
$$;
revoke all on function private.new_request_notice_fits(uuid, uuid) from public, anon, authenticated;

create or replace function private.notify_new_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_provider uuid;
begin
  if new.status <> 'open' then
    return null;
  end if;
  -- The daily limit is checked by a statement trigger that runs after the rows, and refuses the whole
  -- insert: do not scan the providers for a request that is about to be refused
  if (select count(*) from public.requests r
       where r.client_id = new.client_id
         and private.sp_date(r.created_at) = private.sp_date(now())) > 20 then
    return null;
  end if;
  for v_provider in
    select c.id
      from private.request_candidates(new.id) as c(id)
     -- A cap of its own, so new requests cannot use up what the transactional messages need
     where private.new_request_notice_fits(c.id, new.client_id)
     order by random()
     limit 30
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', new.id));
  end loop;
  return null;
end;
$$;

create or replace function public.renotify_request(p_request uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.requests := private.own_request(p_request);
  v_provider uuid;
  v_told int := 0;
begin
  if v_request.status <> 'open' or v_request.expires_at <= now() then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- The first day belongs to the first wave; after that, at most one wave a day
  if now() < greatest(v_request.created_at, coalesce(v_request.last_renotify_at, v_request.created_at)) + interval '1 day' then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  -- Locks the row, so two taps at once make one wave
  update public.requests set last_renotify_at = now()
   where id = v_request.id and last_renotify_at is not distinct from v_request.last_renotify_at;
  if not found then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  for v_provider in
    select c.id
      from private.request_candidates(v_request.id) as c(id)
     where not exists (select 1 from public.notifications n
                        where n.user_id = c.id and n.template = 'pedido_novo'
                          and n.params ->> 'request_id' = v_request.id::text)
       and private.new_request_notice_fits(c.id, v_request.client_id)
     order by random()
     limit 30
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', v_request.id));
    v_told := v_told + 1;
  end loop;
  return v_told;
end;
$$;

-- 3. The list of cities has a size ----------------------------------------------
-- A visitor could create one row per invented name, without end. Checking a name no longer writes: a visitor's call
-- creates at most 200 cities a day and stops at 8,000 in all (Brazil has about 5,600); past that it answers normally
-- and keeps nothing. Someone signed in is limited by their 3 cities, and a city nobody uses leaves with them.
alter table private.city_interest add column created_day date not null default private.sp_date(now());

create or replace function private.city_key(p_uf text, p_city text, out key_uf text, out key_slug text, out served boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_uf text := upper(btrim(coalesce(p_uf, '')));
  v_name text := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  v_slug text := private.city_slug(v_name);
begin
  if v_uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                  'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')
     or length(v_name) not between 2 and 60 or v_slug = '' or length(v_slug) > 60 then
    raise exception 'invalid_input';
  end if;
  key_uf := v_uf;
  key_slug := v_slug;
  served := v_uf = 'SP' and v_slug = 'sao-paulo';
end $$;

create or replace function public.register_city_interest(p_uf text, p_city text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_key record;
  v_today date := private.sp_date(now());
  v_answer jsonb;
begin
  select * into v_key from private.city_key(p_uf, p_city);
  v_answer := jsonb_build_object('uf', v_key.key_uf, 'city_slug', v_key.key_slug, 'served', v_key.served);
  if v_key.served
     or (select coalesce(sum(c.day_count), 0) from private.city_interest c where c.day = v_today) >= 2000 then
    return v_answer;
  end if;
  if not exists (select from private.city_interest c where c.uf = v_key.key_uf and c.city_slug = v_key.key_slug) then
    if (select count(*) >= 8000 or count(*) filter (where c.created_day = v_today) >= 200 from private.city_interest c) then
      return v_answer;
    end if;
    insert into private.city_interest (uf, city_slug, city_name)
    values (v_key.key_uf, v_key.key_slug, regexp_replace(btrim(p_city), '\s+', ' ', 'g'))
    on conflict on constraint city_interest_pkey do nothing;
  end if;
  update private.city_interest c
     set total = c.total + 1,
         day_count = case when c.day = v_today then c.day_count + 1 else 1 end,
         day = v_today,
         updated_at = now()
   where c.uf = v_key.key_uf and c.city_slug = v_key.key_slug
     and (c.day <> v_today or c.day_count < 100);
  return v_answer;
end $$;

create or replace function public.join_city_waitlist(p_uf text, p_city text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_key record;
  v_rows integer;
begin
  if v_uid is null or not exists (select from public.profiles p where p.id = v_uid and p.deleted_at is null) then
    raise exception 'not_allowed';
  end if;
  select * into v_key from private.city_key(p_uf, p_city);
  if v_key.served then
    return jsonb_build_object('uf', v_key.key_uf, 'city_slug', v_key.key_slug, 'served', true, 'created', false);
  end if;
  if not exists (select from private.city_waitlist w where w.user_id = v_uid and w.uf = v_key.key_uf and w.city_slug = v_key.key_slug)
     and (select count(*) from private.city_waitlist w where w.user_id = v_uid) >= 3 then
    raise exception 'rate_limited';
  end if;
  insert into private.city_interest (uf, city_slug, city_name)
  values (v_key.key_uf, v_key.key_slug, regexp_replace(btrim(p_city), '\s+', ' ', 'g'))
  on conflict on constraint city_interest_pkey do nothing;
  insert into private.city_waitlist (user_id, uf, city_slug) values (v_uid, v_key.key_uf, v_key.key_slug)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return jsonb_build_object('uf', v_key.key_uf, 'city_slug', v_key.key_slug, 'served', false, 'created', v_rows = 1);
end $$;

create or replace function public.leave_city_waitlist() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_rows integer;
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  with gone as (delete from private.city_waitlist w where w.user_id = v_uid returning w.uf, w.city_slug)
  select count(*)::integer into v_rows from gone;
  begin
    delete from private.city_interest c
     where c.total = 0 and not exists (select from private.city_waitlist w where w.uf = c.uf and w.city_slug = c.city_slug);
  exception when foreign_key_violation then
    null; -- someone has just joined one of them: the next person to leave cleans the others
  end;
  return v_rows;
end $$;

-- 4. The rating shown is of this service --------------------------------------
-- The same rule as the search and the public page: only jobs of the occupation asked, and none where ratings do not rank.
create or replace function public.request_responders(p_request uuid)
returns table (
  provider_id uuid,
  first_name text,
  neighborhood text,
  approved_at timestamptz,
  registry_confirmed boolean,
  background_checked_at timestamptz,
  rating_avg numeric,
  rating_count int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_request public.requests := private.own_request(p_request);
begin
  return query
  select pr.id,
         split_part(btrim(pr.display_name), ' ', 1),
         nb.name,
         pr.approved_at,
         coalesce(po.registry_status = 'confirmed', false),
         (select max(d.reviewed_at) from public.provider_documents d
           where d.provider_id = pr.id and d.step = 'antecedentes' and d.reviewed_at is not null
             and (d.status = 'accepted' or (d.status = 'purged' and d.rejection_reason is null))),
         ra.average,
         ra.total
    from public.providers pr
    left join public.neighborhoods nb on nb.id = pr.base_neighborhood_id
    left join public.provider_occupations po on po.provider_id = pr.id and po.occupation_slug = v_request.occupation_slug
    cross join lateral (
      select round(avg(rv.rating), 1) as average, count(*)::int as total
        from public.reviews rv
        join public.bookings b on b.id = rv.booking_id and b.occupation_slug = v_request.occupation_slug
        join public.occupation_policies p on p.occupation_slug = b.occupation_slug and p.rating_ranking
       where rv.provider_id = pr.id and rv.published) ra
   where pr.id in (select p.provider_id from public.proposals p where p.request_id = v_request.id)
     and not private.blocked_between(pr.id, v_request.client_id);
end;
$$;

-- 5. A deleted account leaves no wanted day -----------------------------------
create function private.requests_forget_when()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.requests r set wanted_day = null, wanted_period = null
   where r.client_id = new.id and (r.wanted_day is not null or r.wanted_period is not null);
  return new;
end;
$$;
revoke all on function private.requests_forget_when() from public, anon, authenticated;
create trigger profiles_requests_forget_when after update of deleted_at on public.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null) execute function private.requests_forget_when();

-- 6. Copy of one's own data: what only the server reads -------------------------
create function public.my_private_records()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'booking_addresses', coalesce((select jsonb_agg(jsonb_build_object('booking_id', a.booking_id, 'street', a.street, 'number', a.number,
             'complement', a.complement, 'reference', a.reference, 'lat', a.lat, 'lng', a.lng, 'updated_at', a.updated_at) order by a.updated_at, a.booking_id)
        from private.booking_addresses a join public.bookings b on b.id = a.booking_id
       where b.client_id = (select auth.uid())), '[]'::jsonb),
    'ride_areas', coalesce((select jsonb_agg(jsonb_build_object('lat', i.lat, 'lng', i.lng, 'created_at', i.created_at) order by i.created_at, i.lat, i.lng)
        from private.ride_area_interest i where i.user_id = (select auth.uid())), '[]'::jsonb),
    'signup_source', (select jsonb_build_object('source', s.source, 'created_at', s.created_at)
        from private.provider_signup_sources s where s.provider_id = (select auth.uid())),
    'ride_offers_seen', coalesce((select jsonb_agg(jsonb_build_object('leg_id', v.leg_id, 'via', v.via, 'offered_at', v.offered_at, 'seen_at', v.seen_at)
             order by v.seen_at, v.leg_id)
        from private.ride_offer_views v where v.driver_id = (select auth.uid())), '[]'::jsonb),
    'ride_stops_by_driver', coalesce((select jsonb_agg(jsonb_build_object('leg_id', s.leg_id, 'action', s.action, 'reason', s.reason, 'created_at', s.created_at)
             order by s.created_at, s.leg_id)
        from private.ride_driver_stops s join public.ride_legs l on l.id = s.leg_id where l.driver_id = (select auth.uid())), '[]'::jsonb),
    'ride_cancellation_fees', coalesce((select jsonb_agg(jsonb_build_object('leg_id', f.leg_id, 'cancelled_by', f.cancelled_by, 'fee_cents', f.fee_cents,
             'driver_cents', f.driver_cents, 'created_at', f.created_at) order by f.created_at, f.leg_id)
        from private.ride_cancellation_fees f join public.ride_legs l on l.id = f.leg_id join public.rides r on r.id = l.ride_id
       where (select auth.uid()) in (l.driver_id, r.passenger_id, l.payer_id)), '[]'::jsonb))
   where (select auth.uid()) is not null
$$;
revoke all on function public.my_private_records() from public, anon;
grant execute on function public.my_private_records() to authenticated;
create view public.my_private_records_export with (security_invoker = true) as
  select (select auth.uid()) as id, public.my_private_records() as records where (select auth.uid()) is not null;
revoke all on public.my_private_records_export from public, anon, authenticated;
grant select on public.my_private_records_export to authenticated;

-- 7. Payouts --------------------------------------------------------------------
-- The record of money that left stays when the account goes, as the payments do.
alter table public.provider_payouts alter column provider_id drop not null;
alter table public.provider_payouts drop constraint provider_payouts_provider_id_fkey;
alter table public.provider_payouts add constraint provider_payouts_provider_id_fkey
  foreign key (provider_id) references public.providers (id) on delete set null;
-- A job marked as finished before its hour is not finished work yet: its money stays until the agreed end.
create or replace function private.payout_held(p_provider uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(p.amount_cents - p.platform_fee_cents), 0)::integer
    from public.payments p join public.bookings b on b.id = p.booking_id
   where p.provider_id = p_provider and p.status in ('received', 'held', 'released')
     and b.origin = 'platform' and b.status <> 'released'
     and (b.status <> 'completed' or upper(b.period) > now())
$$;

-- 8. Booking at once only where the provider goes ---------------------------------
drop function public.book_instant(uuid, uuid, tstzrange, integer, text);
create function public.book_instant(p_provider uuid, p_service uuid, p_period tstzrange, p_price_cents integer, p_neighborhood uuid, p_notes text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_service public.services;
  v_client public.profiles;
  v_booking uuid;
begin
  if not private.setting_bool('instant_booking_enabled', false) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The same two locks as book_direct, in the same order: the counts and the agenda below see committed bookings
  select * into v_client from public.profiles where id = v_uid and deleted_at is null for update;
  if not found or v_uid = p_provider then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  perform 1 from public.providers p where p.id = p_provider for no key update;

  -- The same tap again (no answer the first time) gives the booking it already made
  select b.id into v_booking from public.bookings b
   where b.client_id = v_uid and b.provider_id = p_provider and b.service_id = p_service and b.period = p_period
     and b.proposal_id is null and b.status in ('accepted', 'paid');
  if found then
    return v_booking;
  end if;

  select * into v_service from public.services where id = p_service and provider_id = p_provider and active and instant_booking;
  if not found or not private.instant_provider_open(p_provider, v_service.occupation_slug, v_uid)
     or p_neighborhood is null or not coalesce(private.provider_serves(p_provider, p_neighborhood), false) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_price_cents is distinct from v_service.price_min_cents then
    raise exception 'price_changed' using errcode = 'P0001';
  end if;

  if private.instant_commitments(v_uid) >= 3 then
    raise exception 'booking_limit' using errcode = 'P0001';
  end if;

  perform private.expire_booking_requests(p_provider);
  if p_period is null or isempty(p_period) or lower(p_period) is null or lower(p_period) < now() + interval '2 hours'
     or not coalesce(p_period = any (public.available_slots(p_provider, private.market_date(lower(p_period), 'sao-paulo'),
                                                            v_service.duration_minutes)), false)
     -- available_slots does not tell a client about a care shift held elsewhere: the slot is taken all the same
     or exists (select 1 from public.shifts s
                 where s.provider_id = p_provider and s.status in ('assigned', 'checked_in') and s.period && p_period) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  begin
    insert into public.bookings (client_id, provider_client_id, provider_id, occupation_slug, service_id,
                                 period, price_cents, status, origin, notes)
    values (v_uid, private.ensure_provider_client(p_provider, v_client), p_provider, v_service.occupation_slug,
            v_service.id, p_period, v_service.price_min_cents, 'accepted', 'platform', p_notes)
    returning id into v_booking;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  perform private.audit('booking.instant', 'booking', v_booking::text, jsonb_build_object('service_id', v_service.id));
  return v_booking;
end $$;
revoke all on function public.book_instant(uuid, uuid, tstzrange, integer, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.book_instant(uuid, uuid, tstzrange, integer, uuid, text) to authenticated;

-- 9. The week's hours change all at once --------------------------------------------
-- Runs as the caller: the table's own policies decide whose hours these are.
create function public.set_weekly_hours(p_weekdays smallint[], p_start time, p_end time)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_weekdays is null or p_start is null or p_end is null or p_start >= p_end
     or exists (select from unnest(p_weekdays) d where d is null or d not between 0 and 6) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  delete from public.availability a
   where a.provider_id = v_uid and not (a.weekday = any (p_weekdays) and a.start_time = p_start and a.end_time = p_end);
  insert into public.availability (provider_id, weekday, start_time, end_time)
  select distinct v_uid, d, p_start, p_end from unnest(p_weekdays) d
   where not exists (select from public.availability a where a.provider_id = v_uid and a.weekday = d);
end;
$$;
revoke all on function public.set_weekly_hours(smallint[], time, time) from public, anon;
grant execute on function public.set_weekly_hours(smallint[], time, time) to authenticated;

-- 10. One account does not spend everybody's maps --------------------------------------
-- Address search: 300 a day per account, besides the 60 a minute. One row per account, with the day and the count.
create table private.ride_geocode_daily (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  day date not null,
  calls integer not null default 1
);
alter table private.ride_geocode_daily enable row level security;
revoke all on private.ride_geocode_daily from public, anon, authenticated, service_role;

create or replace function public.ride_geocode_gate(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_env text:=private.ride_env(); v_calls integer; v_today date:=private.sp_date(now());
begin
 if p_user is null or not private.ride_active_user(p_user) then raise exception 'not_allowed'; end if;
 if not private.ride_external_direct_on() and not exists(select from private.ride_network n where n.environment=v_env
     and n.module_enabled and n.quote_enabled and (v_env<>'live' or private.ride_activation_network_current())) then
   raise exception 'ride_feature_disabled'; end if;
 delete from private.ride_geocode_usage g where g.user_id=p_user and g.minute<now()-interval '10 minutes';
 insert into private.ride_geocode_usage(user_id,minute) values(p_user,date_trunc('minute',now()))
   on conflict(user_id,minute) do update set calls=private.ride_geocode_usage.calls+1 returning calls into v_calls;
 if v_calls>60 then raise exception 'rate_limited'; end if;
 insert into private.ride_geocode_daily as d(user_id,day) values(p_user,v_today)
   on conflict(user_id) do update set calls=case when d.day=v_today then d.calls+1 else 1 end,day=v_today returning d.calls into v_calls;
 if v_calls>300 then raise exception 'rate_limited'; end if;
end $$;

-- Route measuring: 5 tries per route and 100 a day per person who prepared them.
alter table private.ride_route_cases add column measure_tries integer not null default 0;
create or replace function public.ride_measure_input(p_route uuid, p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c private.ride_route_cases;pt private.ride_route_points;
begin
 if not private.ride_active_user(p_user) or not exists(select from private.ride_network where environment=private.ride_env()
   and module_enabled and quote_enabled) then raise exception 'not_allowed'; end if;
 select * into c from private.ride_route_cases where id=p_route and environment=private.ride_env() and p_user in (passenger_id,client_id) for update;
 if not found or not private.ride_active_user(c.passenger_id) or (c.client_id is not null and not private.ride_active_user(c.client_id))
   or c.valid_until<=now() then raise exception 'route_unavailable'; end if;
 select * into pt from private.ride_route_points where route_id=c.id and delete_by>now();
 if not found then raise exception 'route_unavailable'; end if;
 if c.status='verified' then return jsonb_build_object('verified',true); end if;
 if c.status<>'awaiting_review' or c.reviewer_id is not null or not private.ride_point_in_scope(c.environment,c.origin_area,pt.origin)
    or not private.ride_point_in_scope(c.environment,c.destination_area,pt.destination)
    or exists(select from jsonb_array_elements(pt.stops) s where not private.ride_point_in_scope(c.environment,null,s)) then raise exception 'route_unavailable'; end if;
 if c.measure_tries>=5 or (select coalesce(sum(o.measure_tries),0) from private.ride_route_cases o
     where o.creator_id=c.creator_id and o.created_at>now()-interval '1 day')>=100 then raise exception 'rate_limited'; end if;
 update private.ride_route_cases set measure_tries=measure_tries+1 where id=c.id;
 return jsonb_build_object('version',pt.route_version,
   'proximity',coalesce((private.ride_dispatch_config(c.environment,c.origin_area)).mode='proximity',false),'coordinates',(
   select jsonb_agg(jsonb_build_array(p->'lng',p->'lat') order by n)
   from jsonb_array_elements(jsonb_build_array(pt.origin)||pt.stops||jsonb_build_array(pt.destination)) with ordinality e(p,n)));
end $$;

-- 11. A change of route proposed before a stop does not send the driver back to it ----------
-- Marking a stop ends the change still waiting for an answer: the person asks again from where the car is.
create function private.ride_stop_ends_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.ride_amendments set status = 'superseded' where leg_id = new.leg_id and status = 'pending';
  return new;
end;
$$;
revoke all on function private.ride_stop_ends_change() from public, anon, authenticated;
create trigger ride_navigation_stop_ends_change after update of stop_index on private.ride_navigation_progress
  for each row when (new.stop_index > old.stop_index) execute function private.ride_stop_ends_change();
