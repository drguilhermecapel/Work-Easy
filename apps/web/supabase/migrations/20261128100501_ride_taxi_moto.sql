-- O17 stage 6 completion · PAR-603: taxi and moto by local regime, as a rehearsal only.
-- Two separate registries with separate rules. Taxi: a driver permit (evidence reference,
-- municipality, validity) and one admitted fare rule per pickup area (meter or fixed table,
-- reviewed, with its reference); the quote freezes the final price the passenger accepts,
-- and the assigned taxi driver may refuse the route with a recorded reason, which returns
-- the leg to dispatch. Moto: driver and vehicle clearance (licence category, registration,
-- helmets, insurance, training, permitted areas and roads); a quote or an offer is refused
-- without a helmet for the passenger, with an irregular vehicle, an expired clearance or an
-- area or road outside the clearance. Only drivers holding the matching valid registry get
-- the offer; a taxi permit never serves a moto leg and the other way round. Simulation gets
-- a fictitious fare rule per area and a fictitious pilot row; live stays in inventory.
-- References are evidence references (never document numbers); free text is bounded.

-- A list of labels (areas or roads): no null, no blank, each at most 120 characters.
create function private.ride_label_list_ok(p text[]) returns boolean language sql immutable set search_path='' as $$
 select p is not null and not exists(select from unnest(p) x where x is null or length(trim(x)) not between 1 and 120)
