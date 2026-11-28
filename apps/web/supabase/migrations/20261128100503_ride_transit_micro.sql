-- O17 stage 6 completion · PAR-607: public transit and micromobility, as a rehearsal only.
-- Licensed line information comes first: lines with their operator, data licence reference
-- and validity, stops with accessibility, walking connections between stops and recorded
-- line interruptions. The information query is read-only: it takes area labels (never a
-- position), writes nothing and charges nothing. Information never enables a sale: a ticket,
-- a bike or scooter unlock and a boat ticket each need their own authorization row, a
-- responsible operator with a contract for that kind and inventory in the operator's area.
-- Such a request stays pending until the operator confirms it through a service-only RPC
-- with its confirmation reference; the amount the operator states is recorded, while this
-- product moves no money (charged_cents is pinned to zero). End of use is recorded.
-- Simulation gets fictitious registry rows and a fictitious pilot row; live stays in inventory.

create function private.ride_transit_rehearsal_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p ~* '^\s*(fict[ií]cio|ensaio)',true)
$$;
create table private.ride_transit_operators(
 id uuid primary key,environment text not null references private.ride_network(environment),
 name text not null check(length(trim(name)) between 1 and 80),contract_ref text not null check(length(trim(contract_ref)) between 1 and 160),
 kinds text[] not null check(cardinality(kinds) between 1 and 5
   and kinds <@ array['transit_info','transit_ticket','bike','scooter','boat']),
 valid_until timestamptz not null,enabled boolean not null default false,unique(environment,name),
 constraint ride_transit_operators_live_evidence check(environment<>'live' or not enabled
   or (isfinite(valid_until) and not private.ride_transit_rehearsal_ref(contract_ref)))
);
create table private.ride_transit_lines(
 id uuid primary key,environment text not null references private.ride_network(environment),
 operator_id uuid not null references private.ride_transit_operators(id),
 code text not null check(code ~ '^[[:alnum:]_.-]{1,20}$'),name text not null check(length(trim(name)) between 1 and 80),
 kind text not null check(kind in ('bus','metro','train','boat')),
 licence_ref text not null check(length(trim(licence_ref)) between 1 and 160),licence_until timestamptz not null,
 enabled boolean not null default false,unique(environment,operator_id,code),
 constraint ride_transit_lines_live_evidence check(environment<>'live' or not enabled
   or (isfinite(licence_until) and not private.ride_transit_rehearsal_ref(licence_ref)))
);
create table private.ride_transit_stops(
 line_id uuid not null references private.ride_transit_lines(id) on delete cascade,seq smallint not null check(seq between 1 and 40),
 area text not null check(length(trim(area)) between 1 and 120),name text not null check(length(trim(name)) between 1 and 80),
 accessible boolean not null,access_note text check(access_note is null or length(trim(access_note)) between 1 and 120),
 primary key(line_id,seq)
);
-- A walk between stops of two lines; it serves both directions.
create table private.ride_transit_connections(
 from_line uuid not null,from_seq smallint not null,to_line uuid not null,to_seq smallint not null,
 walk_minutes smallint not null check(walk_minutes between 1 and 30),step_free boolean not null,
 note text check(note is null or length(trim(note)) between 1 and 120),
 primary key(from_line,from_seq,to_line,to_seq),check(from_line<>to_line),
 foreign key(from_line,from_seq) references private.ride_transit_stops(line_id,seq) on delete cascade,
 foreign key(to_line,to_seq) references private.ride_transit_stops(line_id,seq) on delete cascade
);
create table private.ride_transit_interruptions(
 id uuid primary key,line_id uuid not null references private.ride_transit_lines(id) on delete cascade,
 period tstzrange not null check(not isempty(period) and not lower_inf(period) and not upper_inf(period)
   and upper(period)-lower(period)<=interval '90 days'),
 reason text not null check(reason in ('works','incident','strike','weather','other')),
 note text not null check(length(trim(note)) between 1 and 200),
 recorded_by uuid references private.ride_subjects(id),recorded_at timestamptz not null default now()
);
create index ride_transit_interruptions_line on private.ride_transit_interruptions(line_id,upper(period));
-- Units the operator can serve at the same time in one of its areas, per kind.
create table private.ride_transit_inventory(
 operator_id uuid not null references private.ride_transit_operators(id),
 area text not null check(length(trim(area)) between 1 and 120),
 kind text not null check(kind in ('transit_ticket','bike','scooter','boat')),
 units int not null check(units between 0 and 10000),evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 160),
 valid_until timestamptz not null,environment text not null references private.ride_network(environment),
 primary key(operator_id,area,kind),
 constraint ride_transit_inventory_live_evidence check(environment<>'live' or units=0
   or (isfinite(valid_until) and not private.ride_transit_rehearsal_ref(evidence_ref)))
);
-- A ticket, an unlock or a boat ticket. Pending until the responsible operator answers.
create table private.ride_transit_requests(
 id uuid primary key default gen_random_uuid(),environment text not null references private.ride_network(environment),
 market text not null,passenger_id uuid not null references private.ride_subjects(id),operation_key uuid not null,
 kind text not null check(kind in ('transit_ticket','bike','scooter','boat')),
 operator_id uuid not null references private.ride_transit_operators(id),area text not null check(length(trim(area)) between 1 and 120),
 line_id uuid references private.ride_transit_lines(id),authorization_ref text not null,
 status text not null default 'pending' check(status in ('pending','confirmed','in_use','declined','cancelled','ended')),
 created_at timestamptz not null default now(),expires_at timestamptz not null,
 confirmation_ref text check(confirmation_ref is null or confirmation_ref ~ '^[[:alnum:]_.:/-]{3,100}$'),confirmed_at timestamptz,
 stated_cents int check(stated_cents between 0 and 10000000),charged_cents int not null default 0 check(charged_cents=0),
 -- The amount stated at confirmation; stated_cents may later become the operator's final amount, once.
 confirmed_cents int check(confirmed_cents between 0 and 10000000),operator_final boolean not null default false,
 started_at timestamptz,ended_at timestamptz,ended_by text check(ended_by in ('passenger','operator')),
 decline_reason text check(decline_reason in ('no_unit','area_closed','operator_refused','other')),closed_at timestamptz,
 unique(passenger_id,operation_key),
 check((kind in ('bike','scooter'))=(line_id is null)),
 check((status in ('confirmed','in_use','ended'))=(confirmation_ref is not null and confirmed_at is not null and stated_cents is not null
   and confirmed_cents is not null)),check(not operator_final or status='ended'),
 check((status='ended')=(ended_at is not null and ended_by is not null)),check((status='declined')=(decline_reason is not null))
);
create index ride_transit_requests_passenger on private.ride_transit_requests(passenger_id,created_at desc);
create index ride_transit_requests_open on private.ride_transit_requests(operator_id,area,kind) where status in ('pending','confirmed','in_use');
do $$ declare t text; begin
 foreach t in array array['ride_transit_operators','ride_transit_lines','ride_transit_stops','ride_transit_connections',
   'ride_transit_interruptions','ride_transit_inventory','ride_transit_requests'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- The flows exist; the rehearsal market alone gets a fictitious pilot row. Live keeps its inventory row.
update private.ride_modalities set operational=true,flow=case when code in ('bike','scooter') then 'micro' else code end
 where code in ('transit_info','transit_ticket','bike','scooter','boat');
update private.ride_market_modalities set status='pilot',authorization_ref='ficticio-o17-e6c',valid_until='infinity',
 note='Ensaio com dados fictícios, sem operação real. '||case modality when 'transit_info' then 'Exige licença dos dados de linhas do operador.'
   when 'transit_ticket' then 'A venda de bilhete exige contrato e confirmação do operador.'
   when 'boat' then 'Exige operador fluvial, bilhete e embarque acessível.' else 'Exige inventário, operador responsável e área de operação.' end
 where environment='simulation' and modality in ('transit_info','transit_ticket','bike','scooter','boat');

-- Fictitious rehearsal registry, only when the rehearsal areas exist.
do $$
declare v_op uuid:=md5('o17-e6c:operadora')::uuid; l1 uuid:=md5('o17-e6c:linha-e1')::uuid; l2 uuid:=md5('o17-e6c:linha-e2')::uuid;
 l3 uuid:=md5('o17-e6c:travessia-b1')::uuid;
begin
 if (select count(*) from private.ride_market_areas where environment='simulation'
     and area in ('Saúde','Vila Mariana','Jabaquara','Terminal de ensaio'))<4 then return; end if;
 insert into private.ride_transit_operators(id,environment,name,contract_ref,kinds,valid_until,enabled)
  values(v_op,'simulation','Operadora fictícia de ensaio','ficticio-o17-e6c-contrato',
   array['transit_info','transit_ticket','bike','scooter','boat'],'infinity',true);
 insert into private.ride_transit_lines(id,environment,operator_id,code,name,kind,licence_ref,licence_until,enabled) values
  (l1,'simulation',v_op,'E1','Linha fictícia Saúde–Jabaquara','bus','ficticio-o17-e6c-licenca','infinity',true),
  (l2,'simulation',v_op,'E2','Linha fictícia Vila Mariana–Terminal','metro','ficticio-o17-e6c-licenca','infinity',true),
  (l3,'simulation',v_op,'B1','Travessia fictícia','boat','ficticio-o17-e6c-licenca','infinity',true);
 insert into private.ride_transit_stops(line_id,seq,area,name,accessible,access_note) values
  (l1,1,'Saúde','Ponto Saúde',true,'Piso tátil e plataforma no nível do ônibus'),
  (l1,2,'Vila Mariana','Ponto Vila Mariana',true,'Rampa de acesso'),
  (l1,3,'Jabaquara','Ponto Jabaquara',false,'Plataforma com degrau'),
  (l2,1,'Vila Mariana','Estação Vila Mariana',true,'Elevador'),
  (l2,2,'Terminal de ensaio','Estação Terminal',true,'Elevador'),
  (l3,1,'Terminal de ensaio','Cais Terminal',true,'Embarque com rampa'),
  (l3,2,'Jabaquara','Cais Jabaquara',true,'Embarque com rampa');
 insert into private.ride_transit_connections(from_line,from_seq,to_line,to_seq,walk_minutes,step_free,note)
  values(l1,2,l2,1,4,true,'Passagem coberta sem degraus');
 insert into private.ride_transit_inventory(operator_id,area,kind,units,evidence_ref,valid_until,environment) values
  (v_op,'Saúde','bike',5,'ficticio-o17-e6c','infinity','simulation'),(v_op,'Saúde','scooter',3,'ficticio-o17-e6c','infinity','simulation'),
  (v_op,'Saúde','transit_ticket',50,'ficticio-o17-e6c','infinity','simulation'),
  (v_op,'Terminal de ensaio','boat',20,'ficticio-o17-e6c','infinity','simulation');
end $$;

-- ── Information ──
-- A line usable at p_at: enabled, licensed data still valid, operator enabled and licensed for information.
create function private.ride_transit_line_ok(p_env text,p_line uuid,p_at timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from private.ride_transit_lines l join private.ride_transit_operators o on o.id=l.operator_id
   where l.id=p_line and l.environment=p_env and l.enabled and l.licence_until>=p_at and o.enabled and o.valid_until>=p_at
     and 'transit_info'=any(o.kinds))
$$;
create function private.ride_transit_stop_view(s private.ride_transit_stops) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('seq',s.seq,'area',s.area,'name',s.name,'accessible',s.accessible,'access_note',s.access_note)
$$;
-- One ride on one line between two of its stops, with the interruptions in force at p_at.
create function private.ride_transit_leg(p_line uuid,p_from smallint,p_to smallint,p_at timestamptz) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('line_id',l.id,'code',l.code,'name',l.name,'kind',l.kind,'operator',o.name,
   'licence_ref',l.licence_ref,'licence_until',case when isfinite(l.licence_until) then l.licence_until end,
   'from',private.ride_transit_stop_view(a),'to',private.ride_transit_stop_view(b),'stops',abs(b.seq-a.seq),
   'accessible',a.accessible and b.accessible,
   'interruptions',coalesce((select jsonb_agg(jsonb_build_object('reason',i.reason,'note',i.note,'from',lower(i.period),'until',upper(i.period))
      order by lower(i.period),i.id) from private.ride_transit_interruptions i where i.line_id=l.id and i.period @> p_at),'[]'))
 from private.ride_transit_lines l join private.ride_transit_operators o on o.id=l.operator_id
 join private.ride_transit_stops a on a.line_id=l.id and a.seq=p_from join private.ride_transit_stops b on b.line_id=l.id and b.seq=p_to
 where l.id=p_line
$$;
-- Read-only by declaration (stable): no table is written, nothing is charged, and the
-- query takes two area labels, never a position. Direct rides and one walking connection.
create function public.ride_transit_info(p_origin text,p_destination text,p_at timestamptz default null,p_accessible_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env(); v_at timestamptz:=coalesce(p_at,now());
begin
 if p_origin is null or p_destination is null or length(trim(p_origin)) not between 1 and 120 or length(trim(p_destination)) not between 1 and 120
   or p_origin=p_destination or v_at<now()-interval '1 hour' or v_at>now()+interval '30 days' then raise exception 'invalid_input'; end if;
 if private.ride_modality_issue(v_env,'transit_info',p_origin,p_destination,v_at,v_at) is not null then raise exception 'ride_modality_unavailable'; end if;
 return jsonb_build_object('simulation',v_env='simulation','origin',p_origin,'destination',p_destination,'at',v_at,
  'accessible_only',coalesce(p_accessible_only,false),
  -- Information never sells: the ticket answer reads its own authorization row.
  'ticket_sale',private.ride_modality_issue(v_env,'transit_ticket',p_origin,p_origin,v_at,v_at) is null,
  'options',coalesce((select jsonb_agg(o.option||jsonb_build_object('accessible',o.accessible,'interrupted',o.interrupted) order by o.interrupted,not o.accessible,o.legs,o.stops,o.walk) from (
     select x.option,x.interrupted,x.accessible,x.legs,x.stops,x.walk from (
       select r.option,r.legs,r.stops,r.walk,
         exists(select from jsonb_array_elements(r.option->'legs') g where jsonb_array_length(g->'interruptions')>0) as interrupted,
         not exists(select from jsonb_array_elements(r.option->'legs') g where not (g->>'accessible')::boolean)
           and coalesce((r.option->'walk'->>'step_free')::boolean,true) as accessible
       from (
         select jsonb_build_object('legs',jsonb_build_array(private.ride_transit_leg(a.line_id,a.seq,b.seq,v_at)),'walk',null) as option,
           1 as legs,abs(b.seq-a.seq) as stops,0 as walk
         from private.ride_transit_stops a join private.ride_transit_stops b on b.line_id=a.line_id and b.seq<>a.seq
         where a.area=p_origin and b.area=p_destination and private.ride_transit_line_ok(v_env,a.line_id,v_at)
         union all
         select jsonb_build_object('legs',jsonb_build_array(private.ride_transit_leg(a.line_id,a.seq,x.seq,v_at),
             private.ride_transit_leg(y.line_id,y.seq,b.seq,v_at)),
           'walk',jsonb_build_object('minutes',c.walk_minutes,'step_free',c.step_free,'note',c.note,'from',x.name,'to',y.name)),
           2,abs(x.seq-a.seq)+abs(b.seq-y.seq),c.walk_minutes
         from private.ride_transit_stops a join private.ride_transit_stops x on x.line_id=a.line_id and x.seq<>a.seq
         join private.ride_transit_connections c on (c.from_line,c.from_seq)=(x.line_id,x.seq) or (c.to_line,c.to_seq)=(x.line_id,x.seq)
         join private.ride_transit_stops y on (c.from_line=x.line_id and c.from_seq=x.seq and y.line_id=c.to_line and y.seq=c.to_seq)
           or (c.to_line=x.line_id and c.to_seq=x.seq and y.line_id=c.from_line and y.seq=c.from_seq)
         join private.ride_transit_stops b on b.line_id=y.line_id and b.seq<>y.seq
         where a.area=p_origin and b.area=p_destination and x.area<>p_origin and y.line_id<>a.line_id
           and private.ride_transit_line_ok(v_env,a.line_id,v_at) and private.ride_transit_line_ok(v_env,y.line_id,v_at)
           and not exists(select from private.ride_transit_stops d where d.line_id=a.line_id and d.area=p_destination)) r) x
     where not coalesce(p_accessible_only,false) or x.accessible
     order by x.interrupted,not x.accessible,x.legs,x.stops,x.walk limit 10) o),'[]'));
end $$;

-- ── Ticket, unlock and boat requests ──
create function private.ride_transit_status(r private.ride_transit_requests) returns text language sql stable set search_path='' as $$
 select case when r.status='pending' and r.expires_at<=now() then 'expired' else r.status end
$$;
create function private.ride_transit_request_view(r private.ride_transit_requests) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',r.id,'kind',r.kind,'status',private.ride_transit_status(r),'area',r.area,
   'operator_id',r.operator_id,'operator',(select o.name from private.ride_transit_operators o where o.id=r.operator_id),
   'line',(select jsonb_build_object('id',l.id,'code',l.code,'name',l.name,'kind',l.kind) from private.ride_transit_lines l where l.id=r.line_id),
   'created_at',r.created_at,'expires_at',r.expires_at,'confirmation_ref',r.confirmation_ref,'confirmed_at',r.confirmed_at,
   'stated_cents',r.stated_cents,'confirmed_cents',r.confirmed_cents,'final_stated',r.operator_final,'charged_cents',r.charged_cents,'started_at',r.started_at,'ended_at',r.ended_at,'ended_by',r.ended_by,
   'decline_reason',r.decline_reason,'simulation',r.environment='simulation')
$$;
-- Requests that still hold a unit: pending and not expired, confirmed or in use.
create function private.ride_transit_taken(p_operator uuid,p_area text,p_kind text) returns int language sql stable security definer set search_path='' as $$
 select count(*)::int from private.ride_transit_requests r where r.operator_id=p_operator and r.area=p_area and r.kind=p_kind
   and (r.status in ('confirmed','in_use') or (r.status='pending' and r.expires_at>now()))
$$;
-- What can be asked in one area: the reason of each kind, the operators with free units and the lines that stop there.
create function public.ride_transit_options(p_area text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 if p_area is null or length(trim(p_area)) not between 1 and 120 then raise exception 'invalid_input'; end if;
 return jsonb_build_object('simulation',v_env='simulation','area',p_area,
  'kinds',(select jsonb_object_agg(k,private.ride_modality_issue(v_env,k,p_area,p_area,now(),now()))
    from unnest(array['transit_ticket','bike','scooter','boat']) k),
  'units',coalesce((select jsonb_agg(jsonb_build_object('operator_id',o.id,'operator',o.name,'kind',i.kind,'units',i.units,
      'free',greatest(i.units-private.ride_transit_taken(o.id,i.area,i.kind),0)) order by i.kind,o.name,o.id)
    from private.ride_transit_inventory i join private.ride_transit_operators o on o.id=i.operator_id
    where i.environment=v_env and i.area=p_area and i.valid_until>now() and o.enabled and o.valid_until>now() and i.kind=any(o.kinds)),'[]'),
  'lines',coalesce((select jsonb_agg(jsonb_build_object('id',l.id,'code',l.code,'name',l.name,'kind',l.kind,'operator_id',l.operator_id)
      order by l.code,l.id)
    from private.ride_transit_lines l where l.environment=v_env and l.enabled
      and exists(select from private.ride_transit_stops s where s.line_id=l.id and s.area=p_area)),'[]'));
end $$;
create function public.ride_transit_request(p_key uuid,p_kind text,p_operator uuid,p_area text,p_line uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env(); r private.ride_transit_requests;
 o private.ride_transit_operators; i private.ride_transit_inventory; v_ref text; k private.ride_markets;
begin
 if p_key is null or p_kind is null or p_kind not in ('transit_ticket','bike','scooter','boat') or p_operator is null
   or p_area is null or length(trim(p_area)) not between 1 and 120 or ((p_kind in ('bike','scooter'))<>(p_line is null)) then
   raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into r from private.ride_transit_requests where passenger_id=v_uid and operation_key=p_key;
 if found then
   if (r.environment,r.kind,r.operator_id,r.area,r.line_id) is distinct from (v_env,p_kind,p_operator,p_area,p_line) then
     raise exception 'idempotency_conflict'; end if;
   return private.ride_transit_request_view(r)||jsonb_build_object('replayed',true);
 end if;
 perform private.require_ride_modality(p_kind,p_area,p_area,now(),now());
 -- One open request per kind: calls of the same passenger with other keys queue here before the check.
 perform pg_advisory_xact_lock(hashtextextended('ride_transit_passenger:'||v_uid::text||':'||p_kind,0));
 select * into o from private.ride_transit_operators where id=p_operator and environment=v_env and enabled and valid_until>now() and p_kind=any(kinds);
 if not found then raise exception 'ride_transit_unit_unavailable'; end if;
 if p_line is not null and not exists(select from private.ride_transit_lines l where l.id=p_line and l.environment=v_env and l.enabled
    and l.operator_id=o.id and (l.kind='boat')=(p_kind='boat') and exists(select from private.ride_transit_stops s where s.line_id=l.id and s.area=p_area)) then
   raise exception 'invalid_input'; end if;
 if exists(select from private.ride_transit_requests x where x.passenger_id=v_uid and x.environment=v_env and x.kind=p_kind
    and (x.status in ('confirmed','in_use') or (x.status='pending' and x.expires_at>now()))) then raise exception 'ride_transit_request_open'; end if;
 select * into i from private.ride_transit_inventory where operator_id=o.id and area=p_area and kind=p_kind and environment=v_env and valid_until>now() for update;
 if not found or i.units<=private.ride_transit_taken(o.id,p_area,p_kind) then raise exception 'ride_transit_unit_unavailable'; end if;
 k:=private.ride_market_for(v_env,p_area,p_area);
 select a.authorization_ref into strict v_ref from private.ride_market_modalities a where a.environment=v_env and a.market=k.code and a.modality=p_kind;
 insert into private.ride_transit_requests(environment,market,passenger_id,operation_key,kind,operator_id,area,line_id,authorization_ref,expires_at)
 values(v_env,k.code,v_uid,p_key,p_kind,o.id,p_area,p_line,v_ref,now()+interval '15 minutes') returning * into r;
 return private.ride_transit_request_view(r)||jsonb_build_object('replayed',false);
end $$;
create function public.ride_transit_requests() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); v_env text:=private.ride_env();
begin
 return coalesce((select jsonb_agg(private.ride_transit_request_view(r) order by r.created_at desc,r.id)
   from (select x.* from private.ride_transit_requests x where x.passenger_id=v_uid and x.environment=v_env
     order by x.created_at desc,x.id limit 20) r),'[]');
end $$;
-- The passenger gives up a request that is still pending; a replay answers the same row.
create function public.ride_transit_cancel(p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); r private.ride_transit_requests;
begin
 select * into r from private.ride_transit_requests where id=p_request and passenger_id=v_uid and environment=private.ride_env() for update;
 if not found then raise exception 'not_allowed'; end if;
 if r.status='cancelled' then return private.ride_transit_request_view(r); end if;
 if r.status<>'pending' then raise exception 'ride_transit_request_closed'; end if;
 update private.ride_transit_requests set status='cancelled',closed_at=now() where id=r.id returning * into r;
 return private.ride_transit_request_view(r);
end $$;
-- End of use, recorded by the passenger. The amount stays the one the operator stated.
create function public.ride_transit_end_use(p_request uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.require_ride_feature('module'); r private.ride_transit_requests;
begin
 select * into r from private.ride_transit_requests where id=p_request and passenger_id=v_uid and environment=private.ride_env() for update;
 if not found then raise exception 'not_allowed'; end if;
 if r.status='ended' then return private.ride_transit_request_view(r); end if;
 if r.status not in ('confirmed','in_use') then raise exception 'ride_transit_request_closed'; end if;
 update private.ride_transit_requests set status='ended',ended_at=now(),ended_by='passenger',closed_at=now() where id=r.id returning * into r;
 return private.ride_transit_request_view(r);
end $$;

-- ── Operator answers (service role only) ──
create function private.ride_transit_operator_row(p_request uuid,p_operator uuid) returns private.ride_transit_requests
language plpgsql security definer set search_path='' as $$
declare r private.ride_transit_requests;
begin
 if p_request is null or p_operator is null then raise exception 'invalid_input'; end if;
 select * into r from private.ride_transit_requests where id=p_request for update;
 if not found or r.operator_id<>p_operator then raise exception 'not_allowed'; end if;
 return r;
end $$;
-- The responsible operator confirms with its own reference and states the amount it charges
-- on its side. A bike or scooter is unlocked (in use); a ticket is issued (confirmed). The
-- operator must still be enabled, under contract for the kind, with valid inventory in the area
-- (and the line still enabled), exactly as when the passenger asked.
create function public.ride_transit_operator_confirm(p_request uuid,p_operator uuid,p_confirmation_ref text,p_stated_cents int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r private.ride_transit_requests:=private.ride_transit_operator_row(p_request,p_operator);
begin
 if p_confirmation_ref is null or p_confirmation_ref !~ '^[[:alnum:]_.:/-]{3,100}$' or p_stated_cents is null
   or p_stated_cents not between 0 and 10000000 then raise exception 'invalid_input'; end if;
 if r.status in ('confirmed','in_use','ended') then
   if (r.confirmation_ref,r.confirmed_cents)<>(p_confirmation_ref,p_stated_cents) then raise exception 'idempotency_conflict'; end if;
   return private.ride_transit_request_view(r)||jsonb_build_object('replayed',true);
 end if;
 if r.status<>'pending' then raise exception 'ride_transit_request_closed'; end if;
 if r.expires_at<=now() then raise exception 'ride_transit_request_expired'; end if;
 if private.ride_modality_issue(r.environment,r.kind,r.area,r.area,now(),now()) is not null then raise exception 'ride_modality_unavailable'; end if;
 if not exists(select from private.ride_transit_operators o where o.id=r.operator_id and o.environment=r.environment and o.enabled
      and o.valid_until>now() and r.kind=any(o.kinds))
    or not exists(select from private.ride_transit_inventory i where i.operator_id=r.operator_id and i.area=r.area and i.kind=r.kind
      and i.environment=r.environment and i.valid_until>now() and i.units>0)
    or (r.line_id is not null and not exists(select from private.ride_transit_lines l where l.id=r.line_id and l.enabled and l.operator_id=r.operator_id)) then
   raise exception 'ride_transit_unit_unavailable'; end if;
 update private.ride_transit_requests set status=case when kind in ('bike','scooter') then 'in_use' else 'confirmed' end,
   confirmation_ref=p_confirmation_ref,stated_cents=p_stated_cents,confirmed_cents=p_stated_cents,confirmed_at=now(),
   started_at=case when kind in ('bike','scooter') then now() end where id=r.id returning * into r;
 perform private.audit('ride.transit_confirmed','ride_transit_requests',r.id::text,jsonb_build_object('operator',r.operator_id,
   'kind',r.kind,'reference',r.confirmation_ref,'stated_cents',r.stated_cents,'environment',r.environment));
 return private.ride_transit_request_view(r)||jsonb_build_object('replayed',false);
end $$;
create function public.ride_transit_operator_decline(p_request uuid,p_operator uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r private.ride_transit_requests:=private.ride_transit_operator_row(p_request,p_operator);
begin
 if p_reason is null or p_reason not in ('no_unit','area_closed','operator_refused','other') then raise exception 'invalid_input'; end if;
 if r.status='declined' then
   if r.decline_reason<>p_reason then raise exception 'idempotency_conflict'; end if;
   return private.ride_transit_request_view(r);
 end if;
 if r.status<>'pending' then raise exception 'ride_transit_request_closed'; end if;
 update private.ride_transit_requests set status='declined',decline_reason=p_reason,closed_at=now() where id=r.id returning * into r;
 perform private.audit('ride.transit_declined','ride_transit_requests',r.id::text,jsonb_build_object('operator',r.operator_id,
   'kind',r.kind,'reason',r.decline_reason,'environment',r.environment));
 return private.ride_transit_request_view(r);
end $$;
-- The operator records the end of use (a returned bike, a used ticket), optionally with its final
-- amount. When the passenger ended first, the operator may still record its final amount once.
-- Every change of the amount is audited with the amount it replaces.
create function public.ride_transit_operator_end(p_request uuid,p_operator uuid,p_stated_cents int default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r private.ride_transit_requests:=private.ride_transit_operator_row(p_request,p_operator); v_old int:=r.stated_cents;
begin
 if p_stated_cents is not null and p_stated_cents not between 0 and 10000000 then raise exception 'invalid_input'; end if;
 if r.status='ended' then
   if p_stated_cents is null or (r.operator_final and p_stated_cents=r.stated_cents) then return private.ride_transit_request_view(r); end if;
   if r.operator_final then raise exception 'idempotency_conflict'; end if;
   update private.ride_transit_requests set stated_cents=p_stated_cents,operator_final=true where id=r.id returning * into r;
 else
   if r.status not in ('confirmed','in_use') then raise exception 'ride_transit_request_closed'; end if;
   update private.ride_transit_requests set status='ended',ended_at=now(),ended_by='operator',closed_at=now(),
     stated_cents=coalesce(p_stated_cents,stated_cents),operator_final=p_stated_cents is not null where id=r.id returning * into r;
 end if;
 perform private.audit('ride.transit_ended','ride_transit_requests',r.id::text,jsonb_build_object('operator',r.operator_id,'kind',r.kind,
   'ended_by',r.ended_by,'previous_cents',v_old,'stated_cents',r.stated_cents,'final',r.operator_final,'environment',r.environment));
 return private.ride_transit_request_view(r);
end $$;

-- ── Registry (finance administrators, audited) ──
create function private.ride_transit_line_view(l private.ride_transit_lines) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',l.id,'operator_id',l.operator_id,'code',l.code,'name',l.name,'kind',l.kind,'licence_ref',l.licence_ref,
   'licence_until',private.ride_registry_until(l.licence_until),'enabled',l.enabled,
   'stops',coalesce((select jsonb_agg(private.ride_transit_stop_view(s) order by s.seq) from private.ride_transit_stops s where s.line_id=l.id),'[]'))
$$;
create function private.ride_transit_interruption_view(i private.ride_transit_interruptions) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',i.id,'line_id',i.line_id,'from',lower(i.period),'until',upper(i.period),'reason',i.reason,'note',i.note,
   'active',i.period @> now(),'recorded_at',i.recorded_at)
$$;
create function public.admin_ride_transit_registry() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  'operators',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name,'contract_ref',o.contract_ref,'kinds',to_jsonb(o.kinds),
      'valid_until',private.ride_registry_until(o.valid_until),'enabled',o.enabled) order by o.name,o.id)
    from private.ride_transit_operators o where o.environment=v_env),'[]'),
  'lines',coalesce((select jsonb_agg(private.ride_transit_line_view(l) order by l.code,l.id) from (select x.* from private.ride_transit_lines x
    where x.environment=v_env order by x.code,x.id limit 200) l),'[]'),
  'connections',coalesce((select jsonb_agg(jsonb_build_object('from_line',c.from_line,'from_seq',c.from_seq,'to_line',c.to_line,'to_seq',c.to_seq,
      'walk_minutes',c.walk_minutes,'step_free',c.step_free,'note',c.note) order by c.from_line,c.from_seq,c.to_line,c.to_seq)
    from private.ride_transit_connections c join private.ride_transit_lines l on l.id=c.from_line where l.environment=v_env),'[]'),
  'interruptions',coalesce((select jsonb_agg(private.ride_transit_interruption_view(i) order by lower(i.period) desc,i.id) from (
    select x.* from private.ride_transit_interruptions x join private.ride_transit_lines l on l.id=x.line_id
    where l.environment=v_env and upper(x.period)>now()-interval '7 days' order by lower(x.period) desc,x.id limit 100) i),'[]'),
  'inventory',coalesce((select jsonb_agg(jsonb_build_object('operator_id',i.operator_id,'area',i.area,'kind',i.kind,'units',i.units,
      'taken',private.ride_transit_taken(i.operator_id,i.area,i.kind),'evidence_ref',i.evidence_ref,
      'valid_until',private.ride_registry_until(i.valid_until)) order by i.area,i.kind,i.operator_id)
    from private.ride_transit_inventory i where i.environment=v_env),'[]'));
