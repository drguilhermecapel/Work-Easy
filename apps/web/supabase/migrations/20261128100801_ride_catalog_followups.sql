-- O17 catalog follow-ups (after PRs #68 and #69), rehearsal only; live gets no enabling row.
-- 1. One rehearsal-reference rule for every live-evidence check: private.is_rehearsal_ref is
--    accent- and case-insensitive (ficticio, fictício, FICTÍCIO, ensaio, teste, test). The check
--    constraints that used a raw regex are dropped and added again under the same names (existing
--    rows are validated) and the RPC checks call the helper.
-- 2. PAR-603: the taxi and moto registry lists the approved drivers, so the admin screens pick one.
-- 3. PAR-605: the daily schedule of a shared corridor gets seats, validity, evidence and an on/off
--    switch, listed and saved by finance administrators. A departure moved to another time, or
--    cancelled, leaves a skip on its original slot, so the schedule never regenerates it.
-- 4. PAR-609: the general ride support queue also lists the remote support cases opened by an
--    autonomous safe stop, with the same take and close flow; the dedicated panel keeps working.

-- ── 1. Rehearsal references ──
create function private.is_rehearsal_ref(p text) returns boolean language sql immutable strict set search_path='' as $$
 -- NFD splits every accent into a combining mark (U+0300..U+036F), stripped before the match, so a
 -- precomposed 'Fictício', a decomposed 'Ficti'||U+0301||'cio' and 'FICTÍCIO' read the same.
 select lower(regexp_replace(normalize(p,NFD),'[\u0300-\u036f]','','g')) ~ '^\s*(ficticio|ensaio|teste?([^a-z]|$))'
$$;
revoke all on function private.is_rehearsal_ref(text) from public,anon,authenticated,service_role;
create or replace function private.ride_rehearsal_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(private.is_rehearsal_ref(p),true)
$$;
create or replace function private.ride_transit_rehearsal_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(private.is_rehearsal_ref(p),true)
$$;
create or replace function private.ride_registry_evidence(p_env text,p_enabled boolean,p_refs text[],p_until timestamptz) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if p_env='live' and p_enabled and (p_until is null or not isfinite(p_until) or p_until<=now() or p_until>now()+interval '24 months'
    or exists(select from unnest(p_refs) r where r is null or trim(r)='' or private.is_rehearsal_ref(r))) then
   raise exception 'ride_registry_evidence_required'; end if;
end $$;
alter table private.ride_shuttle_lines drop constraint ride_shuttle_lines_live_evidence,add constraint ride_shuttle_lines_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(evidence_ref)));
alter table private.ride_block_tariffs drop constraint ride_block_tariffs_live_evidence,add constraint ride_block_tariffs_live_evidence
 check(environment<>'live' or (isfinite(valid_until) and not private.is_rehearsal_ref(evidence_ref)));
alter table private.ride_intercity_corridors drop constraint ride_intercity_corridors_live_evidence,add constraint ride_intercity_corridors_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(authority_ref) and not private.is_rehearsal_ref(coverage_ref)));
alter table private.ride_reserve_policies drop constraint ride_reserve_policies_live_evidence,add constraint ride_reserve_policies_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(evidence_ref)));
alter table private.ride_taxi_permits drop constraint ride_taxi_permits_live_evidence,add constraint ride_taxi_permits_live_evidence
 check(environment<>'live' or (isfinite(valid_until) and not private.ride_rehearsal_ref(permit_ref)));
alter table private.ride_taxi_fare_rules drop constraint ride_taxi_fare_rules_live_evidence,add constraint ride_taxi_fare_rules_live_evidence
 check(environment<>'live' or (isfinite(valid_until) and not private.ride_rehearsal_ref(reference) and not private.ride_rehearsal_ref(reviewed_ref)));
