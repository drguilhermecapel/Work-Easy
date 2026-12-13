-- Central de Mobilidade, direct entry (follows 20261212090000 and 20261212100000).
-- The passenger types any two addresses and opens another ride app with them, without a route
-- case and without the WorkEasy network: the list of 20261212090000 sits inside the ride request,
-- so it needs the module, the quote switch and a measured route inside a served area, and a
-- deployment without a network of its own (no area, no driver) could never show it.
--
-- What this entry keeps: the same switch (external_apps_enabled, with its validity in the live
-- environment), the same listed apps, the same hourly limit, the same record without coordinates
-- or address and the same audit entry. What it does not need: module_enabled, quote_enabled, the
-- release of the network, a served area. It never has an estimate: nothing was measured.
-- The two points stay in the browser, which builds the link; the server stores no position.
--
-- Addresses come from a geocoder called by the Edge Function ride-geocode. Two service-only
-- functions serve it: a gate with a per-account limit and the served area of each answer.

-- ── Handoffs without a route case ──
alter table private.ride_external_handoffs alter column route_case_id drop not null,
 alter column origin_area drop not null, alter column destination_area drop not null,
 add constraint ride_external_handoffs_scope
   check((route_case_id is null)=(origin_area is null) and (route_case_id is null)=(destination_area is null)),
 -- A direct handoff has no measurement, so it never carries a range.
 add constraint ride_external_handoffs_direct_range check(route_case_id is not null or low_cents is null);

-- ── Reading ──
create function private.ride_external_direct_on() returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select n.external_apps_enabled and (n.environment<>'live'
     or (n.external_apps_until is not null and n.external_apps_until>now()))
   from private.ride_network n where n.environment=private.ride_env()),false)
$$;
create function private.require_ride_external_direct() returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_uid uuid:=auth.uid();
begin
 if v_uid is null or not private.ride_active_user(v_uid) then raise exception 'not_allowed'; end if;
 if not private.ride_external_direct_on() then raise exception 'ride_feature_disabled'; end if;
 return v_uid;
end $$;

-- The listed apps, in order. Never an estimate and never a position.
create function public.ride_external_direct_options() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_ride_external_direct();
 return coalesce((select jsonb_agg(jsonb_build_object('code',a.code,'has_prefill',a.code<>'indrive','estimate',null) order by a.position)
   from private.ride_external_apps a where a.environment=private.ride_env() and private.ride_external_app_listed(a)),'[]'::jsonb);
end $$;