end $$;
create function public.admin_save_ride_transit_operator(p_id uuid,p_name text,p_contract_ref text,p_kinds text[],p_valid_until timestamptz,p_enabled boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_transit_operators; n private.ride_transit_operators;
 v_name text:=trim(p_name); v_ref text:=trim(p_contract_ref); v_kinds text[];
begin
 v_kinds:=array(select distinct k from unnest(p_kinds) k order by k);
 if p_id is null or not private.ride_registry_text(v_name,80) or not private.ride_registry_text(v_ref,160) or p_kinds is null
   or cardinality(v_kinds) not between 1 and 5 or not v_kinds <@ array['transit_info','transit_ticket','bike','scooter','boat']
   or p_valid_until is null or p_enabled is null then raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_ref],p_valid_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_transit_operators where id=p_id for update;
 if found and o.environment<>v_env then raise exception 'idempotency_conflict'; end if;
 if exists(select from private.ride_transit_operators x where x.environment=v_env and x.name=v_name and x.id<>p_id) then raise exception 'ride_registry_duplicate'; end if;
 insert into private.ride_transit_operators(id,environment,name,contract_ref,kinds,valid_until,enabled)
 values(p_id,v_env,v_name,v_ref,v_kinds,p_valid_until,p_enabled)
 on conflict(id) do update set name=excluded.name,contract_ref=excluded.contract_ref,kinds=excluded.kinds,valid_until=excluded.valid_until,
   enabled=excluded.enabled returning * into n;
 if o is distinct from n then
   perform private.audit('ride.transit_operator_saved','ride_transit_operators',n.id::text,jsonb_build_object('created',o.id is null,
     'name',v_name,'contract',v_ref,'kinds',v_kinds,'until',p_valid_until,'enabled',p_enabled,'environment',v_env));
 end if;
 return jsonb_build_object('id',n.id,'name',n.name,'contract_ref',n.contract_ref,'kinds',to_jsonb(n.kinds),
   'valid_until',private.ride_registry_until(n.valid_until),'enabled',n.enabled);