alter table private.ride_moto_clearances drop constraint ride_moto_clearances_live_evidence,add constraint ride_moto_clearances_live_evidence
 check(environment<>'live' or (isfinite(valid_until) and isfinite(insurance_until)
   and not private.ride_rehearsal_ref(licence_ref) and not private.ride_rehearsal_ref(vehicle_ref)
   and not private.ride_rehearsal_ref(insurance_ref) and not private.ride_rehearsal_ref(training_ref)));
alter table private.ride_pool_policies drop constraint ride_pool_policies_live_evidence,add constraint ride_pool_policies_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(evidence_ref)));
alter table private.ride_pool_corridors drop constraint ride_pool_corridors_live_evidence,add constraint ride_pool_corridors_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(evidence_ref)));
alter table private.ride_transit_operators drop constraint ride_transit_operators_live_evidence,add constraint ride_transit_operators_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.ride_transit_rehearsal_ref(contract_ref)));
alter table private.ride_transit_lines drop constraint ride_transit_lines_live_evidence,add constraint ride_transit_lines_live_evidence
 check(environment<>'live' or not enabled or (isfinite(licence_until) and not private.ride_transit_rehearsal_ref(licence_ref)));
alter table private.ride_transit_inventory drop constraint ride_transit_inventory_live_evidence,add constraint ride_transit_inventory_live_evidence
 check(environment<>'live' or units=0 or (isfinite(valid_until) and not private.ride_transit_rehearsal_ref(evidence_ref)));
alter table private.ride_rental_partners drop constraint ride_rental_partners_live_evidence,add constraint ride_rental_partners_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(contract_ref) and not private.is_rehearsal_ref(coverage_ref)));
alter table private.ride_av_partners drop constraint ride_av_partners_live_evidence,add constraint ride_av_partners_live_evidence
 check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(contract_ref)
   and not private.is_rehearsal_ref(insurance_ref) and not private.is_rehearsal_ref(authorization_ref)));
alter table private.o17_proofs drop constraint o17_proofs_check,add constraint o17_proofs_check
 check(environment<>'live' or not private.is_rehearsal_ref(document_ref));
