-- O17 follow-up · scoreboard panel (DD126). The roadmap asks for three results side by side:
-- technical acceptance per PAR (SHA, test, platform, observed result), external proof per local
-- criterion and commercial availability per the same slice. A criterion is a PAR id, a
-- subcapability and an authorized slice (country, city, market, platform, modality). The local
-- denominator of a journey (country, city, market) is frozen by a recorded act; after it no
-- criterion of that journey is added, edited or removed, and an exclusion for inapplicability
-- still needs a recorded reason. Proofs are only taken on a frozen criterion; availability only
-- with a live proof of that criterion. The global score credits a PAR only when every
-- non-excluded criterion of it has a live proof, so a taxi proof never credits moto of PAR-603
-- and a rehearsal proof never credits anything. A composite row is credited only when the whole
-- increment is in the denominator and demonstrated: the row has a technical acceptance and every
-- modality the row names (taxi and moto for PAR-603) has a criterion. A proof is never dated
-- before the freeze of its journey, and a live proof is only taken, and only counts, in a live
-- deployment (private.ride_env()). Finance administrators write through RPCs with
-- an idempotency key; every write is audited. Only the 47 reference rows are seeded: the live
-- score reads 0/47.

-- ── Tables ──
create table private.o17_pars(
 id text primary key check(id ~ '^PAR-[1-6]0[1-9]$'),
 stage smallint not null check(stage between 1 and 6),
 title text not null check(length(title) between 3 and 120),
 modalities text[] not null default '{}' check(cardinality(modalities)<=8 and array_position(modalities,null) is null),
 check(substr(id,5,1)::int=stage));
create table private.o17_criteria(
 id uuid primary key default gen_random_uuid(),
 par_id text not null references private.o17_pars(id),
 subcapability text not null check(length(trim(subcapability)) between 1 and 120),
 country text not null check(country ~ '^[A-Z]{2}$'),
 city text not null check(length(trim(city)) between 1 and 80),
 market text not null check(market in ('corrida_avulsa','transporte_prestador')),
 platform text not null check(platform in ('web','android','ios','todas')),
 modality text check(modality ~ '^[a-z][a-z0-9_]{1,39}$'),
 excluded boolean not null default false,
 excluded_reason text,
 excluded_by uuid,
 excluded_at timestamptz,
 created_by uuid not null,
 created_at timestamptz not null default now(),
 check((not excluded and excluded_reason is null and excluded_at is null)
   or (excluded and length(trim(excluded_reason)) between 4 and 300 and excluded_at is not null)));
create unique index o17_criteria_slice_unique on private.o17_criteria(par_id,lower(trim(subcapability)),country,lower(trim(city)),market,platform,coalesce(modality,''));
create index o17_criteria_journey on private.o17_criteria(country,lower(trim(city)),market);
create table private.o17_freezes(
 id uuid primary key default gen_random_uuid(),
 country text not null check(country ~ '^[A-Z]{2}$'),
 city text not null check(length(trim(city)) between 1 and 80),
 market text not null check(market in ('corrida_avulsa','transporte_prestador')),
 reference text not null check(length(trim(reference)) between 3 and 200),
 criteria int not null check(criteria>0),
 frozen_by uuid not null,
 frozen_at timestamptz not null default now());
create unique index o17_freezes_journey on private.o17_freezes(country,lower(trim(city)),market);
create table private.o17_acceptances(
 id uuid primary key default gen_random_uuid(),
 par_id text not null references private.o17_pars(id),
 git_sha text not null check(git_sha ~ '^[0-9a-f]{40}$'),
 test_ref text not null check(length(trim(test_ref)) between 3 and 200),
 platform text not null check(platform in ('web','android','ios','todas')),
 observed text not null check(length(trim(observed)) between 3 and 300),
 recorded_by uuid not null,
 recorded_at timestamptz not null default now());
create index o17_acceptances_par on private.o17_acceptances(par_id);
create table private.o17_proofs(
 id uuid primary key default gen_random_uuid(),
 criterion_id uuid not null references private.o17_criteria(id),
 environment text not null check(environment in ('simulation','live')),
 responsible_role text not null check(length(trim(responsible_role)) between 3 and 80),
 document_ref text not null check(length(trim(document_ref)) between 3 and 200),
 proved_on date not null,
 document_sha256 text check(document_sha256 ~ '^[0-9a-f]{64}$'),
 recorded_by uuid not null,
 recorded_at timestamptz not null default now(),
 check(environment<>'live' or document_ref !~* '^\s*(ficticio|ensaio)'));
