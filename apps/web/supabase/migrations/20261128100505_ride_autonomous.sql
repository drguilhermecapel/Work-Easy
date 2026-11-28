-- O17 stage 6 completion · PAR-609: partner autonomous vehicle, as a rehearsal only.
-- A registry of technology partners (operational contract, insurance and local authorization
-- references, validity, remote support channel) and of their authorized zones (area list,
-- hours, operating conditions as text and a pause reason when a condition is out of the
-- envelope). The passenger asks inside a zone and its hours, then must explicitly confirm a
-- ride with no driver on board; refusing at any point before boarding (or at a safe stop)
-- closes the trip and answers the alternative with a driver, which is the normal quote path.
-- Partner events (accepted, arriving, in_trip, safe_stop, assisted_recovery, completed) come
-- through a service_role-only RPC with idempotent event ids: a replay answers the stored
-- outcome, an older or impossible event is recorded and not applied, and no event moves a
-- trip the passenger has not confirmed. A safe stop opens a remote human support task. The
-- partner fleet never uses the network driver dossier: a trip has no driver and no ride leg.
-- Amounts are integer cents and only recorded. Simulation gets a fictitious partner and zone;
-- live keeps the modality in inventory with no authorization row.

create table private.ride_av_partners(
 id uuid primary key,environment text not null references private.ride_network(environment),
 name text not null check(length(trim(name)) between 1 and 80),
 technology_partner text not null check(length(trim(technology_partner)) between 1 and 80),
 contract_ref text not null check(length(trim(contract_ref)) between 1 and 160),
 insurance_ref text not null check(length(trim(insurance_ref)) between 1 and 160),
 authorization_ref text not null check(length(trim(authorization_ref)) between 1 and 160),
 support_channel text not null check(length(trim(support_channel)) between 1 and 160),
 valid_until timestamptz not null,enabled boolean not null default false,unique(environment,name),
 constraint ride_av_partners_live_evidence check(environment<>'live' or not enabled or (isfinite(valid_until)
   and contract_ref !~* '^\s*(fict[ií]cio|ensaio)' and insurance_ref !~* '^\s*(fict[ií]cio|ensaio)' and authorization_ref !~* '^\s*(fict[ií]cio|ensaio)'))
);
create table private.ride_av_zones(
 id uuid primary key,environment text not null references private.ride_network(environment),
 partner_id uuid not null references private.ride_av_partners(id),
 name text not null check(length(trim(name)) between 1 and 80),
 areas text[] not null check(cardinality(areas) between 1 and 20 and array_position(areas,null) is null),
 open_from time,open_until time,
 conditions text not null check(length(trim(conditions)) between 1 and 300),
 paused_reason text check(paused_reason is null or length(trim(paused_reason)) between 1 and 200),
 fare_cents int not null check(fare_cents between 1 and 1000000),enabled boolean not null default true,
 unique(partner_id,name),
 check((open_from is null and open_until is null) or (open_from is not null and open_until is not null and open_from<>open_until))
);
create index ride_av_zones_partner on private.ride_av_zones(partner_id);
create table private.ride_av_trips(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 passenger_id uuid not null references private.ride_subjects(id),request_key uuid not null,
 partner_id uuid not null references private.ride_av_partners(id),zone_id uuid not null references private.ride_av_zones(id),
 origin text not null,destination text not null,pickup_at timestamptz not null,
 fare_cents int not null check(fare_cents between 1 and 1000000),
 partner_name text not null,technology_partner text not null,contract_ref text not null,insurance_ref text not null,
 authorization_ref text not null,support_channel text not null,zone_name text not null,conditions text not null,
 state text not null default 'awaiting_confirmation' check(state in ('awaiting_confirmation','confirmed','accepted','arriving','in_trip',
   'safe_stop','assisted_recovery','completed','declined')),
 confirm_by timestamptz not null,confirmed_at timestamptz,declined_at timestamptz,declined_from text,
 decline_reason text check(decline_reason is null or length(trim(decline_reason)) between 1 and 200),
 last_event_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(passenger_id,request_key),
 check((state='declined')=(declined_at is not null)),
 check(state in ('awaiting_confirmation','declined') or confirmed_at is not null)
);
create index ride_av_trips_passenger on private.ride_av_trips(passenger_id,created_at desc);
create index ride_av_trips_partner on private.ride_av_trips(partner_id,state);
create table private.ride_av_actions(
 trip_id uuid not null references private.ride_av_trips(id) on delete cascade,actor_id uuid not null references private.ride_subjects(id),
 operation_key uuid not null,action text not null check(action in ('request','confirm','decline')),data jsonb not null default '{}',
 at timestamptz not null default now(),primary key(actor_id,operation_key)
);
create index ride_av_actions_trip on private.ride_av_actions(trip_id);
create table private.ride_av_events(
 id uuid primary key default gen_random_uuid(),partner_id uuid not null references private.ride_av_partners(id),
 event_id text not null check(event_id ~ '^[A-Za-z0-9._:-]{1,80}$'),trip_id uuid not null references private.ride_av_trips(id) on delete cascade,
 kind text not null check(kind in ('accepted','arriving','in_trip','safe_stop','assisted_recovery','completed')),
 occurred_at timestamptz not null,note text check(note is null or length(trim(note)) between 1 and 200),
 via text not null check(via in ('partner','rehearsal')),received_at timestamptz not null default now(),
 outcome text not null check(outcome in ('applied','stale','not_confirmed','closed','ignored')),from_state text not null,to_state text not null,
 unique(partner_id,event_id)
);
create index ride_av_events_trip on private.ride_av_events(trip_id,occurred_at);
create table private.ride_av_support_cases(
 task_id uuid primary key references public.support_tasks(id),trip_id uuid not null references private.ride_av_trips(id) on delete cascade,
 opened_at timestamptz not null default now(),code text check(code is null or code in ('assisted','rebooked','escalated'))
);
create index ride_av_support_trip on private.ride_av_support_cases(trip_id,opened_at desc);
do $$ declare t text; begin
 foreach t in array array['ride_av_partners','ride_av_zones','ride_av_trips','ride_av_actions','ride_av_events','ride_av_support_cases'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- The flow exists; the rehearsal market alone gets a fictitious pilot row. Live keeps its inventory row.
update private.ride_modalities set operational=true,flow='av' where code='autonomous';
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity',
 note='Ensaio com dados fictícios, sem operação real. Exige autorização local, seguro, integração homologada e supervisão do parceiro.'
 where environment='simulation' and modality='autonomous';
insert into private.ride_av_partners(id,environment,name,technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,valid_until,enabled)
 values(md5('ride_av:partner:ensaio')::uuid,'simulation','Frota autônoma de ensaio','Parceiro de tecnologia de ensaio (dados fictícios)',
   'ficticio-o17-e6c-contrato','ficticio-o17-e6c-seguro','ficticio-o17-e6c-autorizacao-local','Central remota de ensaio (dados fictícios)','infinity',true);
insert into private.ride_av_zones(id,environment,partner_id,name,areas,open_from,open_until,conditions,fare_cents,enabled)
 select md5('ride_av:zone:ensaio')::uuid,'simulation',md5('ride_av:partner:ensaio')::uuid,'Zona de ensaio',
   array(select a.area from private.ride_market_areas a where a.environment='simulation' and a.area in ('Vila Mariana','Saúde') order by a.area),
   time '06:00',time '22:00','Sem chuva forte, sem alagamento e sem bloqueio de via informado pelo parceiro (dados fictícios).',2500,true
 where exists(select from private.ride_market_areas a where a.environment='simulation' and a.area in ('Vila Mariana','Saúde'));

-- ── Helpers ──
-- The local wall time of an instant falls in the zone hours (no hours: all day).
create function private.ride_av_in_hours(z private.ride_av_zones,p_at timestamptz,p_tz text) returns boolean
language sql stable security definer set search_path='' as $$
 select z.open_from is null or case when z.open_from<z.open_until
   then (p_at at time zone p_tz)::time>=z.open_from and (p_at at time zone p_tz)::time<z.open_until
   else (p_at at time zone p_tz)::time>=z.open_from or (p_at at time zone p_tz)::time<z.open_until end
$$;
-- The zone of a request, or the first reason why there is none: outside the zone, outside its
-- hours, a condition out of the envelope. The partner must be enabled and valid through p_until.
create function private.ride_av_zone_for(p_env text,p_origin text,p_destination text,p_at timestamptz,p_until timestamptz,out zone_id uuid,out issue text)
language plpgsql stable security definer set search_path='' as $$
declare k private.ride_markets; z private.ride_av_zones; v_in_zone boolean:=false; v_in_hours boolean:=false;
begin
 k:=private.ride_market_for(p_env,p_origin,p_destination);
 for z in select x.* from private.ride_av_zones x join private.ride_av_partners p on p.id=x.partner_id
   where x.environment=p_env and p.environment=p_env and x.enabled and p.enabled and p.valid_until>=p_until
     and p_origin=any(x.areas) and p_destination=any(x.areas) order by x.fare_cents,x.id loop
   v_in_zone:=true;
   continue when not private.ride_av_in_hours(z,p_at,coalesce(k.timezone,'America/Sao_Paulo'));
   v_in_hours:=true;
   continue when z.paused_reason is not null;
   zone_id:=z.id; issue:=null; return;
 end loop;
 issue:=case when not v_in_zone then 'ride_av_outside_zone' when not v_in_hours then 'ride_av_outside_hours' else 'ride_av_conditions_unmet' end;
end $$;
-- A partner event newer than the last applied one may move the trip from this state. Events
-- arrive at least once and out of order, so a newer event may skip steps whose events are still
-- on the way (those arrive stale): a safe stop and the completion apply from any active state,
-- so neither is ever lost; only a recovery needs the safe stop first.
create function private.ride_av_next(p_from text,p_kind text) returns boolean language sql immutable set search_path='' as $$
 select p_from in ('confirmed','accepted','arriving','in_trip','safe_stop','assisted_recovery') and case p_kind
   when 'accepted' then p_from='confirmed'
   when 'arriving' then p_from in ('confirmed','accepted')
   when 'in_trip' then p_from in ('confirmed','accepted','arriving','safe_stop','assisted_recovery')
   when 'safe_stop' then p_from<>'safe_stop'
   when 'assisted_recovery' then p_from='safe_stop'
   when 'completed' then true else false end
$$;
-- The passenger may refuse before boarding, and leave at a safe stop.
create function private.ride_av_can_decline(p_state text) returns boolean language sql immutable set search_path='' as $$
 select p_state in ('awaiting_confirmation','confirmed','accepted','arriving','safe_stop')
$$;
create function private.ride_av_partner_view(p private.ride_av_partners) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'name',p.name,'technology_partner',p.technology_partner,'contract_ref',p.contract_ref,
   'insurance_ref',p.insurance_ref,'authorization_ref',p.authorization_ref,'support_channel',p.support_channel,
   'valid_until',private.ride_registry_until(p.valid_until),'enabled',p.enabled)
