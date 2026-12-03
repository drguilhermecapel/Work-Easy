-- The incident desk follows the same assignment rule as the support queue.
-- The action still checks the current assignment under the protocol lock.
create or replace function public.admin_ride_safety_cases()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare me uuid := private.safety_operator();
begin
  return (
    select coalesce(jsonb_agg(
      private.safety_case_view(d, me) || jsonb_build_object(
        'can_claim', t.resolved_at is null
          and a.claimed_by is distinct from me
          and private.ride_support_shift(a.claimed_by) is null
      ) order by (d.severity = 'urgent') desc, d.due_at, d.opened
    ), '[]'::jsonb)
    from private.ride_case_details d
    join public.ride_legs l on l.id = d.leg
    join public.support_tasks t on t.id = d.protocol
    left join private.ride_support_assignments a on a.task_id = t.id
    where l.environment = private.ride_env()
      and (t.resolved_at is null or t.resolved_at > now() - interval '7 days')
  );
end;
$$;