create index o17_proofs_criterion on private.o17_proofs(criterion_id);
create table private.o17_availability(
 id uuid primary key default gen_random_uuid(),
 criterion_id uuid not null references private.o17_criteria(id),
 authorized tstzrange not null check(not isempty(authorized) and not lower_inf(authorized) and not upper_inf(authorized)
   and isfinite(lower(authorized)) and isfinite(upper(authorized))),
 support_hours text not null check(length(trim(support_hours)) between 3 and 120),
 first_real_trip_on date,
 recorded_by uuid not null,
 recorded_at timestamptz not null default now());
create index o17_availability_criterion on private.o17_availability(criterion_id);
-- Idempotency of every write: one key per actor, the kind and input of the call, the answer given.
create table private.o17_requests(
 actor uuid not null,
 key uuid not null,
 kind text not null,
 input jsonb not null,
 result jsonb not null,
 created_at timestamptz not null default now(),
 primary key(actor,key));
do $$ declare t text; begin
 foreach t in array array['o17_pars','o17_criteria','o17_freezes','o17_acceptances','o17_proofs','o17_availability','o17_requests'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- ── Reference: the 47 PAR ids of the roadmap (immutable after this migration) ──
insert into private.o17_pars(id,stage,title) values
 ('PAR-101',1,'Encontrar e confirmar os pontos'),
 ('PAR-102',1,'Conferir o caminho no mapa'),
 ('PAR-103',1,'Comparar categorias e capacidade'),
 ('PAR-104',1,'Entender preço e previsão antes de confirmar'),
 ('PAR-105',1,'Pedir agora ou reservar'),
 ('PAR-106',1,'Incluir parada ou mudar destino'),
 ('PAR-107',1,'Cancelar, reagendar e recotar'),
 ('PAR-201',2,'Entrar no modo motorista e definir disponibilidade'),
 ('PAR-202',2,'Decidir sobre uma oferta e permitir nova atribuição'),
 ('PAR-203',2,'Navegar até o embarque e ao destino'),
 ('PAR-204',2,'Encadear a próxima corrida e indicar destino preferido'),
 ('PAR-205',2,'Reservar trabalho futuro e entrar na fila de aeroporto'),
 ('PAR-206',2,'Conferir o extrato do dia e da semana'),
 ('PAR-207',2,'Entender quilômetros, custos e renda líquida por hora'),
 ('PAR-301',3,'Identificar a dupla e confirmar embarque'),
 ('PAR-302',3,'Compartilhar a viagem e conversar com privacidade'),
 ('PAR-303',3,'Detectar anomalia e pedir socorro'),
 ('PAR-304',3,'Registrar incidente e acionar proteção'),
 ('PAR-305',3,'Usar o app com tecnologia assistiva'),
 ('PAR-306',3,'Solicitar assistência no embarque'),
 ('PAR-307',3,'Pedir ajuda e recuperar um objeto'),
 ('PAR-308',3,'Avaliar, bloquear e recorrer'),
 ('PAR-401',4,'Conferir e autorizar o preço'),
 ('PAR-402',4,'Escolher Pix ou cartão'),
 ('PAR-403',4,'Pagar em dinheiro quando autorizado'),
 ('PAR-404',4,'Dividir tarifa e oferecer gorjeta'),
 ('PAR-405',4,'Usar promoção, crédito ou benefício'),
 ('PAR-406',4,'Consultar histórico e recibos'),
 ('PAR-407',4,'Contestar, cancelar e receber devolução'),
 ('PAR-408',4,'Conferir ganhos, sacar e conciliar'),
 ('PAR-501',5,'Pedir para outro adulto'),
 ('PAR-502',5,'Família e pagador compartilhado'),
 ('PAR-503',5,'Conta sênior e ajuda delegada'),
 ('PAR-504',5,'Adolescente com responsável'),
 ('PAR-505',5,'Perfil profissional, central e convidado corporativo'),
 ('PAR-506',5,'Vouchers, orçamento e limites'),
 ('PAR-507',5,'Fatura, centro de custo e relatórios'),
 ('PAR-508',5,'Frotista e locador de veículos'),
 ('PAR-601',6,'Escolher veículo e preferência'),
 ('PAR-602',6,'Assistência e veículo acessível'),
 ('PAR-603',6,'Táxi e moto por regime local'),
 ('PAR-604',6,'Reserva, aeroportos e vans'),
 ('PAR-605',6,'Viagem compartilhada'),
 ('PAR-606',6,'Por hora e entre municípios'),
 ('PAR-607',6,'Transporte público e micromobilidade'),
 ('PAR-608',6,'Locação sem motorista'),
 ('PAR-609',6,'Veículo autônomo de parceiro');
-- Modalities a composite row names: each one needs its own criterion before the row is credited.
update private.o17_pars set modalities=array['taxi','moto'] where id='PAR-603';

-- ── Rules for any writer ──
-- Reference rows, acts, acceptances, proofs and availability windows are never rewritten.
create function private.o17_append_only() returns trigger language plpgsql security definer set search_path='' as $$
begin raise exception 'o17_record_immutable'; end $$;
create trigger o17_pars_immutable before insert or update or delete on private.o17_pars for each row execute function private.o17_append_only();
create trigger o17_pars_no_truncate before truncate on private.o17_pars for each statement execute function private.o17_append_only();
create trigger o17_freezes_immutable before update or delete on private.o17_freezes for each row execute function private.o17_append_only();
create trigger o17_acceptances_immutable before update or delete on private.o17_acceptances for each row execute function private.o17_append_only();
create trigger o17_proofs_immutable before update or delete on private.o17_proofs for each row execute function private.o17_append_only();
create trigger o17_availability_immutable before update or delete on private.o17_availability for each row execute function private.o17_append_only();
create trigger o17_requests_immutable before update or delete on private.o17_requests for each row execute function private.o17_append_only();
do $$ declare t text; begin
 foreach t in array array['o17_freezes','o17_criteria','o17_acceptances','o17_proofs','o17_availability','o17_requests'] loop
   execute format('create trigger %I before truncate on private.%I for each statement execute function private.o17_append_only()',t||'_no_truncate',t);
 end loop;
end $$;

create function private.o17_frozen(p_country text,p_city text,p_market text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from private.o17_freezes f where f.country=p_country and lower(trim(f.city))=lower(trim(p_city)) and f.market=p_market)
$$;
-- São Paulo date of the freeze act of a journey (null while it is not frozen).
create function private.o17_frozen_on(p_country text,p_city text,p_market text) returns date language sql stable security definer set search_path='' as $$
 select private.sp_date(f.frozen_at) from private.o17_freezes f where f.country=p_country and lower(trim(f.city))=lower(trim(p_city)) and f.market=p_market
$$;
-- After the freeze of its journey a criterion only changes to excluded, once, with its reason.
create function private.o17_guard_criteria() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op in ('UPDATE','DELETE') and private.o17_frozen(old.country,old.city,old.market) then
   if tg_op='UPDATE' and not old.excluded and new.excluded
      and (new.id,new.par_id,new.subcapability,new.country,new.city,new.market,new.platform,new.modality,new.created_by,new.created_at)
       is not distinct from (old.id,old.par_id,old.subcapability,old.country,old.city,old.market,old.platform,old.modality,old.created_by,old.created_at) then
     return new;
   end if;
   raise exception 'o17_criteria_frozen';
 end if;
 if tg_op in ('INSERT','UPDATE') and private.o17_frozen(new.country,new.city,new.market) then raise exception 'o17_criteria_frozen'; end if;
 return case when tg_op='DELETE' then old else new end;
end $$;
create trigger o17_criteria_guard before insert or update or delete on private.o17_criteria for each row execute function private.o17_guard_criteria();
-- A proof needs a frozen, applicable criterion; an availability window needs a live proof of it.
create function private.o17_guard_evidence() returns trigger language plpgsql security definer set search_path='' as $$
declare c private.o17_criteria;
begin
 select * into c from private.o17_criteria where id=new.criterion_id;
 if not found then raise exception 'invalid_input'; end if;
 if c.excluded then raise exception 'o17_criterion_excluded'; end if;
 if tg_table_name='o17_proofs' then
   if not private.o17_frozen(c.country,c.city,c.market) then raise exception 'o17_criterion_not_frozen'; end if;
   if new.proved_on<private.o17_frozen_on(c.country,c.city,c.market) then raise exception 'o17_proof_before_freeze'; end if;
   if new.environment='live' and private.ride_env() is distinct from 'live' then raise exception 'o17_live_deployment_required'; end if;
 elsif not exists(select from private.o17_proofs p where p.criterion_id=c.id and p.environment='live') then
   raise exception 'o17_live_proof_required';
 end if;
 return new;
end $$;
create trigger o17_proofs_guard before insert on private.o17_proofs for each row execute function private.o17_guard_evidence();
create trigger o17_availability_guard before insert on private.o17_availability for each row execute function private.o17_guard_evidence();

-- ── Helpers ──
-- The finance administrator with a live profile, as the operations registry (20261128100401).
create function private.o17_admin() returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_ride_finance_admin();
 if not private.ride_active_user(auth.uid()) then raise exception 'not_allowed'; end if;
 return auth.uid();
end $$;
create function private.o17_text(p text,p_min int,p_max int) returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(trim(p)) between p_min and p_max,false)
$$;
-- A replay with the same kind and input answers the stored result; other input under the key is refused.
create function private.o17_replay(p_uid uuid,p_key uuid,p_kind text,p_input jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r private.o17_requests;
begin
 if p_key is null then raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_uid::text||p_key::text,0));
 select * into r from private.o17_requests where actor=p_uid and key=p_key;
 if not found then return null; end if;
 if r.kind<>p_kind or r.input<>p_input then raise exception 'idempotency_conflict'; end if;
 return r.result;