end $$;
-- A line with its full list of stops in order: [{area,name,accessible,access_note}].
create function public.admin_save_ride_transit_line(p_id uuid,p_operator uuid,p_code text,p_name text,p_kind text,p_licence_ref text,
 p_licence_until timestamptz,p_enabled boolean,p_stops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_transit_lines; n private.ride_transit_lines; v_before jsonb; v_after jsonb;
 v_code text:=trim(p_code); v_name text:=trim(p_name); v_ref text:=trim(p_licence_ref); v_count int;
begin
 if p_id is null or p_operator is null or v_code is null or v_code !~ '^[[:alnum:]_.-]{1,20}$' or not private.ride_registry_text(v_name,80)
   or p_kind is null or p_kind not in ('bus','metro','train','boat') or not private.ride_registry_text(v_ref,160)
   or p_licence_until is null or p_enabled is null or jsonb_typeof(p_stops) is distinct from 'array'
   or jsonb_array_length(p_stops) not between 2 and 40
   or exists(select from jsonb_array_elements(p_stops) e where jsonb_typeof(e)<>'object' or jsonb_typeof(e->'accessible') is distinct from 'boolean'
     or jsonb_typeof(e->'area') is distinct from 'string' or jsonb_typeof(e->'name') is distinct from 'string'
     or not private.ride_registry_area(v_env,trim(e->>'area')) or not private.ride_registry_text(e->>'name',80)
     or (e ? 'access_note' and jsonb_typeof(e->'access_note')<>'null' and not private.ride_registry_text(e->>'access_note',120)))
   or not exists(select from private.ride_transit_operators x where x.id=p_operator and x.environment=v_env and 'transit_info'=any(x.kinds)) then
   raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_enabled,array[v_ref],p_licence_until);
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_transit_lines where id=p_id for update;
 if found and (o.environment<>v_env or o.operator_id<>p_operator) then raise exception 'idempotency_conflict'; end if;
 if exists(select from private.ride_transit_lines x where x.environment=v_env and x.operator_id=p_operator and x.code=v_code and x.id<>p_id) then
   raise exception 'ride_registry_duplicate'; end if;
 v_before:=case when o.id is not null then private.ride_transit_line_view(o) end;
 insert into private.ride_transit_lines(id,environment,operator_id,code,name,kind,licence_ref,licence_until,enabled)
 values(p_id,v_env,p_operator,v_code,v_name,p_kind,v_ref,p_licence_until,p_enabled)
 on conflict(id) do update set code=excluded.code,name=excluded.name,kind=excluded.kind,licence_ref=excluded.licence_ref,
   licence_until=excluded.licence_until,enabled=excluded.enabled returning * into n;
 v_count:=jsonb_array_length(p_stops);
 delete from private.ride_transit_stops where line_id=n.id and seq>v_count;
 insert into private.ride_transit_stops(line_id,seq,area,name,accessible,access_note)
 select n.id,e.i,trim(e.v->>'area'),trim(e.v->>'name'),(e.v->>'accessible')::boolean,nullif(trim(e.v->>'access_note'),'')
 from jsonb_array_elements(p_stops) with ordinality e(v,i)
 on conflict(line_id,seq) do update set area=excluded.area,name=excluded.name,accessible=excluded.accessible,access_note=excluded.access_note
 where (private.ride_transit_stops.area,private.ride_transit_stops.name,private.ride_transit_stops.accessible,private.ride_transit_stops.access_note)
   is distinct from (excluded.area,excluded.name,excluded.accessible,excluded.access_note);
 v_after:=private.ride_transit_line_view(n);
 if v_before is distinct from v_after then
   perform private.audit('ride.transit_line_saved','ride_transit_lines',n.id::text,jsonb_build_object('created',o.id is null,'line',v_after,'environment',v_env));
 end if;
 return v_after;