$$;
create function private.ride_rehearsal_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p ~* '^\s*(fict[ií]cio|ensaio)',true)
$$;
create table private.ride_taxi_permits(
 driver_id uuid primary key references public.ride_drivers(id) on delete cascade,
 environment text not null references private.ride_network(environment),
 permit_ref text not null check(permit_ref ~ '^[[:alnum:]_.:/-]{3,100}$'),
 municipality text not null check(length(trim(municipality)) between 1 and 80),
 valid_until timestamptz not null,reviewed_by uuid not null references private.ride_subjects(id),reviewed_at timestamptz not null default now(),
 constraint ride_taxi_permits_live_evidence check(environment<>'live' or (isfinite(valid_until) and not private.ride_rehearsal_ref(permit_ref)))
);
-- One admitted rule per pickup area. A meter rule prices the measured route by flag, distance
-- and time; a table rule holds one fixed price per destination area.
create table private.ride_taxi_fare_rules(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 area text not null check(length(trim(area)) between 1 and 120),kind text not null check(kind in ('meter','table')),
 flag_cents int check(flag_cents between 0 and 100000),km_cents int check(km_cents between 0 and 100000),
 minute_cents int check(minute_cents between 0 and 100000),
 reference text not null check(length(trim(reference)) between 1 and 160),reviewed_ref text not null check(length(trim(reviewed_ref)) between 1 and 160),
 valid_until timestamptz not null,unique(environment,area),
 check(case kind when 'meter' then flag_cents is not null and km_cents is not null and minute_cents is not null
   else flag_cents is null and km_cents is null and minute_cents is null end),
 constraint ride_taxi_fare_rules_live_evidence check(environment<>'live' or (isfinite(valid_until)
   and not private.ride_rehearsal_ref(reference) and not private.ride_rehearsal_ref(reviewed_ref)))
);
create table private.ride_taxi_fare_entries(
 rule_id uuid not null references private.ride_taxi_fare_rules(id) on delete cascade,
 destination text not null check(length(trim(destination)) between 1 and 120),cents int not null check(cents between 1 and 10000000),
 primary key(rule_id,destination)
);
create table private.ride_moto_clearances(
 driver_id uuid primary key references public.ride_drivers(id) on delete cascade,
 environment text not null references private.ride_network(environment),
 licence_ref text not null check(licence_ref ~ '^[[:alnum:]_.:/-]{3,100}$'),
 vehicle_ref text not null check(vehicle_ref ~ '^[[:alnum:]_.:/-]{3,100}$'),vehicle_regular boolean not null,
 helmets smallint not null check(helmets between 0 and 9),
 insurance_ref text not null check(insurance_ref ~ '^[[:alnum:]_.:/-]{3,100}$'),insurance_until timestamptz not null,
 training_ref text not null check(training_ref ~ '^[[:alnum:]_.:/-]{3,100}$'),
 areas text[] not null check(cardinality(areas) between 1 and 40 and private.ride_label_list_ok(areas)),
 roads text[] not null default '{}' check(cardinality(roads)<=80 and private.ride_label_list_ok(roads)),
 valid_until timestamptz not null,reviewed_by uuid not null references private.ride_subjects(id),reviewed_at timestamptz not null default now(),
 constraint ride_moto_clearances_live_evidence check(environment<>'live' or (isfinite(valid_until) and isfinite(insurance_until)
   and not private.ride_rehearsal_ref(licence_ref) and not private.ride_rehearsal_ref(vehicle_ref)
   and not private.ride_rehearsal_ref(insurance_ref) and not private.ride_rehearsal_ref(training_ref)))
);
-- Terms frozen on the leg when it is created from a taxi or moto quote.
create table private.ride_leg_taxi_moto(
 leg_id uuid primary key references public.ride_legs(id) on delete cascade,kind text not null check(kind in ('taxi','moto')),
 rule_id uuid references private.ride_taxi_fare_rules(id),rule_kind text check(rule_kind in ('meter','table')),
 price_cents int check(price_cents>0),reference text,roads text[] not null default '{}',
 quote_id uuid not null references private.ride_quotes(id),frozen_at timestamptz not null default now(),
 check((kind='taxi')=(rule_id is not null and price_cents is not null))
);
-- A taxi driver refuses the route of an accepted leg; the leg returns to dispatch.
create table private.ride_taxi_route_refusals(
 id uuid primary key default gen_random_uuid(),leg_id uuid not null references public.ride_legs(id) on delete cascade,
 driver_id uuid not null references private.ride_subjects(id),operation_key uuid not null,
 reason text not null check(reason in ('unsafe_route','outside_permit_area','road_blocked','vehicle_issue','other')),
 note text check(note is null or length(trim(note)) between 1 and 200),at timestamptz not null default now(),
 unique(driver_id,operation_key)
);
create index ride_taxi_route_refusals_leg on private.ride_taxi_route_refusals(leg_id,driver_id);
do $$ declare t text; begin
 foreach t in array array['ride_taxi_permits','ride_taxi_fare_rules','ride_taxi_fare_entries','ride_moto_clearances','ride_leg_taxi_moto','ride_taxi_route_refusals'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- The flows exist; the rehearsal market alone gets a fictitious pilot row. Live keeps its inventory row.
update private.ride_modalities set operational=true,flow=code where code in ('taxi','moto');
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity',
 note='Ensaio com dados fictícios, sem operação real. '||case modality when 'taxi' then 'Exige permissão municipal e taxímetro ou regra tarifária admitida.'
   else 'Exige condutor e veículo habilitados, capacetes, seguro e vias permitidas pelo município.' end
 where environment='simulation' and modality in ('taxi','moto');
-- A fictitious meter rule for every rehearsal area.
insert into private.ride_taxi_fare_rules(environment,area,kind,flag_cents,km_cents,minute_cents,reference,reviewed_ref,valid_until)
 select 'simulation',a.area,'meter',550,300,60,'ficticio-o17-e6c','ficticio-o17-e6c-revisao','infinity'
 from private.ride_market_areas a where a.environment='simulation';

-- ── Rules ──
-- The admitted taxi price of a measured route; null when no rule covers it through p_until.
create function private.ride_taxi_price(p_env text,p_origin text,p_destination text,p_meters int,p_minutes int,p_until timestamptz,
 out rule_id uuid,out rule_kind text,out cents int,out reference text) returns record
language sql stable security definer set search_path='' as $$
 select r.id,r.kind,case r.kind when 'meter' then (r.flag_cents+p_meters::bigint*r.km_cents/1000+p_minutes::bigint*r.minute_cents)::int
     else (select e.cents from private.ride_taxi_fare_entries e where e.rule_id=r.id and e.destination=p_destination) end,r.reference
 from private.ride_taxi_fare_rules r where r.environment=p_env and r.area=p_origin and r.valid_until>=greatest(now(),p_until)
   and p_meters is not null and p_minutes is not null and p_meters>=0 and p_minutes>0
$$;
-- Why this driver cannot drive a taxi leg here through p_until; null when the permit covers it.
create function private.ride_taxi_permit_issue(p_driver uuid,p_env text,p_origin text,p_destination text,p_until timestamptz) returns text
language sql stable security definer set search_path='' as $$
 select case when p.driver_id is null or p.environment<>p_env
     or p.municipality<>(private.ride_market_for(p_env,p_origin,p_destination)).city then 'ride_taxi_permit_required'
   when p.valid_until<greatest(now(),p_until) then 'ride_taxi_permit_expired' end
 from (select) x left join private.ride_taxi_permits p on p.driver_id=p_driver
$$;
-- Why this driver cannot carry a moto passenger here through p_until; null when cleared.
-- The order is that of the checks, so the supply reads the reason the closest driver hit.
create function private.ride_moto_issue(p_driver uuid,p_env text,p_origin text,p_destination text,p_roads text[],p_until timestamptz) returns text
language sql stable security definer set search_path='' as $$
 select case when c.driver_id is null or c.environment<>p_env then 'ride_moto_clearance_missing'
   when least(c.valid_until,c.insurance_until)<greatest(now(),p_until) then 'ride_moto_clearance_expired'
   when not c.vehicle_regular then 'ride_moto_vehicle_irregular'
   when c.helmets<2 then 'ride_moto_helmet_missing'
   when not (array[p_origin,p_destination] <@ c.areas) then 'ride_moto_area_not_permitted'
   when cardinality(coalesce(p_roads,'{}'))=0 or not (p_roads <@ c.roads) then 'ride_moto_road_not_permitted' end
 from (select) x left join private.ride_moto_clearances c on c.driver_id=p_driver
$$;
create function private.ride_moto_issue_rank(p text) returns int language sql immutable set search_path='' as $$
 select coalesce(array_position(array['ride_moto_clearance_missing','ride_moto_clearance_expired','ride_moto_vehicle_irregular',
   'ride_moto_helmet_missing','ride_moto_area_not_permitted','ride_moto_road_not_permitted'],p),0)
$$;
-- Null when one approved driver of the environment is cleared for the trip; else the reason
-- of the driver who passed the most checks.
create function private.ride_moto_supply_issue(p_env text,p_origin text,p_destination text,p_roads text[],p_until timestamptz) returns text
language sql stable security definer set search_path='' as $$
 select case when coalesce(bool_or(i.issue is null),false) then null
   else coalesce((array_agg(i.issue order by private.ride_moto_issue_rank(i.issue) desc))[1],'ride_moto_clearance_missing') end
 from public.ride_drivers d join private.ride_moto_clearances c on c.driver_id=d.id
 cross join lateral (select private.ride_moto_issue(d.id,p_env,p_origin,p_destination,p_roads,p_until) as issue) i
 where d.environment=p_env and private.ride_active_user(d.id) and private.ride_driver_valid(d.id,private.sp_date(greatest(now(),p_until)))
$$;
-- The leg's own rule for this driver: a taxi leg needs a valid permit and a driver who has not
-- refused it; a moto leg needs a valid clearance for its areas and roads. Other legs: null.
create function private.ride_taxi_moto_issue(p_driver uuid,l public.ride_legs) returns text
language plpgsql stable security definer set search_path='' as $$
declare m private.ride_leg_taxi_moto; v_until timestamptz:=greatest(now(),upper(l.slot),upper(l.driver_slot));
begin
 if p_driver is null then return null; end if;
 if private.ride_leg_has_mode(l.id,'taxi') then
   if exists(select from private.ride_taxi_route_refusals r where r.leg_id=l.id and r.driver_id=p_driver) then return 'offer_unavailable'; end if;
   return private.ride_taxi_permit_issue(p_driver,l.environment,l.origin,l.destination,v_until);
 end if;
 if private.ride_leg_has_mode(l.id,'moto') then
   select * into m from private.ride_leg_taxi_moto where leg_id=l.id;
   return private.ride_moto_issue(p_driver,l.environment,l.origin,l.destination,coalesce(m.roads,'{}'),v_until);
 end if;
 return null;
end $$;
alter function private.ride_offer_eligible(uuid,public.ride_legs) rename to ride_before_taxi_moto_eligible;
create function private.ride_offer_eligible(p_driver uuid,l public.ride_legs) returns boolean language sql stable security definer set search_path='' as $$
 select private.ride_before_taxi_moto_eligible(p_driver,l) and private.ride_taxi_moto_issue(p_driver,l) is null
$$;
-- Assignment by any path, and departure or boarding, keep the same rule through the leg end.
create function private.require_ride_taxi_moto_driver() returns trigger language plpgsql security definer set search_path='' as $$
declare v_issue text:=private.ride_taxi_moto_issue(new.driver_id,new);
begin
 if v_issue is not null then raise exception '%',v_issue; end if;
 return new;
end $$;
create trigger ride_assignment_taxi_moto before update of driver_id,status,slot on public.ride_legs for each row
 when(new.driver_id is not null and (new.driver_id is distinct from old.driver_id or new.slot is distinct from old.slot
   or (new.status in ('arriving','boarded') and new.status is distinct from old.status)))
 execute function private.require_ride_taxi_moto_driver();
-- The quoted taxi price must still be the admitted one when the leg is born.
create function private.check_ride_taxi_moto_leg() returns trigger language plpgsql security definer set search_path='' as $$
declare e jsonb; p record;
begin
 select x into e from private.ride_quotes q cross join lateral jsonb_array_elements(q.legs) x
   where q.id=coalesce(new.source_quote_id,(select r.quote_id from public.rides r where r.id=new.ride_id))
     and (x->>'seq')::int=coalesce(new.quote_seq,new.seq);
 if coalesce(e ? 'taxi_rule',false) then
   p:=private.ride_taxi_price(new.environment,new.origin,new.destination,(e->>'meters')::int,(e->>'route_minutes')::int,upper(new.slot));
   if p.rule_id is distinct from (e->>'taxi_rule')::uuid or p.cents is distinct from (e->>'taxi_cents')::int
     or new.fare_cents<>(e->>'taxi_cents')::int then raise exception 'requote_required'; end if;
 end if;
 -- A taxi or moto mode is born only from its own door, with its own terms.
 if exists(select from private.ride_quote_modes m where m.quote_id=coalesce(new.source_quote_id,(select r.quote_id from public.rides r where r.id=new.ride_id))
      and m.seq=coalesce(new.quote_seq,new.seq) and ((m.modality='taxi' and not coalesce(e ? 'taxi_rule',false))
        or (m.modality='moto' and not coalesce(e ? 'moto_roads',false)))) then raise exception 'requote_required'; end if;
 return new;
end $$;
create trigger ride_taxi_moto_when_requested before insert on public.ride_legs for each row execute function private.check_ride_taxi_moto_leg();
-- Named to run after a_ride_freeze_mode and before the dispatch wave, which reads the frozen terms.
create function private.freeze_ride_taxi_moto() returns trigger language plpgsql security definer set search_path='' as $$
declare e jsonb; v_quote uuid:=coalesce(new.source_quote_id,(select r.quote_id from public.rides r where r.id=new.ride_id));
begin
 select x into e from private.ride_quotes q cross join lateral jsonb_array_elements(q.legs) x
   where q.id=v_quote and (x->>'seq')::int=coalesce(new.quote_seq,new.seq);
 if coalesce(e ? 'taxi_rule',false) then
   insert into private.ride_leg_taxi_moto(leg_id,kind,rule_id,rule_kind,price_cents,reference,quote_id)
   values(new.id,'taxi',(e->>'taxi_rule')::uuid,e->>'taxi_kind',(e->>'taxi_cents')::int,e->>'taxi_reference',v_quote);
 elsif coalesce(e ? 'moto_roads',false) then
   insert into private.ride_leg_taxi_moto(leg_id,kind,roads,quote_id)
   values(new.id,'moto',array(select jsonb_array_elements_text(e->'moto_roads')),v_quote);
 end if;
 return null;
end $$;
create trigger a_ride_freeze_taxi_moto after insert on public.ride_legs for each row execute function private.freeze_ride_taxi_moto();
-- A route amendment reprices by the plain tariff and could leave the permitted roads: not for these legs.
create function private.check_ride_taxi_moto_amendment() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from private.ride_leg_taxi_moto where leg_id=new.leg_id) then raise exception 'ride_modality_unavailable'; end if;
 return new;
