-- O17 stage 6 completion · PAR-608: rental without driver, as a rehearsal only.
-- A registry of rental partners (name, contract reference, validity, coverage reference,
-- damage support channel and the commission the contract allows) and their offers (period,
-- vehicle class, pickup and return areas, minimum licence years, deposit, fuel rule, coverage
-- and units). A booking is a contract with the rental company, separate from any ride: it has
-- no driver and no leg. States: requested, confirmed, unavailable_at_pickup, picked_up,
-- returned, damage_contested, deposit_returned, closed. Price, commission and deposit are
-- integer cents frozen at booking and only recorded: no PSP charge exists for this flow. The
-- receipt names the rental company and reconciles price = commission + partner share and
-- deposit = retained + returned. In the rehearsal the finance administrator acts for the
-- partner. Simulation gets a fictitious pilot row and partner; live stays in inventory.

create table private.ride_rental_partners(
 id uuid primary key,environment text not null references private.ride_network(environment),
 name text not null check(length(trim(name)) between 1 and 80),
 contract_ref text not null check(length(trim(contract_ref)) between 1 and 160),
 coverage_ref text not null check(length(trim(coverage_ref)) between 1 and 160),
 damage_channel text not null check(length(trim(damage_channel)) between 1 and 160),
 commission_bps int not null check(commission_bps between 0 and 3000),
 valid_until timestamptz not null,enabled boolean not null default false,unique(environment,name),
 constraint ride_rental_partners_live_evidence check(environment<>'live' or not enabled or (isfinite(valid_until)
   and contract_ref !~* '^\s*(fict[ií]cio|ensaio)' and coverage_ref !~* '^\s*(fict[ií]cio|ensaio)'))
);
create table private.ride_rental_offers(
 id uuid primary key,environment text not null references private.ride_network(environment),
 partner_id uuid not null references private.ride_rental_partners(id),
 vehicle_class text not null check(vehicle_class in ('compact','sedan','suv','van','utility')),
 pickup_area text not null check(length(trim(pickup_area)) between 1 and 120),
 return_area text not null check(length(trim(return_area)) between 1 and 120),
 period tstzrange not null check(not isempty(period) and not lower_inf(period) and not upper_inf(period)
   and upper(period)-lower(period) between interval '1 hour' and interval '30 days'),
 min_licence_years smallint not null check(min_licence_years between 0 and 20),
 price_cents int not null check(price_cents between 1 and 10000000),deposit_cents int not null check(deposit_cents between 0 and 10000000),
 fuel_rule text not null check(fuel_rule in ('full_to_full','same_level','prepaid')),
 coverage text not null check(length(trim(coverage)) between 1 and 200),
 units smallint not null check(units between 1 and 50),enabled boolean not null default true
);
create index ride_rental_offers_partner on private.ride_rental_offers(partner_id);
create table private.ride_rental_bookings(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 renter_id uuid not null references private.ride_subjects(id),request_key uuid not null,
 offer_id uuid not null references private.ride_rental_offers(id),partner_id uuid not null references private.ride_rental_partners(id),
 licence_years smallint not null check(licence_years between 0 and 80),
 period tstzrange not null,pickup_area text not null,return_area text not null,vehicle_class text not null,fuel_rule text not null,coverage text not null,
 partner_name text not null,contract_ref text not null,coverage_ref text not null,damage_channel text not null,
 price_cents int not null check(price_cents between 1 and 10000000),deposit_cents int not null check(deposit_cents between 0 and 10000000),
 commission_bps int not null check(commission_bps between 0 and 3000),
 commission_cents int not null,partner_cents int not null,
 state text not null default 'requested' check(state in ('requested','confirmed','unavailable_at_pickup','picked_up','returned',
   'damage_contested','deposit_returned','closed')),
 unavailable boolean not null default false,
 damage_claim_cents int check(damage_claim_cents between 0 and 10000000),
 damage_note text check(damage_note is null or length(trim(damage_note)) between 1 and 200),
 contest_reason text check(contest_reason is null or length(trim(contest_reason)) between 1 and 200),
 resolution_note text check(resolution_note is null or length(trim(resolution_note)) between 1 and 200),
 retained_cents int,returned_cents int,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(renter_id,request_key),
 check(commission_cents=(price_cents::bigint*commission_bps/10000)::int and partner_cents=price_cents-commission_cents),
 check(retained_cents is null or (retained_cents between 0 and deposit_cents and retained_cents<=coalesce(damage_claim_cents,0))),
 check((returned_cents is null)=(retained_cents is null) and (returned_cents is null or returned_cents=deposit_cents-retained_cents)),
 check(not unavailable or (retained_cents is null and damage_claim_cents is null)),
 check(state<>'unavailable_at_pickup' or unavailable),
 check(state not in ('returned','damage_contested','deposit_returned') or damage_claim_cents is not null),
 check(state<>'damage_contested' or (contest_reason is not null and damage_claim_cents>0)),
 check(state<>'deposit_returned' or retained_cents is not null),
 check(state<>'closed' or unavailable or retained_cents is not null)
);
create index ride_rental_bookings_offer on private.ride_rental_bookings(offer_id,state);
create table private.ride_rental_events(
 id uuid primary key default gen_random_uuid(),booking_id uuid not null references private.ride_rental_bookings(id) on delete cascade,
 actor_id uuid not null references private.ride_subjects(id),operation_key uuid not null,
 action text not null check(action in ('request','confirm','unavailable','pickup','return','contest','return_deposit','close')),
 from_state text,to_state text not null,data jsonb not null default '{}',at timestamptz not null default now(),
 unique(actor_id,operation_key)
);
create index ride_rental_events_booking on private.ride_rental_events(booking_id,at);
do $$ declare t text; begin
 foreach t in array array['ride_rental_partners','ride_rental_offers','ride_rental_bookings','ride_rental_events'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- The flow exists; the rehearsal market alone gets a fictitious pilot row. Live keeps its inventory row.
update private.ride_modalities set operational=true,flow='rental' where code='rental';
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity',
 note='Ensaio com dados fictícios, sem operação real. Exige locadora habilitada, caução, cobertura e suporte em avaria.'
 where environment='simulation' and modality='rental';
insert into private.ride_rental_partners(id,environment,name,contract_ref,coverage_ref,damage_channel,commission_bps,valid_until,enabled)
 values(md5('ride_rental:partner:ensaio')::uuid,'simulation','Locadora de ensaio','ficticio-o17-e6c-contrato','ficticio-o17-e6c-cobertura',
   'Canal de avaria de ensaio (dados fictícios)',1200,'infinity',true);

-- ── Helpers ──
-- Units held on an offer: open bookings, and every booking whose vehicle was declared unavailable
-- at pickup (that unit is out for the period, so it is never sold again for it).
create function private.ride_rental_taken(p_offer uuid) returns int language sql stable security definer set search_path='' as $$
 select count(*)::int from private.ride_rental_bookings b where b.offer_id=p_offer and (b.state in ('requested','confirmed','picked_up') or b.unavailable)
$$;
-- The pickup window of a booking: from two hours before the period starts until it ends.
create function private.ride_rental_at_pickup(p tstzrange) returns boolean language sql stable set search_path='' as $$
 select now()>=lower(p)-interval '2 hours' and now()<upper(p)
$$;
-- Null when the offer can be booked now; else the first reason.
create function private.ride_rental_offer_issue(o private.ride_rental_offers) returns text language sql stable security definer set search_path='' as $$
 select case when o.id is null or not o.enabled or p.id is null or not p.enabled or p.environment<>o.environment then 'offer_unavailable'
   when p.valid_until<upper(o.period) or lower(o.period)<=now() then 'offer_unavailable'
   when private.ride_modality_issue(o.environment,'rental',o.pickup_area,o.return_area,upper(o.period),lower(o.period)) is not null then 'ride_modality_unavailable'
   when private.ride_rental_taken(o.id)>=o.units then 'offer_unavailable' end
 from (select) x left join private.ride_rental_partners p on p.id=o.partner_id
$$;
create function private.ride_rental_partner_view(p private.ride_rental_partners) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'name',p.name,'contract_ref',p.contract_ref,'coverage_ref',p.coverage_ref,'damage_channel',p.damage_channel,
   'commission_bps',p.commission_bps,'valid_until',private.ride_registry_until(p.valid_until),'enabled',p.enabled)
