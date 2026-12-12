-- Central de Mobilidade · other ride apps beside the WorkEasy network.
-- The passenger enters origin and destination once; the app then lists third-party ride apps
-- (Uber, 99, inDrive) and opens the chosen one with the trip prefilled where a link format
-- exists. Nothing is fetched from an operator: no price, no arrival time, no driver position.
-- What a card may show is WorkEasy's own estimate range, computed here from the measured meters
-- and minutes of the passenger's route with parameters an administrator entered together with
-- their source and observation date. Parameters start NULL (no number is seeded) and inDrive
-- can never have them: its price is negotiated in its app. No fee, commission or payment exists.
--
-- Everything is off: the module switch external_apps_enabled is false in both environments and
-- the three rows of each environment are disabled. In the live environment the switches follow
-- "Liberação do turno" (DD132, 20261128100701): turning on, or entering parameters, is a
-- four-eyes proposal of the activation domain "external_apps" with a real evidence reference
-- and a finite validity; turning off is immediate, by one administrator, with a reason.
-- The rehearsal environment is written directly by one finance administrator, audited.

-- ── Tables ──
alter table private.ride_network add column external_apps_enabled boolean not null default false,
 add column external_apps_ref text check(external_apps_ref is null or length(trim(external_apps_ref)) between 1 and 160),
 add column external_apps_until timestamptz;

create table private.ride_external_apps(
 environment text not null references private.ride_network(environment),
 code text not null check(code in ('uber','99','indrive')),
 enabled boolean not null default false,
 position smallint not null check(position between 1 and 99),
 -- Own estimate parameters, in the shape of private.ride_tariffs. All set or all null.
 base_cents integer check(base_cents between 0 and 100000),
 km_cents integer check(km_cents between 0 and 100000),
 minute_cents integer check(minute_cents between 0 and 10000),
 minimum_cents integer check(minimum_cents between 1 and 100000),
 spread_bps integer not null default 1500 check(spread_bps between 0 and 5000),
 source_url text check(source_url is null or (length(source_url)<=300 and source_url ~ '^https://[^[:space:][:cntrl:]]+$')),
 observed_at date,
 evidence_ref text check(evidence_ref is null or length(trim(evidence_ref)) between 1 and 160),
 valid_until timestamptz,
 updated_by uuid references public.profiles(id),
 updated_at timestamptz not null default now(),
 primary key(environment,code), unique(environment,position),
 -- Parameters always carry where and when they were observed.
 check(num_nulls(base_cents,km_cents,minute_cents,minimum_cents,source_url,observed_at) in (0,6)),
 -- inDrive's price is negotiated between passenger and driver: there is nothing to estimate.
 check(code<>'indrive' or base_cents is null)
);
insert into private.ride_external_apps(environment,code,position)
 select n.environment,a.code,a.position from private.ride_network n
 cross join (values('uber',10),('99',20),('indrive',30)) a(code,position);

-- One row per handoff: which app, for which route case, between which areas, and the range
-- that was on screen. No coordinates and no address labels.
create table private.ride_external_handoffs(
 id uuid primary key default gen_random_uuid(),
 environment text not null references private.ride_network(environment),
 actor_id uuid not null references public.profiles(id),
 app text not null check(app in ('uber','99','indrive')),
 route_case_id uuid not null references private.ride_route_cases(id) on delete cascade,
 origin_area text not null,destination_area text not null,
 low_cents integer check(low_cents>0),high_cents integer,
 request_key text not null check(request_key ~ '^[A-Za-z0-9_-]{8,64}$'),
 created_at timestamptz not null default now(),
 unique(actor_id,request_key),
 check((low_cents is null)=(high_cents is null) and high_cents>=low_cents)
);
create index ride_external_handoffs_actor on private.ride_external_handoffs(actor_id,created_at);
create index ride_external_handoffs_route on private.ride_external_handoffs(route_case_id);
create index ride_external_handoffs_created on private.ride_external_handoffs(created_at);
alter table private.ride_external_apps enable row level security;
alter table private.ride_external_handoffs enable row level security;
revoke all on private.ride_external_apps,private.ride_external_handoffs from public,anon,authenticated,service_role;