end $$;
create function public.admin_save_ride_transit_connection(p_from_line uuid,p_from_seq int,p_to_line uuid,p_to_seq int,p_walk_minutes int,
 p_step_free boolean,p_note text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_transit_connections; n private.ride_transit_connections; v_note text:=nullif(trim(p_note),'');
begin
 if p_from_line is null or p_to_line is null or p_from_line=p_to_line or p_from_seq is null or p_to_seq is null or p_walk_minutes is null
   or p_walk_minutes not between 1 and 30 or p_step_free is null or (v_note is not null and length(v_note)>120)
   or (select count(*) from private.ride_transit_stops s join private.ride_transit_lines l on l.id=s.line_id
       where l.environment=v_env and (s.line_id,s.seq) in ((p_from_line,p_from_seq),(p_to_line,p_to_seq)))<>2 then raise exception 'invalid_input'; end if;
 if exists(select from private.ride_transit_connections c where (c.from_line,c.from_seq,c.to_line,c.to_seq)=(p_to_line,p_to_seq,p_from_line,p_from_seq)) then
   raise exception 'ride_registry_duplicate'; end if;
 select * into o from private.ride_transit_connections where (from_line,from_seq,to_line,to_seq)=(p_from_line,p_from_seq,p_to_line,p_to_seq) for update;
 insert into private.ride_transit_connections(from_line,from_seq,to_line,to_seq,walk_minutes,step_free,note)
 values(p_from_line,p_from_seq,p_to_line,p_to_seq,p_walk_minutes,p_step_free,v_note)
 on conflict(from_line,from_seq,to_line,to_seq) do update set walk_minutes=excluded.walk_minutes,step_free=excluded.step_free,note=excluded.note
 returning * into n;
 if o is distinct from n then
   perform private.audit('ride.transit_connection_saved','ride_transit_connections',n.from_line::text||':'||n.from_seq||'>'||n.to_line::text||':'||n.to_seq,
     jsonb_build_object('created',o.from_line is null,'walk_minutes',n.walk_minutes,'step_free',n.step_free,'environment',v_env));
 end if;
 return jsonb_build_object('from_line',n.from_line,'from_seq',n.from_seq,'to_line',n.to_line,'to_seq',n.to_seq,
   'walk_minutes',n.walk_minutes,'step_free',n.step_free,'note',n.note);
end $$;
-- An interruption of a line; the same id with new times or text updates it (ending it early, for example).
create function public.admin_record_ride_transit_interruption(p_id uuid,p_line uuid,p_from timestamptz,p_until timestamptz,p_reason text,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_transit_interruptions; n private.ride_transit_interruptions; v_note text:=trim(p_note);
begin
 if p_id is null or p_line is null or p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until) or p_until<=p_from
   or p_until-p_from>interval '90 days' or p_from>now()+interval '180 days' or p_reason is null
   or p_reason not in ('works','incident','strike','weather','other') or not private.ride_registry_text(v_note,200)
   or not exists(select from private.ride_transit_lines l where l.id=p_line and l.environment=v_env) then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0));
 select * into o from private.ride_transit_interruptions where id=p_id for update;
 if found and o.line_id<>p_line then raise exception 'idempotency_conflict'; end if;
 if o.id is null and p_until<=now() then raise exception 'invalid_input'; end if;
 insert into private.ride_transit_interruptions(id,line_id,period,reason,note,recorded_by)
 values(p_id,p_line,tstzrange(p_from,p_until),p_reason,v_note,auth.uid())
 on conflict(id) do update set period=excluded.period,reason=excluded.reason,note=excluded.note returning * into n;
 if (o.period,o.reason,o.note) is distinct from (n.period,n.reason,n.note) then
   perform private.audit('ride.transit_interruption_saved','ride_transit_interruptions',n.id::text,jsonb_build_object('created',o.id is null,
     'line',p_line,'from',p_from,'until',p_until,'reason',p_reason,'environment',v_env));
 end if;
 return private.ride_transit_interruption_view(n);
