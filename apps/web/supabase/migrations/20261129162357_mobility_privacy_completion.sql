-- O17 PAR-605/607/608/609: own-account export and erasure of the newer modalities.
-- No business gate is changed. Unconfirmed transit/AV requests can end locally; an
-- operator obligation, a rental deposit or an active trip must be reconciled first.
-- Its opaque subject key stays in the private ledger until that point, with a durable
-- review task. The existing safety-retention job finishes erasure after settlement.

alter table private.ride_transit_requests alter column passenger_id drop not null,
 add column erasure_requested_at timestamptz;
alter table private.ride_rental_bookings alter column renter_id drop not null,
 alter column licence_years drop not null, add column erasure_requested_at timestamptz;
alter table private.ride_rental_events alter column actor_id drop not null,
 add column data_digest bytea;
alter table private.ride_av_trips alter column passenger_id drop not null,
 add column erasure_requested_at timestamptz;
-- Preserve the confirmation action and its operation key after its actor is detached.
alter table private.ride_av_actions drop constraint ride_av_actions_pkey,
 add column id uuid not null default gen_random_uuid(),
 alter column actor_id drop not null,
 add primary key(id), add unique(actor_id,operation_key);
alter table private.ride_av_events add column note_digest bytea;

create index ride_transit_erasure_pending on private.ride_transit_requests(id)
 where erasure_requested_at is not null and passenger_id is not null;
create index ride_rental_erasure_pending on private.ride_rental_bookings(id)
 where erasure_requested_at is not null and renter_id is not null;
create index ride_av_erasure_pending on private.ride_av_trips(id)
 where erasure_requested_at is not null and passenger_id is not null;

-- Reconciliation may finish an existing rental after account deletion. It must not
-- confirm a new obligation or hand a vehicle to an account that has already left.
create function private.guard_erased_ride_rental() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.erasure_requested_at is not null and new.state is distinct from old.state and new.state in ('confirmed','picked_up') then
   raise exception 'not_allowed';
 end if;
 return new;
end $$;
create trigger guard_erased_ride_rental before update of state on private.ride_rental_bookings
 for each row execute function private.guard_erased_ride_rental();