-- ── Reading ──
-- The switch of the deployed environment. The list sits inside the ride request, so it also
-- needs the module and the quote switch: stopping the quote stops the list and the handoffs.
-- Live also needs the network act and this switch's own act to be in force, so an expired
-- release turns the list off by itself.
create function private.ride_external_apps_on() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select n.module_enabled and n.quote_enabled and n.external_apps_enabled and (n.environment<>'live'
     or (private.ride_activation_network_current() and n.external_apps_until is not null and n.external_apps_until>now()))
   from private.ride_network n where n.environment=private.ride_env()),false)
$$;
create function private.require_ride_external_apps() returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('quote');
begin
 if not private.ride_external_apps_on() then raise exception 'ride_feature_disabled'; end if;
 return v_uid;
end $$;
create function private.ride_external_app_listed(a private.ride_external_apps) returns boolean language sql stable set search_path='' as $$
 select a.enabled and (a.environment<>'live' or (a.valid_until is not null and a.valid_until>now()))
$$;
-- WorkEasy's own range for a verified measurement: the fare shape of ride_quote, widened by the
-- spread on both sides. The lower end never goes under the minimum the parameters state.
create function private.ride_external_estimate(a private.ride_external_apps,c private.ride_route_cases) returns jsonb
language sql stable set search_path='' as $$
 select case when a.base_cents is not null and c.status='verified' and c.meters is not null and c.minutes is not null then
   (select jsonb_build_object(
      'low_cents',greatest(a.minimum_cents,round(f.fare*(10000-a.spread_bps)/10000)::integer),
      'high_cents',round(f.fare*(10000+a.spread_bps)/10000)::integer,
      'observed_at',a.observed_at,'source_url',a.source_url)
    from (select greatest(a.minimum_cents,a.base_cents+round(c.meters::numeric*a.km_cents/1000)::integer+c.minutes*a.minute_cents)::numeric as fare) f) end
$$;
create function private.ride_external_point(p jsonb) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('latitude',p->'lat','longitude',p->'lng','label',p->>'label')
$$;

-- The enabled apps, in order, for the caller's own route case. Never returns a position.
-- Only a standalone case: transport linked to a booking (booking_id) or with a service client
-- (client_id) has parties and a payer arranged here, and one endpoint may be the client's
-- address. A case past its validity is refused, as the own network refuses to quote it.
create function public.ride_external_options(p_route_case uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.require_ride_external_apps(); c private.ride_route_cases;
begin
 select * into c from private.ride_route_cases x where x.id=p_route_case and x.environment=private.ride_env() and x.passenger_id=u
   and x.booking_id is null and x.client_id is null;
 if not found then raise exception 'not_allowed'; end if;
 if c.valid_until<=now() then raise exception 'route_unavailable'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('code',a.code,'has_prefill',a.code<>'indrive',
     'estimate',private.ride_external_estimate(a,c)) order by a.position)
   from private.ride_external_apps a where a.environment=c.environment and private.ride_external_app_listed(a)),'[]'::jsonb);
end $$;