end $$;
create function public.admin_save_ride_transit_inventory(p_operator uuid,p_area text,p_kind text,p_units int,p_evidence_ref text,p_valid_until timestamptz)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_transit_inventory; n private.ride_transit_inventory;
 v_area text:=trim(p_area); v_ref text:=trim(p_evidence_ref);
begin
 if p_operator is null or not private.ride_registry_area(v_env,v_area) or p_kind is null or p_kind not in ('transit_ticket','bike','scooter','boat')
   or p_units is null or p_units not between 0 and 10000 or not private.ride_registry_text(v_ref,160) or p_valid_until is null
   or not exists(select from private.ride_transit_operators x where x.id=p_operator and x.environment=v_env and p_kind=any(x.kinds)) then
   raise exception 'invalid_input'; end if;
 perform private.ride_registry_evidence(v_env,p_units>0,array[v_ref],p_valid_until);
 select * into o from private.ride_transit_inventory where operator_id=p_operator and area=v_area and kind=p_kind for update;
 insert into private.ride_transit_inventory(operator_id,area,kind,units,evidence_ref,valid_until,environment)
 values(p_operator,v_area,p_kind,p_units,v_ref,p_valid_until,v_env)
 on conflict(operator_id,area,kind) do update set units=excluded.units,evidence_ref=excluded.evidence_ref,valid_until=excluded.valid_until
 returning * into n;
 if o is distinct from n then
   perform private.audit('ride.transit_inventory_saved','ride_transit_inventory',n.operator_id::text||':'||n.kind||':'||n.area,
     jsonb_build_object('created',o.operator_id is null,'units',p_units,'evidence',v_ref,'until',p_valid_until,'environment',v_env));
 end if;
 return jsonb_build_object('operator_id',n.operator_id,'area',n.area,'kind',n.kind,'units',n.units,
   'taken',private.ride_transit_taken(n.operator_id,n.area,n.kind),'evidence_ref',n.evidence_ref,'valid_until',private.ride_registry_until(n.valid_until));