$$;
create function private.ride_rental_offer_view(o private.ride_rental_offers) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',o.id,'partner_id',o.partner_id,'partner_name',p.name,'coverage_ref',p.coverage_ref,'damage_channel',p.damage_channel,
   'vehicle_class',o.vehicle_class,'pickup_area',o.pickup_area,'return_area',o.return_area,'starts_at',lower(o.period),'ends_at',upper(o.period),
   'min_licence_years',o.min_licence_years,'price_cents',o.price_cents,'deposit_cents',o.deposit_cents,'fuel_rule',o.fuel_rule,'coverage',o.coverage,
   'units',o.units,'units_left',greatest(o.units-private.ride_rental_taken(o.id),0),'enabled',o.enabled,'issue',private.ride_rental_offer_issue(o))
 from private.ride_rental_partners p where p.id=o.partner_id
$$;
-- The receipt: the rental company, the remuneration owed (none when the vehicle was not
-- available at pickup) and the deposit reconciliation. Nothing here was charged.
create function private.ride_rental_receipt_view(b private.ride_rental_bookings) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('booking_id',b.id,'simulation',b.environment='simulation','final',b.state='closed','charged',false,
   'partner',jsonb_build_object('name',b.partner_name,'contract_ref',b.contract_ref,'coverage_ref',b.coverage_ref,'damage_channel',b.damage_channel),
   'price_cents',case when b.unavailable then 0 else b.price_cents end,
   'commission_bps',b.commission_bps,'commission_cents',case when b.unavailable then 0 else b.commission_cents end,
   'partner_cents',case when b.unavailable then 0 else b.partner_cents end,
   'deposit_cents',b.deposit_cents,'deposit_held',not b.unavailable and b.state not in ('requested','confirmed'),
   'damage_claim_cents',b.damage_claim_cents,'retained_cents',b.retained_cents,'returned_cents',b.returned_cents,
   'reconciled',(case when b.unavailable then 0 else b.commission_cents+b.partner_cents end)=(case when b.unavailable then 0 else b.price_cents end)
     and (b.retained_cents is null or b.retained_cents+b.returned_cents=b.deposit_cents))