-- The scoreboard proof RPC (20261128100601) as it was, with the same rule for a live proof.
create or replace function public.admin_o17_record_proof(p_key uuid,p_criterion uuid,p_environment text,p_responsible_role text,p_document_ref text,
 p_proved_on date,p_document_sha256 text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; c private.o17_criteria; n private.o17_proofs; v_sha text:=nullif(lower(trim(p_document_sha256)),'');
 v_input jsonb:=jsonb_build_object('criterion',p_criterion,'environment',p_environment,'responsible_role',p_responsible_role,
   'document_ref',p_document_ref,'proved_on',p_proved_on,'document_sha256',p_document_sha256);
begin
 v_done:=private.o17_replay(v_uid,p_key,'record_proof',v_input);
 if v_done is not null then return v_done; end if;
 if p_environment is null or p_environment not in ('simulation','live') or not private.o17_text(p_responsible_role,3,80)
    or not private.o17_text(p_document_ref,3,200) or p_proved_on is null or p_proved_on>private.sp_date(now()) or not isfinite(p_proved_on)
    or coalesce(v_sha ~ '^[0-9a-f]{64}$',true) is false then
   raise exception 'invalid_input'; end if;
 select * into c from private.o17_criteria where id=p_criterion;
 if not found then raise exception 'invalid_input'; end if;
 if c.excluded then raise exception 'o17_criterion_excluded'; end if;
 if not private.o17_frozen(c.country,c.city,c.market) then raise exception 'o17_criterion_not_frozen'; end if;
 -- the denominator is frozen before the rehearsal: no proof dated before the act
 if p_proved_on<private.o17_frozen_on(c.country,c.city,c.market) then raise exception 'o17_proof_before_freeze'; end if;
 if p_environment='live' and private.ride_env() is distinct from 'live' then raise exception 'o17_live_deployment_required'; end if;
 if p_environment='live' and private.is_rehearsal_ref(p_document_ref) then raise exception 'o17_live_reference_required'; end if;
 insert into private.o17_proofs(criterion_id,environment,responsible_role,document_ref,proved_on,document_sha256,recorded_by)
  values(c.id,p_environment,trim(p_responsible_role),trim(p_document_ref),p_proved_on,v_sha,v_uid) returning * into n;
 perform private.audit('o17.proof_recorded','o17_proofs',n.id::text,jsonb_build_object('criterion',c.id,'par',c.par_id,'environment',p_environment,
   'document_ref',n.document_ref,'proved_on',p_proved_on));
 return private.o17_remember(v_uid,p_key,'record_proof',v_input,private.o17_proof_view(n));
end $$;

-- ── 2. PAR-603: drivers for the registry screens ──
create or replace function public.admin_ride_taxi_moto_registry() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  -- Approved drivers of the deployment, so a new permit or clearance names a driver from a list.
  'drivers',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'label',d.label,'vehicle',d.vehicle) order by d.label,d.id)
    from (select x.id,coalesce(nullif(trim(p.full_name),''),'Motorista sem nome')::text label,x.vehicle from public.ride_drivers x
      join public.profiles p on p.id=x.id and p.deleted_at is null where x.environment=v_env and x.status='approved' order by 2,x.id limit 200) d),'[]'),
  'permits',coalesce((select jsonb_agg(private.ride_taxi_permit_view(p) order by p.municipality,p.driver_id)
    from (select x.* from private.ride_taxi_permits x where x.environment=v_env order by x.municipality,x.driver_id limit 200) p),'[]'),
  'fare_rules',coalesce((select jsonb_agg(private.ride_taxi_rule_view(r) order by r.area)
    from (select x.* from private.ride_taxi_fare_rules x where x.environment=v_env order by x.area limit 200) r),'[]'),
  'clearances',coalesce((select jsonb_agg(private.ride_moto_clearance_view(c) order by c.driver_id)
    from (select x.* from private.ride_moto_clearances x where x.environment=v_env order by x.driver_id limit 200) c),'[]'));
end $$;

-- ── 3. PAR-605: corridor schedule and skipped slots ──
-- A time of the daily schedule carries its own seats (null: the corridor's), the evidence it was
-- checked against, a validity and an on/off switch. Its environment follows the corridor.
alter table private.ride_pool_schedules add column environment text references private.ride_network(environment),
 add column seats_total smallint check(seats_total between 1 and 20),
 add column evidence_ref text check(length(trim(evidence_ref)) between 1 and 160),
 add column valid_until timestamptz not null default 'infinity',add column enabled boolean not null default true,
 add column updated_at timestamptz not null default now();
-- Existing times inherit the corridor's validity and switch, so a live corridor with real evidence
-- and a finite expiry passes the new live check without a manual step.
update private.ride_pool_schedules h set environment=c.environment,evidence_ref=c.evidence_ref,valid_until=c.valid_until,enabled=c.enabled
 from private.ride_pool_corridors c where c.id=h.corridor_id;
alter table private.ride_pool_schedules alter column environment set not null,alter column evidence_ref set not null,
 add constraint ride_pool_schedules_live_evidence check(environment<>'live' or not enabled or (isfinite(valid_until) and not private.is_rehearsal_ref(evidence_ref)));
create function private.fill_ride_pool_schedule() returns trigger language plpgsql security definer set search_path='' as $$
declare c private.ride_pool_corridors;
begin
 select * into strict c from private.ride_pool_corridors where id=new.corridor_id;
 new.environment:=c.environment;
 new.evidence_ref:=coalesce(new.evidence_ref,c.evidence_ref);
 return new;
end $$;
create trigger ride_pool_schedule_fill before insert or update on private.ride_pool_schedules
 for each row execute function private.fill_ride_pool_schedule();
-- A slot of the schedule the corridor must not regenerate: its departure was moved or cancelled.
create table private.ride_route_share_skips(
 corridor_id uuid not null references private.ride_pool_corridors(id) on delete cascade,departs_at timestamptz not null,
 trip_id uuid references private.ride_pool_trips(id) on delete set null,reason text not null check(reason in ('moved','cancelled')),
 created_at timestamptz not null default now(),primary key(corridor_id,departs_at)
);
alter table private.ride_route_share_skips enable row level security;
revoke all on private.ride_route_share_skips from public,anon,authenticated,service_role;
-- Any writer: moving a corridor departure or cancelling it leaves its original slot skipped, but only
-- when that time is a time of the corridor's daily schedule (an extra departure, or the intermediate
-- time of a departure moved twice, is no slot and must not hide a time added to the schedule later).
-- A departure that lands on a skipped slot holds that slot again, so its skip is dropped.
create function private.skip_ride_pool_slot() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.state<>'cancelled' and new.departs_at<>old.departs_at then
   delete from private.ride_route_share_skips where corridor_id=new.corridor_id and departs_at=new.departs_at;
 end if;
 if exists(select from private.ride_pool_schedules h where h.corridor_id=old.corridor_id
           and h.departs_local=(old.departs_at at time zone 'America/Sao_Paulo')::time) then
   insert into private.ride_route_share_skips(corridor_id,departs_at,trip_id,reason)
   values(old.corridor_id,old.departs_at,old.id,case when new.state='cancelled' and old.state<>'cancelled' then 'cancelled' else 'moved' end)
   on conflict(corridor_id,departs_at) do nothing;
 end if;
 return null;