end $$;
create trigger ride_taxi_moto_amendment before insert on private.ride_amendments for each row execute function private.check_ride_taxi_moto_amendment();

-- ── Passenger ──
-- What the pickup offers now: the taxi rule of the area and whether each modality is open.
create function public.ride_taxi_moto_options(p_origin text,p_destination text,p_at timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_env(); v_at timestamptz:=coalesce(p_at,now()); r private.ride_taxi_fare_rules;
begin
 perform private.require_ride_feature('quote');
 if p_origin is null or p_destination is null or length(p_origin)>120 or length(p_destination)>120
   or v_at<now()-interval '2 minutes' or v_at>now()+interval '30 days' then raise exception 'invalid_input'; end if;
 select * into r from private.ride_taxi_fare_rules x where x.environment=v_env and x.area=p_origin and x.valid_until>=v_at;
 return jsonb_build_object('simulation',v_env='simulation',
  'taxi',jsonb_build_object('reason',private.ride_modality_issue(v_env,'taxi',p_origin,p_destination,v_at,v_at),
    'rule',case when r.id is not null then jsonb_build_object('kind',r.kind,'reference',r.reference,
      'table_cents',(select e.cents from private.ride_taxi_fare_entries e where e.rule_id=r.id and e.destination=p_destination)) end),
  'moto',jsonb_build_object('reason',private.ride_modality_issue(v_env,'moto',p_origin,p_destination,v_at,v_at)));
end $$;

-- The plain quote validates itinerary, route and schedule; the admitted taxi rule then sets the
-- final price, frozen on the quote (and on the leg) and shown before the passenger accepts.
create function public.ride_quote_taxi(p_key uuid,p_scheduled_at timestamptz,p_origin text,p_destination text,p_route uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('quote'); v_env text; q private.ride_quotes; tar private.ride_tariffs;
 e jsonb; v_request jsonb; v_pickup timestamptz; p record; v_fee int; v_id uuid;
begin
 perform singleton from private.ride_deployment for share;
 v_env:=private.ride_env();
 if p_key is null or p_origin is null or p_destination is null or length(p_origin)>120 or length(p_destination)>120 then raise exception 'invalid_input'; end if;
 v_request:=jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('origin',p_origin,'destination',p_destination,'payer','passenger','route_id',p_route)));
 perform 1 from public.profiles where id=v_uid for no key update;
 select * into q from private.ride_quotes where actor_id=v_uid and request_key=p_key;
 if found then
   if q.booking_id is not null or q.scheduled_at is distinct from p_scheduled_at or q.request_legs<>v_request
     or not coalesce(q.legs->0 ? 'taxi_rule',false) then raise exception 'idempotency_conflict'; end if;
   return private.ride_quote_view(q,v_uid)||jsonb_build_object('taxi',jsonb_build_object('final_cents',(q.legs->0->>'taxi_cents')::int,
     'kind',q.legs->0->>'taxi_kind','reference',q.legs->0->>'taxi_reference'),'replayed',true);
 end if;
 v_pickup:=coalesce(p_scheduled_at,now());
 if private.ride_modality_issue(v_env,'taxi',p_origin,p_destination,v_pickup,v_pickup) is not null then raise exception 'ride_modality_unavailable'; end if;
 if not exists(select from private.ride_taxi_fare_rules x where x.environment=v_env and x.area=p_origin and x.valid_until>=v_pickup) then
   raise exception 'ride_taxi_fare_unavailable'; end if;
 v_id:=(public.ride_quote(p_key,null,p_scheduled_at,v_request)->>'id')::uuid;
 select * into strict q from private.ride_quotes where id=v_id;
 e:=q.legs->0;
 p:=private.ride_taxi_price(v_env,e->>'origin',e->>'destination',(e->>'meters')::int,(e->>'duration_minutes')::int,
   (e->>'pickup_at')::timestamptz+make_interval(mins=>(e->>'duration_minutes')::int));
 if p.rule_id is null or p.cents is null or p.cents<1 then raise exception 'ride_taxi_fare_unavailable'; end if;
 select * into strict tar from private.ride_tariffs where id=q.tariff_id;
 v_fee:=private.ride_block_fee(v_env,e->>'origin',e->>'destination',p.cents::bigint,tar.commission_bps);
 e:=e||jsonb_build_object('fare_cents',p.cents,'limit_cents',p.cents,'fee_cents',v_fee,'driver_cents',p.cents-v_fee,'extras_cents',0,
   'route_minutes',(e->>'duration_minutes')::int,'taxi_rule',p.rule_id,'taxi_kind',p.rule_kind,'taxi_cents',p.cents,'taxi_reference',p.reference);
 q:=private.ride_reprice_mode_quote(q.id,jsonb_build_array(e),jsonb_build_object(e->>'seq',jsonb_build_object('kind','taxi','rule_id',p.rule_id,
   'base_cents',p.cents,'multiplier_bps',10000,'free_wait_minutes',5,'wait_cents_per_minute',0,
   'absence_policy','Táxi em ensaio: preço final informado antes do aceite, sem cobrança por espera.')));
 perform private.ride_attach_quote_mode(q.id,'taxi');
 return private.ride_quote_view(q,v_uid)||jsonb_build_object('taxi',jsonb_build_object('final_cents',p.cents,'kind',p.rule_kind,'reference',p.reference),
   'replayed',false);