$$;
create function private.ride_av_zone_view(z private.ride_av_zones) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',z.id,'partner_id',z.partner_id,'partner_name',p.name,'name',z.name,'areas',to_jsonb(z.areas),
   'open_from',to_char(z.open_from,'HH24:MI'),'open_until',to_char(z.open_until,'HH24:MI'),'conditions',z.conditions,
   'paused_reason',z.paused_reason,'fare_cents',z.fare_cents,'enabled',z.enabled and p.enabled,'support_channel',p.support_channel)
 from private.ride_av_partners p where p.id=z.partner_id
$$;
create function private.ride_av_trip_view(t private.ride_av_trips) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',t.id,'simulation',t.environment='simulation','state',t.state,
   'expired',t.state='awaiting_confirmation' and t.confirm_by<=now(),'origin',t.origin,'destination',t.destination,'pickup_at',t.pickup_at,
   'fare_cents',t.fare_cents,'charged',false,'driver_on_board',false,'confirm_by',t.confirm_by,'confirmed_at',t.confirmed_at,
   'declined_at',t.declined_at,'declined_from',t.declined_from,'decline_reason',t.decline_reason,
   'can_confirm',t.state='awaiting_confirmation' and t.confirm_by>now(),'can_decline',private.ride_av_can_decline(t.state),
   'partner',jsonb_build_object('name',t.partner_name,'technology_partner',t.technology_partner,'contract_ref',t.contract_ref,
     'insurance_ref',t.insurance_ref,'authorization_ref',t.authorization_ref,'support_channel',t.support_channel),
   'zone',jsonb_build_object('name',t.zone_name,'conditions',t.conditions),
   'alternative',case when t.state in ('declined','safe_stop') then jsonb_build_object('kind','driver','origin',t.origin,'destination',t.destination,
     'pickup_at',greatest(t.pickup_at,now()),'available',private.ride_modality_issue(t.environment,'car',t.origin,t.destination,
       greatest(t.pickup_at,now())+interval '90 minutes',greatest(t.pickup_at,now())) is null) end,
   'support',(select jsonb_build_object('opened_at',c.opened_at,'resolved_at',s.resolved_at,'code',c.code,'channel',t.support_channel)
     from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id where c.trip_id=t.id order by c.opened_at desc limit 1),
   'events',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'occurred_at',e.occurred_at,'note',e.note) order by e.occurred_at,e.received_at)
     from private.ride_av_events e where e.trip_id=t.id and e.outcome='applied'),'[]'),
   'created_at',t.created_at,'updated_at',t.updated_at)