end $$;
create function private.o17_remember(p_uid uuid,p_key uuid,p_kind text,p_input jsonb,p_result jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 insert into private.o17_requests(actor,key,kind,input,result) values(p_uid,p_key,p_kind,p_input,p_result);
 return p_result;
end $$;
-- One journey at a time: its criteria and its freeze act are written in sequence.
create function private.o17_lock_journey(p_country text,p_city text,p_market text) returns void language sql security definer set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended('o17_journey:'||p_country||':'||lower(trim(p_city))||':'||p_market,0))
$$;
create function private.o17_journey_key(p_country text,p_city text,p_market text) returns text language sql immutable set search_path='' as $$
 select p_country||':'||lower(trim(p_city))||':'||p_market
$$;

create function private.o17_proof_view(p private.o17_proofs) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'criterion_id',p.criterion_id,'environment',p.environment,'responsible_role',p.responsible_role,
   'document_ref',p.document_ref,'proved_on',p.proved_on,'document_sha256',p.document_sha256,'recorded_at',p.recorded_at)
$$;
create function private.o17_availability_view(a private.o17_availability) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',a.id,'criterion_id',a.criterion_id,'authorized_from',lower(a.authorized),'authorized_until',upper(a.authorized),
   'support_hours',a.support_hours,'first_real_trip_on',a.first_real_trip_on,'current',a.authorized @> now(),'recorded_at',a.recorded_at)