-- A digest preserves idempotency when a finished rental's free text is removed.
-- It is private evidence, never part of the personal export or a public response.
create or replace function private.ride_rental_replay(p_actor uuid,p_key uuid,p_booking uuid,p_action text,p_data jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e private.ride_rental_events; b private.ride_rental_bookings;
begin
 select * into e from private.ride_rental_events where actor_id=p_actor and operation_key=p_key;
 if not found then return null; end if;
 if e.booking_id is distinct from p_booking or e.action<>p_action
   or coalesce(e.data_digest,extensions.digest(e.data::text,'sha256'))
      is distinct from extensions.digest(p_data::text,'sha256') then raise exception 'idempotency_conflict'; end if;
 select * into strict b from private.ride_rental_bookings where id=e.booking_id;
 return private.ride_rental_booking_view(b);
end $$;

-- The partner may replay an event after the personal text was erased. Compare its
-- digest, not the removed note, and keep rejecting a changed payload with the same id.
alter function private.ride_av_apply_event(uuid,text,uuid,text,timestamptz,text,text) rename to ride_av_apply_event_before_erasure;
create function private.ride_av_apply_event(p_partner uuid,p_event_id text,p_trip uuid,p_kind text,p_occurred_at timestamptz,p_note text,p_via text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e private.ride_av_events; v_note text:=nullif(trim(p_note),''); result jsonb;
begin
 if p_partner is null or p_trip is null or p_occurred_at is null or p_event_id is null or p_event_id !~ '^[A-Za-z0-9._:-]{1,80}$'
   or p_kind is null or p_kind not in ('accepted','arriving','in_trip','safe_stop','assisted_recovery','completed')
   or (v_note is not null and length(v_note)>200) or not isfinite(p_occurred_at) or p_occurred_at>now()+interval '5 minutes' then
   raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_av_event:'||p_partner::text||':'||p_event_id,0));
 select * into e from private.ride_av_events where partner_id=p_partner and event_id=p_event_id;
 -- Decide every replay from this one event snapshot. Delegating a pre-erasure
 -- event would read it twice, and cleanup can remove its note between those reads.
 -- No event-row lock is needed, so the trip -> events order of cleanup is kept.
 if found then
   if e.trip_id<>p_trip or e.kind<>p_kind or e.via<>p_via or (p_via='partner' and e.occurred_at<>p_occurred_at)
     or coalesce(e.note_digest,extensions.digest(coalesce(e.note,''),'sha256'))
       <>extensions.digest(coalesce(v_note,''),'sha256') then raise exception 'idempotency_conflict'; end if;
   return jsonb_build_object('event_id',e.event_id,'outcome',e.outcome,'applied',e.outcome='applied','replay',true,
     'state',(select t.state from private.ride_av_trips t where t.id=e.trip_id));
 end if;
 result:=private.ride_av_apply_event_before_erasure(p_partner,p_event_id,p_trip,p_kind,p_occurred_at,p_note,p_via);
 -- Late closed/stale events cannot reintroduce free text after erasure completed.
 if exists(select from private.ride_av_trips t where t.id=p_trip and t.erasure_requested_at is not null and t.passenger_id is null) then
   update private.ride_av_events set note_digest=extensions.digest(coalesce(note,''),'sha256'),note=null
     where partner_id=p_partner and event_id=p_event_id and note_digest is null;
 end if;
 return result;
end $$;

create function private.purge_ride_modality_erasure(p_subject uuid default null) returns void
language plpgsql security definer set search_path='' as $$
declare r record;
begin
 -- A passenger saying that use ended is not the operator's final confirmation.
 for r in select x.id,x.passenger_id,x.environment from private.ride_transit_requests x
   where x.erasure_requested_at is not null and x.passenger_id is not null
     and (p_subject is null or x.passenger_id=p_subject)
     and (x.status in ('cancelled','declined') or (x.status='ended' and (x.ended_by='operator' or x.operator_final)))
   order by x.id limit case when p_subject is null then 300 else null end for update skip locked loop
   update private.ride_transit_requests set passenger_id=null,area='[removido]' where id=r.id;
   update public.support_tasks set resolved_at=clock_timestamp() where kind='ride_modality_deletion_review'
     and payload->>'modality'='transit' and payload->>'record_id'=r.id::text and resolved_at is null;
   perform private.audit('ride.modality_erased','ride_transit_requests',r.id::text,jsonb_build_object('environment',r.environment));
 end loop;
 -- Keep contract, amounts and state. They establish what the company settled; the
 -- licence declaration and free-text dispute material are no longer operational.
 for r in select x.id,x.renter_id,x.environment from private.ride_rental_bookings x
   where x.erasure_requested_at is not null and x.renter_id is not null and x.state='closed'
     and (p_subject is null or x.renter_id=p_subject)
   order by x.id limit case when p_subject is null then 300 else null end for update skip locked loop
   update private.ride_rental_events set data_digest=coalesce(data_digest,extensions.digest(data::text,'sha256')),
     data=data-'licence_years'-'reason'-'note',actor_id=case when actor_id=r.renter_id then null else actor_id end where booking_id=r.id;
   update private.ride_rental_bookings set renter_id=null,licence_years=null,damage_note=null,contest_reason=null,resolution_note=null where id=r.id;
   update public.support_tasks set resolved_at=clock_timestamp() where kind='ride_modality_deletion_review'
     and payload->>'modality'='rental' and payload->>'record_id'=r.id::text and resolved_at is null;
   perform private.audit('ride.modality_erased','ride_rental_bookings',r.id::text,jsonb_build_object('environment',r.environment));
 end loop;
 -- An unresolved remote-support case still needs its trip and event evidence, even
 -- if the partner reported completion. Never close that support case by erasing data.
 for r in select x.id,x.passenger_id,x.environment from private.ride_av_trips x
   where x.erasure_requested_at is not null and x.passenger_id is not null and x.state in ('completed','declined')
     and (p_subject is null or x.passenger_id=p_subject)
     and not exists(select from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id
       where c.trip_id=x.id and s.resolved_at is null)
   order by x.id limit case when p_subject is null then 300 else null end for update skip locked loop
   update private.ride_av_actions set actor_id=null,data=data-'origin'-'destination'-'pickup_at'-'reason'
     where trip_id=r.id and actor_id=r.passenger_id;
   update private.ride_av_events set note_digest=coalesce(note_digest,extensions.digest(coalesce(note,''),'sha256')),note=null where trip_id=r.id;
   update private.ride_av_trips set passenger_id=null,origin='[removido]',destination='[removido]',decline_reason=null where id=r.id;
   update public.support_tasks set resolved_at=clock_timestamp() where kind='ride_modality_deletion_review'
     and payload->>'modality'='autonomous' and payload->>'record_id'=r.id::text and resolved_at is null;
   perform private.audit('ride.modality_erased','ride_av_trips',r.id::text,jsonb_build_object('environment',r.environment));
 end loop;
end $$;

create function private.request_ride_modality_erasure(p_subject uuid) returns void
language plpgsql security definer set search_path='' as $$
declare r record;
begin
 -- Profile erasure owns the profile lock before reaching this function. The RPCs
 -- below take that same lock first, so no new request can survive behind erasure.
 for r in select id from private.ride_transit_requests where passenger_id=p_subject order by id for update loop
   update private.ride_transit_requests set erasure_requested_at=coalesce(erasure_requested_at,clock_timestamp()),
     status=case when status='pending' then 'cancelled' else status end,
     closed_at=case when status='pending' then clock_timestamp() else closed_at end where id=r.id;
 end loop;
 for r in select id from private.ride_rental_bookings where renter_id=p_subject order by id for update loop
   update private.ride_rental_bookings set erasure_requested_at=coalesce(erasure_requested_at,clock_timestamp()) where id=r.id;
 end loop;
 for r in select id from private.ride_av_trips where passenger_id=p_subject order by id for update loop
   update private.ride_av_trips set erasure_requested_at=coalesce(erasure_requested_at,clock_timestamp()),
     state=case when state='awaiting_confirmation' then 'declined' else state end,
     declined_from=case when state='awaiting_confirmation' then state else declined_from end,
     declined_at=case when state='awaiting_confirmation' then clock_timestamp() else declined_at end,
     decline_reason=case when state='awaiting_confirmation' then 'account_erased' else decline_reason end where id=r.id;
 end loop;
 perform private.purge_ride_modality_erasure(p_subject);
 -- What remains has an actual operator/vehicle/deposit obligation. No route, name,
 -- document or user id goes into the support task; its private record is the reference.
 for r in
   select id,environment,'transit' as modality from private.ride_transit_requests where passenger_id=p_subject
   union all select id,environment,'rental' from private.ride_rental_bookings where renter_id=p_subject
   union all select id,environment,'autonomous' from private.ride_av_trips where passenger_id=p_subject
 loop
   if not exists(select from public.support_tasks t where t.kind='ride_modality_deletion_review'
     and t.payload->>'modality'=r.modality and t.payload->>'record_id'=r.id::text) then
     insert into public.support_tasks(kind,payload) values('ride_modality_deletion_review',
       jsonb_build_object('modality',r.modality,'record_id',r.id,'environment',r.environment));
   end if;
 end loop;
end $$;
create function private.erase_additional_ride_modalities() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform private.request_ride_modality_erasure(new.id); return null; end $$;
create trigger erase_ride_new_modalities after update of deleted_at on public.profiles for each row
 when(new.deleted_at is not null and old.deleted_at is null) execute function private.erase_additional_ride_modalities();

alter function private.purge_ride_safety() rename to purge_ride_safety_before_new_modalities;
create function private.purge_ride_safety() returns void language sql security definer set search_path='' as $$
 select private.purge_ride_safety_before_new_modalities();
 select private.purge_ride_modality_erasure();
$$;

-- Export is independent of the business gates, scoped only by the verified session.
-- Explicit projections exclude counterpart identities, integration references, operator
-- event ids, operation keys, support notes and authorization/contract evidence.
alter function public.ride_export_my_data() rename to ride_export_before_new_modalities;
alter function public.ride_export_before_new_modalities() set schema private;
create function public.ride_export_my_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare data jsonb:=private.ride_export_before_new_modalities(); me uuid:=auth.uid();
begin
 return data||jsonb_build_object(
  'pool_requests',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',r.id,'environment',r.environment,'kind',r.kind,'origin',r.origin_area,'destination',r.destination_area,
    'pickup_at',r.pickup_at,'seats',r.seats,'max_detour_minutes',r.max_detour_minutes,'max_walk_minutes',r.max_walk_minutes,
    'price_cap_cents',r.price_cap_cents,'price_cents',r.price_cents,'solo_cents',r.solo_cents,'state',r.state,'reason',r.reason,
    'stop_label',r.stop_label,'stop_at',r.stop_at,'detour_minutes',r.detour_minutes,'walk_minutes',r.walk_minutes,
    'offered_at',r.offered_at,'offer_expires_at',r.offer_expires_at,'accepted_at',r.accepted_at,'created_at',r.created_at,'closed_at',r.closed_at,
    'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'at',e.at,'refund_due_cents',e.refund_due_cents) order by e.at,e.id)
      from private.ride_pool_events e where e.request_id=r.id),'[]'))) order by r.created_at,r.id)
    from private.ride_pool_requests r where r.passenger_id=me),'[]'),
  'transit_requests',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',r.id,'environment',r.environment,'kind',r.kind,'area',r.area,'status',private.ride_transit_status(r),
    'operator',(select o.name from private.ride_transit_operators o where o.id=r.operator_id),
    'line',(select jsonb_build_object('code',l.code,'name',l.name,'kind',l.kind) from private.ride_transit_lines l where l.id=r.line_id),
    'created_at',r.created_at,'expires_at',r.expires_at,'confirmed_at',r.confirmed_at,'stated_cents',r.stated_cents,
    'confirmed_cents',r.confirmed_cents,'operator_final',r.operator_final,'charged_cents',r.charged_cents,
    'started_at',r.started_at,'ended_at',r.ended_at,'ended_by',r.ended_by,'decline_reason',r.decline_reason,'closed_at',r.closed_at)) order by r.created_at,r.id)
    from private.ride_transit_requests r where r.passenger_id=me),'[]'),
  'rentals',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',b.id,'environment',b.environment,'licence_years',b.licence_years,'starts_at',lower(b.period),'ends_at',upper(b.period),
    'pickup_area',b.pickup_area,'return_area',b.return_area,'vehicle_class',b.vehicle_class,'fuel_rule',b.fuel_rule,
    'coverage',b.coverage,'partner',b.partner_name,'price_cents',b.price_cents,'deposit_cents',b.deposit_cents,
    'state',b.state,'unavailable',b.unavailable,'damage_claim_cents',b.damage_claim_cents,'my_contest_reason',b.contest_reason,
    'retained_cents',b.retained_cents,'returned_cents',b.returned_cents,'created_at',b.created_at,'updated_at',b.updated_at,
    'events',coalesce((select jsonb_agg(jsonb_build_object('action',e.action,'from',e.from_state,'to',e.to_state,'at',e.at,
      'by_me',coalesce(e.actor_id=me,false)) order by e.at,e.id) from private.ride_rental_events e where e.booking_id=b.id),'[]'))) order by b.created_at,b.id)
    from private.ride_rental_bookings b where b.renter_id=me),'[]'),
  'autonomous_trips',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',t.id,'environment',t.environment,'origin',t.origin,'destination',t.destination,'pickup_at',t.pickup_at,
    'fare_cents',t.fare_cents,'partner',t.partner_name,'zone',t.zone_name,'state',t.state,'confirm_by',t.confirm_by,
    'confirmed_at',t.confirmed_at,'declined_at',t.declined_at,'declined_from',t.declined_from,'my_decline_reason',t.decline_reason,
    'created_at',t.created_at,'updated_at',t.updated_at,
    'my_actions',coalesce((select jsonb_agg(jsonb_build_object('action',a.action,'at',a.at,'no_driver_ack',a.data->'no_driver_ack') order by a.at,a.id)
      from private.ride_av_actions a where a.trip_id=t.id and a.actor_id=me),'[]'),
    'events',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'occurred_at',e.occurred_at,'outcome',e.outcome,'from',e.from_state,'to',e.to_state)
      order by e.occurred_at,e.received_at,e.id) from private.ride_av_events e where e.trip_id=t.id),'[]'),
    'support',coalesce((select jsonb_agg(jsonb_build_object('protocol',c.task_id,'opened_at',c.opened_at,'resolved_at',s.resolved_at,'code',c.code)
      order by c.opened_at,c.task_id) from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id where c.trip_id=t.id),'[]')))
    order by t.created_at,t.id) from private.ride_av_trips t where t.passenger_id=me),'[]'));