-- Records that the passenger chose an app. The points are not sent here and are not answered.
create function public.ride_external_direct_handoff(p_key text,p_app text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_ride_external_direct(); a private.ride_external_apps; h private.ride_external_handoffs;
 v_replayed boolean:=false;
begin
 if p_key is null or p_key !~ '^[A-Za-z0-9_-]{8,64}$' or p_app is null then raise exception 'invalid_input'; end if;
 -- Serializes retries of one account, and with its erasure.
 perform private.ride_lock_live_profile();
 select * into h from private.ride_external_handoffs x where x.actor_id=u and x.request_key=p_key;
 if found then
   if h.app<>p_app or h.route_case_id is not null then raise exception 'idempotency_conflict'; end if;
   v_replayed:=true;
 end if;
 select * into a from private.ride_external_apps x where x.environment=private.ride_env() and x.code=p_app;
 if not found or not private.ride_external_app_listed(a) then raise exception 'ride_external_app_unavailable'; end if;
 if not v_replayed then
   if (select count(*) from private.ride_external_handoffs x where x.actor_id=u and x.created_at>now()-interval '1 hour')>=20 then
     raise exception 'rate_limited'; end if;
   insert into private.ride_external_handoffs(environment,actor_id,app,request_key) values(a.environment,u,a.code,p_key) returning * into h;
   perform private.audit('ride.external_handoff','ride_external_handoffs',h.id::text,
     jsonb_build_object('environment',h.environment,'app',h.app,'direct',true));
 end if;
 return jsonb_build_object('id',h.id,'app',h.app,'has_prefill',a.code<>'indrive','replayed',v_replayed,'origin',null,'destination',null);
end $$;

-- The flag the passenger screens read, beside external_apps: true where the direct entry is on.
alter function public.ride_dashboard() rename to ride_dashboard_before_external_direct;
alter function public.ride_dashboard_before_external_direct() set schema private;
create function public.ride_dashboard() returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_dashboard_before_external_direct()||jsonb_build_object('external_direct',private.ride_external_direct_on())
$$;

-- The administration screen also says whether the direct entry is in effect.
alter function public.ride_admin_external_apps() rename to ride_admin_external_apps_before_direct;
alter function public.ride_admin_external_apps_before_direct() set schema private;
create function public.ride_admin_external_apps() returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_admin_external_apps_before_direct()||jsonb_build_object('direct_in_effect',private.ride_external_direct_on())
$$;

-- ── Address search ──
-- One row per account and minute, only to limit the search; it says nothing of what was typed.
create table private.ride_geocode_usage(
 user_id uuid not null references public.profiles(id) on delete cascade,
 minute timestamptz not null,
 calls integer not null default 1 check(calls>0),
 primary key(user_id,minute)
);
alter table private.ride_geocode_usage enable row level security;
revoke all on private.ride_geocode_usage from public,anon,authenticated,service_role;

-- Called by ride-geocode before it asks the geocoder: the account must be active, the search must
-- have a use here (the direct entry or the ride request) and the account stays under 60 a minute.
create function public.ride_geocode_gate(p_user uuid) returns void language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_env(); v_calls integer;
begin
 if p_user is null or not private.ride_active_user(p_user) then raise exception 'not_allowed'; end if;
 if not private.ride_external_direct_on() and not exists(select from private.ride_network n where n.environment=v_env
     and n.module_enabled and n.quote_enabled and (v_env<>'live' or private.ride_activation_network_current())) then
   raise exception 'ride_feature_disabled'; end if;
 delete from private.ride_geocode_usage g where g.user_id=p_user and g.minute<now()-interval '10 minutes';
 insert into private.ride_geocode_usage(user_id,minute) values(p_user,date_trunc('minute',now()))
   on conflict(user_id,minute) do update set calls=private.ride_geocode_usage.calls+1 returning calls into v_calls;
 if v_calls>60 then raise exception 'rate_limited'; end if;
end $$;

-- The served area of each point, in the order given, or null outside every area that can be
-- quoted. p_points is an array of {lat,lng}; anything else answers null for that entry.
create function public.ride_geocode_areas(p_points jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_env();
begin
 if jsonb_typeof(p_points) is distinct from 'array' or jsonb_array_length(p_points)>20 then raise exception 'invalid_input'; end if;
 return coalesce((select jsonb_agg(case when jsonb_typeof(e.p->'lat')='number' and jsonb_typeof(e.p->'lng')='number'
       and (e.p->>'lat')::double precision between -90 and 90 and (e.p->>'lng')::double precision between -180 and 180 then
     (select a.area from private.ride_route_areas a where a.environment=v_env and private.ride_area_allowed(v_env,a.area,'quote')
        and point((e.p->>'lng')::double precision,(e.p->>'lat')::double precision)<@a.boundary order by a.area limit 1) end order by e.i)
   from jsonb_array_elements(p_points) with ordinality e(p,i)),'[]'::jsonb);
end $$;

-- The usage rows leave with the handoffs: after an hour, and with the account.
create or replace function private.purge_ride_external_handoffs(p_subject uuid default null) returns void
language sql security definer set search_path='' as $$
 delete from private.ride_external_handoffs h where h.created_at<now()-interval '30 days' or h.actor_id=p_subject
   or exists(select from public.profiles p where p.id=h.actor_id and p.deleted_at is not null);
 delete from private.ride_geocode_usage g where g.minute<now()-interval '1 hour' or g.user_id=p_subject
   or exists(select from public.profiles p where p.id=g.user_id and p.deleted_at is not null);
$$;

-- ── Grants ──
revoke all on function private.ride_external_direct_on(),private.require_ride_external_direct(),
 private.ride_dashboard_before_external_direct(),private.ride_admin_external_apps_before_direct()
 from public,anon,authenticated,service_role;
-- Session RPCs: the passenger or administrator comes from the session, so service_role has none.
do $$ declare f regprocedure; begin
 foreach f in array array['public.ride_external_direct_options()','public.ride_external_direct_handoff(text,text)',
   'public.ride_dashboard()','public.ride_admin_external_apps()']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
-- Called only by the Edge Function, with the account it authenticated.
revoke all on function public.ride_geocode_gate(uuid),public.ride_geocode_areas(jsonb) from public,anon,authenticated;
grant execute on function public.ride_geocode_gate(uuid),public.ride_geocode_areas(jsonb) to service_role;