end $$;
create trigger ride_pool_trip_skip after update of departs_at,state on private.ride_pool_trips for each row
 when(old.kind='route_share' and (new.departs_at<>old.departs_at or (new.state='cancelled' and old.state<>'cancelled')))
 execute function private.skip_ride_pool_slot();

-- Slots (20261128100502): only enabled, valid times, never a skipped slot.
create or replace function private.ride_pool_slots(p_corridor uuid,p_until timestamptz) returns setof timestamptz
language sql stable security definer set search_path='' as $$
 select s.at from private.ride_pool_corridors c join private.ride_pool_schedules h on h.corridor_id=c.id and h.enabled
 cross join generate_series(0,8) n cross join lateral (select (private.sp_date(now())+n+h.departs_local) at time zone 'America/Sao_Paulo' as at) s
 where c.id=p_corridor and c.enabled and s.at>now() and s.at<=p_until and s.at<c.valid_until and s.at<h.valid_until
   and not exists(select from private.ride_route_share_skips k where k.corridor_id=c.id and k.departs_at=s.at)
$$;
-- The seats of a slot: those of its schedule time, else the corridor's.
create function private.ride_pool_slot_seats(p_corridor uuid,p_at timestamptz) returns int language sql stable security definer set search_path='' as $$
 select coalesce((select h.seats_total from private.ride_pool_schedules h where h.corridor_id=c.id
   and h.departs_local=(p_at at time zone 'America/Sao_Paulo')::time),c.seats_total)::int from private.ride_pool_corridors c where c.id=p_corridor
$$;
-- Materialization (20261128100502) with the seats of each time.
create or replace function private.ride_pool_roll(p_env text,p_destination text,p_until timestamptz) returns void
language sql security definer set search_path='' as $$
 insert into private.ride_pool_trips(environment,kind,corridor_id,destination_area,departs_at,minutes,seats_total)
 select c.environment,'route_share',c.id,c.destination_area,s.at,c.minutes,private.ride_pool_slot_seats(c.id,s.at)
 from private.ride_pool_corridors c cross join lateral private.ride_pool_slots(c.id,p_until) s(at)
 where c.environment=p_env and c.destination_area=p_destination
 on conflict(corridor_id,departs_at) do nothing
