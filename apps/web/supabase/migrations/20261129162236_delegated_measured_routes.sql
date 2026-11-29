-- PAR-501: a verified standalone itinerary can be offered to another confirmed adult.
-- The recipient previews the precise points before consenting. On acceptance the server
-- copies the still-valid measurement to that recipient, never grants the payer access to
-- the new route, and reruns quotation, capacity, assistance, funding and live gates.
-- Snapshot only the class policy, not positions: source points keep their existing expiry.
-- No live release, budget, credentials or scoreboard is changed.
create table private.ride_rider_invite_routes (
 invite_id uuid not null references private.ride_rider_invites(id) on delete cascade,
 seq int not null check(seq between 1 and 4),
 source_route_id uuid not null references private.ride_route_cases(id),
 preferences jsonb check(preferences is null or (jsonb_typeof(preferences)='object' and pg_column_size(preferences)<=4096)),
 primary key(invite_id,seq), unique(invite_id,source_route_id)
);
create index ride_rider_invite_routes_source on private.ride_rider_invite_routes(source_route_id);
alter table private.ride_rider_invite_routes enable row level security;
revoke all on private.ride_rider_invite_routes from public,anon,authenticated,service_role;

create or replace function public.ride_invite_rider(p_quote uuid,p_email text,p_minutes int,p_instructions text,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=private.require_ride_feature('quote'); env text:=private.ride_env(); q private.ride_quotes; i private.ride_rider_invites;
 token text:=encode(extensions.gen_random_bytes(32),'hex'); note text:=nullif(trim(coalesce(p_instructions,'')),''); h bytea; e jsonb; c private.ride_route_cases; pt private.ride_route_points;
 end_at timestamptz; snapshots jsonb:='[]'; pref jsonb; v_seq int:=0;
begin
 if p_key is null or p_quote is null or p_minutes is null or p_minutes not in (5,15,30,60) or p_email is null or length(p_email)>254
   or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(note)>280 then raise exception 'invalid_input'; end if;
 h:=private.ride_party_hash(p_key::text,p_quote::text,p_minutes::text,coalesce(note,''));
 perform pg_advisory_xact_lock(hashtextextended(me::text||p_key::text,0));
 select * into i from private.ride_rider_invites where id=p_key;
 if found then
   if i.sponsor_id<>me or i.request_hash<>h then raise exception 'idempotency_conflict'; end if;
   return jsonb_build_object('id',i.id,'token',null,'expires_at',i.expires_at);
 end if;
 if exists(select from auth.users u where u.id=me and lower(u.email)=lower(trim(p_email))) then raise exception 'invalid_input'; end if;
 if (select count(*) from private.ride_rider_invites where sponsor_id=me and created_at>now()-interval '1 hour')>=12 then raise exception 'rate_limited'; end if;
 select * into q from private.ride_quotes where id=p_quote and environment=env and actor_id=me for update;
 if not found then raise exception 'not_allowed'; end if;
 if q.passenger_id<>me or q.booking_id is not null or q.existing_ride_id is not null or q.status<>'awaiting_consent' or q.expires_at<=now()
   or q.required_users<>array[me] or exists(select from private.ride_consents where quote_id=q.id)
   or exists(select from private.ride_quote_funding where quote_id=q.id)
   or exists(select from private.ride_quote_dependents where quote_id=q.id)
   or exists(select from private.ride_quote_modes where quote_id=q.id and modality not in ('car','van','assist','wav')) then raise exception 'quote_unavailable'; end if;
 if exists(select from jsonb_array_elements(q.request_legs) x where x ?| array['replaces','next_booking_id','service_endpoint']) then
   raise exception 'invalid_input'; end if;
 end_at:=least(now()+make_interval(mins=>p_minutes),coalesce(q.scheduled_at,'infinity'::timestamptz));
 for e in select value from jsonb_array_elements(q.legs) loop
   v_seq:=v_seq+1;
   if e->>'route_id' is not null then
     select * into c from private.ride_route_cases where id=(e->>'route_id')::uuid
       and environment=env and passenger_id=me and booking_id is null and client_id is null
       and service_endpoint is null and status='verified' and valid_until>now() for share;
     if not found or c.origin_area<>e->>'origin' or c.destination_area<>e->>'destination'
       or c.meters<>(e->>'meters')::int or exists(select from public.ride_legs where route_case_id=c.id) then
       raise exception 'route_unavailable'; end if;
     select * into pt from private.ride_route_points where route_id=c.id and delete_by>now() for share;
     if not found or pt.origin is null or pt.destination is null then raise exception 'route_unavailable'; end if;
     select to_jsonb(f)-'route_id' into pref from private.ride_route_preferences f where route_id=c.id for share;
     if (pref->>'class_code') is distinct from (e->>'class_code') then raise exception 'requote_required'; end if;
     snapshots:=snapshots||jsonb_build_array(jsonb_build_object('seq',v_seq,'route',c.id,'preferences',pref));
     end_at:=least(end_at,c.valid_until,pt.delete_by);
   elsif env='live' then raise exception 'verified_route_required';
   end if;
   if not private.ride_party_allowed(env,'delegated_ride',e->>'origin',e->>'destination',
      (e->>'pickup_at')::timestamptz+make_interval(mins=>(e->>'duration_minutes')::int)) then raise exception 'ride_feature_disabled'; end if;
 end loop;
 update private.ride_quotes set status='superseded' where id=q.id;
 insert into private.ride_rider_invites(id,environment,sponsor_id,source_quote,request_legs,scheduled_at,ceiling_cents,instructions,
   token_hash,recipient_hash,request_hash,expires_at)
  values(p_key,env,me,q.id,case when q.scheduled_at is null then jsonb_set(q.request_legs,'{0}',(q.request_legs->0)-'pickup_at') else q.request_legs end,
   q.scheduled_at,q.total_cents,note,sha256(convert_to(token,'UTF8')),
   sha256(convert_to(token||lower(trim(p_email)),'UTF8')),h,end_at)
  returning * into i;
 insert into private.ride_rider_invite_routes(invite_id,seq,source_route_id,preferences)
   select i.id,(s->>'seq')::int,(s->>'route')::uuid,nullif(s->'preferences','null'::jsonb)
   from jsonb_array_elements(snapshots) s;
 return jsonb_build_object('id',i.id,'token',token,'expires_at',i.expires_at);
end $$;

-- Private capability: only the confirmed invite reader reaches this through the public
-- acceptance function. Fresh route ids prevent a payer from reading later route changes,
-- driver navigation or GPS. Measurement validity and provenance are never renewed;
-- after a ride is created its own points follow the existing trip-retention trigger.
create function private.ride_copy_invited_routes(p_invite uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); i private.ride_rider_invites; s private.ride_rider_invite_routes;
 c private.ride_route_cases; pt private.ride_route_points; copied uuid; legs jsonb:='[]'; e jsonb; v_seq int:=0;
begin
 if not private.ride_active_user(me) then raise exception 'not_allowed'; end if;
 select * into i from private.ride_rider_invites where id=p_invite and environment=private.ride_env()
   and status='pending' and expires_at>now() and sponsor_id<>me;
 if not found then raise exception 'ride_invite_unavailable'; end if;
 for e in select value from jsonb_array_elements(i.request_legs) loop
   v_seq:=v_seq+1;
   if e->>'route_id' is not null then
     select * into s from private.ride_rider_invite_routes x where x.invite_id=i.id and x.seq=v_seq
       and x.source_route_id=(e->>'route_id')::uuid;
     if not found then raise exception 'route_unavailable'; end if;
     select * into c from private.ride_route_cases where id=s.source_route_id and environment=i.environment
       and passenger_id=i.sponsor_id and booking_id is null and client_id is null and service_endpoint is null
       and status='verified' and valid_until>now() for share;
     if not found or c.origin_area<>e->>'origin' or c.destination_area<>e->>'destination'
       or exists(select from public.ride_legs where route_case_id=c.id) then raise exception 'route_unavailable'; end if;
     select * into pt from private.ride_route_points where route_id=c.id and delete_by>now() for share;
     if not found or pt.origin is null or pt.destination is null then raise exception 'route_unavailable'; end if;
     insert into private.ride_route_cases(environment,request_key,creator_id,passenger_id,origin_area,destination_area,
       status,reviewer_id,meters,minutes,source_ref,valid_until)
       values(c.environment,gen_random_uuid(),me,me,c.origin_area,c.destination_area,'verified',c.reviewer_id,
         c.meters,c.minutes,c.source_ref,least(c.valid_until,i.expires_at)) returning id into copied;
     insert into private.ride_route_points(route_id,origin,destination,initial_digest,delete_by,stops,instruction,geometry,route_version)
       values(copied,pt.origin,pt.destination,pt.initial_digest,pt.delete_by,pt.stops,pt.instruction,pt.geometry,pt.route_version);
     if s.preferences is not null then
       insert into private.ride_route_preferences
         select (jsonb_populate_record(null::private.ride_route_preferences,s.preferences||jsonb_build_object('route_id',copied))).*;
     end if;
     e:=jsonb_set(e,'{route_id}',to_jsonb(copied));
   elsif i.environment='live' then raise exception 'verified_route_required';
   end if;
   legs:=legs||jsonb_build_array(e);
 end loop;
 return legs;
end $$;
revoke all on function private.ride_copy_invited_routes(uuid) from public,anon,authenticated,service_role;

create or replace function public.ride_rider_invite(p_token text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare me uuid:=auth.uid(); i private.ride_rider_invites; state text; channel private.ride_staffed_channels; access private.ride_access_quotes;
begin
 if not private.ride_active_user(me) then return null; end if;
 i:=private.ride_find_rider_invite(p_token);
 if i.id is null or i.sponsor_id=me or (i.rider_id is not null and i.rider_id<>me) then return null; end if;
 state:=case when i.status='pending' and i.expires_at<=now() then 'expired' else i.status end;
 select * into channel from private.ride_staffed_channels c where upper(c.hours)>now()
   order by (c.hours @> now()) desc,lower(c.hours),c.id limit 1;
 select * into access from private.ride_access_quotes where quote_id=i.source_quote;
 return jsonb_build_object('id',i.id,'status',state,
   'assistance',access.assistance,'companion',coalesce(access.companion,false),
   'legs',case when state in ('pending','accepted') then (select coalesce(jsonb_agg(jsonb_build_object('seq',x.n,'origin',x.leg->>'origin',
       'destination',x.leg->>'destination','pickup_at',x.leg->>'pickup_at',
       'requires_route',x.leg->>'route_id' is not null,
       'route',case when state='pending' then (select jsonb_build_object('origin',pt.origin,'destination',pt.destination,
          'stops',pt.stops,'instruction',pt.instruction)
         from private.ride_rider_invite_routes s join private.ride_route_cases rc on rc.id=s.source_route_id
         join private.ride_route_points pt on pt.route_id=rc.id
         where s.invite_id=i.id and s.seq=x.n and rc.environment=i.environment and rc.passenger_id=i.sponsor_id
           and rc.status='verified' and rc.valid_until>now() and pt.delete_by>now()
           and not exists(select from public.ride_legs used where used.route_case_id=rc.id)) end) order by x.n),'[]'::jsonb)
     from jsonb_array_elements(i.request_legs) with ordinality x(leg,n)) else '[]'::jsonb end,
   'scheduled_at',i.scheduled_at,
   'instructions',case when state='pending' or (state='accepted' and i.answered_at>now()-interval '24 hours') then i.instructions end,
   'expires_at',i.expires_at,'simulation',i.environment='simulation',
   'support',case when channel.id is not null then jsonb_build_object('channel',channel.channel,'address',channel.address,'team',channel.team,
     'on_duty',channel.hours @> now()) end);
end $$;
create or replace function public.ride_answer_rider_invite(p_token text,p_accept boolean,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=private.require_ride_feature('module'); i private.ride_rider_invites; q private.ride_quotes; v jsonb; c jsonb; mandate uuid; desired text; legs jsonb; access private.ride_access_quotes;
begin
 if p_accept is null or p_key is null then raise exception 'invalid_input'; end if;
 i:=private.ride_find_rider_invite(p_token);
 if i.id is null then raise exception 'ride_invite_unavailable'; end if;
 select * into strict i from private.ride_rider_invites where id=i.id for update;
 desired:=case when p_accept then 'accepted' else 'declined' end;
 if i.rider_id=me and (i.status=desired or (p_accept and i.status='reprice')) then
   return jsonb_build_object('status',i.status,'quote_id',i.quote_id,'ride_id',(select r.id from public.rides r where r.quote_id=i.quote_id));
 end if;
 if i.status<>'pending' or i.expires_at<=now() or i.sponsor_id=me or not private.ride_active_user(i.sponsor_id) then
   raise exception 'ride_invite_unavailable'; end if;
 if not p_accept then
   update private.ride_rider_invites set status='declined',rider_id=me,answered_at=now(),instructions=null where id=i.id;
   return jsonb_build_object('status','declined','quote_id',null,'ride_id',null);
 end if;
 begin
   legs:=private.ride_copy_invited_routes(i.id);
   select * into access from private.ride_access_quotes where quote_id=i.source_quote;
   mandate:=private.ride_grant_mandate('sponsor',me,i.sponsor_id,i.ceiling_cents,1,i.expires_at);
   begin
     if access.quote_id is not null then
       v:=private.ride_quote_access_door(p_key,null,i.scheduled_at,legs,access.assistance,access.companion);
     else
       v:=public.ride_quote(p_key,null,i.scheduled_at,legs);
     end if;
   exception when raise_exception then
     if sqlerrm='invalid_schedule' then raise exception 'ride_invite_unavailable'; end if;
     raise;
   end;
   select * into strict q from private.ride_quotes where id=(v->>'id')::uuid;
   if q.total_cents>i.ceiling_cents then raise exception 'ride_invite_reprice'; end if;
   q:=private.ride_apply_mandate(q.id,mandate);
   c:=public.ride_consent(q.id,true);
   if c->>'status' is distinct from 'requested' then raise exception 'ride_invite_unavailable'; end if;
 exception when raise_exception then
   if sqlerrm<>'ride_invite_reprice' then raise; end if;
   update private.ride_rider_invites set status='reprice',rider_id=me,answered_at=now() where id=i.id;
   return jsonb_build_object('status','reprice','quote_id',null,'ride_id',null);
 end;
 update private.ride_rider_invites set status='accepted',rider_id=me,quote_id=q.id,answered_at=now() where id=i.id;
 return jsonb_build_object('status','accepted','quote_id',q.id,'ride_id',(c->>'ride_id')::uuid);
end $$;

revoke all on function public.ride_invite_rider(uuid,text,int,text,uuid),public.ride_rider_invite(text),
 public.ride_answer_rider_invite(text,boolean,uuid) from public,anon,authenticated,service_role;
grant execute on function public.ride_invite_rider(uuid,text,int,text,uuid),public.ride_rider_invite(text),
 public.ride_answer_rider_invite(text,boolean,uuid) to authenticated;