$$;
create function private.ride_rental_booking_view(b private.ride_rental_bookings) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',b.id,'offer_id',b.offer_id,'partner_name',b.partner_name,'state',b.state,'vehicle_class',b.vehicle_class,
   'pickup_area',b.pickup_area,'return_area',b.return_area,'starts_at',lower(b.period),'ends_at',upper(b.period),'fuel_rule',b.fuel_rule,
   'coverage',b.coverage,'licence_years',b.licence_years,'price_cents',b.price_cents,'deposit_cents',b.deposit_cents,
   'damage_claim_cents',b.damage_claim_cents,'damage_note',b.damage_note,'contest_reason',b.contest_reason,'resolution_note',b.resolution_note,
   'can_contest',b.state='returned' and coalesce(b.damage_claim_cents,0)>0,'created_at',b.created_at,'updated_at',b.updated_at,
   'receipt',private.ride_rental_receipt_view(b))
$$;
-- A replay of an operation key by the same actor: the stored booking when it matches, else a conflict.
create function private.ride_rental_replay(p_actor uuid,p_key uuid,p_booking uuid,p_action text,p_data jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e private.ride_rental_events; b private.ride_rental_bookings;
begin
 select * into e from private.ride_rental_events where actor_id=p_actor and operation_key=p_key;
 if not found then return null; end if;
 if e.booking_id is distinct from p_booking or e.action<>p_action or e.data is distinct from p_data then raise exception 'idempotency_conflict'; end if;
 select * into strict b from private.ride_rental_bookings where id=e.booking_id;
 return private.ride_rental_booking_view(b);
end $$;

-- ── Passenger ──
create function public.ride_rental_offers(p_pickup text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('quote'); v_env text:=private.ride_env();
begin
 if length(p_pickup)>120 then raise exception 'invalid_input'; end if;
 return jsonb_build_object('simulation',v_env='simulation',
  'available',private.ride_modality_issue(v_env,'rental',coalesce(p_pickup,(select min(a.area) from private.ride_market_areas a where a.environment=v_env)),
     null,now(),now()) is null,
  'offers',coalesce((select jsonb_agg(private.ride_rental_offer_view(o) order by lower(o.period),o.price_cents,o.id) from (
     select x.* from private.ride_rental_offers x where x.environment=v_env and (p_pickup is null or x.pickup_area=p_pickup)
       and private.ride_rental_offer_issue(x) is null order by lower(x.period),x.id limit 50) o),'[]'));
end $$;
create function public.ride_book_rental(p_offer uuid,p_licence_years int,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('quote'); v_env text:=private.ride_env(); o private.ride_rental_offers; p private.ride_rental_partners;
 b private.ride_rental_bookings; v_data jsonb; v_prior jsonb; v_issue text;
begin
 if p_offer is null or p_key is null or p_licence_years is null or p_licence_years not between 0 and 80 then raise exception 'invalid_input'; end if;
 v_data:=jsonb_build_object('offer',p_offer,'licence_years',p_licence_years);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into b from private.ride_rental_bookings where renter_id=v_uid and request_key=p_key;
 if found then
   if b.offer_id<>p_offer or b.licence_years<>p_licence_years then raise exception 'idempotency_conflict'; end if;
   return private.ride_rental_booking_view(b);
 end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_rental_offer:'||p_offer::text,0));
 select * into o from private.ride_rental_offers where id=p_offer and environment=v_env;
 if not found then raise exception 'offer_unavailable'; end if;
 perform private.require_ride_modality('rental',o.pickup_area,o.return_area,upper(o.period),lower(o.period));
 v_issue:=private.ride_rental_offer_issue(o);
 if v_issue is not null then raise exception '%',v_issue; end if;
 if p_licence_years<o.min_licence_years then raise exception 'ride_rental_requirement_unmet'; end if;
 select * into strict p from private.ride_rental_partners where id=o.partner_id;
 insert into private.ride_rental_bookings(environment,renter_id,request_key,offer_id,partner_id,licence_years,period,pickup_area,return_area,
   vehicle_class,fuel_rule,coverage,partner_name,contract_ref,coverage_ref,damage_channel,price_cents,deposit_cents,commission_bps,commission_cents,partner_cents)
 values(v_env,v_uid,p_key,o.id,p.id,p_licence_years,o.period,o.pickup_area,o.return_area,o.vehicle_class,o.fuel_rule,o.coverage,
   p.name,p.contract_ref,p.coverage_ref,p.damage_channel,o.price_cents,o.deposit_cents,p.commission_bps,
   (o.price_cents::bigint*p.commission_bps/10000)::int,o.price_cents-(o.price_cents::bigint*p.commission_bps/10000)::int)
 returning * into b;
 insert into private.ride_rental_events(booking_id,actor_id,operation_key,action,from_state,to_state,data) values(b.id,v_uid,p_key,'request',null,b.state,v_data);
 return private.ride_rental_booking_view(b);
end $$;
create function public.ride_my_rentals() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 return coalesce((select jsonb_agg(private.ride_rental_booking_view(b) order by b.created_at desc,b.id) from (
   select x.* from private.ride_rental_bookings x where x.renter_id=v_uid and x.environment=v_env order by x.created_at desc,x.id limit 50) b),'[]');
end $$;
-- The renter contests a damage claim recorded at return, before the deposit is settled.
create function public.ride_contest_rental_damage(p_booking uuid,p_reason text,p_key uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env(); b private.ride_rental_bookings;
 v_reason text:=trim(p_reason); v_data jsonb; v_prior jsonb;
begin
 if p_booking is null or p_key is null or not private.ride_registry_text(v_reason,200) then raise exception 'invalid_input'; end if;
 v_data:=jsonb_build_object('reason',v_reason);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into b from private.ride_rental_bookings where id=p_booking and environment=v_env and renter_id=v_uid for update;
 if not found then raise exception 'not_allowed'; end if;
 v_prior:=private.ride_rental_replay(v_uid,p_key,b.id,'contest',v_data);
 if v_prior is not null then return v_prior; end if;
 if b.state<>'returned' or coalesce(b.damage_claim_cents,0)=0 then raise exception 'ride_rental_state_invalid'; end if;
 update private.ride_rental_bookings set state='damage_contested',contest_reason=v_reason,updated_at=now() where id=b.id returning * into b;
 insert into private.ride_rental_events(booking_id,actor_id,operation_key,action,from_state,to_state,data) values(b.id,v_uid,p_key,'contest','returned',b.state,v_data);
 return private.ride_rental_booking_view(b);
end $$;
create function public.ride_rental_receipt(p_booking uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); b private.ride_rental_bookings;
begin
 select * into b from private.ride_rental_bookings where id=p_booking and environment=private.ride_env() and (renter_id=v_uid or public.is_admin());
 if not found then raise exception 'not_allowed'; end if;
 return private.ride_rental_receipt_view(b);
end $$;

-- ── Registry (finance administrator acting for the partner in the rehearsal) ──
create function public.admin_ride_rentals() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  'partners',coalesce((select jsonb_agg(private.ride_rental_partner_view(p) order by p.name,p.id)
     from (select x.* from private.ride_rental_partners x where x.environment=v_env order by x.name,x.id limit 100) p),'[]'),
  'offers',coalesce((select jsonb_agg(private.ride_rental_offer_view(o) order by lower(o.period) desc,o.id)
     from (select x.* from private.ride_rental_offers x where x.environment=v_env order by lower(x.period) desc,x.id limit 200) o),'[]'),
  'bookings',coalesce((select jsonb_agg(private.ride_rental_booking_view(b) order by b.created_at desc,b.id)
     from (select x.* from private.ride_rental_bookings x where x.environment=v_env order by x.created_at desc,x.id limit 200) b),'[]'));
end $$;
create function public.admin_save_ride_rental_partner(p_id uuid,p_name text,p_contract_ref text,p_coverage_ref text,p_damage_channel text,
 p_commission_bps int,p_valid_until timestamptz,p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_rental_partners; n private.ride_rental_partners;
 v_name text:=trim(p_name); v_contract text:=trim(p_contract_ref); v_cov text:=trim(p_coverage_ref); v_channel text:=trim(p_damage_channel);
begin
 if p_id is null or not private.ride_registry_text(v_name,80) or not private.ride_registry_text(v_contract,160) or not private.ride_registry_text(v_cov,160)
   or not private.ride_registry_text(v_channel,160) or p_commission_bps is null or p_commission_bps not between 0 and 3000
   or p_valid_until is null or p_enabled is null then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_contract,v_cov],p_valid_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_rental_partners where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 if exists(select from private.ride_rental_partners x where x.environment=v_env and x.name=v_name and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 if o.id is null then
   insert into private.ride_rental_partners(id,environment,name,contract_ref,coverage_ref,damage_channel,commission_bps,valid_until,enabled)
   values(p_id,v_env,v_name,v_contract,v_cov,v_channel,p_commission_bps,p_valid_until,p_enabled) returning * into n;
 else
   update private.ride_rental_partners set name=v_name,contract_ref=v_contract,coverage_ref=v_cov,damage_channel=v_channel,
     commission_bps=p_commission_bps,valid_until=p_valid_until,enabled=p_enabled where id=o.id returning * into n;
 end if;
 if o is distinct from n then
   perform private.audit('ride.rental_partner_saved','ride_rental_partners',n.id::text,jsonb_build_object('created',o.id is null,'name',v_name,
     'contract',v_contract,'coverage',v_cov,'commission_bps',p_commission_bps,'until',p_valid_until,'enabled',p_enabled,'environment',v_env));
 end if;
 return private.ride_rental_partner_view(n);
end $$;
create function public.admin_save_ride_rental_offer(p_id uuid,p_partner uuid,p_vehicle_class text,p_pickup text,p_return text,
 p_starts_at timestamptz,p_ends_at timestamptz,p_min_licence_years int,p_price_cents int,p_deposit_cents int,p_fuel_rule text,p_coverage text,
 p_units int,p_enabled boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_rental_offers; n private.ride_rental_offers;
 v_pickup text:=trim(p_pickup); v_return text:=trim(p_return); v_cov text:=trim(p_coverage);
begin
 if p_id is null or p_partner is null or p_vehicle_class is null or p_vehicle_class not in ('compact','sedan','suv','van','utility')
   or not private.ride_registry_text(v_pickup,120) or not private.ride_registry_text(v_return,120) or not private.ride_registry_text(v_cov,200)
   or p_starts_at is null or p_ends_at is null or p_ends_at-p_starts_at not between interval '1 hour' and interval '30 days'
   or p_starts_at<=now() or p_starts_at>now()+interval '180 days'
   or p_min_licence_years is null or p_min_licence_years not between 0 and 20 or p_price_cents is null or p_price_cents not between 1 and 10000000
   or p_deposit_cents is null or p_deposit_cents not between 0 and 10000000 or p_fuel_rule is null or p_fuel_rule not in ('full_to_full','same_level','prepaid')
   or p_units is null or p_units not between 1 and 50 or p_enabled is null
   or not private.ride_registry_area(v_env,v_pickup) or not private.ride_registry_area(v_env,v_return) then raise exception 'invalid_input'; end if;
 if not exists(select from private.ride_rental_partners p where p.id=p_partner and p.environment=v_env) then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 perform pg_advisory_xact_lock(hashtextextended('ride_rental_offer:'||p_id::text,0));
 select * into o from private.ride_rental_offers where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 -- Booked terms are frozen on each booking; an offer with bookings keeps its partner and period.
 if found and (o.partner_id<>p_partner or o.period<>tstzrange(p_starts_at,p_ends_at)) and exists(select from private.ride_rental_bookings b where b.offer_id=o.id)
   then raise exception 'ride_registry_frozen'; end if;
 if o.id is null then
   insert into private.ride_rental_offers(id,environment,partner_id,vehicle_class,pickup_area,return_area,period,min_licence_years,price_cents,
     deposit_cents,fuel_rule,coverage,units,enabled)
   values(p_id,v_env,p_partner,p_vehicle_class,v_pickup,v_return,tstzrange(p_starts_at,p_ends_at),p_min_licence_years,p_price_cents,
     p_deposit_cents,p_fuel_rule,v_cov,p_units,p_enabled) returning * into n;
 else
   update private.ride_rental_offers set partner_id=p_partner,vehicle_class=p_vehicle_class,pickup_area=v_pickup,return_area=v_return,
     period=tstzrange(p_starts_at,p_ends_at),min_licence_years=p_min_licence_years,price_cents=p_price_cents,deposit_cents=p_deposit_cents,
     fuel_rule=p_fuel_rule,coverage=v_cov,units=p_units,enabled=p_enabled where id=o.id returning * into n;
 end if;
 if o is distinct from n then
   perform private.audit('ride.rental_offer_saved','ride_rental_offers',n.id::text,jsonb_build_object('created',o.id is null,'partner',p_partner,
     'class',p_vehicle_class,'pickup',v_pickup,'return',v_return,'starts',p_starts_at,'ends',p_ends_at,'price_cents',p_price_cents,
     'deposit_cents',p_deposit_cents,'units',p_units,'enabled',p_enabled,'environment',v_env));
 end if;
 return private.ride_rental_offer_view(n);
end $$;
-- One step of the contract for the partner: confirm, unavailable (at pickup), pickup (licence
-- conferred by the operation), return (with the damage claim, zero when none), return_deposit
-- (retained part, never above the claim or the deposit; a contested claim needs a resolution
-- note) and close. Confirming and picking up recheck the modality and the partner validity.
-- Unavailability and pickup belong to the pickup window of the period, never days before it.
create function public.admin_advance_ride_rental(p_booking uuid,p_action text,p_key uuid,p_cents int default null,p_note text default null,
 p_licence_checked boolean default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); v_uid uuid:=auth.uid(); b private.ride_rental_bookings; v_from text; v_to text;
 v_note text:=nullif(trim(p_note),''); v_data jsonb; v_prior jsonb;
begin
 if p_booking is null or p_key is null or p_action is null or p_action not in ('confirm','unavailable','pickup','return','return_deposit','close')
   or (p_cents is not null and p_cents not between 0 and 10000000) or (v_note is not null and length(v_note)>200) then raise exception 'invalid_input'; end if;
 v_data:=jsonb_build_object('cents',p_cents,'note',v_note,'licence_checked',p_licence_checked);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into b from private.ride_rental_bookings where id=p_booking and environment=v_env for update;
 if not found then raise exception 'not_allowed'; end if;
 v_prior:=private.ride_rental_replay(v_uid,p_key,b.id,p_action,v_data);
 if v_prior is not null then return v_prior; end if;
 v_from:=b.state;
 v_to:=case p_action when 'confirm' then case when v_from='requested' then 'confirmed' end
   when 'unavailable' then case when v_from in ('requested','confirmed') then 'unavailable_at_pickup' end
   when 'pickup' then case when v_from='confirmed' then 'picked_up' end
   when 'return' then case when v_from='picked_up' then 'returned' end
   when 'return_deposit' then case when v_from in ('returned','damage_contested') then 'deposit_returned' end
   when 'close' then case when v_from in ('deposit_returned','unavailable_at_pickup') then 'closed' end end;
 if v_to is null then raise exception 'ride_rental_state_invalid'; end if;
 if p_action in ('confirm','pickup') then
   if exists(select from private.ride_rental_partners p where p.id=b.partner_id and (not p.enabled or p.valid_until<upper(b.period))) then
     raise exception 'offer_unavailable'; end if;
   perform private.require_ride_modality('rental',b.pickup_area,b.return_area,upper(b.period),lower(b.period));
 end if;
 if p_action in ('unavailable','pickup') and not private.ride_rental_at_pickup(b.period) then raise exception 'ride_rental_outside_pickup_window'; end if;
 if p_action='pickup' and p_licence_checked is not true then raise exception 'ride_rental_requirement_unmet'; end if;
 if p_action='return' and p_cents is null then raise exception 'invalid_input'; end if;
 if p_action='return' and p_cents>0 and v_note is null then raise exception 'invalid_input'; end if;
 if p_action='return_deposit' and (p_cents is null or p_cents>least(b.deposit_cents,b.damage_claim_cents)) then raise exception 'ride_rental_deposit_invalid'; end if;
 if p_action='return_deposit' and v_from='damage_contested' and v_note is null then raise exception 'invalid_input'; end if;
 update private.ride_rental_bookings set state=v_to,updated_at=now(),
   unavailable=unavailable or p_action='unavailable',
   damage_claim_cents=case when p_action='return' then p_cents else damage_claim_cents end,
   damage_note=case when p_action='return' then v_note else damage_note end,
   retained_cents=case when p_action='return_deposit' then p_cents else retained_cents end,
   returned_cents=case when p_action='return_deposit' then deposit_cents-p_cents else returned_cents end,
   resolution_note=case when p_action='return_deposit' then v_note else resolution_note end
 where id=b.id returning * into b;
 insert into private.ride_rental_events(booking_id,actor_id,operation_key,action,from_state,to_state,data) values(b.id,v_uid,p_key,p_action,v_from,v_to,v_data);
 perform private.audit('ride.rental_'||p_action,'ride_rental_bookings',b.id::text,jsonb_build_object('from',v_from,'to',v_to,'cents',p_cents,'environment',v_env));
 return private.ride_rental_booking_view(b);
end $$;

revoke all on function private.ride_rental_taken(uuid),private.ride_rental_at_pickup(tstzrange),private.ride_rental_offer_issue(private.ride_rental_offers),
 private.ride_rental_partner_view(private.ride_rental_partners),private.ride_rental_offer_view(private.ride_rental_offers),
 private.ride_rental_receipt_view(private.ride_rental_bookings),private.ride_rental_booking_view(private.ride_rental_bookings),
 private.ride_rental_replay(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated,service_role;
revoke all on function public.ride_rental_offers(text),public.ride_book_rental(uuid,int,uuid),public.ride_my_rentals(),
 public.ride_contest_rental_damage(uuid,text,uuid),public.ride_rental_receipt(uuid),public.admin_ride_rentals(),
 public.admin_save_ride_rental_partner(uuid,text,text,text,text,int,timestamptz,boolean),
 public.admin_save_ride_rental_offer(uuid,uuid,text,text,text,timestamptz,timestamptz,int,int,int,text,text,int,boolean),
 public.admin_advance_ride_rental(uuid,text,uuid,int,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.ride_rental_offers(text),public.ride_book_rental(uuid,int,uuid),public.ride_my_rentals(),
 public.ride_contest_rental_damage(uuid,text,uuid),public.ride_rental_receipt(uuid),public.admin_ride_rentals(),
 public.admin_save_ride_rental_partner(uuid,text,text,text,text,int,timestamptz,boolean),
 public.admin_save_ride_rental_offer(uuid,uuid,text,text,text,timestamptz,timestamptz,int,int,int,text,text,int,boolean),
 public.admin_advance_ride_rental(uuid,text,uuid,int,text,boolean) to authenticated;
