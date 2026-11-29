-- O17 follow-up · "Liberação do turno", domains "safety" and "staffing" (contract of 20261128100701).
-- safety: the live rows of private.ride_safety_policies (insurer, coverage, exclusions, territory,
-- claim channel, approval reference, period, reply minutes, emergency number) for one direction
-- of the corridor. The evidence reference is the approval_ref and the validity the end of the
-- period. Simulation rows stay editable by one finance admin (admin_ride_safety_simulation).
-- staffing: one row of private.ride_coverage (lead and backup, two different active admins) with
-- its private.ride_support_channels row (channel, address, team); the evidence reference is the
-- verified_ref of the channel test and the validity the end of the coverage. Coverage has no
-- environment: every row is live, so every change goes through four eyes. The view
-- private.ride_staffed_channels is untouched and still lists only coverage with two active admins.
-- Turning off ends the period now (or at an earlier instant given in target.until); a row that
-- has not started is removed. Nothing is seeded and nothing is enabled here.

insert into private.ride_activation_domains(domain,label,position) values
 ('safety','Seguro do corredor',40),('staffing','Plantão titular e suplente',50);

-- ── Shared parsing ──
create function private.ride_activation_safety_instant(p jsonb) returns timestamptz language plpgsql stable set search_path='' as $$
declare v timestamptz;
begin
 if jsonb_typeof(p) is distinct from 'string' or length(p#>>'{}')>40 then raise exception 'invalid_input'; end if;
 begin v:=(p#>>'{}')::timestamptz; exception when others then raise exception 'invalid_input'; end;
 if not isfinite(v) then raise exception 'invalid_input'; end if;
 return v;
end $$;
create function private.ride_activation_staffing_uuid(p jsonb) returns uuid language plpgsql immutable set search_path='' as $$
begin
 if jsonb_typeof(p) is distinct from 'string' or p#>>'{}' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
   raise exception 'invalid_input'; end if;
 return (p#>>'{}')::uuid;
end $$;

-- ── Domain "safety": private.ride_safety_policies ──
-- target {origin, destination, from}; payload {insurer, coverage, exclusions, territory, claim_channel,
-- reply_minutes, emergency_number (digits or null)}. media_key and media_days are kept as they are.
create function private.ride_activation_safety_state(p_env text,p_origin text,p_destination text,p_from timestamptz) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('origin',s.origin,'destination',s.destination,'from',private.ride_activation_ts(lower(s.period)),
  'until',private.ride_activation_ts(upper(s.period)),'insurer',s.insurer,'coverage',s.coverage,'exclusions',s.exclusions,
  'territory',s.territory,'claim_channel',s.claim_channel,'approval_ref',s.approval_ref,'reply_minutes',s.reply_minutes,
  'emergency_number',s.emergency_number)
 from private.ride_safety_policies s where s.environment=p_env and s.origin=p_origin and s.destination=p_destination and lower(s.period)=p_from
$$;
create function private.ride_activation_safety_norm(p_target jsonb,p_payload jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t jsonb:=coalesce(p_target,'null'); x jsonb:=coalesce(p_payload,'null'); v_min numeric; v_dial text;
begin
 if jsonb_typeof(t) is distinct from 'object' or jsonb_typeof(x) is distinct from 'object'
    or exists(select from jsonb_object_keys(t) k where k not in ('origin','destination','from'))
    or exists(select from jsonb_object_keys(x) k where k not in ('insurer','coverage','exclusions','territory','claim_channel','reply_minutes','emergency_number'))
    or exists(select from unnest(array['insurer','coverage','exclusions','territory','claim_channel']) k where jsonb_typeof(x->k) is distinct from 'string')
    or jsonb_typeof(t->'origin') is distinct from 'string' or jsonb_typeof(t->'destination') is distinct from 'string'
    or not private.ride_activation_text(t->>'origin',120) or not private.ride_activation_text(t->>'destination',120)
    or not private.ride_activation_text(x->>'insurer',160) or not private.ride_activation_text(x->>'coverage',1200)
    or not private.ride_activation_text(x->>'exclusions',1200) or not private.ride_activation_text(x->>'territory',300)
    or not private.ride_activation_text(x->>'claim_channel',200) or jsonb_typeof(x->'reply_minutes') is distinct from 'number'
    or coalesce(jsonb_typeof(x->'emergency_number'),'null') not in ('null','string') then raise exception 'invalid_input'; end if;
 v_min:=(x->>'reply_minutes')::numeric; v_dial:=nullif(trim(x->>'emergency_number'),'');
 if v_min<>trunc(v_min) or v_min not between 1 and 1440 or v_dial !~ '^[0-9]{2,15}$' then raise exception 'invalid_input'; end if;
 return jsonb_build_object('target',jsonb_build_object('origin',trim(t->>'origin'),'destination',trim(t->>'destination'),
   'from',private.ride_activation_ts(private.ride_activation_safety_instant(t->'from'))),
  'payload',jsonb_build_object('insurer',trim(x->>'insurer'),'coverage',trim(x->>'coverage'),'exclusions',trim(x->>'exclusions'),
   'territory',trim(x->>'territory'),'claim_channel',trim(x->>'claim_channel'),'reply_minutes',v_min::int,'emergency_number',v_dial));
end $$;
-- Another row of the same direction overlapping the period (the table excludes it).
create function private.ride_activation_safety_overlap(p_env text,p_target jsonb,p_until timestamptz) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select from private.ride_safety_policies s where s.environment=p_env and s.origin=p_target->>'origin'
   and s.destination=p_target->>'destination' and s.period && tstzrange((p_target->>'from')::timestamptz,p_until,'[)')
   and lower(s.period) is distinct from (p_target->>'from')::timestamptz)
$$;
create function private.ride_activation_safety_write(p_env text,p_target jsonb,p_payload jsonb,p_ref text,p_until timestamptz) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_from timestamptz:=(p_target->>'from')::timestamptz; v_id uuid;
begin
 update private.ride_safety_policies set period=tstzrange(v_from,p_until,'[)'),insurer=p_payload->>'insurer',coverage=p_payload->>'coverage',
   exclusions=p_payload->>'exclusions',territory=p_payload->>'territory',claim_channel=p_payload->>'claim_channel',approval_ref=p_ref,
   reply_minutes=(p_payload->>'reply_minutes')::int,emergency_number=p_payload->>'emergency_number'
 where environment=p_env and origin=p_target->>'origin' and destination=p_target->>'destination' and lower(period)=v_from returning id into v_id;
 if v_id is null then
   insert into private.ride_safety_policies(environment,origin,destination,period,insurer,coverage,exclusions,territory,claim_channel,approval_ref,
     reply_minutes,emergency_number)
   values(p_env,p_target->>'origin',p_target->>'destination',tstzrange(v_from,p_until,'[)'),p_payload->>'insurer',p_payload->>'coverage',
     p_payload->>'exclusions',p_payload->>'territory',p_payload->>'claim_channel',p_ref,(p_payload->>'reply_minutes')::int,
     p_payload->>'emergency_number') returning id into v_id;
 end if;
 return v_id;
end $$;
-- Live: both ends are areas recorded in private.ride_area_authorizations and no other row of the
-- direction overlaps the period.
create function private.ride_activation_check_safety(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare n jsonb:=private.ride_activation_safety_norm(p->'target',p->'payload'); t jsonb:=n->'target'; v_until timestamptz:=(p->>'valid_until')::timestamptz;
begin
 if (t->>'from')::timestamptz>=v_until then raise exception 'invalid_input'; end if;
 if exists(select from unnest(array[t->>'origin',t->>'destination']) a where not exists(select from private.ride_area_authorizations r where r.area=a)) then
   raise exception 'ride_activation_needs_area'; end if;
 if private.ride_activation_safety_overlap('live',t,v_until) then raise exception 'ride_activation_overlap'; end if;
 return jsonb_build_object('target',t,'payload',n->'payload',
  'after',t||(n->'payload')||jsonb_build_object('until',p->>'valid_until','approval_ref',p->>'evidence_ref'));
end $$;
create function private.ride_activation_state_safety(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_safety_state('live',p->'target'->>'origin',p->'target'->>'destination',(p->'target'->>'from')::timestamptz)
$$;
create function private.ride_activation_apply_safety(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform private.ride_activation_safety_write('live',p->'target',p->'payload',p->>'evidence_ref',(p->>'valid_until')::timestamptz);
 return private.ride_activation_state_safety(p);
end $$;
-- target {origin, destination, from, until?}: the period ends now, or at the earlier instant
-- until; a row that has not started is removed, or reduced to its first instant when a case
-- already refers to it.
create function private.ride_activation_disable_safety(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); v_t jsonb; v_end timestamptz; s private.ride_safety_policies; v_before jsonb;
begin
 if jsonb_typeof(t) is distinct from 'object' or exists(select from jsonb_object_keys(t) k where k not in ('origin','destination','from','until'))
    or not private.ride_activation_text(t->>'origin',120) or not private.ride_activation_text(t->>'destination',120)
    or jsonb_typeof(t->'origin')<>'string' or jsonb_typeof(t->'destination')<>'string' then raise exception 'invalid_input'; end if;
 v_t:=jsonb_build_object('origin',trim(t->>'origin'),'destination',trim(t->>'destination'),
   'from',private.ride_activation_ts(private.ride_activation_safety_instant(t->'from')));
 v_end:=greatest(now(),case when t ? 'until' then private.ride_activation_safety_instant(t->'until') end);
 select * into s from private.ride_safety_policies x where x.environment='live' and x.origin=v_t->>'origin' and x.destination=v_t->>'destination'
   and lower(x.period)=(v_t->>'from')::timestamptz for update;
 if not found then raise exception 'ride_activation_not_found'; end if;
 v_before:=private.ride_activation_state_safety(jsonb_build_object('target',v_t));
 if v_end>=upper(s.period) then null;
 elsif v_end>lower(s.period) then update private.ride_safety_policies set period=tstzrange(lower(s.period),v_end,'[)') where id=s.id;
 elsif exists(select from private.ride_case_details d where d.policy_id=s.id) then
   update private.ride_safety_policies set period=tstzrange(lower(s.period),lower(s.period),'[]') where id=s.id;
 else delete from private.ride_safety_policies where id=s.id; end if;
 return jsonb_build_object('target',v_t,'before',v_before,'after',private.ride_activation_state_safety(jsonb_build_object('target',v_t)));
end $$;
create function private.ride_activation_live_safety(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'policies',coalesce((select jsonb_agg(private.ride_activation_safety_state(s.environment,s.origin,s.destination,lower(s.period))
     order by s.origin,s.destination,lower(s.period)) from (select x.* from private.ride_safety_policies x where x.environment='live'
     and lower(x.period) is not null order by upper(x.period) desc,x.id limit 200) s),'[]'::jsonb),
  'simulation',coalesce((select jsonb_agg(private.ride_activation_safety_state(s.environment,s.origin,s.destination,lower(s.period))
     order by s.origin,s.destination,lower(s.period)) from (select x.* from private.ride_safety_policies x where x.environment='simulation'
     and lower(x.period) is not null order by upper(x.period) desc,x.id limit 200) s),'[]'::jsonb),
  'areas',coalesce((select jsonb_agg(a.area order by a.area) from (select r.area from private.ride_area_authorizations r order by r.area limit 200) a),'[]'::jsonb))
$$;

-- Simulation rows: one finance admin saves them, as before; no evidence rule, same shape.
create function public.admin_ride_safety_simulation(p_key uuid,p_target jsonb,p_payload jsonb,p_approval_ref text,p_until timestamptz) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=private.ride_activation_admin(); v_r jsonb; n jsonb; t jsonb; v_id uuid; v_ref text:=trim(p_approval_ref);
 v_input jsonb:=jsonb_build_object('target',p_target,'payload',p_payload,'approval_ref',p_approval_ref,'until',private.ride_activation_ts(p_until));
begin
 v_r:=private.ride_activation_replay(v_uid,p_key,'safety_simulation',v_input);
 if v_r is not null then return v_r; end if;
 perform private.ride_activation_lock();
 n:=private.ride_activation_safety_norm(p_target,p_payload); t:=n->'target';
 if not private.ride_activation_text(v_ref,160) or p_until is null or not isfinite(p_until) or p_until<=(t->>'from')::timestamptz then
   raise exception 'invalid_input'; end if;
 if private.ride_activation_safety_overlap('simulation',t,p_until) then raise exception 'ride_activation_overlap'; end if;
 v_id:=private.ride_activation_safety_write('simulation',t,n->'payload',v_ref,p_until);
 v_r:=private.ride_activation_safety_state('simulation',t->>'origin',t->>'destination',(t->>'from')::timestamptz);
 perform private.audit('ride.safety_simulation_saved','ride_safety_policies',v_id::text,jsonb_build_object('target',t,'after',v_r));
 return private.ride_activation_remember(v_uid,p_key,'safety_simulation',v_input,v_r);
end $$;

-- ── Domain "staffing": private.ride_coverage with its private.ride_support_channels row ──
-- target {id} (a client uuid for a new row); payload {pilot, from, lead_id, backup_id, channel,
-- address, team}. Lead and backup are two different administrators with an active profile, the
-- pilot exists, is not frozen and overlaps the period. Checked again at approval.
create function private.ride_activation_staffing_state(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'pilot',c.pilot,'from',private.ride_activation_ts(lower(c.period)),'until',private.ride_activation_ts(upper(c.period)),
  'lead_id',c.lead_id,'lead_name',(select p.full_name from public.profiles p where p.id=c.lead_id),
  'backup_id',c.backup_id,'backup_name',(select p.full_name from public.profiles p where p.id=c.backup_id),
  'channel',x.channel,'address',x.address,'team',x.team,'verified_ref',x.verified_ref)
 from private.ride_coverage c left join private.ride_support_channels x on x.coverage_id=c.id where c.id=p_id
$$;
create function private.ride_activation_check_staffing(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); x jsonb:=coalesce(p->'payload','null'); v_until timestamptz:=(p->>'valid_until')::timestamptz;
 v_ref text:=p->>'evidence_ref'; v_id uuid; v_pilot uuid; v_lead uuid; v_backup uuid; v_from timestamptz; v_channel text; v_address text; v_team text;
begin
 if exists(select from jsonb_object_keys(t) k where k<>'id')
    or exists(select from jsonb_object_keys(x) k where k not in ('pilot','from','lead_id','backup_id','channel','address','team'))
    or exists(select from unnest(array['channel','address','team']) k where jsonb_typeof(x->k) is distinct from 'string') then
   raise exception 'invalid_input'; end if;
 v_id:=private.ride_activation_staffing_uuid(t->'id'); v_pilot:=private.ride_activation_staffing_uuid(x->'pilot');
 v_lead:=private.ride_activation_staffing_uuid(x->'lead_id'); v_backup:=private.ride_activation_staffing_uuid(x->'backup_id');
 v_from:=private.ride_activation_safety_instant(x->'from');
 v_channel:=x->>'channel'; v_address:=trim(x->>'address'); v_team:=trim(x->>'team');
 if v_from>=v_until or v_channel not in ('email','phone') or length(v_address)>254 or length(v_team) not between 2 and 80 or length(v_ref)<4
    or (v_channel='email' and v_address !~ '^[A-Za-z0-9._+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$')
    or (v_channel='phone' and v_address !~ '^\+[1-9][0-9]{7,14}$') then raise exception 'invalid_input'; end if;
 if v_lead=v_backup or exists(select from unnest(array[v_lead,v_backup]) u
      where not exists(select from public.admins a where a.user_id=u) or not private.ride_active_user(u)) then
   raise exception 'ride_activation_staff_invalid'; end if;
 if not exists(select from private.ride_pilot q where q.id=v_pilot and not q.frozen and q.period && tstzrange(v_from,v_until,'[)')) then
   raise exception 'ride_activation_needs_pilot'; end if;
 return jsonb_build_object('target',jsonb_build_object('id',v_id),
  'payload',jsonb_build_object('pilot',v_pilot,'from',private.ride_activation_ts(v_from),'lead_id',v_lead,'backup_id',v_backup,
    'channel',v_channel,'address',v_address,'team',v_team),
  'after',jsonb_build_object('id',v_id,'pilot',v_pilot,'from',private.ride_activation_ts(v_from),'until',p->>'valid_until',
    'lead_id',v_lead,'lead_name',(select q.full_name from public.profiles q where q.id=v_lead),
    'backup_id',v_backup,'backup_name',(select q.full_name from public.profiles q where q.id=v_backup),
    'channel',v_channel,'address',v_address,'team',v_team,'verified_ref',v_ref));
end $$;
create function private.ride_activation_state_staffing(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_activation_staffing_state((p->'target'->>'id')::uuid)
$$;
create function private.ride_activation_apply_staffing(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare x jsonb:=p->'payload'; v_id uuid:=(p->'target'->>'id')::uuid;
begin
 insert into private.ride_coverage(id,pilot,period,lead_id,backup_id)
 values(v_id,(x->>'pilot')::uuid,tstzrange((x->>'from')::timestamptz,(p->>'valid_until')::timestamptz,'[)'),(x->>'lead_id')::uuid,(x->>'backup_id')::uuid)
 on conflict(id) do update set pilot=excluded.pilot,period=excluded.period,lead_id=excluded.lead_id,backup_id=excluded.backup_id;
 insert into private.ride_support_channels(coverage_id,channel,address,team,verified_ref) values(v_id,x->>'channel',x->>'address',x->>'team',p->>'evidence_ref')
 on conflict(coverage_id) do update set channel=excluded.channel,address=excluded.address,team=excluded.team,verified_ref=excluded.verified_ref;
 return private.ride_activation_staffing_state(v_id);
end $$;
-- target {id, until?}: the coverage ends now, or at the earlier instant until; a coverage that
-- has not started is removed with its channel.
create function private.ride_activation_disable_staffing(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=coalesce(p->'target','null'); v_id uuid; v_end timestamptz; c private.ride_coverage; v_before jsonb;
begin
 if jsonb_typeof(t) is distinct from 'object' or exists(select from jsonb_object_keys(t) k where k not in ('id','until')) then raise exception 'invalid_input'; end if;
 v_id:=private.ride_activation_staffing_uuid(t->'id');
 v_end:=greatest(now(),case when t ? 'until' then private.ride_activation_safety_instant(t->'until') end);
 select * into c from private.ride_coverage where id=v_id for update;
 if not found then raise exception 'ride_activation_not_found'; end if;
 v_before:=private.ride_activation_staffing_state(v_id);
 if not upper_inf(c.period) and v_end>=upper(c.period) then null;
 elsif lower_inf(c.period) or v_end>lower(c.period) then update private.ride_coverage set period=tstzrange(lower(c.period),v_end,'[)') where id=v_id;
 else delete from private.ride_coverage where id=v_id; end if;
 return jsonb_build_object('target',jsonb_build_object('id',v_id),'before',v_before,'after',private.ride_activation_staffing_state(v_id));
end $$;
create function private.ride_activation_live_staffing(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'coverage',coalesce((select jsonb_agg(private.ride_activation_staffing_state(c.id)
     ||jsonb_build_object('staffed',exists(select from private.ride_staffed_channels s where s.id=c.id)) order by lower(c.period) desc,c.id)
     from (select x.id,x.period from private.ride_coverage x order by upper(x.period) desc nulls first,x.id limit 200) c),'[]'::jsonb),
  'admins',coalesce((select jsonb_agg(jsonb_build_object('id',a.user_id,'name',a.full_name) order by a.full_name,a.user_id)
     from (select d.user_id,p.full_name from public.admins d join public.profiles p on p.id=d.user_id and p.deleted_at is null
       order by p.full_name,d.user_id limit 200) a),'[]'::jsonb),
  'pilots',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'from',private.ride_activation_ts(lower(q.period)),
     'until',private.ride_activation_ts(upper(q.period)),'frozen',q.frozen) order by lower(q.period) desc,q.id)
     from (select x.* from private.ride_pilot x order by lower(x.period) desc,x.id limit 50) q),'[]'::jsonb))
$$;

-- ── Grants ──
revoke all on function private.ride_activation_safety_instant(jsonb),private.ride_activation_staffing_uuid(jsonb),
 private.ride_activation_safety_state(text,text,text,timestamptz),private.ride_activation_safety_norm(jsonb,jsonb),
 private.ride_activation_safety_overlap(text,jsonb,timestamptz),private.ride_activation_safety_write(text,jsonb,jsonb,text,timestamptz),
 private.ride_activation_staffing_state(uuid) from public,anon,authenticated,service_role;
do $$ declare d text; o text; begin
 foreach d in array array['safety','staffing'] loop
   foreach o in array array['check','state','apply','disable','live'] loop
     execute format('revoke all on function private.%I(jsonb) from public,anon,authenticated,service_role','ride_activation_'||o||'_'||d);
   end loop;
 end loop;
end $$;
revoke all on function public.admin_ride_safety_simulation(uuid,jsonb,jsonb,text,timestamptz) from public,anon,authenticated,service_role;
grant execute on function public.admin_ride_safety_simulation(uuid,jsonb,jsonb,text,timestamptz) to authenticated;
