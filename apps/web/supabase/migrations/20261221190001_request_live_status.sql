-- Plan SC-06: the live wait after a request is sent. Three functions for the request owner, and the selection of
-- providers shared by the first notice and a second wave.
--
-- 1. private.request_candidates(request): the providers that may answer it (approved, taking platform requests,
--    approved in the occupation, serving the neighborhood, not blocked with the client, account not deleted, not
--    the client). Extracted from private.notify_new_request (20261124100009), which keeps its own daily limits,
--    random order and ceiling of 30.
-- 2. public.request_live_status(request): status, until when it stays open, how many providers were told, how many
--    proposals arrived and a band of eligible providers (none, few, many; never the exact number).
-- 3. public.renotify_request(request): a second wave to eligible providers not yet told, at most once a day and
--    only after the first day, within the per-provider daily ceiling of pedido_novo.
-- 4. public.request_responders(request): what the client sees about each provider who answered: first name,
--    neighborhood, what the team checked and when, and the rating. Photos are not served: the app draws initials.
--
-- No new table. requests gains last_renotify_at, which only the functions write.

alter table public.requests add column last_renotify_at timestamptz;
comment on column public.requests.last_renotify_at is
  'Last second wave of notices (plan SC-06, renotify_request); written only by that function.';

-- "How many were told" reads notifications by request; a partial index keeps that cheap.
create index notifications_new_request_idx on public.notifications ((params ->> 'request_id'))
  where template = 'pedido_novo';

-- 1 ---------------------------------------------------------------------------
create function private.request_candidates(p_request uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id
    from public.requests r
    join public.providers pr on pr.status = 'approved' and pr.accepts_platform_requests and pr.id <> r.client_id
    join public.profiles pf on pf.id = pr.id and pf.deleted_at is null
   where r.id = p_request
     and exists (select 1 from public.provider_occupations po
                  where po.provider_id = pr.id and po.occupation_slug = r.occupation_slug
                    and po.approved and po.registry_status <> 'rejected')
     and private.provider_serves(pr.id, r.neighborhood_id)
     and not private.blocked_between(pr.id, r.client_id);
$$;

revoke all on function private.request_candidates(uuid) from public, anon, authenticated;

-- Same behavior as 20261124100009, with the selection read from request_candidates.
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
     where (select count(*) from public.notifications n
             where n.user_id = c.id and n.template = 'pedido_novo'
               and n.created_at > now() - interval '1 day') < 10
     order by random()
     limit 30
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', new.id));
  end loop;
  return null;
end;
$$;

-- Owner check shared by the three public functions: someone else's request reads as missing.
create function private.own_request(p_request uuid)
returns public.requests
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_row public.requests;
begin
  select * into v_row from public.requests r where r.id = p_request and r.client_id = (select auth.uid());
  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  return v_row;
end;
$$;

revoke all on function private.own_request(uuid) from public, anon, authenticated;

-- 2 ---------------------------------------------------------------------------
create function public.request_live_status(p_request uuid)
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
    'renotify_after', greatest(v_request.created_at, coalesce(v_request.last_renotify_at, v_request.created_at)) + interval '1 day'
  );
end;
$$;

revoke all on function public.request_live_status(uuid) from public, anon;
grant execute on function public.request_live_status(uuid) to authenticated;

-- 3 ---------------------------------------------------------------------------
create function public.renotify_request(p_request uuid)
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
       and (select count(*) from public.notifications n
             where n.user_id = c.id and n.template = 'pedido_novo'
               and n.created_at > now() - interval '1 day') < 10
     order by random()
     limit 30
  loop
    perform private.notify(v_provider, 'pedido_novo', jsonb_build_object('request_id', v_request.id));
    v_told := v_told + 1;
  end loop;
  return v_told;
end;
$$;

revoke all on function public.renotify_request(uuid) from public, anon;
grant execute on function public.renotify_request(uuid) to authenticated;

-- 4 ---------------------------------------------------------------------------
-- Only providers who sent a proposal for this request; only what the card shows. The background check date
-- is read from the review record, which stays after the file itself is purged (20261118400002).
create function public.request_responders(p_request uuid)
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
         (select round(avg(rv.rating), 1) from public.reviews rv where rv.provider_id = pr.id and rv.published),
         (select count(*)::int from public.reviews rv where rv.provider_id = pr.id and rv.published)
    from public.providers pr
    left join public.neighborhoods nb on nb.id = pr.base_neighborhood_id
    left join public.provider_occupations po on po.provider_id = pr.id and po.occupation_slug = v_request.occupation_slug
   where pr.id in (select p.provider_id from public.proposals p where p.request_id = v_request.id)
     and not private.blocked_between(pr.id, v_request.client_id);
end;
$$;

revoke all on function public.request_responders(uuid) from public, anon;
grant execute on function public.request_responders(uuid) to authenticated;

-- The client cannot write last_renotify_at: same rules as 20261221180001, plus this column.
create or replace function private.guard_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.is_client_context() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'open';
    new.expires_at := least(coalesce(new.expires_at, now() + interval '7 days'), now() + interval '30 days');
    new.last_renotify_at := null;
    return new;
  end if;

  if new.client_id is distinct from old.client_id
     or new.occupation_slug is distinct from old.occupation_slug
     or new.neighborhood_id is distinct from old.neighborhood_id
     or new.expires_at is distinct from old.expires_at
     or new.last_renotify_at is distinct from old.last_renotify_at then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if new.description is distinct from old.description
     and exists (select 1 from public.proposals p where p.request_id = old.id and p.status in ('sent', 'accepted')) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if (new.wanted_day is distinct from old.wanted_day or new.wanted_period is distinct from old.wanted_period)
     and old.status <> 'open' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if new.status is distinct from old.status
     and not (old.status = 'open' and new.status = 'canceled') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