end $$;

-- The moto quote keeps the plain price and adds the roads the passenger declares for the route
-- (at least one); it exists only while a cleared driver can carry the passenger through the end
-- of the trip on every declared road. The road check covers the declared roads only.
create function public.ride_quote_moto(p_key uuid,p_scheduled_at timestamptz,p_origin text,p_destination text,p_roads text[],p_route uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('quote'); v_env text; q private.ride_quotes; e jsonb; v_request jsonb; v_roads text[];
 v_pickup timestamptz; v_issue text; v_id uuid;
begin
 perform singleton from private.ride_deployment for share;
 v_env:=private.ride_env();
 if p_key is null or p_origin is null or p_destination is null or length(p_origin)>120 or length(p_destination)>120
   or not private.ride_label_list_ok(coalesce(p_roads,'{}')) or cardinality(coalesce(p_roads,'{}'))>12 then raise exception 'invalid_input'; end if;
 -- No route record holds its roads, so the passenger declares them; an empty list would pass any
 -- clearance, hence at least one road is required and every declared road must be permitted.
 if cardinality(coalesce(p_roads,'{}'))=0 then raise exception 'ride_moto_roads_required'; end if;
 v_roads:=array(select distinct trim(x) from unnest(coalesce(p_roads,'{}')) x order by 1);
 v_request:=jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('origin',p_origin,'destination',p_destination,'payer','passenger','route_id',p_route)));
 perform 1 from public.profiles where id=v_uid for no key update;
 select * into q from private.ride_quotes where actor_id=v_uid and request_key=p_key;
 if found then
   if q.booking_id is not null or q.scheduled_at is distinct from p_scheduled_at or q.request_legs<>v_request
     or (q.legs->0->'moto_roads') is distinct from to_jsonb(v_roads) then raise exception 'idempotency_conflict'; end if;
   return private.ride_quote_view(q,v_uid)||jsonb_build_object('moto',jsonb_build_object('roads',q.legs->0->'moto_roads'),'replayed',true);
 end if;
 v_pickup:=coalesce(p_scheduled_at,now());
 if private.ride_modality_issue(v_env,'moto',p_origin,p_destination,v_pickup,v_pickup) is not null then raise exception 'ride_modality_unavailable'; end if;
 v_id:=(public.ride_quote(p_key,null,p_scheduled_at,v_request)->>'id')::uuid;
 select * into strict q from private.ride_quotes where id=v_id;
 e:=q.legs->0;
 v_issue:=private.ride_moto_supply_issue(v_env,e->>'origin',e->>'destination',v_roads,
   (e->>'pickup_at')::timestamptz+make_interval(mins=>(e->>'duration_minutes')::int));
 if v_issue is not null then raise exception '%',v_issue; end if;
 q:=private.ride_reprice_mode_quote(q.id,jsonb_build_array(e||jsonb_build_object('moto_roads',to_jsonb(v_roads))),'{}');
 perform private.ride_attach_quote_mode(q.id,'moto');
 return private.ride_quote_view(q,v_uid)||jsonb_build_object('moto',jsonb_build_object('roads',to_jsonb(v_roads)),'replayed',false);