end $$;
create or replace view public.my_ride_data_export with(security_invoker=true) as
 select auth.uid() as id,public.ride_export_my_data() as mobility where auth.uid() is not null;

revoke all on function private.ride_rental_replay(uuid,uuid,uuid,text,jsonb),
 private.guard_erased_ride_rental(),
 private.ride_av_apply_event_before_erasure(uuid,text,uuid,text,timestamptz,text,text),
 private.ride_av_apply_event(uuid,text,uuid,text,timestamptz,text,text),
 private.purge_ride_modality_erasure(uuid),private.request_ride_modality_erasure(uuid),private.erase_additional_ride_modalities(),
 private.purge_ride_safety_before_new_modalities(),private.purge_ride_safety(),private.ride_export_before_new_modalities()
 from public,anon,authenticated,service_role;
revoke all on function public.ride_export_my_data() from public,anon,authenticated,service_role;
grant execute on function public.ride_export_my_data() to authenticated;

-- All passenger mutations serialize with logical account deletion before taking their
-- ordinary trip/inventory locks. Signatures, default arguments and API grants stay the same.
alter function public.ride_pool_request(text,text,text,timestamptz,int,int,int,int,uuid) rename to ride_pool_request_before_privacy;
alter function public.ride_pool_request_before_privacy(text,text,text,timestamptz,int,int,int,int,uuid) set schema private;
create function public.ride_pool_request(p_kind text,p_origin text,p_destination text,p_pickup_at timestamptz,p_seats int,p_max_detour_minutes int,p_max_walk_minutes int,p_price_cap_cents int,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_pool_request_before_privacy(p_kind,p_origin,p_destination,p_pickup_at,p_seats,p_max_detour_minutes,p_max_walk_minutes,p_price_cap_cents,p_key); end $$;
revoke all on function private.ride_pool_request_before_privacy(text,text,text,timestamptz,int,int,int,int,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_pool_request(text,text,text,timestamptz,int,int,int,int,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_pool_request(text,text,text,timestamptz,int,int,int,int,uuid) to authenticated;

alter function public.ride_pool_answer(uuid,boolean,uuid) rename to ride_pool_answer_before_privacy;
alter function public.ride_pool_answer_before_privacy(uuid,boolean,uuid) set schema private;
create function public.ride_pool_answer(p_request uuid,p_accept boolean,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_pool_answer_before_privacy(p_request,p_accept,p_key); end $$;
revoke all on function private.ride_pool_answer_before_privacy(uuid,boolean,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_pool_answer(uuid,boolean,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_pool_answer(uuid,boolean,uuid) to authenticated;

alter function public.ride_pool_withdraw(uuid,uuid) rename to ride_pool_withdraw_before_privacy;
alter function public.ride_pool_withdraw_before_privacy(uuid,uuid) set schema private;
create function public.ride_pool_withdraw(p_request uuid,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_pool_withdraw_before_privacy(p_request,p_key); end $$;
revoke all on function private.ride_pool_withdraw_before_privacy(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_pool_withdraw(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_pool_withdraw(uuid,uuid) to authenticated;

alter function public.ride_transit_request(uuid,text,uuid,text,uuid) rename to ride_transit_request_before_privacy;
alter function public.ride_transit_request_before_privacy(uuid,text,uuid,text,uuid) set schema private;
create function public.ride_transit_request(p_key uuid,p_kind text,p_operator uuid,p_area text,p_line uuid default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_transit_request_before_privacy(p_key,p_kind,p_operator,p_area,p_line); end $$;
revoke all on function private.ride_transit_request_before_privacy(uuid,text,uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_transit_request(uuid,text,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_transit_request(uuid,text,uuid,text,uuid) to authenticated;

alter function public.ride_transit_cancel(uuid) rename to ride_transit_cancel_before_privacy;
alter function public.ride_transit_cancel_before_privacy(uuid) set schema private;
create function public.ride_transit_cancel(p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_transit_cancel_before_privacy(p_request); end $$;
revoke all on function private.ride_transit_cancel_before_privacy(uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_transit_cancel(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_transit_cancel(uuid) to authenticated;

alter function public.ride_transit_end_use(uuid) rename to ride_transit_end_use_before_privacy;
alter function public.ride_transit_end_use_before_privacy(uuid) set schema private;
create function public.ride_transit_end_use(p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_transit_end_use_before_privacy(p_request); end $$;
revoke all on function private.ride_transit_end_use_before_privacy(uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_transit_end_use(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_transit_end_use(uuid) to authenticated;

alter function public.ride_book_rental(uuid,int,uuid) rename to ride_book_rental_before_privacy;
alter function public.ride_book_rental_before_privacy(uuid,int,uuid) set schema private;
create function public.ride_book_rental(p_offer uuid,p_licence_years int,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_book_rental_before_privacy(p_offer,p_licence_years,p_key); end $$;
revoke all on function private.ride_book_rental_before_privacy(uuid,int,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_book_rental(uuid,int,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_book_rental(uuid,int,uuid) to authenticated;

alter function public.ride_contest_rental_damage(uuid,text,uuid) rename to ride_contest_rental_damage_before_privacy;
alter function public.ride_contest_rental_damage_before_privacy(uuid,text,uuid) set schema private;
create function public.ride_contest_rental_damage(p_booking uuid,p_reason text,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_contest_rental_damage_before_privacy(p_booking,p_reason,p_key); end $$;
revoke all on function private.ride_contest_rental_damage_before_privacy(uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_contest_rental_damage(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_contest_rental_damage(uuid,text,uuid) to authenticated;

alter function public.ride_av_request(text,text,timestamptz,uuid) rename to ride_av_request_before_privacy;
alter function public.ride_av_request_before_privacy(text,text,timestamptz,uuid) set schema private;
create function public.ride_av_request(p_origin text,p_destination text,p_pickup_at timestamptz,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_av_request_before_privacy(p_origin,p_destination,p_pickup_at,p_key); end $$;
revoke all on function private.ride_av_request_before_privacy(text,text,timestamptz,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_av_request(text,text,timestamptz,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_av_request(text,text,timestamptz,uuid) to authenticated;

alter function public.ride_av_confirm(uuid,boolean,uuid) rename to ride_av_confirm_before_privacy;
alter function public.ride_av_confirm_before_privacy(uuid,boolean,uuid) set schema private;
create function public.ride_av_confirm(p_trip uuid,p_no_driver_ack boolean,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_av_confirm_before_privacy(p_trip,p_no_driver_ack,p_key); end $$;
revoke all on function private.ride_av_confirm_before_privacy(uuid,boolean,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_av_confirm(uuid,boolean,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_av_confirm(uuid,boolean,uuid) to authenticated;

alter function public.ride_av_decline(uuid,text,uuid) rename to ride_av_decline_before_privacy;
alter function public.ride_av_decline_before_privacy(uuid,text,uuid) set schema private;
create function public.ride_av_decline(p_trip uuid,p_reason text,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin perform private.ride_lock_live_profile(); return private.ride_av_decline_before_privacy(p_trip,p_reason,p_key); end $$;
revoke all on function private.ride_av_decline_before_privacy(uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_av_decline(uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_av_decline(uuid,text,uuid) to authenticated;

-- Historical records of an account already erased follow exactly the same policy.
do $$ declare u uuid; begin
 for u in select subject from (
   select passenger_id as subject from private.ride_transit_requests
   union select renter_id from private.ride_rental_bookings
   union select passenger_id from private.ride_av_trips) x
   where subject is not null and not exists(select from public.profiles p where p.id=x.subject and p.deleted_at is null)
 loop perform private.request_ride_modality_erasure(u); end loop;
end $$;
