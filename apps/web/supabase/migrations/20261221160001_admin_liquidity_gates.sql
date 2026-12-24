-- Plan LO-06: liquidity of the launch cell and the scoreboard of the 4 gate levels (category, district, city,
-- country), as defined in O08. One read for administrators; nothing is written and no table is added.
--
-- The cell is decision 2 of the plan: diarista and passadeira (another list may be passed, to read a future
-- category), in the districts saved in
-- platform_settings.pilot_neighborhoods (vila-mariana, saude, moema, saved by the owner; empty = no cell yet).
-- It reads the business tables (requests, proposals, bookings, payments) rather than product_events: the
-- events carry no district, and the gates are counted per district.
--
-- Simplifications, written in O08: "proposal in 2 h" counts from the request's creation (Q03 in kpis.sql also
-- moves the clock to the service window); a paid service is a booking with a received payment; items that live
-- outside the database (owner's hours, conciliation, second person, local manager, legal opinion, second
-- currency) come back with ok = null, to be checked by hand.

-- Valid requests (not canceled) up to a day, with whether a proposal came within 2 hours.
create function private.gate_requests(p_today date)
returns table (id uuid, occupation text, district uuid, day date, in_2h boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.occupation_slug, r.neighborhood_id, private.sp_date(r.created_at),
         exists (select from public.proposals p where p.request_id = r.id
                  and p.created_at >= r.created_at and p.created_at <= r.created_at + interval '2 hours')
    from public.requests r
   where r.status <> 'canceled' and private.sp_date(r.created_at) <= p_today
$$;

-- Paid services up to a day: bookings with a received payment, on the day of the first receipt.
create function private.gate_paid(p_today date)
returns table (booking uuid, client uuid, occupation text, district uuid, day date, disputed boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, b.client_id, b.occupation_slug, r.neighborhood_id,
         private.sp_date(min(coalesce(pay.received_at, pay.updated_at))),
         b.status = 'disputed' or exists (select from public.booking_events e where e.booking_id = b.id and e.to_status = 'disputed')
    from public.bookings b
    join public.payments pay on pay.booking_id = b.id and pay.status in ('received', 'confirmed', 'held', 'released')
    left join public.requests r on r.id = b.request_id
   group by b.id, b.client_id, b.occupation_slug, r.neighborhood_id, b.status
  having private.sp_date(min(coalesce(pay.received_at, pay.updated_at))) <= p_today
$$;

-- The districts of the cell, from pilot_neighborhoods.
create function private.gate_districts()
returns table (id uuid, slug text, name text)
language sql stable security definer set search_path = '' as $$
  select n.id, n.slug, n.name from public.neighborhoods n
   where n.slug in (select jsonb_array_elements_text(coalesce(
           (select s.value from public.platform_settings s where s.key = 'pilot_neighborhoods'), '[]'::jsonb)))
$$;

create function public.admin_liquidity_gates(p_today date default null, p_occupations text[] default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := coalesce(p_today, private.sp_date(now()));
  v_week date := date_trunc('week', coalesce(p_today, private.sp_date(now())))::date; -- Monday of this week
  v_occupations constant text[] := coalesce(p_occupations, array['diarista', 'passadeira']);
  v_cell jsonb;
  v_districts jsonb;
  v_city jsonb;
  v_country jsonb;
begin
  perform private.require_admin();

  -- ── Cell: one row per occupation and district ──
  select coalesce(jsonb_agg(row order by row ->> 'occupation', row ->> 'district'), '[]') into v_cell from (
    select jsonb_build_object(
      'occupation', o.slug, 'district', d.slug, 'district_name', d.name,
      'approved', (select count(distinct p.id) from public.providers p
                     join public.provider_occupations po on po.provider_id = p.id and po.occupation_slug = o.slug and po.approved
                     join public.provider_neighborhoods pn on pn.provider_id = p.id and pn.neighborhood_id = d.id
                    where p.status = 'approved'),
      'requests_14d', (select count(*) from private.gate_requests(v_today) g where g.occupation = o.slug and g.district = d.id and g.day > v_today - 14),
      'in_2h_14d', (select count(*) from private.gate_requests(v_today) g where g.occupation = o.slug and g.district = d.id and g.day > v_today - 14 and g.in_2h),
      'paid_30d', (select count(*) from private.gate_paid(v_today) g where g.occupation = o.slug and g.district = d.id and g.day > v_today - 30),
      'policy', exists (select from public.occupation_policies op where op.occupation_slug = o.slug)) as row
      from unnest(v_occupations) o(slug) cross join private.gate_districts() d) cells;

  -- ── District: the last 2 complete ISO weeks, 8 valid requests and 70% in 2 h each; 5 approved ──
  select coalesce(jsonb_agg(row order by row ->> 'district'), '[]') into v_districts from (
    select jsonb_build_object(
      'district', d.slug, 'district_name', d.name,
      'weeks', (select jsonb_agg(jsonb_build_object('week', w.start,
                  'requests', (select count(*) from private.gate_requests(v_today) g where g.district = d.id and g.occupation = any (v_occupations)
                                and g.day >= w.start and g.day < w.start + 7),
                  'in_2h', (select count(*) from private.gate_requests(v_today) g where g.district = d.id and g.occupation = any (v_occupations)
                             and g.day >= w.start and g.day < w.start + 7 and g.in_2h)) order by w.start desc)
                  from (select v_week - 7 * k as start from generate_series(1, 2) k) w),
      'approved', (select count(distinct p.id) from public.providers p
                     join public.provider_occupations po on po.provider_id = p.id and po.occupation_slug = any (v_occupations) and po.approved
                     join public.provider_neighborhoods pn on pn.provider_id = p.id and pn.neighborhood_id = d.id
                    where p.status = 'approved'),
      'green_weeks_8', (select count(*) from (select v_week - 7 * k as start from generate_series(1, 8) k) w
                         where (select count(*) from private.gate_requests(v_today) g where g.district = d.id and g.occupation = any (v_occupations)
                                 and g.day >= w.start and g.day < w.start + 7) >= 8
                           and (select count(*) filter (where g.in_2h) * 10 >= count(*) * 7 from private.gate_requests(v_today) g
                                 where g.district = d.id and g.occupation = any (v_occupations) and g.day >= w.start and g.day < w.start + 7))
    ) as row from private.gate_districts() d) ds;

  -- Each district item is green when both weeks pass and 5 approved serve it. The owner's hours are by hand.
  select coalesce(jsonb_agg(x || jsonb_build_object('ok',
           (select bool_and((wk ->> 'requests')::int >= 8 and (wk ->> 'in_2h')::int * 10 >= (wk ->> 'requests')::int * 7)
              from jsonb_array_elements(x -> 'weeks') wk) and (x ->> 'approved')::int >= 5)), '[]')
    into v_districts from jsonb_array_elements(v_districts) x;

  -- ── City and country ──
  v_city := jsonb_build_object(
    'districts_green_8w', (select count(*) from jsonb_array_elements(v_districts) x where (x ->> 'green_weeks_8')::int >= 8),
    'paid_total', (select count(*) from private.gate_paid(v_today)),
    'paid_30d', (select count(*) from private.gate_paid(v_today) g where g.day > v_today - 30),
    -- Repurchase: clients whose second paid service came within 30 days of the first, among clients whose first
    -- paid service is at least 30 days old.
    'repurchase', (select jsonb_build_object('clients', count(*), 'again', count(*) filter (where second <= first + 30))
                     from (select g.client, min(g.day) as first,
                                  (array_agg(g.day order by g.day))[2] as second
                             from private.gate_paid(v_today) g where g.client is not null group by g.client) c
                    where c.first <= v_today - 30),
    'disputed', (select count(*) filter (where g.disputed) from private.gate_paid(v_today) g),
    'commission_on', coalesce((select (s.value #>> '{}')::boolean from public.platform_settings s where s.key = 'commission_enabled'), false));
  v_country := jsonb_build_object('paid_30d', v_city -> 'paid_30d');

  return jsonb_build_object('today', v_today, 'occupations', to_jsonb(v_occupations),
    'cell', v_cell, 'districts', v_districts, 'city', v_city, 'country', v_country);
end $$;

revoke all on function private.gate_requests(date), private.gate_paid(date), private.gate_districts()
  from public, anon, authenticated, service_role;
revoke all on function public.admin_liquidity_gates(date, text[]) from public, anon, authenticated, service_role;
grant execute on function public.admin_liquidity_gates(date, text[]) to authenticated;