end $$;

-- The terms of a taxi or moto leg, for its passenger, payer or assigned driver.
create function public.ride_taxi_moto_state(p_leg uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); l public.ride_legs; m private.ride_leg_taxi_moto;
begin
 select * into l from public.ride_legs where id=p_leg and environment=private.ride_env();
 if not found or not (v_uid=l.payer_id or l.driver_id is not distinct from v_uid or exists(select from public.rides r where r.id=l.ride_id and r.passenger_id=v_uid)) then
   raise exception 'not_allowed'; end if;
 select * into m from private.ride_leg_taxi_moto where leg_id=l.id;
 if not found then raise exception 'not_allowed'; end if;
 return jsonb_build_object('leg_id',l.id,'kind',m.kind,'status',l.status,'price_cents',m.price_cents,'rule_kind',m.rule_kind,'reference',m.reference,
  'roads',to_jsonb(m.roads),'assigned_to_me',l.driver_id is not distinct from v_uid,
  'may_refuse',m.kind='taxi' and l.driver_id is not distinct from v_uid and l.status='accepted',
  'refusals',(select count(*) from private.ride_taxi_route_refusals r where r.leg_id=l.id));
end $$;

-- ── Taxi driver ──
-- The assigned taxi driver refuses the route before leaving for the pickup. The refusal is
-- recorded with its reason, the driver is not offered the leg again and the leg returns to dispatch.
create function public.driver_refuse_taxi_route(p_leg uuid,p_reason text,p_note text,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_ride_feature('module'); l public.ride_legs; r private.ride_taxi_route_refusals; v_note text:=nullif(trim(p_note),'');
begin
 if p_leg is null or p_key is null or p_reason is null or p_reason not in ('unsafe_route','outside_permit_area','road_blocked','vehicle_issue','other')
   or length(v_note)>200 or (p_reason='other' and v_note is null) then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text||p_key::text,0));
 select * into l from public.ride_legs where id=p_leg and environment=private.ride_env() for update;
 select * into r from private.ride_taxi_route_refusals where driver_id=u and operation_key=p_key;
 if found then
   if r.leg_id<>p_leg or r.reason<>p_reason or r.note is distinct from v_note then raise exception 'idempotency_conflict'; end if;
   return jsonb_build_object('leg_id',r.leg_id,'reason',r.reason,'at',r.at,'status',l.status,'replayed',true);
 end if;
 if l.id is null or l.driver_id is distinct from u or not private.ride_leg_has_mode(l.id,'taxi') then raise exception 'not_allowed'; end if;
 if l.status<>'accepted' or exists(select from private.ride_financial_accounts where leg_id=l.id) then raise exception 'invalid_transition'; end if;
 insert into private.ride_taxi_route_refusals(leg_id,driver_id,operation_key,reason,note) values(l.id,u,p_key,p_reason,v_note) returning * into r;
 insert into private.ride_events(actor_id,operation_key,leg_id,action,from_status,to_status) values(u,p_key,l.id,'taxi_route_refused',l.status,'requested');
 insert into private.ride_declines values(l.id,u) on conflict do nothing;
 update private.ride_amendments set status='superseded' where leg_id=l.id and status='pending';
 update private.ride_dispatch_rounds set generation=generation+1,status='waiting',next_scan=now() where leg_id=l.id;
 update public.ride_legs set driver_id=null,driver_slot=null,status='requested',updated_at=now() where id=l.id returning * into l;
 delete from private.ride_arrival_estimates where leg_id=l.id;
 perform private.emit_ride_notice(l,'taxi_route_refused');
 return jsonb_build_object('leg_id',l.id,'reason',r.reason,'at',r.at,'status',l.status,'replayed',false);
