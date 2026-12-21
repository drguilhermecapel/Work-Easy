-- Plan LO-05: the "Hoje" screen of the administration. One read, for administrators only, with the 8 counters
-- that say what to do today and the open requests that have waited more than 2 hours without a proposal.
-- Nothing is written. The list carries no client: occupation, district, age and urgency only.

create function public.admin_today() returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
      'providers_to_review', (select count(*) from public.providers p where p.status = 'pending_review'),
      'occupations_to_approve', (select count(*) from public.provider_occupations po
                                   join public.providers p on p.id = po.provider_id
                                  where p.status = 'approved' and not po.approved),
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

revoke all on function public.admin_today() from public, anon, authenticated, service_role;
grant execute on function public.admin_today() to authenticated;
