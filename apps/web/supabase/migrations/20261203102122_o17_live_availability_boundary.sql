-- O17 commercial availability and first real trips only apply in a live deployment.
-- Keep existing rows for the live history if a database copy is used for a rehearsal.

create or replace function private.o17_guard_evidence() returns trigger language plpgsql security definer set search_path='' as $$
declare c private.o17_criteria;
begin
 select * into c from private.o17_criteria where id=new.criterion_id;
 if not found then raise exception 'invalid_input'; end if;
 if c.excluded then raise exception 'o17_criterion_excluded'; end if;
 if tg_table_name='o17_proofs' then
   if not private.o17_frozen(c.country,c.city,c.market) then raise exception 'o17_criterion_not_frozen'; end if;
   if new.proved_on<private.o17_frozen_on(c.country,c.city,c.market) then raise exception 'o17_proof_before_freeze'; end if;
   if new.environment='live' and private.ride_env() is distinct from 'live' then raise exception 'o17_live_deployment_required'; end if;
 elsif private.ride_env() is distinct from 'live' then
   raise exception 'o17_live_deployment_required';
 elsif not exists(select from private.o17_proofs p where p.criterion_id=c.id and p.environment='live') then
   raise exception 'o17_live_proof_required';
 end if;
 return new;
end $$;

create or replace function private.o17_criterion_view(c private.o17_criteria) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'par_id',c.par_id,'subcapability',c.subcapability,'country',c.country,'city',c.city,'market',c.market,
   'platform',c.platform,'modality',c.modality,'excluded',c.excluded,'excluded_reason',c.excluded_reason,'excluded_at',c.excluded_at,
   'frozen',private.o17_frozen(c.country,c.city,c.market),'created_at',c.created_at,
   'live_proof',private.ride_env()='live' and exists(select from private.o17_proofs p where p.criterion_id=c.id and p.environment='live'),
   'proofs',coalesce((select jsonb_agg(private.o17_proof_view(p) order by p.recorded_at,p.id) from private.o17_proofs p where p.criterion_id=c.id),'[]'),
   'availability',coalesce((select jsonb_agg(private.o17_availability_view(a) order by a.recorded_at,a.id) from private.o17_availability a
     where a.criterion_id=c.id and private.ride_env()='live'),'[]'))
$$;

create or replace function public.admin_o17_scoreboard() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin();
begin
 return (with c as (
   select x.*, private.o17_frozen(x.country,x.city,x.market) frozen,
     private.ride_env()='live' and exists(select from private.o17_proofs p where p.criterion_id=x.id and p.environment='live') live,
     exists(select from private.o17_proofs p where p.criterion_id=x.id and p.environment='simulation') rehearsed,
     private.ride_env()='live' and exists(select from private.o17_availability a where a.criterion_id=x.id and a.authorized @> now()) available,
     private.ride_env()='live' and exists(select from private.o17_availability a where a.criterion_id=x.id and a.first_real_trip_on is not null) first_trip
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

create or replace function public.admin_o17_record_availability(p_key uuid,p_criterion uuid,p_authorized_from timestamptz,p_authorized_until timestamptz,
 p_support_hours text,p_first_real_trip_on date) returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.o17_admin(); v_done jsonb; c private.o17_criteria; n private.o17_availability;
 v_input jsonb:=jsonb_build_object('criterion',p_criterion,'from',p_authorized_from,'until',p_authorized_until,'support_hours',p_support_hours,
   'first_real_trip_on',p_first_real_trip_on);
begin
 if private.ride_env() is distinct from 'live' then raise exception 'o17_live_deployment_required'; end if;
 v_done:=private.o17_replay(v_uid,p_key,'record_availability',v_input);
 if v_done is not null then return v_done; end if;
 if p_authorized_from is null or p_authorized_until is null or not isfinite(p_authorized_from) or not isfinite(p_authorized_until)
    or p_authorized_until<=p_authorized_from or not private.o17_text(p_support_hours,3,120)
    or (p_first_real_trip_on is not null and (p_first_real_trip_on>private.sp_date(now()) or p_first_real_trip_on<private.sp_date(p_authorized_from)
      or p_first_real_trip_on>private.sp_date(p_authorized_until-interval '1 microsecond'))) then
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