$$;
-- The registry view (20261128100502) lists only the enabled, valid times of the schedule.
create or replace function private.ride_pool_corridor_view(c private.ride_pool_corridors) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'label',c.label,'destination_area',c.destination_area,'seat_cents',c.seat_cents,'seats_total',c.seats_total,
   'minutes',c.minutes,'window_minutes',c.window_minutes,'evidence_ref',c.evidence_ref,'valid_until',private.ride_registry_until(c.valid_until),'enabled',c.enabled,
   'stops',coalesce((select jsonb_agg(jsonb_build_object('area',s.area,'label',s.label,'walk_minutes',s.walk_minutes,'offset_minutes',s.offset_minutes) order by s.seq)
     from private.ride_pool_stops s where s.corridor_id=c.id),'[]'),
   'schedule',coalesce((select jsonb_agg(to_char(h.departs_local,'HH24:MI') order by h.departs_local) from private.ride_pool_schedules h where h.corridor_id=c.id and h.enabled and h.valid_until>now()),'[]'),
   'departures',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'departs_at',d.departs_at,'seats_total',d.seats_total,
       'seats_taken',private.ride_pool_taken(d.id),'state',d.state) order by d.departs_at,d.id)
     from (select x.* from private.ride_pool_trips x where x.corridor_id=c.id and x.departs_at>now()-interval '2 days' order by x.departs_at,x.id limit 60) d),'[]'))
$$;
-- The passenger board (20261128100502) as it was; a slot not yet created shows the seats of its time.
create or replace function public.ride_pool_board() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 return jsonb_build_object('simulation',v_env='simulation','charged',false,
  'shared_destinations',coalesce((select jsonb_agg(jsonb_build_object('destination_area',p.destination_area,'seats_total',p.seats_total,
      'window_minutes',p.window_minutes) order by p.destination_area)
    from private.ride_pool_policies p where p.environment=v_env and p.enabled and p.valid_until>now()
      and private.ride_modality_issue(v_env,'shared',null,p.destination_area,now(),now()) is null),'[]'),
  'origins',coalesce((select jsonb_agg(distinct r.origin) from private.ride_routes r where r.environment=v_env
      and exists(select from private.ride_market_areas a where a.environment=v_env and a.area=r.origin)),'[]'),
  'corridors',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'label',c.label,'destination_area',c.destination_area,'seat_cents',c.seat_cents,
      'minutes',c.minutes,'stops',(select jsonb_agg(jsonb_build_object('area',s.area,'label',s.label,'walk_minutes',s.walk_minutes,
         'offset_minutes',s.offset_minutes) order by s.seq) from private.ride_pool_stops s where s.corridor_id=c.id),
      'departures',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'departs_at',d.departs_at,'seats_left',d.seats_left) order by d.departs_at)
         from (select u.* from (select x.id,x.departs_at,x.seats_total-private.ride_pool_taken(x.id) as seats_left from private.ride_pool_trips x
             where x.corridor_id=c.id and x.state='forming' and x.departs_at>now()
           union all select null,s.at,private.ride_pool_slot_seats(c.id,s.at) from private.ride_pool_slots(c.id,now()+interval '7 days') s(at)
             where not exists(select from private.ride_pool_trips x where x.corridor_id=c.id and x.departs_at=s.at)) u
           order by u.departs_at limit 10) d),'[]')) order by c.label)
    from private.ride_pool_corridors c where c.environment=v_env and c.enabled and c.valid_until>now()
      and private.ride_modality_issue(v_env,'route_share',(select s.area from private.ride_pool_stops s where s.corridor_id=c.id order by s.seq limit 1),
        c.destination_area,now(),now()) is null),'[]'),
  'my_requests',coalesce((select jsonb_agg(private.ride_pool_view(r) order by r.created_at desc,r.id)
    from (select x.* from private.ride_pool_requests x where x.passenger_id=v_uid and x.environment=v_env order by x.created_at desc,x.id limit 20) r),'[]'));