$$;
create function private.o17_criterion_view(c private.o17_criteria) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'par_id',c.par_id,'subcapability',c.subcapability,'country',c.country,'city',c.city,'market',c.market,
   'platform',c.platform,'modality',c.modality,'excluded',c.excluded,'excluded_reason',c.excluded_reason,'excluded_at',c.excluded_at,
   'frozen',private.o17_frozen(c.country,c.city,c.market),'created_at',c.created_at,
   'live_proof',private.ride_env()='live' and exists(select from private.o17_proofs p where p.criterion_id=c.id and p.environment='live'),
   'proofs',coalesce((select jsonb_agg(private.o17_proof_view(p) order by p.recorded_at,p.id) from private.o17_proofs p where p.criterion_id=c.id),'[]'),
   'availability',coalesce((select jsonb_agg(private.o17_availability_view(a) order by a.recorded_at,a.id) from private.o17_availability a where a.criterion_id=c.id),'[]'))
$$;
create function private.o17_freeze_view(f private.o17_freezes) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',f.id,'country',f.country,'city',f.city,'market',f.market,'reference',f.reference,'criteria',f.criteria,'frozen_at',f.frozen_at)
$$;
create function private.o17_acceptance_view(a private.o17_acceptances) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',a.id,'par_id',a.par_id,'git_sha',a.git_sha,'test_ref',a.test_ref,'platform',a.platform,'observed',a.observed,'recorded_at',a.recorded_at)
$$;

