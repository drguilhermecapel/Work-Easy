-- Plan QT-06: the review queue by expected date. Read only: no decision function changes, and the first view
-- (admin_provider_queue) stays as it is.
--  * public.admin_provider_queue_v2: the same rows, plus the date, the situation and what each occupation still misses.
--  * public.admin_review_counts(): the counters of the administration menu.
--  * public.admin_today(): "Cadastros para analisar" and "Ocupações para liberar" stop counting what waits for the
--    person. Both count people, so together they are the number of the menu.

-- Situation of a registration in the queue:
--   late    = in review and the date shown to the person has passed (or there is no date and nothing to wait for, as L01);
--   today   = in review and the date is today;
--   review  = the team has something to do;
--   waiting = only the person can move it: a refused document, or a document of the occupation not sent yet, and
--             nothing sent is left to check and no occupation is ready to be released.
create function private.provider_review_facts(p_provider uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with pending as (
    select po.occupation_slug, po.registry_status, po.is_primary,
           private.occupation_missing_steps(po.provider_id, po.occupation_slug) as missing,
           -- The last decision of an administrator was to take the approval back: it is not work left to do
           coalesce((select a.data ->> 'approved' = 'false' from public.audit_log a
                      where a.action = 'occupation.approval' and a.entity = 'provider_occupation'
                        and a.entity_id = p_provider::text || ':' || po.occupation_slug
                      order by a.at desc, a.id desc limit 1), false) as withdrawn
      from public.provider_occupations po where po.provider_id = p_provider and not po.approved
  ), ready as (
    select exists (select from pending where cardinality(missing) = 0 and registry_status <> 'rejected' and not withdrawn) as any_ready
  )
  select jsonb_build_object(
    'situation', case
      when p.status = 'pending_review' then case
        when private.review_waits_for_provider(p.id) then case when s.submitted or r.any_ready then 'review' else 'waiting' end
        when p.review_due_at is null or p.review_due_at < private.sp_date(now()) then 'late'
        when p.review_due_at = private.sp_date(now()) then 'today'
        else 'review' end
      when s.submitted or r.any_ready
        or exists (select from pending where registry_status = 'informed' and not withdrawn) then 'review'
      else 'waiting' end,
    'missing', (select coalesce(jsonb_object_agg(occupation_slug, to_jsonb(missing)), '{}')
                  from pending where cardinality(missing) > 0),
    'withdrawn', exists (select from pending where withdrawn))
    from public.providers p
   cross join ready r
   cross join lateral (select exists (select from public.provider_documents d
                                       where d.provider_id = p.id and d.status = 'submitted') as submitted) s
   where p.id = p_provider and (select public.is_admin())
$$;
revoke all on function private.provider_review_facts(uuid) from public, anon, authenticated, service_role;
grant execute on function private.provider_review_facts(uuid) to authenticated;

create view public.admin_provider_queue_v2
with (security_invoker = true)
as
select p.id as provider_id,
       p.display_name,
       p.slug,
       p.status,
       p.created_at,
       pf.full_name,
       pf.phone,
       (select coalesce(array_agg(po.occupation_slug order by po.is_primary desc, po.occupation_slug), '{}')
          from public.provider_occupations po where po.provider_id = p.id) as occupations,
       (select count(*) from public.provider_occupations po
         where po.provider_id = p.id and po.registry_status = 'informed') as registries_to_review,
       (select count(*) from public.provider_occupations po
         where po.provider_id = p.id and not po.approved) as occupations_to_approve,
       (select count(*) from public.provider_documents d
         where d.provider_id = p.id and d.status = 'submitted') as documents_submitted,
       (select count(*) from public.provider_documents d
         where d.provider_id = p.id and d.status = 'accepted') as documents_accepted,
       (select count(*) from public.provider_documents d
         where d.provider_id = p.id and d.status = 'rejected') as documents_rejected,
       private.signup_source_of(p.id) as signup_source,
       p.submitted_at,
       case when p.status = 'pending_review' then p.review_due_at end as review_due_at,
       f.facts ->> 'situation' as situation,
       array_position(array['late', 'today', 'review', 'waiting'], f.facts ->> 'situation') as priority,
       f.facts -> 'missing' as missing_steps,
       (f.facts ->> 'withdrawn')::boolean as withdrawn
  from public.providers p
  join public.profiles pf on pf.id = p.id
 cross join lateral (select private.provider_review_facts(p.id) as facts) f
 where (p.status = 'pending_review'
        or (p.status = 'approved'
            and exists (select 1 from public.provider_occupations po where po.provider_id = p.id and not po.approved)))
   and (select public.is_admin())
 order by priority, review_due_at nulls last, p.submitted_at nulls last, p.created_at;

revoke all on public.admin_provider_queue_v2 from public, anon, authenticated, service_role;
grant select on public.admin_provider_queue_v2 to authenticated;

create function public.admin_review_counts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return (select jsonb_build_object(
            'to_review', count(*) filter (where q.situation <> 'waiting'),
            'late', count(*) filter (where q.situation = 'late'),
            'waiting', count(*) filter (where q.situation = 'waiting'),
            'documents', coalesce(sum(q.documents_submitted), 0))
            from public.admin_provider_queue_v2 q);
end $$;
revoke all on function public.admin_review_counts() from public, anon, authenticated, service_role;
grant execute on function public.admin_review_counts() to authenticated;

-- Same function as 20261221150001, except for the first two counters
create or replace function public.admin_today() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_waiting constant interval := interval '2 hours';
  v_requests jsonb;
  v_top jsonb;
begin
  perform private.require_admin();

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'occupation', r.occupation_slug, 'occupation_name', o.name,
           'neighborhood', n.name, 'created_at', r.created_at, 'urgent', r.urgent) order by r.urgent desc, r.created_at), '[]')
    into v_requests
    from (select r.* from public.requests r
           where r.status = 'open' and r.expires_at > now() and r.created_at < now() - v_waiting
             and not exists (select from public.proposals p where p.request_id = r.id and p.status <> 'withdrawn')
           order by r.urgent desc, r.created_at limit 20) r
    join public.occupations o on o.slug = r.occupation_slug
    join public.neighborhoods n on n.id = r.neighborhood_id;

  select jsonb_build_object('neighborhood', n.name, 'entries', count(*))
    into v_top
    from public.waitlist_entries w join public.neighborhoods n on n.id = w.neighborhood_id
   group by n.name order by count(*) desc, n.name limit 1;

  return jsonb_build_object(
    'counts', jsonb_build_object(
      'providers_to_review', (select count(*) from public.admin_provider_queue_v2 q
                                where q.status = 'pending_review' and q.situation <> 'waiting'),
      'occupations_to_approve', (select count(*) from public.admin_provider_queue_v2 q
                                  where q.status = 'approved' and q.situation <> 'waiting'),
      'requests_without_proposal', (select count(*) from public.requests r
                                     where r.status = 'open' and r.expires_at > now() and r.created_at < now() - v_waiting
                                       and not exists (select from public.proposals p where p.request_id = r.id and p.status <> 'withdrawn')),
      'payments_to_review', (select count(*) from public.admin_payments_attention),
      'open_disputes', (select count(*) from public.bookings b where b.status = 'disputed'),
      'open_reports', (select count(*) from public.content_reports c where c.status = 'open'),
      'waitlist', (select count(*) from public.waitlist_entries),
      'ride_proposals', (select count(*) from private.ride_activation_proposals a where a.status = 'pending' and a.expires_at > now())),
    'waitlist_top', v_top,
    'requests', v_requests,
    'rides_on', exists (select from private.ride_network n where n.environment = private.ride_env()
                          and (n.module_enabled or n.external_apps_enabled)));
end $$;
