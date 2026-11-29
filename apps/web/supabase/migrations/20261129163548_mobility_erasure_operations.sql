-- Deferred modality erasure is an operational queue, not a silent SQL-only task.
-- Its projection contains only record references and obligation states. A plantonista
-- can take responsibility and recheck settlement; only the existing erasure policy can
-- close the task. Rental/partner/support actions continue through their own gated RPCs.
create function private.ride_modality_erasure_queue(p_uid uuid,p_shift uuid) returns setof jsonb
language sql stable security definer set search_path='' as $$
 with records as (
   select 'transit'::text modality,r.id,r.environment,r.status state,r.passenger_id is null erased,
     case when r.passenger_id is null then 'erased'
       when r.status in ('cancelled','declined') or (r.status='ended' and (r.ended_by='operator' or r.operator_final)) then 'ready'
       else 'operator_pending' end obligation
   from private.ride_transit_requests r where r.erasure_requested_at is not null
   union all
   select 'rental',r.id,r.environment,r.state,r.renter_id is null,
     case when r.renter_id is null then 'erased' when r.state='closed' then 'ready'
       when r.state in ('returned','damage_contested') then 'deposit_pending' else 'rental_pending' end
   from private.ride_rental_bookings r where r.erasure_requested_at is not null
   union all
   select 'autonomous',r.id,r.environment,r.state,r.passenger_id is null,
     case when r.passenger_id is null then 'erased'
       when exists(select from private.ride_av_support_cases c join public.support_tasks st on st.id=c.task_id
         where c.trip_id=r.id and st.resolved_at is null) then 'remote_support_pending'
       when r.state in ('completed','declined') then 'ready' else 'trip_pending' end
   from private.ride_av_trips r where r.erasure_requested_at is not null
 ), cases as (
   select s.id protocol,s.created_at,s.resolved_at,r.*,a.claimed_by
   from public.support_tasks s join records r on r.modality=s.payload->>'modality' and r.id::text=s.payload->>'record_id'
   left join private.ride_support_assignments a on a.task_id=s.id
   where s.kind='ride_modality_deletion_review' and r.environment=private.ride_env()
     and s.payload->>'environment'=r.environment
 ), picked as (
   select * from cases where resolved_at is null
   union all (select * from cases where resolved_at is not null order by resolved_at desc,protocol limit 50)
 )
 select jsonb_build_object('protocol',x.protocol,'leg',null,'trip',null,'environment',x.environment,
   'kind','ride_modality_deletion_review','reason',null,'created_at',x.created_at,'resolved_at',x.resolved_at,
   'claimed_by',x.claimed_by,'claimed_by_me',coalesce(x.claimed_by=p_uid,false),'code',null,
   'can_claim',x.resolved_at is null and p_shift is not null and x.claimed_by is distinct from p_uid and private.ride_support_shift(x.claimed_by) is null,
   'can_resolve',false,'can_reconcile',x.resolved_at is null and p_shift is not null and coalesce(x.claimed_by=p_uid,false),
   'erasure',jsonb_build_object('modality',x.modality,'record_id',x.id,'state',x.state,'obligation',x.obligation))
 from picked x
$$;
revoke all on function private.ride_modality_erasure_queue(uuid,uuid) from public,anon,authenticated,service_role;

alter function public.admin_ride_support_queue() rename to ride_support_queue_before_modality_erasure;
alter function public.ride_support_queue_before_modality_erasure() set schema private;
create function public.admin_ride_support_queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); existing jsonb:=private.ride_support_queue_before_modality_erasure();
begin
 return (select coalesce(jsonb_agg(j order by (j->>'resolved_at') is not null,
     case when j->>'resolved_at' is null then (j->>'created_at')::timestamptz end,
     (j->>'resolved_at')::timestamptz desc,j->>'protocol'),'[]'::jsonb)
   from (select value j from jsonb_array_elements(existing)
     union all select v from private.ride_modality_erasure_queue(uid,private.ride_support_shift(uid)) v) entries);
end $$;

alter function public.admin_ride_support_action(uuid,text,text) rename to ride_support_action_before_modality_erasure;
alter function public.ride_support_action_before_modality_erasure(uuid,text,text) set schema private;
create function public.admin_ride_support_action(p_protocol uuid,p_action text,p_code text) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); shift uuid; task public.support_tasks; assigned private.ride_support_assignments;
 info jsonb; subject uuid;
begin
 select * into task from public.support_tasks where id=p_protocol;
 if not found or task.kind<>'ride_modality_deletion_review' then
   return private.ride_support_action_before_modality_erasure(p_protocol,p_action,p_code); end if;
 perform private.require_admin();
 if not private.ride_active_user(uid) then raise exception 'not_allowed'; end if;
 shift:=private.ride_support_shift(uid);
 select value into info from private.ride_modality_erasure_queue(uid,shift) value where value->>'protocol'=p_protocol::text;
 if info is null then raise exception 'not_allowed'; end if;
 if p_action is null or p_action not in ('claim','reconcile') or p_code is not null then raise exception 'invalid_input'; end if;
 if shift is null then raise exception 'ride_support_off_duty'; end if;
 if p_action='reconcile' then
   -- Do not hold a support-task lock while the purge obtains the underlying record:
   -- both scheduled and requested erasure lock records first, then their support tasks.
   select * into assigned from private.ride_support_assignments where task_id=p_protocol;
   if assigned.claimed_by is distinct from uid then raise exception 'ride_support_not_owner'; end if;
   if task.resolved_at is null then
     if info#>>'{erasure,modality}'='transit' then
       select passenger_id into subject from private.ride_transit_requests where id=(info#>>'{erasure,record_id}')::uuid and environment=private.ride_env();
     elsif info#>>'{erasure,modality}'='rental' then
       select renter_id into subject from private.ride_rental_bookings where id=(info#>>'{erasure,record_id}')::uuid and environment=private.ride_env();
     else
       select passenger_id into subject from private.ride_av_trips where id=(info#>>'{erasure,record_id}')::uuid and environment=private.ride_env();
     end if;
     if subject is not null then perform private.purge_ride_modality_erasure(subject); end if;
   end if;
   select * into strict task from public.support_tasks where id=p_protocol for update;
   perform private.audit('ride.modality_erasure_checked','support_tasks',task.id::text,
     jsonb_build_object('modality',info#>>'{erasure,modality}','environment',private.ride_env(),'settled',task.resolved_at is not null));
   return p_protocol;
 end if;
 select * into strict task from public.support_tasks where id=p_protocol for update;
 if task.resolved_at is not null then raise exception 'ride_support_closed'; end if;
 select * into assigned from private.ride_support_assignments where task_id=p_protocol;
 if assigned.claimed_by=uid then return p_protocol; end if;
 if private.ride_support_shift(assigned.claimed_by) is not null then raise exception 'ride_support_claimed'; end if;
 insert into private.ride_support_assignments(task_id,claimed_by) values(p_protocol,uid)
   on conflict(task_id) do update set claimed_by=excluded.claimed_by,claimed_at=clock_timestamp();
 insert into private.ride_support_history(task_id,actor_id,shift_id,action) values(p_protocol,uid,shift,'claim');
 return p_protocol;
end $$;
revoke all on function private.ride_support_queue_before_modality_erasure(),private.ride_support_action_before_modality_erasure(uuid,text,text)
 from public,anon,authenticated,service_role;
revoke all on function public.admin_ride_support_queue(),public.admin_ride_support_action(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.admin_ride_support_queue(),public.admin_ride_support_action(uuid,text,text) to authenticated;