end $$;

-- The schedule of one corridor as the operation edits it, with the slots skipped ahead.
create function private.ride_pool_schedule_view(c private.ride_pool_corridors) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('corridor_id',c.id,'label',c.label,'seats_total',c.seats_total,'enabled',c.enabled,
   'schedule',coalesce((select jsonb_agg(jsonb_build_object('departs_local',to_char(h.departs_local,'HH24:MI'),'seats_total',h.seats_total,
       'evidence_ref',h.evidence_ref,'valid_until',private.ride_registry_until(h.valid_until),'enabled',h.enabled,'updated_at',h.updated_at) order by h.departs_local)
     from private.ride_pool_schedules h where h.corridor_id=c.id),'[]'),
   'skipped',coalesce((select jsonb_agg(jsonb_build_object('departs_at',k.departs_at,'reason',k.reason) order by k.departs_at)
     from (select x.* from private.ride_route_share_skips x where x.corridor_id=c.id and x.departs_at>now() order by x.departs_at limit 60) k),'[]'))
$$;
create function public.admin_ride_pool_schedule(p_corridor uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); c private.ride_pool_corridors;
begin
 select * into c from private.ride_pool_corridors where id=p_corridor and environment=v_env;
 if not found then raise exception 'invalid_input'; end if;
 return private.ride_pool_schedule_view(c);
end $$;
-- Saves one time of the daily schedule, keyed by (corridor, time): the same input twice changes
-- nothing and is audited once. Switching a time off keeps its row; departures already created stay
-- and are cancelled one by one. Live needs a real evidence and a validity within 24 months.
create function public.admin_save_ride_pool_schedule(p_corridor uuid,p_departs_local time,p_seats_total int,p_evidence_ref text,
 p_valid_until timestamptz,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); c private.ride_pool_corridors; o private.ride_pool_schedules; n private.ride_pool_schedules;
 v_ev text:=trim(p_evidence_ref); v_at time:=date_trunc('minute',p_departs_local)::time;
begin
 if p_corridor is null or p_departs_local is null or p_departs_local<>v_at or (p_seats_total is not null and p_seats_total not between 1 and 20)
   or not private.ride_registry_text(v_ev,160) or p_valid_until is null or p_enabled is null or (p_enabled and p_valid_until<=now()) then
   raise exception 'invalid_input'; end if;
 select * into c from private.ride_pool_corridors where id=p_corridor and environment=v_env;
 if not found then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_ev],p_valid_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||c.id::text,0));
 perform private.ride_pool_lock(v_env,'route_share',c.destination_area);
 select * into o from private.ride_pool_schedules where corridor_id=c.id and departs_local=v_at for update;
 if o.corridor_id is not null and (o.seats_total,o.evidence_ref,o.valid_until,o.enabled) is not distinct from (p_seats_total::smallint,v_ev,p_valid_until,p_enabled) then
   return private.ride_pool_schedule_view(c); end if;
 insert into private.ride_pool_schedules(corridor_id,departs_local,seats_total,evidence_ref,valid_until,enabled)
 values(c.id,v_at,p_seats_total,v_ev,p_valid_until,p_enabled)
 on conflict(corridor_id,departs_local) do update set seats_total=excluded.seats_total,evidence_ref=excluded.evidence_ref,
   valid_until=excluded.valid_until,enabled=excluded.enabled,updated_at=now() returning * into n;
 perform private.audit('ride.pool_schedule_saved','ride_pool_corridors',c.id::text,jsonb_build_object('created',o.corridor_id is null,
   'departs_local',to_char(v_at,'HH24:MI'),'seats_total',p_seats_total,'evidence',v_ev,'until',p_valid_until,'enabled',p_enabled,'environment',v_env));
 return private.ride_pool_schedule_view(c);