end $$;

-- ── Grants ──
revoke all on function private.ride_transit_rehearsal_ref(text),private.ride_transit_line_ok(text,uuid,timestamptz),
 private.ride_transit_stop_view(private.ride_transit_stops),private.ride_transit_leg(uuid,smallint,smallint,timestamptz),
 private.ride_transit_status(private.ride_transit_requests),private.ride_transit_request_view(private.ride_transit_requests),
 private.ride_transit_taken(uuid,text,text),private.ride_transit_operator_row(uuid,uuid),
 private.ride_transit_line_view(private.ride_transit_lines),private.ride_transit_interruption_view(private.ride_transit_interruptions)
 from public,anon,authenticated,service_role;
do $$ declare f regprocedure; begin
 foreach f in array array['public.ride_transit_info(text,text,timestamptz,boolean)','public.ride_transit_options(text)',
   'public.ride_transit_request(uuid,text,uuid,text,uuid)','public.ride_transit_requests()','public.ride_transit_cancel(uuid)',
   'public.ride_transit_end_use(uuid)','public.admin_ride_transit_registry()',
   'public.admin_save_ride_transit_operator(uuid,text,text,text[],timestamptz,boolean)',
   'public.admin_save_ride_transit_line(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb)',
   'public.admin_save_ride_transit_connection(uuid,int,uuid,int,int,boolean,text)',
   'public.admin_record_ride_transit_interruption(uuid,uuid,timestamptz,timestamptz,text,text)',
   'public.admin_save_ride_transit_inventory(uuid,text,text,int,text,timestamptz)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
 foreach f in array array['public.ride_transit_operator_confirm(uuid,uuid,text,int)','public.ride_transit_operator_decline(uuid,uuid,text)',
   'public.ride_transit_operator_end(uuid,uuid,int)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to service_role',f);
 end loop;
end $$;