end $$;

-- ── Operation registry ──
create function private.ride_taxi_permit_view(p private.ride_taxi_permits) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('driver_id',p.driver_id,'driver_label',(select x.full_name from public.profiles x where x.id=p.driver_id and x.deleted_at is null),
   'permit_ref',p.permit_ref,'municipality',p.municipality,'valid_until',private.ride_registry_until(p.valid_until),'reviewed_at',p.reviewed_at)
$$;
create function private.ride_taxi_rule_view(r private.ride_taxi_fare_rules) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'area',r.area,'kind',r.kind,'flag_cents',r.flag_cents,'km_cents',r.km_cents,'minute_cents',r.minute_cents,
   'reference',r.reference,'reviewed_ref',r.reviewed_ref,'valid_until',private.ride_registry_until(r.valid_until),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('destination',e.destination,'cents',e.cents) order by e.destination)
     from private.ride_taxi_fare_entries e where e.rule_id=r.id),'[]'))
$$;
create function private.ride_moto_clearance_view(c private.ride_moto_clearances) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('driver_id',c.driver_id,'driver_label',(select x.full_name from public.profiles x where x.id=c.driver_id and x.deleted_at is null),
   'licence_ref',c.licence_ref,'vehicle_ref',c.vehicle_ref,'vehicle_regular',c.vehicle_regular,'helmets',c.helmets,'insurance_ref',c.insurance_ref,
   'insurance_until',private.ride_registry_until(c.insurance_until),'training_ref',c.training_ref,'areas',to_jsonb(c.areas),'roads',to_jsonb(c.roads),
   'valid_until',private.ride_registry_until(c.valid_until),'reviewed_at',c.reviewed_at)
$$;
create function public.admin_ride_taxi_moto_registry() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  'permits',coalesce((select jsonb_agg(private.ride_taxi_permit_view(p) order by p.municipality,p.driver_id)
    from (select x.* from private.ride_taxi_permits x where x.environment=v_env order by x.municipality,x.driver_id limit 200) p),'[]'),
  'fare_rules',coalesce((select jsonb_agg(private.ride_taxi_rule_view(r) order by r.area)
    from (select x.* from private.ride_taxi_fare_rules x where x.environment=v_env order by x.area limit 200) r),'[]'),
  'clearances',coalesce((select jsonb_agg(private.ride_moto_clearance_view(c) order by c.driver_id)
    from (select x.* from private.ride_moto_clearances x where x.environment=v_env order by x.driver_id limit 200) c),'[]'));
end $$;
-- The same record twice changes nothing and is audited once. Another administrator reviews the driver.
create function public.admin_save_ride_taxi_permit(p_driver uuid,p_permit_ref text,p_municipality text,p_valid_until timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_taxi_permits; n private.ride_taxi_permits; v_ref text:=trim(p_permit_ref); v_city text:=trim(p_municipality);
begin
 if p_driver is null or v_ref is null or v_ref!~'^[[:alnum:]_.:/-]{3,100}$' or not private.ride_registry_text(v_city,80)
   or p_valid_until is null or p_valid_until<=now() then raise exception 'invalid_input'; end if;
 if p_driver=auth.uid() then raise exception 'not_allowed'; end if;
 perform private.ride_registry_evidence(v_env,true,array[v_ref],p_valid_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_driver::text,0));
 if not exists(select from public.ride_drivers d where d.id=p_driver and d.environment=v_env and d.status='approved') then raise exception 'driver_ineligible'; end if;
 select * into o from private.ride_taxi_permits where driver_id=p_driver for update;
 insert into private.ride_taxi_permits(driver_id,environment,permit_ref,municipality,valid_until,reviewed_by)
   values(p_driver,v_env,v_ref,v_city,p_valid_until,auth.uid())
 on conflict(driver_id) do update set environment=excluded.environment,permit_ref=excluded.permit_ref,municipality=excluded.municipality,
   valid_until=excluded.valid_until,reviewed_by=excluded.reviewed_by,reviewed_at=now()
   where (private.ride_taxi_permits.environment,private.ride_taxi_permits.permit_ref,private.ride_taxi_permits.municipality,private.ride_taxi_permits.valid_until)
     is distinct from (excluded.environment,excluded.permit_ref,excluded.municipality,excluded.valid_until)
 returning * into n;
 if n.driver_id is null then return private.ride_taxi_permit_view(o); end if;
 perform private.audit('ride.taxi_permit_saved','ride_drivers',p_driver::text,jsonb_build_object('created',o.driver_id is null,'permit',v_ref,
   'municipality',v_city,'until',p_valid_until,'environment',v_env));
 return private.ride_taxi_permit_view(n);