end $$;
-- Cancels a future corridor departure nobody holds a seat on; its slot is skipped for that date.
-- Cancelling it again answers the corridor.
create function public.admin_cancel_ride_pool_departure(p_id uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); t private.ride_pool_trips; c private.ride_pool_corridors; v_reason text:=trim(p_reason);
begin
 if p_id is null or coalesce(length(v_reason),0) not between 4 and 200 then raise exception 'invalid_input'; end if;
 select * into t from private.ride_pool_trips where id=p_id and environment=v_env and kind='route_share';
 if not found then raise exception 'invalid_input'; end if;
 select * into strict c from private.ride_pool_corridors where id=t.corridor_id;
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 perform private.ride_pool_lock(v_env,'route_share',c.destination_area);
 select * into strict t from private.ride_pool_trips where id=p_id for update;
 if t.state='cancelled' then return private.ride_pool_corridor_view(c); end if;
 if t.state<>'forming' or t.departs_at<=now() or private.ride_pool_taken(t.id)>0 then raise exception 'ride_registry_frozen'; end if;
 update private.ride_pool_trips set state='cancelled' where id=t.id;
 perform private.audit('ride.pool_departure_cancelled','ride_pool_trips',t.id::text,jsonb_build_object('corridor',c.id,'departs_at',t.departs_at,
   'reason',v_reason,'environment',v_env));
 return private.ride_pool_corridor_view(c);
end $$;

-- ── 4. PAR-609: autonomous remote support in the general ride support queue ──
-- The leg-based queue and action move to private and are wrapped under their public names; the
-- view private.ride_support_cases (one leg per case) and its other readers are left as they are.
alter function public.admin_ride_support_queue() rename to ride_support_queue_legs;
alter function public.ride_support_queue_legs() set schema private;
alter function public.admin_ride_support_action(uuid,text,text) rename to ride_support_action_legs;
alter function public.ride_support_action_legs(uuid,text,text) set schema private;
revoke all on function private.ride_support_queue_legs(),private.ride_support_action_legs(uuid,text,text) from public,anon,authenticated,service_role;
-- An open or recently closed safe-stop case of the deployment, in the shape of a queue row.
create function private.ride_av_support_queue(p_uid uuid,p_shift uuid) returns setof jsonb language sql stable security definer set search_path='' as $$
 with cases as (
   select c.task_id protocol,c.trip_id,t.environment,s.created_at,s.resolved_at,a.claimed_by,coalesce(c.code,a.code) code
   from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id join private.ride_av_trips t on t.id=c.trip_id
   left join private.ride_support_assignments a on a.task_id=c.task_id where t.environment=private.ride_env()),
  picked as (select * from cases where resolved_at is null
   union all (select * from cases where resolved_at is not null order by resolved_at desc,protocol limit 50))
 select jsonb_build_object('protocol',x.protocol,'leg',null,'trip',x.trip_id,'environment',x.environment,'kind','ride_av_remote_support',
   'reason','safe_stop','created_at',x.created_at,'resolved_at',x.resolved_at,'claimed_by',x.claimed_by,'code',x.code,
   'claimed_by_me',coalesce(x.claimed_by=p_uid,false),
   'can_claim',x.resolved_at is null and p_shift is not null and x.claimed_by is distinct from p_uid and private.ride_support_shift(x.claimed_by) is null,
   'can_resolve',x.resolved_at is null and p_shift is not null and coalesce(x.claimed_by=p_uid,false))
 from picked x
$$;
create function public.admin_ride_support_queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); v_legs jsonb;
begin
 v_legs:=private.ride_support_queue_legs(); -- checks the administrator and the active account
 return (select coalesce(jsonb_agg(j order by (j->>'resolved_at') is not null,case when j->>'resolved_at' is null then (j->>'created_at')::timestamptz end,
     (j->>'resolved_at')::timestamptz desc,j->>'protocol'),'[]'::jsonb)
   from (select l||jsonb_build_object('trip',null) j from jsonb_array_elements(v_legs) l
     union all select a from private.ride_av_support_queue(uid,private.ride_support_shift(uid)) a) q);