-- ── The scoreboard ──
-- Result 1 per PAR; results 2 and 3 per journey and criterion, on the denominator frozen for the
-- journey. A PAR is credited only when it has criteria and every non-excluded one, in every
-- journey, has a live proof: a rehearsal proof or a proof of another slice never credits it.
create function public.admin_o17_scoreboard() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin();
begin
 return (with c as (
   select x.*, private.o17_frozen(x.country,x.city,x.market) frozen,
     private.ride_env()='live' and exists(select from private.o17_proofs p where p.criterion_id=x.id and p.environment='live') live,
     exists(select from private.o17_proofs p where p.criterion_id=x.id and p.environment='simulation') rehearsed,
     exists(select from private.o17_availability a where a.criterion_id=x.id and a.authorized @> now()) available,
     exists(select from private.o17_availability a where a.criterion_id=x.id and a.first_real_trip_on is not null) first_trip
   from private.o17_criteria x),
  par as (
   select p.id,p.stage,p.title,p.modalities,
     exists(select from private.o17_acceptances a where a.par_id=p.id) accepted,
     coalesce((select array_agg(m order by m) from unnest(p.modalities) m
       where not exists(select from private.o17_criteria y where y.par_id=p.id and not y.excluded and y.modality=m)),'{}') missing,
     count(c.id) filter(where not c.excluded) active, count(c.id) filter(where c.excluded) excluded,
     count(c.id) filter(where not c.excluded and c.frozen) frozen,
     count(c.id) filter(where not c.excluded and c.frozen and c.live) live,
     count(c.id) filter(where not c.excluded and c.rehearsed) rehearsed,
     count(c.id) filter(where not c.excluded and c.available) available,
     count(c.id) filter(where not c.excluded and c.first_trip) first_trip
   from private.o17_pars p left join c on c.par_id=p.id group by p.id,p.stage,p.title,p.modalities),
  scored as (select par.*, par.active>0 and par.live=par.active and par.accepted and cardinality(par.missing)=0 credited from par),
  journey as (
   select c.country, private.o17_journey_key(c.country,c.city,c.market) jkey, min(trim(c.city)) city, c.market,
     count(*) filter(where not c.excluded) denominator, count(*) filter(where c.excluded) excluded,
     count(*) filter(where not c.excluded and c.frozen and c.live) live, count(*) filter(where not c.excluded and c.rehearsed) rehearsed,
     count(*) filter(where not c.excluded and c.available) available, count(*) filter(where not c.excluded and c.first_trip) first_trip
   from c group by c.country,private.o17_journey_key(c.country,c.city,c.market),c.market)
  select jsonb_build_object(
   'environment',private.ride_env(),
   'credited',(select count(*) from scored where credited),
   'total',(select count(*) from scored),
   'score',(select count(*) filter(where credited)||'/'||count(*) from scored),
   'stages',(select jsonb_agg(jsonb_build_object('stage',s.stage,'credited',s.credited,'total',s.total) order by s.stage)
     from (select stage,count(*) filter(where credited) credited,count(*) total from scored group by stage) s),
   'pars',(select jsonb_agg(jsonb_build_object('id',s.id,'stage',s.stage,'title',s.title,'credited',s.credited,
       'acceptances',coalesce((select jsonb_agg(private.o17_acceptance_view(a) order by a.recorded_at,a.id) from private.o17_acceptances a where a.par_id=s.id),'[]'),
       'modalities',to_jsonb(s.modalities),'missing_modalities',to_jsonb(s.missing),'accepted',s.accepted,
       'criteria',s.active,'excluded',s.excluded,'frozen',s.frozen,'live_proofs',s.live,'rehearsal_proofs',s.rehearsed,
       'available',s.available,'first_trips',s.first_trip) order by s.id) from scored s),
   'journeys',coalesce((select jsonb_agg(jsonb_build_object('country',j.country,'city',j.city,'market',j.market,
       'freeze',(select private.o17_freeze_view(f) from private.o17_freezes f where private.o17_journey_key(f.country,f.city,f.market)=j.jkey),
       'denominator',j.denominator,'excluded',j.excluded,'live_proofs',j.live,'rehearsal_proofs',j.rehearsed,
       'available',j.available,'first_trips',j.first_trip,
       'criteria',(select jsonb_agg(private.o17_criterion_view(x) order by x.par_id,x.subcapability,x.platform,x.modality nulls first,x.id)
         from private.o17_criteria x where private.o17_journey_key(x.country,x.city,x.market)=j.jkey))
     order by j.country,j.city,j.market) from journey j),'[]')));
end $$;