-- Records that the passenger chose an app and answers the two points of their own case, so the
-- client can build the link. inDrive has no prefilled link, so no point is answered for it.
create function public.ride_external_handoff(p_key text,p_app text,p_route_case uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_ride_external_apps(); a private.ride_external_apps; c private.ride_route_cases;
 pt private.ride_route_points; h private.ride_external_handoffs; e jsonb; v_replayed boolean:=false; v_prefill boolean;
begin
 if p_key is null or p_key !~ '^[A-Za-z0-9_-]{8,64}$' or p_app is null or p_route_case is null then raise exception 'invalid_input'; end if;
 -- Serializes retries of one account, and with its erasure.
 perform private.ride_lock_live_profile();
 select * into h from private.ride_external_handoffs x where x.actor_id=u and x.request_key=p_key;
 if found then
   if h.app<>p_app or h.route_case_id<>p_route_case then raise exception 'idempotency_conflict'; end if;
   v_replayed:=true;
 end if;
 select * into a from private.ride_external_apps x where x.environment=private.ride_env() and x.code=p_app;
 if not found or not private.ride_external_app_listed(a) then raise exception 'ride_external_app_unavailable'; end if;
 select * into c from private.ride_route_cases x where x.id=p_route_case and x.environment=a.environment and x.passenger_id=u
   and x.booking_id is null and x.client_id is null;
 if not found then raise exception 'not_allowed'; end if;
 if c.valid_until<=now() then raise exception 'route_unavailable'; end if;
 v_prefill:=a.code<>'indrive';
 if v_prefill then
   select * into pt from private.ride_route_points x where x.route_id=c.id and x.delete_by>now();
   if not found or pt.origin is null or pt.destination is null then raise exception 'route_unavailable'; end if;
 end if;
 if not v_replayed then
   if (select count(*) from private.ride_external_handoffs x where x.actor_id=u and x.created_at>now()-interval '1 hour')>=20 then
     raise exception 'rate_limited'; end if;
   e:=private.ride_external_estimate(a,c);
   insert into private.ride_external_handoffs(environment,actor_id,app,route_case_id,origin_area,destination_area,low_cents,high_cents,request_key)
   values(a.environment,u,a.code,c.id,c.origin_area,c.destination_area,(e->>'low_cents')::integer,(e->>'high_cents')::integer,p_key)
   returning * into h;
   perform private.audit('ride.external_handoff','ride_external_handoffs',h.id::text,jsonb_build_object('environment',h.environment,'app',h.app));
 end if;
 return jsonb_build_object('id',h.id,'app',h.app,'has_prefill',v_prefill,'replayed',v_replayed,
   'origin',case when v_prefill then private.ride_external_point(pt.origin) end,
   'destination',case when v_prefill then private.ride_external_point(pt.destination) end);
end $$;

-- The flag the passenger screens read. Body of 20261127110501 with one more key.
create or replace function public.ride_dashboard() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d jsonb:=public.ride_dashboard_before_parties()||jsonb_build_object('external_apps',private.ride_external_apps_on());
 u uuid:=auth.uid(); admin boolean:=public.is_admin(); journeys jsonb;
begin
 if not exists(select from jsonb_array_elements(d->'rides') r
     cross join lateral jsonb_array_elements(case when jsonb_typeof(r->'legs')='array' then r->'legs' else '[]'::jsonb end) l
     join private.ride_leg_funding f on f.leg_id=(l->>'id')::uuid) then return d; end if;
 select coalesce(jsonb_agg(r.item||jsonb_build_object('legs',nested.items) order by r.pos),'[]'::jsonb) into journeys
 from jsonb_array_elements(d->'rides') with ordinality r(item,pos)
 cross join lateral(select coalesce(jsonb_agg(case when f.leg_id is null or part.role is null then e.item else
     e.item||jsonb_build_object('payer',coalesce(m.kind,e.item->>'payer'),'funding',private.ride_funding_view(f.kind,f.mandate_id,f.account_id,part.role,
       case when u=f.payer_id or admin then private.ride_planned(f.planned,null,1) end)) end order by e.pos),'[]'::jsonb) items
   from jsonb_array_elements(case when jsonb_typeof(r.item->'legs')='array' then r.item->'legs' else '[]'::jsonb end) with ordinality e(item,pos)
   left join private.ride_leg_funding f on f.leg_id=(e.item->>'id')::uuid
   left join private.ride_payer_mandates m on m.id=f.mandate_id
   cross join lateral(select case when (r.item->>'passenger_id')::uuid=u then 'rider' when f.payer_id=u then 'payer' when admin then 'operator' end as role) part) nested;
 return d||jsonb_build_object('rides',journeys);
end $$;

-- ── Retention, erasure and export ──
-- A handoff is the person's own usage record: it leaves with the account and after 30 days.
create function private.purge_ride_external_handoffs(p_subject uuid default null) returns void
language sql security definer set search_path='' as $$
 delete from private.ride_external_handoffs h where h.created_at<now()-interval '30 days' or h.actor_id=p_subject
   or exists(select from public.profiles p where p.id=h.actor_id and p.deleted_at is not null)
$$;
create function private.erase_ride_external_handoffs() returns trigger language plpgsql security definer set search_path='' as $$
begin perform private.purge_ride_external_handoffs(new.id); return null; end $$;
create trigger erase_ride_external_handoffs after update of deleted_at on public.profiles for each row
 when(new.deleted_at is not null and old.deleted_at is null) execute function private.erase_ride_external_handoffs();
alter function private.purge_ride_safety() rename to purge_ride_safety_before_external_apps;
create function private.purge_ride_safety() returns void language sql security definer set search_path='' as $$
 select private.purge_ride_safety_before_external_apps();
 select private.purge_ride_external_handoffs();
$$;
alter function public.ride_export_my_data() rename to ride_export_before_external_apps;
alter function public.ride_export_before_external_apps() set schema private;
create function public.ride_export_my_data() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare data jsonb:=private.ride_export_before_external_apps(); me uuid:=auth.uid();
begin
 return data||jsonb_build_object('external_handoffs',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
   'id',h.id,'environment',h.environment,'app',h.app,'origin',h.origin_area,'destination',h.destination_area,
   'low_cents',h.low_cents,'high_cents',h.high_cents,'created_at',h.created_at)) order by h.created_at,h.id)
  from private.ride_external_handoffs h where h.actor_id=me),'[]'::jsonb));