end $$;
-- A safe-stop case is taken and closed with the same rules as a leg case (an on-duty operator
-- takes it, only its taker closes it); closing also records the code on the autonomous case, so
-- the dedicated panel shows it. Leg cases go to the original action unchanged.
create function public.admin_ride_support_action(p_protocol uuid,p_action text,p_code text) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); shift uuid; c private.ride_av_support_cases; s public.support_tasks; t private.ride_av_trips; a private.ride_support_assignments;
begin
 if not exists(select from private.ride_av_support_cases x where x.task_id=p_protocol) then
   return private.ride_support_action_legs(p_protocol,p_action,p_code); end if;
 perform private.require_admin();
 if not private.ride_active_user(uid) then raise exception 'not_allowed'; end if;
 if p_action is null or p_action not in ('claim','resolve') or (p_action='claim' and p_code is not null) or
   (p_action='resolve' and (p_code is null or p_code not in ('assisted','rebooked','escalated'))) then raise exception 'invalid_input'; end if;
 select * into strict s from public.support_tasks where id=p_protocol for update;
 select * into strict c from private.ride_av_support_cases where task_id=p_protocol;
 select * into strict t from private.ride_av_trips where id=c.trip_id;
 if t.environment is distinct from private.ride_env() then raise exception 'not_allowed'; end if;
 select * into a from private.ride_support_assignments where task_id=p_protocol;
 if s.resolved_at is not null then
   if p_action='resolve' and a.claimed_by=uid and c.code=p_code then return p_protocol; end if;
   raise exception 'ride_support_closed';
 end if;
 shift:=private.ride_support_shift(uid);
 if shift is null then raise exception 'ride_support_off_duty'; end if;
 if p_action='claim' then
   if a.claimed_by=uid then return p_protocol; end if;
   if private.ride_support_shift(a.claimed_by) is not null then raise exception 'ride_support_claimed'; end if;
   insert into private.ride_support_assignments(task_id,claimed_by) values(p_protocol,uid)
     on conflict(task_id) do update set claimed_by=excluded.claimed_by,claimed_at=clock_timestamp();
 else
   if a.claimed_by is distinct from uid then raise exception 'ride_support_not_owner'; end if;
   update private.ride_support_assignments set code=p_code where task_id=p_protocol;
   update private.ride_av_support_cases set code=p_code where task_id=p_protocol;
   update public.support_tasks set resolved_by=uid,resolved_at=clock_timestamp() where id=p_protocol;
   perform private.audit('ride.av_support_resolved','ride_av_trips',t.id::text,jsonb_build_object('task',p_protocol,'code',p_code,
     'environment',t.environment,'via','support_queue'));
 end if;
 insert into private.ride_support_history(task_id,actor_id,shift_id,action) values(p_protocol,uid,shift,p_action);
 return p_protocol;
end $$;

-- ── Grants ──
revoke all on function private.fill_ride_pool_schedule(),private.skip_ride_pool_slot(),private.ride_pool_slot_seats(uuid,timestamptz),
 private.ride_pool_schedule_view(private.ride_pool_corridors),private.ride_av_support_queue(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.admin_ride_pool_schedule(uuid),public.admin_save_ride_pool_schedule(uuid,time,int,text,timestamptz,boolean),
 public.admin_cancel_ride_pool_departure(uuid,text),public.admin_ride_support_queue(),public.admin_ride_support_action(uuid,text,text)
 from public,anon,authenticated,service_role;
grant execute on function public.admin_ride_pool_schedule(uuid),public.admin_save_ride_pool_schedule(uuid,time,int,text,timestamptz,boolean),
 public.admin_cancel_ride_pool_departure(uuid,text),public.admin_ride_support_queue(),public.admin_ride_support_action(uuid,text,text) to authenticated;