-- ── Denominator (before the freeze) ──
-- p_criterion null adds a criterion; a criterion id edits it while its journey is not frozen.
create function public.admin_o17_save_criterion(p_key uuid,p_criterion uuid,p_par text,p_subcapability text,p_country text,p_city text,
 p_market text,p_platform text,p_modality text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; o private.o17_criteria; n private.o17_criteria;
 v_input jsonb:=jsonb_build_object('criterion',p_criterion,'par',p_par,'subcapability',p_subcapability,'country',p_country,'city',p_city,
   'market',p_market,'platform',p_platform,'modality',p_modality);
 v_country text:=upper(trim(p_country)); v_city text:=trim(p_city); v_modality text:=nullif(lower(trim(p_modality)),'');
begin
 v_done:=private.o17_replay(v_uid,p_key,'save_criterion',v_input);
 if v_done is not null then return v_done; end if;
 if not exists(select from private.o17_pars where id=p_par) or not private.o17_text(p_subcapability,1,120) or coalesce(v_country,'') !~ '^[A-Z]{2}$'
    or not private.o17_text(p_city,1,80) or p_market is null or p_market not in ('corrida_avulsa','transporte_prestador')
    or p_platform is null or p_platform not in ('web','android','ios','todas') or coalesce(v_modality ~ '^[a-z][a-z0-9_]{1,39}$',true) is false then
   raise exception 'invalid_input'; end if;
 if p_criterion is not null then
   select * into o from private.o17_criteria where id=p_criterion;
   if not found then raise exception 'invalid_input'; end if;
   -- both journeys, in a fixed order
   perform private.o17_lock_journey(x.c,x.t,x.m) from (values(o.country,o.city,o.market),(v_country,v_city,p_market)) x(c,t,m)
     order by private.o17_journey_key(x.c,x.t,x.m);
   if private.o17_frozen(o.country,o.city,o.market) then raise exception 'o17_criteria_frozen'; end if;
 else
   perform private.o17_lock_journey(v_country,v_city,p_market);
 end if;
 if private.o17_frozen(v_country,v_city,p_market) then raise exception 'o17_criteria_frozen'; end if;
 begin
   if o.id is null then
     insert into private.o17_criteria(par_id,subcapability,country,city,market,platform,modality,created_by)
     values(p_par,trim(p_subcapability),v_country,v_city,p_market,p_platform,v_modality,v_uid) returning * into n;
   else
     update private.o17_criteria set par_id=p_par,subcapability=trim(p_subcapability),country=v_country,city=v_city,market=p_market,
       platform=p_platform,modality=v_modality where id=o.id returning * into n;
   end if;
 exception when unique_violation then raise exception 'o17_criterion_duplicate';
 end;
 perform private.audit('o17.criterion_saved','o17_criteria',n.id::text,jsonb_build_object('created',o.id is null,'par',p_par,
   'subcapability',n.subcapability,'country',v_country,'city',v_city,'market',p_market,'platform',p_platform,'modality',v_modality));
 return private.o17_remember(v_uid,p_key,'save_criterion',v_input,private.o17_criterion_view(n));
end $$;
create function public.admin_o17_remove_criterion(p_key uuid,p_criterion uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; o private.o17_criteria; v_input jsonb:=jsonb_build_object('criterion',p_criterion);
begin
 v_done:=private.o17_replay(v_uid,p_key,'remove_criterion',v_input);
 if v_done is not null then return v_done; end if;
 select * into o from private.o17_criteria where id=p_criterion;
 if not found then raise exception 'invalid_input'; end if;
 perform private.o17_lock_journey(o.country,o.city,o.market);
 if private.o17_frozen(o.country,o.city,o.market) then raise exception 'o17_criteria_frozen'; end if;
 delete from private.o17_criteria where id=o.id;
 perform private.audit('o17.criterion_removed','o17_criteria',o.id::text,jsonb_build_object('par',o.par_id,'subcapability',o.subcapability,
   'country',o.country,'city',o.city,'market',o.market,'platform',o.platform,'modality',o.modality));
 return private.o17_remember(v_uid,p_key,'remove_criterion',v_input,jsonb_build_object('id',o.id,'removed',true));
end $$;
-- The act that freezes the local denominator of a journey before its rehearsal.
create function public.admin_o17_freeze_criteria(p_key uuid,p_country text,p_city text,p_market text,p_reference text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; n private.o17_freezes; v_count int;
 v_input jsonb:=jsonb_build_object('country',p_country,'city',p_city,'market',p_market,'reference',p_reference);
 v_country text:=upper(trim(p_country)); v_city text:=trim(p_city);
begin
 v_done:=private.o17_replay(v_uid,p_key,'freeze_criteria',v_input);
 if v_done is not null then return v_done; end if;
 if coalesce(v_country,'') !~ '^[A-Z]{2}$' or not private.o17_text(p_city,1,80) or p_market is null
    or p_market not in ('corrida_avulsa','transporte_prestador') or not private.o17_text(p_reference,3,200) then
   raise exception 'invalid_input'; end if;
 perform private.o17_lock_journey(v_country,v_city,p_market);
 if private.o17_frozen(v_country,v_city,p_market) then raise exception 'o17_criteria_frozen'; end if;
 select count(*) into v_count from private.o17_criteria c
  where private.o17_journey_key(c.country,c.city,c.market)=private.o17_journey_key(v_country,v_city,p_market) and not c.excluded;
 if v_count=0 then raise exception 'invalid_input'; end if;
 insert into private.o17_freezes(country,city,market,reference,criteria,frozen_by) values(v_country,v_city,p_market,trim(p_reference),v_count,v_uid)
  returning * into n;
 perform private.audit('o17.criteria_frozen','o17_freezes',n.id::text,jsonb_build_object('country',v_country,'city',v_city,'market',p_market,
   'reference',n.reference,'criteria',v_count));
 return private.o17_remember(v_uid,p_key,'freeze_criteria',v_input,private.o17_freeze_view(n));
end $$;
-- Exclusion for inapplicability, before or after the freeze, always with its reason; never undone.
create function public.admin_o17_exclude_criterion(p_key uuid,p_criterion uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; o private.o17_criteria; n private.o17_criteria;
 v_input jsonb:=jsonb_build_object('criterion',p_criterion,'reason',p_reason);
begin
 v_done:=private.o17_replay(v_uid,p_key,'exclude_criterion',v_input);
 if v_done is not null then return v_done; end if;
 if not private.o17_text(p_reason,4,300) then raise exception 'o17_exclusion_reason_required'; end if;
 select * into o from private.o17_criteria where id=p_criterion;
 if not found then raise exception 'invalid_input'; end if;
 perform private.o17_lock_journey(o.country,o.city,o.market);
 select * into o from private.o17_criteria where id=p_criterion for update;
 if o.excluded then raise exception 'o17_criterion_excluded'; end if;
 update private.o17_criteria set excluded=true,excluded_reason=trim(p_reason),excluded_by=v_uid,excluded_at=now() where id=o.id returning * into n;
 perform private.audit('o17.criterion_excluded','o17_criteria',n.id::text,jsonb_build_object('par',n.par_id,'reason',n.excluded_reason,
   'frozen',private.o17_frozen(n.country,n.city,n.market)));
 return private.o17_remember(v_uid,p_key,'exclude_criterion',v_input,private.o17_criterion_view(n));
end $$;

-- ── Result 1: technical acceptance ──
create function public.admin_o17_record_acceptance(p_key uuid,p_par text,p_git_sha text,p_test_ref text,p_platform text,p_observed text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; n private.o17_acceptances; v_sha text:=lower(trim(p_git_sha));
 v_input jsonb:=jsonb_build_object('par',p_par,'git_sha',p_git_sha,'test_ref',p_test_ref,'platform',p_platform,'observed',p_observed);
begin
 v_done:=private.o17_replay(v_uid,p_key,'record_acceptance',v_input);
 if v_done is not null then return v_done; end if;
 if not exists(select from private.o17_pars where id=p_par) or coalesce(v_sha,'') !~ '^[0-9a-f]{40}$' or not private.o17_text(p_test_ref,3,200)
    or p_platform is null or p_platform not in ('web','android','ios','todas') or not private.o17_text(p_observed,3,300) then
   raise exception 'invalid_input'; end if;
 insert into private.o17_acceptances(par_id,git_sha,test_ref,platform,observed,recorded_by) values(p_par,v_sha,trim(p_test_ref),p_platform,trim(p_observed),v_uid)
  returning * into n;
 perform private.audit('o17.acceptance_recorded','o17_acceptances',n.id::text,jsonb_build_object('par',p_par,'git_sha',v_sha,'test_ref',n.test_ref,'platform',p_platform));
 return private.o17_remember(v_uid,p_key,'record_acceptance',v_input,private.o17_acceptance_view(n));
end $$;

-- ── Result 2: external proof of a frozen criterion ──
create function public.admin_o17_record_proof(p_key uuid,p_criterion uuid,p_environment text,p_responsible_role text,p_document_ref text,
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
 if p_environment='live' and p_document_ref ~* '^\s*(ficticio|ensaio)' then raise exception 'o17_live_reference_required'; end if;
 insert into private.o17_proofs(criterion_id,environment,responsible_role,document_ref,proved_on,document_sha256,recorded_by)
  values(c.id,p_environment,trim(p_responsible_role),trim(p_document_ref),p_proved_on,v_sha,v_uid) returning * into n;
 perform private.audit('o17.proof_recorded','o17_proofs',n.id::text,jsonb_build_object('criterion',c.id,'par',c.par_id,'environment',p_environment,
   'document_ref',n.document_ref,'proved_on',p_proved_on));
 return private.o17_remember(v_uid,p_key,'record_proof',v_input,private.o17_proof_view(n));
end $$;

-- ── Result 3: commercial availability of the same slice, only with a live proof ──
create function public.admin_o17_record_availability(p_key uuid,p_criterion uuid,p_authorized_from timestamptz,p_authorized_until timestamptz,
 p_support_hours text,p_first_real_trip_on date) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; c private.o17_criteria; n private.o17_availability;
 v_input jsonb:=jsonb_build_object('criterion',p_criterion,'from',p_authorized_from,'until',p_authorized_until,'support_hours',p_support_hours,
   'first_real_trip_on',p_first_real_trip_on);
begin
 v_done:=private.o17_replay(v_uid,p_key,'record_availability',v_input);
 if v_done is not null then return v_done; end if;
 if p_authorized_from is null or p_authorized_until is null or not isfinite(p_authorized_from) or not isfinite(p_authorized_until)
    or p_authorized_until<=p_authorized_from or not private.o17_text(p_support_hours,3,120)
    or (p_first_real_trip_on is not null and (p_first_real_trip_on>private.sp_date(now()) or p_first_real_trip_on<private.sp_date(p_authorized_from)
      or p_first_real_trip_on>private.sp_date(p_authorized_until))) then
   raise exception 'invalid_input'; end if;
 select * into c from private.o17_criteria where id=p_criterion;
 if not found then raise exception 'invalid_input'; end if;
 if c.excluded then raise exception 'o17_criterion_excluded'; end if;
 if not exists(select from private.o17_proofs p where p.criterion_id=c.id and p.environment='live') then raise exception 'o17_live_proof_required'; end if;
 insert into private.o17_availability(criterion_id,authorized,support_hours,first_real_trip_on,recorded_by)
  values(c.id,tstzrange(p_authorized_from,p_authorized_until,'[)'),trim(p_support_hours),p_first_real_trip_on,v_uid) returning * into n;
 perform private.audit('o17.availability_recorded','o17_availability',n.id::text,jsonb_build_object('criterion',c.id,'par',c.par_id,
   'from',p_authorized_from,'until',p_authorized_until,'first_real_trip_on',p_first_real_trip_on));
 return private.o17_remember(v_uid,p_key,'record_availability',v_input,private.o17_availability_view(n));
end $$;

-- ── Grants ──
revoke all on function private.o17_append_only(),private.o17_frozen(text,text,text),private.o17_frozen_on(text,text,text),private.o17_guard_criteria(),private.o17_guard_evidence(),
 private.o17_admin(),private.o17_text(text,int,int),private.o17_replay(uuid,uuid,text,jsonb),private.o17_remember(uuid,uuid,text,jsonb,jsonb),
 private.o17_lock_journey(text,text,text),private.o17_journey_key(text,text,text),private.o17_proof_view(private.o17_proofs),
 private.o17_availability_view(private.o17_availability),private.o17_criterion_view(private.o17_criteria),private.o17_freeze_view(private.o17_freezes),
 private.o17_acceptance_view(private.o17_acceptances) from public,anon,authenticated,service_role;
do $$ declare f regprocedure; begin
 foreach f in array array['public.admin_o17_scoreboard()','public.admin_o17_save_criterion(uuid,uuid,text,text,text,text,text,text,text)',
   'public.admin_o17_remove_criterion(uuid,uuid)','public.admin_o17_freeze_criteria(uuid,text,text,text,text)',
   'public.admin_o17_exclude_criterion(uuid,uuid,text)','public.admin_o17_record_acceptance(uuid,text,text,text,text,text)',
   'public.admin_o17_record_proof(uuid,uuid,text,text,text,date,text)',
   'public.admin_o17_record_availability(uuid,uuid,timestamptz,timestamptz,text,date)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