end $$;
-- p_entries: [{"destination":area,"cents":n}] for a table rule, empty for a meter rule.
create function public.admin_save_ride_taxi_fare_rule(p_id uuid,p_area text,p_kind text,p_flag_cents int,p_km_cents int,p_minute_cents int,
 p_entries jsonb,p_reference text,p_reviewed_ref text,p_valid_until timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_taxi_fare_rules; n private.ride_taxi_fare_rules; v_area text:=trim(p_area);
 v_ref text:=trim(p_reference); v_rev text:=trim(p_reviewed_ref); v_entries jsonb; v_old jsonb;
begin
 if p_id is null or not private.ride_registry_text(v_area,120) or not private.ride_registry_area(v_env,v_area) or p_kind is null or p_kind not in ('meter','table')
   or not private.ride_registry_text(v_ref,160) or not private.ride_registry_text(v_rev,160) or p_valid_until is null or p_valid_until<=now()
   or jsonb_typeof(coalesce(p_entries,'[]')) is distinct from 'array' or jsonb_array_length(coalesce(p_entries,'[]'))>60
   or (p_kind='meter' and (coalesce(p_flag_cents,-1) not between 0 and 100000 or coalesce(p_km_cents,-1) not between 0 and 100000
       or coalesce(p_minute_cents,-1) not between 0 and 100000 or jsonb_array_length(coalesce(p_entries,'[]'))>0))
   or (p_kind='table' and (p_flag_cents is not null or p_km_cents is not null or p_minute_cents is not null or jsonb_array_length(coalesce(p_entries,'[]'))=0))
   or exists(select from jsonb_array_elements(coalesce(p_entries,'[]')) x where jsonb_typeof(x) is distinct from 'object'
       or not private.ride_registry_area(v_env,trim(x->>'destination')) or jsonb_typeof(x->'cents') is distinct from 'number'
       or (x->>'cents')::numeric not between 1 and 10000000 or (x->>'cents')::numeric<>trunc((x->>'cents')::numeric))
   or (select count(distinct trim(x->>'destination'))<>count(*) from jsonb_array_elements(coalesce(p_entries,'[]')) x) then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,true,array[v_ref,v_rev],p_valid_until);
 v_entries:=coalesce((select jsonb_agg(jsonb_build_object('destination',trim(x->>'destination'),'cents',(x->>'cents')::int) order by trim(x->>'destination'))
   from jsonb_array_elements(coalesce(p_entries,'[]')) x),'[]');
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_taxi_fare_rules where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 if exists(select from private.ride_taxi_fare_rules x where x.environment=v_env and x.area=v_area and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 v_old:=case when o.id is not null then private.ride_taxi_rule_view(o) end;
 if o.id is null then
   insert into private.ride_taxi_fare_rules(id,environment,area,kind,flag_cents,km_cents,minute_cents,reference,reviewed_ref,valid_until)
   values(p_id,v_env,v_area,p_kind,p_flag_cents,p_km_cents,p_minute_cents,v_ref,v_rev,p_valid_until) returning * into n;
 else
   update private.ride_taxi_fare_rules set area=v_area,kind=p_kind,flag_cents=p_flag_cents,km_cents=p_km_cents,minute_cents=p_minute_cents,
     reference=v_ref,reviewed_ref=v_rev,valid_until=p_valid_until where id=o.id returning * into n;
   delete from private.ride_taxi_fare_entries where rule_id=n.id;
 end if;
 insert into private.ride_taxi_fare_entries(rule_id,destination,cents)
   select n.id,x->>'destination',(x->>'cents')::int from jsonb_array_elements(v_entries) x;
 if v_old is distinct from private.ride_taxi_rule_view(n) then
   perform private.audit('ride.taxi_fare_rule_saved','ride_taxi_fare_rules',n.id::text,jsonb_build_object('created',o.id is null,'area',v_area,'kind',p_kind,
     'flag_cents',p_flag_cents,'km_cents',p_km_cents,'minute_cents',p_minute_cents,'entries',v_entries,'reference',v_ref,'reviewed',v_rev,
     'until',p_valid_until,'environment',v_env));
 end if;
 return private.ride_taxi_rule_view(n);
end $$;
create function public.admin_save_ride_moto_clearance(p_driver uuid,p_licence_ref text,p_vehicle_ref text,p_vehicle_regular boolean,p_helmets int,
 p_insurance_ref text,p_insurance_until timestamptz,p_training_ref text,p_areas text[],p_roads text[],p_valid_until timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_moto_clearances; n private.ride_moto_clearances;
 v_areas text[]:=array(select distinct trim(x) from unnest(p_areas) x order by 1); v_roads text[]:=array(select distinct trim(x) from unnest(coalesce(p_roads,'{}')) x order by 1);
 v_pattern text:='^[[:alnum:]_.:/-]{3,100}$';
begin
 if p_driver is null or p_vehicle_regular is null or p_helmets is null or p_helmets not between 0 and 9
   or coalesce(trim(p_licence_ref),'')!~v_pattern or coalesce(trim(p_vehicle_ref),'')!~v_pattern
   or coalesce(trim(p_insurance_ref),'')!~v_pattern or coalesce(trim(p_training_ref),'')!~v_pattern
   or p_insurance_until is null or p_insurance_until<=now() or p_valid_until is null or p_valid_until<=now()
   or not private.ride_label_list_ok(p_areas) or not private.ride_label_list_ok(coalesce(p_roads,'{}'))
   or cardinality(v_areas) not between 1 and 40 or cardinality(v_roads)>80
   or exists(select from unnest(v_areas) a where not private.ride_registry_area(v_env,a)) then raise exception 'invalid_input'; end if;
 if p_driver=auth.uid() then raise exception 'not_allowed'; end if;
 perform private.ride_registry_evidence(v_env,true,array[trim(p_licence_ref),trim(p_vehicle_ref),trim(p_insurance_ref),trim(p_training_ref)],
   least(p_valid_until,p_insurance_until));
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_driver::text,0));
 if not exists(select from public.ride_drivers d where d.id=p_driver and d.environment=v_env and d.status='approved') then raise exception 'driver_ineligible'; end if;
 select * into o from private.ride_moto_clearances where driver_id=p_driver for update;
 insert into private.ride_moto_clearances(driver_id,environment,licence_ref,vehicle_ref,vehicle_regular,helmets,insurance_ref,insurance_until,
   training_ref,areas,roads,valid_until,reviewed_by)
 values(p_driver,v_env,trim(p_licence_ref),trim(p_vehicle_ref),p_vehicle_regular,p_helmets,trim(p_insurance_ref),p_insurance_until,
   trim(p_training_ref),v_areas,v_roads,p_valid_until,auth.uid())
 on conflict(driver_id) do update set environment=excluded.environment,licence_ref=excluded.licence_ref,vehicle_ref=excluded.vehicle_ref,
   vehicle_regular=excluded.vehicle_regular,helmets=excluded.helmets,insurance_ref=excluded.insurance_ref,insurance_until=excluded.insurance_until,
   training_ref=excluded.training_ref,areas=excluded.areas,roads=excluded.roads,valid_until=excluded.valid_until,reviewed_by=excluded.reviewed_by,reviewed_at=now()
 where (private.ride_moto_clearances.environment,private.ride_moto_clearances.licence_ref,private.ride_moto_clearances.vehicle_ref,
     private.ride_moto_clearances.vehicle_regular,private.ride_moto_clearances.helmets,private.ride_moto_clearances.insurance_ref,
     private.ride_moto_clearances.insurance_until,private.ride_moto_clearances.training_ref,private.ride_moto_clearances.areas,
     private.ride_moto_clearances.roads,private.ride_moto_clearances.valid_until)
   is distinct from (excluded.environment,excluded.licence_ref,excluded.vehicle_ref,excluded.vehicle_regular,excluded.helmets,excluded.insurance_ref,
     excluded.insurance_until,excluded.training_ref,excluded.areas,excluded.roads,excluded.valid_until)
 returning * into n;
 if n.driver_id is null then return private.ride_moto_clearance_view(o); end if;
 perform private.audit('ride.moto_clearance_saved','ride_drivers',p_driver::text,jsonb_build_object('created',o.driver_id is null,
   'licence',n.licence_ref,'vehicle',n.vehicle_ref,'vehicle_regular',n.vehicle_regular,'helmets',n.helmets,'insurance',n.insurance_ref,
   'insurance_until',n.insurance_until,'training',n.training_ref,'areas',to_jsonb(n.areas),'roads',to_jsonb(n.roads),'until',n.valid_until,'environment',v_env));
 return private.ride_moto_clearance_view(n);