$$;
-- A replay of a passenger operation key: the stored trip when it matches, else a conflict.
create function private.ride_av_replay(p_actor uuid,p_key uuid,p_trip uuid,p_action text,p_data jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a private.ride_av_actions; t private.ride_av_trips;
begin
 select * into a from private.ride_av_actions where actor_id=p_actor and operation_key=p_key;
 if not found then return null; end if;
 if a.trip_id is distinct from p_trip or a.action<>p_action or a.data is distinct from p_data then raise exception 'idempotency_conflict'; end if;
 select * into strict t from private.ride_av_trips where id=a.trip_id;
 return private.ride_av_trip_view(t);
end $$;
-- The update notice reuses the ride rule: forwarded only by the passenger's choice and a released channel.
create function private.ride_av_notice(t private.ride_av_trips) returns void language plpgsql security definer set search_path='' as $$
begin
 if private.ride_active_user(t.passenger_id) and exists(select from private.ride_notice_preferences where owner_id=t.passenger_id and forward_updates)
    and exists(select from private.ride_passenger_contact where environment=t.environment and external_enabled) then
   perform private.notify(t.passenger_id,'atualizacao_corrida','{}');
 end if;
end $$;
-- Applies one partner event. A replay answers the stored outcome; the same id with another
-- content is a conflict (a rehearsal event is stamped on arrival, so its replay ignores the time).
-- Older events (and the few impossible ones, such as a recovery without a safe stop) are
-- recorded and leave the trip as it is.
create function private.ride_av_apply_event(p_partner uuid,p_event_id text,p_trip uuid,p_kind text,p_occurred_at timestamptz,p_note text,p_via text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare e private.ride_av_events; t private.ride_av_trips; v_note text:=nullif(trim(p_note),''); v_outcome text; v_task uuid;
begin
 if p_partner is null or p_trip is null or p_occurred_at is null or p_event_id is null or p_event_id !~ '^[A-Za-z0-9._:-]{1,80}$'
   or p_kind is null or p_kind not in ('accepted','arriving','in_trip','safe_stop','assisted_recovery','completed')
   or (v_note is not null and length(v_note)>200) or not isfinite(p_occurred_at) or p_occurred_at>now()+interval '5 minutes' then
   raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_av_event:'||p_partner::text||':'||p_event_id,0));
 select * into e from private.ride_av_events where partner_id=p_partner and event_id=p_event_id;
 if found then
   if e.trip_id<>p_trip or e.kind<>p_kind or e.via<>p_via or (p_via='partner' and e.occurred_at<>p_occurred_at) or e.note is distinct from v_note then raise exception 'idempotency_conflict'; end if;
   return jsonb_build_object('event_id',e.event_id,'outcome',e.outcome,'applied',e.outcome='applied','replay',true,
     'state',(select x.state from private.ride_av_trips x where x.id=e.trip_id));
 end if;
 select * into t from private.ride_av_trips where id=p_trip and partner_id=p_partner and environment=private.ride_env() for update;
 if not found then raise exception 'not_allowed'; end if;
 if p_occurred_at<t.created_at-interval '1 minute' then raise exception 'invalid_input'; end if;
 v_outcome:=case when t.state='awaiting_confirmation' then 'not_confirmed' when t.state in ('declined','completed') then 'closed'
   when t.last_event_at is not null and p_occurred_at<t.last_event_at then 'stale'
   when not private.ride_av_next(t.state,p_kind) then 'ignored' else 'applied' end;
 insert into private.ride_av_events(partner_id,event_id,trip_id,kind,occurred_at,note,via,outcome,from_state,to_state)
   values(p_partner,p_event_id,t.id,p_kind,p_occurred_at,v_note,p_via,v_outcome,t.state,case when v_outcome='applied' then p_kind else t.state end);
 if v_outcome='applied' then
   update private.ride_av_trips set state=p_kind,last_event_at=p_occurred_at,updated_at=now() where id=t.id returning * into t;
   -- A safe stop opens a remote human support task unless one is already open for the trip.
   if p_kind='safe_stop' and not exists(select from private.ride_av_support_cases c join public.support_tasks s on s.id=c.task_id
      where c.trip_id=t.id and s.resolved_at is null) then
     insert into public.support_tasks(kind,payload) values('ride_av_remote_support',jsonb_build_object('trip_id',t.id,'environment',t.environment,
       'partner_id',t.partner_id,'reason','safe_stop')) returning id into v_task;
     insert into private.ride_av_support_cases(task_id,trip_id) values(v_task,t.id);
   end if;
   perform private.ride_av_notice(t);
 end if;
 return jsonb_build_object('event_id',p_event_id,'outcome',v_outcome,'applied',v_outcome='applied','replay',false,'state',t.state);
end $$;

-- ── Passenger ──
-- Zones, hours and conditions of the deployment, for the passenger to see the limits before asking.
create function public.ride_av_zones() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 return jsonb_build_object('simulation',v_env='simulation',
  'available',exists(select from private.ride_market_modalities a join private.ride_modalities m on m.code=a.modality
     where a.environment=v_env and a.modality='autonomous' and m.operational and a.status<>'inventory' and (v_env='simulation' or a.status='authorized')
       and a.valid_until>now()),
  'zones',coalesce((select jsonb_agg(private.ride_av_zone_view(z) order by z.name,z.id) from (
     select x.* from private.ride_av_zones x join private.ride_av_partners p on p.id=x.partner_id
     where x.environment=v_env and x.enabled and p.enabled and p.valid_until>now() order by x.name,x.id limit 50) z),'[]'));
end $$;
create function public.ride_av_request(p_origin text,p_destination text,p_pickup_at timestamptz,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('quote'); v_env text:=private.ride_env(); v_origin text:=trim(p_origin); v_dest text:=trim(p_destination);
 v_at timestamptz:=coalesce(p_pickup_at,now()); v_data jsonb; v_prior jsonb; z private.ride_av_zones; p private.ride_av_partners;
 t private.ride_av_trips; r record;
begin
 if p_key is null or not private.ride_registry_text(v_origin,120) or not private.ride_registry_text(v_dest,120) or v_origin=v_dest
   or not isfinite(v_at) or v_at<now()-interval '5 minutes' or v_at>now()+interval '7 days' then raise exception 'invalid_input'; end if;
 v_data:=jsonb_build_object('origin',v_origin,'destination',v_dest,'pickup_at',p_pickup_at);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into t from private.ride_av_trips where passenger_id=v_uid and request_key=p_key;
 if found then
   v_prior:=private.ride_av_replay(v_uid,p_key,t.id,'request',v_data);
   return v_prior;
 end if;
 perform private.require_ride_modality('autonomous',v_origin,v_dest,v_at+interval '90 minutes',v_at);
 select * into r from private.ride_av_zone_for(v_env,v_origin,v_dest,v_at,v_at+interval '90 minutes');
 if r.issue is not null then raise exception '%',r.issue; end if;
 select * into strict z from private.ride_av_zones where id=r.zone_id;
 select * into strict p from private.ride_av_partners where id=z.partner_id;
 insert into private.ride_av_trips(environment,passenger_id,request_key,partner_id,zone_id,origin,destination,pickup_at,fare_cents,
   partner_name,technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,zone_name,conditions,confirm_by)
 values(v_env,v_uid,p_key,p.id,z.id,v_origin,v_dest,v_at,z.fare_cents,p.name,p.technology_partner,p.contract_ref,p.insurance_ref,
   p.authorization_ref,p.support_channel,z.name,z.conditions,now()+interval '10 minutes') returning * into t;
 insert into private.ride_av_actions(trip_id,actor_id,operation_key,action,data) values(t.id,v_uid,p_key,'request',v_data);
 return private.ride_av_trip_view(t);
end $$;
-- The explicit confirmation of a ride with no driver on board. The zone is read again.
create function public.ride_av_confirm(p_trip uuid,p_no_driver_ack boolean,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('dispatch'); v_env text:=private.ride_env(); t private.ride_av_trips; v_prior jsonb; r record;
 v_data jsonb:=jsonb_build_object('no_driver_ack',p_no_driver_ack);
begin
 if p_trip is null or p_key is null then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into t from private.ride_av_trips where id=p_trip and environment=v_env and passenger_id=v_uid for update;
 if not found then raise exception 'not_allowed'; end if;
 v_prior:=private.ride_av_replay(v_uid,p_key,t.id,'confirm',v_data);
 if v_prior is not null then return v_prior; end if;
 if t.state<>'awaiting_confirmation' then raise exception 'ride_av_state_invalid'; end if;
 if p_no_driver_ack is distinct from true then raise exception 'ride_av_confirmation_required'; end if;
 if t.confirm_by<=now() then raise exception 'requote_required'; end if;
 perform private.require_ride_modality('autonomous',t.origin,t.destination,greatest(t.pickup_at,now())+interval '90 minutes',greatest(t.pickup_at,now()));
 select * into r from private.ride_av_zone_for(v_env,t.origin,t.destination,greatest(t.pickup_at,now()),greatest(t.pickup_at,now())+interval '90 minutes');
 if r.issue is not null then raise exception '%',r.issue; end if;
 update private.ride_av_trips set state='confirmed',confirmed_at=now(),updated_at=now() where id=t.id returning * into t;
 insert into private.ride_av_actions(trip_id,actor_id,operation_key,action,data) values(t.id,v_uid,p_key,'confirm',v_data);
 return private.ride_av_trip_view(t);
end $$;
-- Refusing closes the trip and answers the alternative with a driver (the normal quote path).
create function public.ride_av_decline(p_trip uuid,p_reason text,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env(); t private.ride_av_trips; v_prior jsonb;
 v_reason text:=nullif(trim(p_reason),''); v_data jsonb;
begin
 if p_trip is null or p_key is null or (v_reason is not null and length(v_reason)>200) then raise exception 'invalid_input'; end if;
 v_data:=jsonb_build_object('reason',v_reason);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into t from private.ride_av_trips where id=p_trip and environment=v_env and passenger_id=v_uid for update;
 if not found then raise exception 'not_allowed'; end if;
 v_prior:=private.ride_av_replay(v_uid,p_key,t.id,'decline',v_data);
 if v_prior is not null then return v_prior; end if;
 if not private.ride_av_can_decline(t.state) then raise exception 'ride_av_state_invalid'; end if;
 update private.ride_av_trips set state='declined',declined_at=now(),declined_from=t.state,decline_reason=v_reason,updated_at=now()
   where id=t.id returning * into t;
 insert into private.ride_av_actions(trip_id,actor_id,operation_key,action,data) values(t.id,v_uid,p_key,'decline',v_data);
 return private.ride_av_trip_view(t);
end $$;
create function public.ride_av_trip(p_trip uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); t private.ride_av_trips;
begin
 select * into t from private.ride_av_trips where id=p_trip and environment=private.ride_env() and (passenger_id=v_uid or public.is_admin());
 if not found then raise exception 'not_allowed'; end if;
 return private.ride_av_trip_view(t);
end $$;
create function public.ride_av_my_trips() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 return coalesce((select jsonb_agg(private.ride_av_trip_view(t) order by t.created_at desc,t.id) from (
   select x.* from private.ride_av_trips x where x.passenger_id=v_uid and x.environment=v_env order by x.created_at desc,x.id limit 20) t),'[]');
end $$;

-- ── Partner integration (service role only) ──
create function public.ride_av_partner_event(p_partner uuid,p_event_id text,p_trip uuid,p_kind text,p_occurred_at timestamptz,p_note text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not private.is_service_role() then raise exception 'not_allowed'; end if;
 return private.ride_av_apply_event(p_partner,p_event_id,p_trip,p_kind,p_occurred_at,p_note,'partner');
end $$;

-- ── Registry (finance administrator) ──
create function public.admin_ride_av_registry() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  'partners',coalesce((select jsonb_agg(private.ride_av_partner_view(p) order by p.name,p.id)
     from (select x.* from private.ride_av_partners x where x.environment=v_env order by x.name,x.id limit 100) p),'[]'),
  'zones',coalesce((select jsonb_agg(private.ride_av_zone_view(z) order by z.name,z.id)
     from (select x.* from private.ride_av_zones x where x.environment=v_env order by x.name,x.id limit 200) z),'[]'),
  'trips',coalesce((select jsonb_agg(private.ride_av_trip_view(t) order by t.created_at desc,t.id)
     from (select x.* from private.ride_av_trips x where x.environment=v_env order by x.created_at desc,x.id limit 100) t),'[]'));
end $$;
create function public.admin_save_ride_av_partner(p_id uuid,p_name text,p_technology_partner text,p_contract_ref text,p_insurance_ref text,
 p_authorization_ref text,p_support_channel text,p_valid_until timestamptz,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_av_partners; n private.ride_av_partners;
 v_name text:=trim(p_name); v_tech text:=trim(p_technology_partner); v_contract text:=trim(p_contract_ref); v_ins text:=trim(p_insurance_ref);
 v_auth text:=trim(p_authorization_ref); v_channel text:=trim(p_support_channel);
begin
 if p_id is null or not private.ride_registry_text(v_name,80) or not private.ride_registry_text(v_tech,80) or not private.ride_registry_text(v_contract,160)
   or not private.ride_registry_text(v_ins,160) or not private.ride_registry_text(v_auth,160) or not private.ride_registry_text(v_channel,160)
   or p_valid_until is null or p_enabled is null then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_contract,v_ins,v_auth],p_valid_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_av_partners where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 if exists(select from private.ride_av_partners x where x.environment=v_env and x.name=v_name and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 if o.id is null then
   insert into private.ride_av_partners(id,environment,name,technology_partner,contract_ref,insurance_ref,authorization_ref,support_channel,valid_until,enabled)
   values(p_id,v_env,v_name,v_tech,v_contract,v_ins,v_auth,v_channel,p_valid_until,p_enabled) returning * into n;
 else
   update private.ride_av_partners set name=v_name,technology_partner=v_tech,contract_ref=v_contract,insurance_ref=v_ins,authorization_ref=v_auth,
     support_channel=v_channel,valid_until=p_valid_until,enabled=p_enabled where id=o.id returning * into n;
 end if;
 if o is distinct from n then
   perform private.audit('ride.av_partner_saved','ride_av_partners',n.id::text,jsonb_build_object('created',o.id is null,'name',v_name,
     'technology_partner',v_tech,'contract',v_contract,'insurance',v_ins,'authorization',v_auth,'until',p_valid_until,'enabled',p_enabled,'environment',v_env));
 end if;
 return private.ride_av_partner_view(n);
end $$;
create function public.admin_save_ride_av_zone(p_id uuid,p_partner uuid,p_name text,p_areas text[],p_open_from time,p_open_until time,
 p_conditions text,p_paused_reason text,p_fare_cents int,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_av_zones; n private.ride_av_zones; v_name text:=trim(p_name);
 v_cond text:=trim(p_conditions); v_pause text:=nullif(trim(p_paused_reason),''); v_areas text[];
begin
 v_areas:=array(select distinct trim(a) from unnest(p_areas) a where a is not null order by 1);
 if p_id is null or p_partner is null or not private.ride_registry_text(v_name,80) or not private.ride_registry_text(v_cond,300)
   or (v_pause is not null and length(v_pause)>200) or p_areas is null or cardinality(v_areas) not between 1 and 20 or array_position(p_areas,null) is not null
   or exists(select from unnest(v_areas) a where not private.ride_registry_area(v_env,a))
   or (p_open_from is null)<>(p_open_until is null) or p_open_from=p_open_until
   or p_fare_cents is null or p_fare_cents not between 1 and 1000000 or p_enabled is null then raise exception 'invalid_input'; end if;
 if not exists(select from private.ride_av_partners p where p.id=p_partner and p.environment=v_env) then raise exception 'not_allowed'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_av_zones where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 if exists(select from private.ride_av_zones x where x.partner_id=p_partner and x.name=v_name and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 if o.id is null then
   insert into private.ride_av_zones(id,environment,partner_id,name,areas,open_from,open_until,conditions,paused_reason,fare_cents,enabled)
   values(p_id,v_env,p_partner,v_name,v_areas,p_open_from,p_open_until,v_cond,v_pause,p_fare_cents,p_enabled) returning * into n;
 else
   update private.ride_av_zones set partner_id=p_partner,name=v_name,areas=v_areas,open_from=p_open_from,open_until=p_open_until,conditions=v_cond,
     paused_reason=v_pause,fare_cents=p_fare_cents,enabled=p_enabled where id=o.id returning * into n;
 end if;
 if o is distinct from n then
   perform private.audit('ride.av_zone_saved','ride_av_zones',n.id::text,jsonb_build_object('created',o.id is null,'partner',p_partner,'name',v_name,
     'areas',to_jsonb(v_areas),'open_from',p_open_from,'open_until',p_open_until,'paused',v_pause,'fare_cents',p_fare_cents,'enabled',p_enabled,'environment',v_env));
 end if;
 return private.ride_av_zone_view(n);
end $$;
-- In the rehearsal the administrator plays the partner: the same rules as the service RPC, simulation only.
create function public.admin_ride_av_rehearse_event(p_trip uuid,p_kind text,p_event_id text,p_note text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); t private.ride_av_trips; v_result jsonb;
begin
 if v_env<>'simulation' then raise exception 'not_allowed'; end if;
 select * into t from private.ride_av_trips where id=p_trip and environment=v_env;
 if not found then raise exception 'not_allowed'; end if;
 v_result:=private.ride_av_apply_event(t.partner_id,p_event_id,t.id,p_kind,clock_timestamp(),p_note,'rehearsal');
 if not (v_result->>'replay')::boolean then
   perform private.audit('ride.av_rehearsal_event','ride_av_trips',t.id::text,jsonb_build_object('kind',p_kind,'event_id',p_event_id,
     'outcome',v_result->>'outcome','environment',v_env));
 end if;
 select * into strict t from private.ride_av_trips where id=p_trip;
 return private.ride_av_trip_view(t)||jsonb_build_object('last_event',v_result);
end $$;
-- Remote human support closes the case opened by a safe stop. A replay with the same code answers the trip.
create function public.admin_resolve_ride_av_support(p_trip uuid,p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); t private.ride_av_trips; c private.ride_av_support_cases; s public.support_tasks;
begin
 if p_trip is null or p_code is null or p_code not in ('assisted','rebooked','escalated') then raise exception 'invalid_input'; end if;
 select * into t from private.ride_av_trips where id=p_trip and environment=v_env for update;
 if not found then raise exception 'not_allowed'; end if;
 select * into c from private.ride_av_support_cases where trip_id=t.id order by opened_at desc limit 1;
 if not found then raise exception 'not_allowed'; end if;
 select * into strict s from public.support_tasks where id=c.task_id for update;
 if s.resolved_at is not null then
   if c.code=p_code then return private.ride_av_trip_view(t); end if;
   raise exception 'ride_support_closed';
 end if;
 update private.ride_av_support_cases set code=p_code where task_id=c.task_id;
 update public.support_tasks set resolved_at=now(),resolved_by=auth.uid() where id=c.task_id;
 perform private.audit('ride.av_support_resolved','ride_av_trips',t.id::text,jsonb_build_object('task',c.task_id,'code',p_code,'environment',v_env));
 return private.ride_av_trip_view(t);
end $$;

revoke all on function private.ride_av_in_hours(private.ride_av_zones,timestamptz,text),
 private.ride_av_zone_for(text,text,text,timestamptz,timestamptz),private.ride_av_next(text,text),private.ride_av_can_decline(text),
 private.ride_av_partner_view(private.ride_av_partners),private.ride_av_zone_view(private.ride_av_zones),private.ride_av_trip_view(private.ride_av_trips),
 private.ride_av_replay(uuid,uuid,uuid,text,jsonb),private.ride_av_notice(private.ride_av_trips),
 private.ride_av_apply_event(uuid,text,uuid,text,timestamptz,text,text)
 from public,anon,authenticated,service_role;
revoke all on function public.ride_av_zones(),public.ride_av_request(text,text,timestamptz,uuid),public.ride_av_confirm(uuid,boolean,uuid),
 public.ride_av_decline(uuid,text,uuid),public.ride_av_trip(uuid),public.ride_av_my_trips(),
 public.admin_ride_av_registry(),public.admin_save_ride_av_partner(uuid,text,text,text,text,text,text,timestamptz,boolean),
 public.admin_save_ride_av_zone(uuid,uuid,text,text[],time,time,text,text,int,boolean),public.admin_ride_av_rehearse_event(uuid,text,text,text),
 public.admin_resolve_ride_av_support(uuid,text),public.ride_av_partner_event(uuid,text,uuid,text,timestamptz,text)
 from public,anon,authenticated,service_role;
grant execute on function public.ride_av_zones(),public.ride_av_request(text,text,timestamptz,uuid),public.ride_av_confirm(uuid,boolean,uuid),
 public.ride_av_decline(uuid,text,uuid),public.ride_av_trip(uuid),public.ride_av_my_trips(),
 public.admin_ride_av_registry(),public.admin_save_ride_av_partner(uuid,text,text,text,text,text,text,timestamptz,boolean),
 public.admin_save_ride_av_zone(uuid,uuid,text,text[],time,time,text,text,int,boolean),public.admin_ride_av_rehearse_event(uuid,text,text,text),
 public.admin_resolve_ride_av_support(uuid,text) to authenticated;
grant execute on function public.ride_av_partner_event(uuid,text,uuid,text,timestamptz,text) to service_role;