end $$;
-- PostgreSQL views bind by function OID: rebind the account export to the new function.
create or replace view public.my_ride_data_export with(security_invoker=true) as
 select auth.uid() as id,public.ride_export_my_data() as mobility where auth.uid() is not null;

-- ── Administration ──
create function private.ride_external_switch_state(p_env text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('enabled',n.external_apps_enabled,'evidence_ref',n.external_apps_ref,
   'valid_until',private.ride_activation_ts(n.external_apps_until)) from private.ride_network n where n.environment=p_env
$$;
create function private.ride_external_app_state(p_env text,p_code text) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',a.code,'enabled',a.enabled,'position',a.position,
   'estimate',case when a.base_cents is not null then jsonb_build_object('base_cents',a.base_cents,'km_cents',a.km_cents,
     'minute_cents',a.minute_cents,'minimum_cents',a.minimum_cents,'spread_bps',a.spread_bps,'source_url',a.source_url,
     'observed_at',to_char(a.observed_at,'YYYY-MM-DD')) end,
   'evidence_ref',a.evidence_ref,'valid_until',private.ride_activation_ts(a.valid_until))
 from private.ride_external_apps a where a.environment=p_env and a.code=p_code
$$;
-- Normalizes the estimate parameters an administrator entered; null means "no estimate".
create function private.ride_external_estimate_input(p_code text,p jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare v_day date; v_spread integer:=1500;
begin
 if p is null or jsonb_typeof(p)='null' then return null; end if;
 if p_code is not distinct from 'indrive' or jsonb_typeof(p)<>'object'
    or exists(select from jsonb_object_keys(p) k where k not in ('base_cents','km_cents','minute_cents','minimum_cents','spread_bps','source_url','observed_at'))
    or exists(select from unnest(array['base_cents','km_cents','minute_cents','minimum_cents']) k
      where jsonb_typeof(p->k) is distinct from 'number' or p->>k !~ '^[0-9]{1,6}$')
    or jsonb_typeof(p->'source_url') is distinct from 'string' or length(p->>'source_url')>300
    or p->>'source_url' !~ '^https://[^[:space:][:cntrl:]]+$'
    or jsonb_typeof(p->'observed_at') is distinct from 'string' or p->>'observed_at' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
   raise exception 'invalid_input'; end if;
 if p ? 'spread_bps' and jsonb_typeof(p->'spread_bps')<>'null' then
   if jsonb_typeof(p->'spread_bps')<>'number' or p->>'spread_bps' !~ '^[0-9]{1,4}$' then raise exception 'invalid_input'; end if;
   v_spread:=(p->>'spread_bps')::integer;
 end if;
 begin v_day:=(p->>'observed_at')::date; exception when others then raise exception 'invalid_input'; end;
 if v_day>(now() at time zone 'America/Sao_Paulo')::date or (p->>'base_cents')::integer>100000 or (p->>'km_cents')::integer>100000
    or (p->>'minute_cents')::integer>10000 or (p->>'minimum_cents')::integer not between 1 and 100000 or v_spread>5000 then
   raise exception 'invalid_input'; end if;
 return jsonb_build_object('base_cents',(p->>'base_cents')::integer,'km_cents',(p->>'km_cents')::integer,
   'minute_cents',(p->>'minute_cents')::integer,'minimum_cents',(p->>'minimum_cents')::integer,'spread_bps',v_spread,
   'source_url',p->>'source_url','observed_at',to_char(v_day,'YYYY-MM-DD'));
end $$;
-- Writes one row whole: the switch, the (normalized or absent) estimate and the act behind it.
create function private.ride_external_write(p_env text,p_code text,p_enabled boolean,p_estimate jsonb,p_ref text,p_until timestamptz) returns void
language sql security definer set search_path='' as $$
 update private.ride_external_apps set enabled=p_enabled,base_cents=(p_estimate->>'base_cents')::integer,km_cents=(p_estimate->>'km_cents')::integer,
   minute_cents=(p_estimate->>'minute_cents')::integer,minimum_cents=(p_estimate->>'minimum_cents')::integer,
   spread_bps=coalesce((p_estimate->>'spread_bps')::integer,1500),source_url=p_estimate->>'source_url',
   observed_at=(p_estimate->>'observed_at')::date,evidence_ref=p_ref,valid_until=p_until,updated_by=auth.uid(),updated_at=now()
 where environment=p_env and code=p_code
$$;

-- Domain "external_apps" of the activation console: the live switch and the live rows.
-- target {} is the switch, payload {enabled:true}; target {code} is one app, payload
-- {enabled, estimate}. The evidence reference and validity of the act are kept on what it wrote.
insert into private.ride_activation_domains(domain,label,position) values('external_apps','Outros aplicativos',110);
create function private.ride_activation_check_external_apps(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t jsonb:=p->'target'; x jsonb:=p->'payload'; v_code text; v_est jsonb; v_before jsonb;
begin
 if exists(select from jsonb_object_keys(t) k where k<>'code') then raise exception 'invalid_input'; end if;
 if not t ? 'code' then
   if x is distinct from '{"enabled":true}'::jsonb then raise exception 'invalid_input'; end if;
   return jsonb_build_object('target','{}'::jsonb,'payload',x,
     'after',jsonb_build_object('enabled',true,'evidence_ref',p->>'evidence_ref','valid_until',p->>'valid_until'));
 end if;
 if jsonb_typeof(t->'code') is distinct from 'string' or exists(select from jsonb_object_keys(x) k where k not in ('enabled','estimate'))
    or jsonb_typeof(x->'enabled') is distinct from 'boolean' then raise exception 'invalid_input'; end if;
 v_code:=t->>'code';
 v_before:=private.ride_external_app_state('live',v_code);
 if v_before is null then raise exception 'ride_activation_not_found'; end if;
 v_est:=private.ride_external_estimate_input(v_code,x->'estimate');
 -- Off and without an estimate is a stop: it goes through the immediate disable, not a proposal.
 if not (x->>'enabled')::boolean and v_est is null then raise exception 'invalid_input'; end if;
 return jsonb_build_object('target',jsonb_build_object('code',v_code),
   'payload',jsonb_build_object('enabled',(x->>'enabled')::boolean,'estimate',v_est),
   'after',v_before||jsonb_build_object('enabled',(x->>'enabled')::boolean,'estimate',v_est,
     'evidence_ref',p->>'evidence_ref','valid_until',p->>'valid_until'));
end $$;
create function private.ride_activation_state_external_apps(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select case when p->'target' ? 'code' then private.ride_external_app_state('live',p->'target'->>'code')
   else private.ride_external_switch_state('live') end
$$;
create function private.ride_activation_apply_external_apps(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=p->'target'; x jsonb:=p->'payload';
begin
 if not t ? 'code' then
   update private.ride_network set external_apps_enabled=true,external_apps_ref=p->>'evidence_ref',
     external_apps_until=(p->>'valid_until')::timestamptz where environment='live';
   return private.ride_external_switch_state('live');
 end if;
 perform private.ride_external_write('live',t->>'code',(x->>'enabled')::boolean,nullif(x->'estimate','null'::jsonb),
   p->>'evidence_ref',(p->>'valid_until')::timestamptz);
 return private.ride_external_app_state('live',t->>'code');
end $$;
-- target {code?, until?}: without code the switch goes off; with code that app goes off and its
-- estimate is removed (the row returns to how it was seeded). until (an instant ahead) only
-- brings the validity forward. Never turns anything on and never extends.
create function private.ride_activation_disable_external_apps(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); v_code text; v_cut timestamptz; v_before jsonb; n jsonb:='{}';
begin
 if jsonb_typeof(t) is distinct from 'object' or exists(select from jsonb_object_keys(t) k where k not in ('code','until'))
    or (t ? 'code' and jsonb_typeof(t->'code') is distinct from 'string') then raise exception 'invalid_input'; end if;
 v_code:=t->>'code';
 if t ? 'until' then v_cut:=private.ride_activation_cut(t); end if;
 if v_code is null then
   perform from private.ride_network where environment='live' for update;
   v_before:=private.ride_external_switch_state('live');
   if v_cut is null then
     update private.ride_network set external_apps_enabled=false where environment='live' and external_apps_enabled;
   else
     update private.ride_network set external_apps_until=v_cut where environment='live' and external_apps_until>v_cut;
   end if;
 else
   perform from private.ride_external_apps where environment='live' and code=v_code for update;
   v_before:=private.ride_external_app_state('live',v_code);
   if v_before is null then raise exception 'ride_activation_not_found'; end if;
   if v_cut is null then
     perform private.ride_external_write('live',v_code,false,null,v_before->>'evidence_ref',(v_before->>'valid_until')::timestamptz);
   else
     update private.ride_external_apps set valid_until=v_cut,updated_by=auth.uid(),updated_at=now()
       where environment='live' and code=v_code and valid_until>v_cut;
   end if;
   n:=jsonb_build_object('code',v_code);
 end if;
 if v_cut is not null then n:=n||jsonb_build_object('until',private.ride_activation_ts(v_cut)); end if;
 return jsonb_build_object('target',n,'before',v_before,'after',private.ride_activation_state_external_apps(jsonb_build_object('target',n)));
end $$;
create function private.ride_activation_live_external_apps(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_external_switch_state('live')||jsonb_build_object('apps',coalesce((select jsonb_agg(
   private.ride_external_app_state('live',a.code) order by a.position) from private.ride_external_apps a where a.environment='live'),'[]'::jsonb))
$$;

-- Every row and the switch of the deployed environment, for the administration screen.
create function public.ride_admin_external_apps() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_env();
begin
 perform private.ride_activation_admin();
 return jsonb_build_object('environment',v_env,'four_eyes',v_env='live',
   'module_enabled',(select n.module_enabled from private.ride_network n where n.environment=v_env),
   'quote_enabled',(select n.quote_enabled from private.ride_network n where n.environment=v_env),
   'in_effect',private.ride_external_apps_on(),'switch',private.ride_external_switch_state(v_env),
   'apps',coalesce((select jsonb_agg(private.ride_external_app_state(v_env,a.code)
       ||jsonb_build_object('has_prefill',a.code<>'indrive','listed',private.ride_external_app_listed(a),
         'updated_at',private.ride_activation_ts(a.updated_at)) order by a.position)
     from private.ride_external_apps a where a.environment=v_env),'[]'::jsonb));
end $$;
-- The module switch. Rehearsal: written at once. Live: on is a four-eyes proposal with a real
-- evidence reference and a validity; off is immediate and needs a reason.
create function public.ride_admin_set_external_apps_enabled(p_key uuid,p_enabled boolean,p_evidence_ref text default null,
 p_valid_until timestamptz default null,p_reason text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_env text:=private.ride_env(); v_r jsonb; v_before jsonb; v_after jsonb;
 v_ref text:=nullif(trim(p_evidence_ref),''); v_reason text:=nullif(trim(p_reason),'');
 v_input jsonb:=jsonb_build_object('enabled',p_enabled,'evidence_ref',p_evidence_ref,'valid_until',private.ride_activation_ts(p_valid_until),'reason',p_reason);
begin
 if p_enabled is null then raise exception 'invalid_input'; end if;
 if v_env='live' then
   if p_enabled then return jsonb_build_object('applied',false,'proposal',
     public.admin_ride_activation_propose(p_key,'external_apps','{}'::jsonb,'{"enabled":true}'::jsonb,p_evidence_ref,p_valid_until)); end if;
   return jsonb_build_object('applied',true,'stop',public.admin_ride_activation_disable(p_key,'external_apps','{}'::jsonb,p_reason));
 end if;
 v_r:=private.ride_activation_replay(v_uid,p_key,'external_apps_switch',v_input);
 if v_r is not null then return v_r; end if;
 if length(v_ref)>160 or length(v_reason)>300 or (p_valid_until is not null and not isfinite(p_valid_until)) then raise exception 'invalid_input'; end if;
 perform private.ride_activation_lock();
 v_before:=private.ride_external_switch_state(v_env);
 update private.ride_network set external_apps_enabled=p_enabled,
   external_apps_ref=case when p_enabled then v_ref else external_apps_ref end,
   external_apps_until=case when p_enabled then p_valid_until else external_apps_until end where environment=v_env;
 v_after:=private.ride_external_switch_state(v_env);
 perform private.audit('ride.external_apps_switch','ride_network',v_env,jsonb_build_object('environment',v_env,'before',v_before,'after',v_after,'reason',v_reason));
 return private.ride_activation_remember(v_uid,p_key,'external_apps_switch',v_input,jsonb_build_object('applied',true,'state',v_after));
end $$;
-- One app, described whole: enabled and its estimate parameters (null: no estimate). Rehearsal:
-- written at once. Live: off with no estimate is an immediate stop with a reason; anything else
-- is a four-eyes proposal.
create function public.ride_admin_set_external_app(p_key uuid,p_app text,p_enabled boolean,p_estimate jsonb default null,
 p_evidence_ref text default null,p_valid_until timestamptz default null,p_reason text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_env text:=private.ride_env(); v_r jsonb; v_before jsonb; v_after jsonb; v_est jsonb;
 v_ref text:=nullif(trim(p_evidence_ref),''); v_reason text:=nullif(trim(p_reason),'');
 v_input jsonb:=jsonb_build_object('app',p_app,'enabled',p_enabled,'estimate',p_estimate,'evidence_ref',p_evidence_ref,
   'valid_until',private.ride_activation_ts(p_valid_until),'reason',p_reason);
begin
 if p_app is null or p_enabled is null then raise exception 'invalid_input'; end if;
 if v_env='live' then
   if not p_enabled and (p_estimate is null or jsonb_typeof(p_estimate)='null') then return jsonb_build_object('applied',true,'stop',
     public.admin_ride_activation_disable(p_key,'external_apps',jsonb_build_object('code',p_app),p_reason)); end if;
   return jsonb_build_object('applied',false,'proposal',public.admin_ride_activation_propose(p_key,'external_apps',
     jsonb_build_object('code',p_app),jsonb_build_object('enabled',p_enabled,'estimate',p_estimate),p_evidence_ref,p_valid_until));
 end if;
 v_r:=private.ride_activation_replay(v_uid,p_key,'external_app',v_input);
 if v_r is not null then return v_r; end if;
 if length(v_ref)>160 or length(v_reason)>300 or (p_valid_until is not null and not isfinite(p_valid_until)) then raise exception 'invalid_input'; end if;
 perform private.ride_activation_lock();
 perform from private.ride_external_apps where environment=v_env and code=p_app for update;
 v_before:=private.ride_external_app_state(v_env,p_app);
 if v_before is null then raise exception 'ride_activation_not_found'; end if;
 v_est:=private.ride_external_estimate_input(p_app,p_estimate);
 perform private.ride_external_write(v_env,p_app,p_enabled,v_est,v_ref,p_valid_until);
 v_after:=private.ride_external_app_state(v_env,p_app);
 perform private.audit('ride.external_app_set','ride_external_apps',v_env||':'||p_app,
   jsonb_build_object('environment',v_env,'before',v_before,'after',v_after,'reason',v_reason));
 return private.ride_activation_remember(v_uid,p_key,'external_app',v_input,jsonb_build_object('applied',true,'state',v_after));
end $$;

-- ── Grants ──
revoke all on function private.ride_external_apps_on(),private.require_ride_external_apps(),
 private.ride_external_app_listed(private.ride_external_apps),private.ride_external_estimate(private.ride_external_apps,private.ride_route_cases),
 private.ride_external_point(jsonb),private.purge_ride_external_handoffs(uuid),private.erase_ride_external_handoffs(),
 private.purge_ride_safety_before_external_apps(),private.purge_ride_safety(),private.ride_export_before_external_apps(),
 private.ride_external_switch_state(text),private.ride_external_app_state(text,text),private.ride_external_estimate_input(text,jsonb),
 private.ride_external_write(text,text,boolean,jsonb,text,timestamptz),
 private.ride_activation_check_external_apps(jsonb),private.ride_activation_state_external_apps(jsonb),
 private.ride_activation_apply_external_apps(jsonb),private.ride_activation_disable_external_apps(jsonb),
 private.ride_activation_live_external_apps(jsonb)
 from public,anon,authenticated,service_role;
-- Session RPCs: the participant or administrator comes from the session, so service_role has none.
do $$ declare f regprocedure; begin
 foreach f in array array['public.ride_external_options(uuid)','public.ride_external_handoff(text,text,uuid)',
   'public.ride_dashboard()','public.ride_export_my_data()','public.ride_admin_external_apps()',
   'public.ride_admin_set_external_apps_enabled(uuid,boolean,text,timestamptz,text)',
   'public.ride_admin_set_external_app(uuid,text,boolean,jsonb,text,timestamptz,text)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