end $$;

revoke all on function private.ride_label_list_ok(text[]),private.ride_rehearsal_ref(text),
 private.ride_taxi_price(text,text,text,int,int,timestamptz),private.ride_taxi_permit_issue(uuid,text,text,text,timestamptz),
 private.ride_moto_issue(uuid,text,text,text,text[],timestamptz),private.ride_moto_issue_rank(text),
 private.ride_moto_supply_issue(text,text,text,text[],timestamptz),private.ride_taxi_moto_issue(uuid,public.ride_legs),
 private.ride_before_taxi_moto_eligible(uuid,public.ride_legs),private.ride_offer_eligible(uuid,public.ride_legs),
 private.require_ride_taxi_moto_driver(),private.check_ride_taxi_moto_leg(),private.freeze_ride_taxi_moto(),private.check_ride_taxi_moto_amendment(),
 private.ride_taxi_permit_view(private.ride_taxi_permits),private.ride_taxi_rule_view(private.ride_taxi_fare_rules),
 private.ride_moto_clearance_view(private.ride_moto_clearances) from public,anon,authenticated,service_role;
revoke all on function public.ride_taxi_moto_options(text,text,timestamptz),public.ride_quote_taxi(uuid,timestamptz,text,text,uuid),
 public.ride_quote_moto(uuid,timestamptz,text,text,text[],uuid),public.ride_taxi_moto_state(uuid),public.driver_refuse_taxi_route(uuid,text,text,uuid),
 public.admin_ride_taxi_moto_registry(),public.admin_save_ride_taxi_permit(uuid,text,text,timestamptz),
 public.admin_save_ride_taxi_fare_rule(uuid,text,text,int,int,int,jsonb,text,text,timestamptz),
 public.admin_save_ride_moto_clearance(uuid,text,text,boolean,int,text,timestamptz,text,text[],text[],timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.ride_taxi_moto_options(text,text,timestamptz),public.ride_quote_taxi(uuid,timestamptz,text,text,uuid),
 public.ride_quote_moto(uuid,timestamptz,text,text,text[],uuid),public.ride_taxi_moto_state(uuid),public.driver_refuse_taxi_route(uuid,text,text,uuid),
 public.admin_ride_taxi_moto_registry(),public.admin_save_ride_taxi_permit(uuid,text,text,timestamptz),
 public.admin_save_ride_taxi_fare_rule(uuid,text,text,int,int,int,jsonb,text,text,timestamptz),
 public.admin_save_ride_moto_clearance(uuid,text,text,boolean,int,text,timestamptz,text,text[],text[],timestamptz) to authenticated;
