-- Central de Mobilidade, leg scope (follows 20261212090000). The list of other ride apps also
-- serves a leg of the passenger's own standalone ride whose search on the WorkEasy network ended
-- without a driver. The measurement is the one the leg was priced with, so its 30 minute validity
-- does not apply; everything else is as for a route case: the same switches, the same listed
-- apps, the same hourly limit, the same record without coordinates and the same audit entry.
-- Nothing is read from another company.

-- The route case behind a leg the caller may hand to another app, or an error. A leg of transport
-- linked to a booking, of another passenger, carrying a dependent (the guardian is the passenger
-- of record, and that trip has parties arranged here), or whose search is not over is refused
-- here, not on the screen.
create function private.ride_external_leg_case(p_leg uuid,u uuid) returns private.ride_route_cases
language plpgsql stable security definer set search_path='' as $$
declare c private.ride_route_cases; l public.ride_legs;
begin
 select x.* into l from public.ride_legs x join public.rides r on r.id=x.ride_id
  where x.id=p_leg and x.environment=private.ride_env() and r.passenger_id=u and r.booking_id is null and x.next_booking_id is null
    and not exists(select from private.ride_leg_dependents d where d.leg_id=x.id);
 if not found or l.route_case_id is null then raise exception 'not_allowed'; end if;
 select x.* into c from private.ride_route_cases x where x.id=l.route_case_id and x.environment=l.environment and x.passenger_id=u
   and x.booking_id is null and x.client_id is null;
 if not found then raise exception 'not_allowed'; end if;
 if l.status<>'requested' or not exists(select from private.ride_dispatch_rounds w where w.leg_id=l.id and w.status='no_driver') then
   raise exception 'route_unavailable'; end if;
 return c;
end $$;

create function private.ride_external_list(c private.ride_route_cases) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_agg(jsonb_build_object('code',a.code,'has_prefill',a.code<>'indrive',
     'estimate',private.ride_external_estimate(a,c)) order by a.position)
   from private.ride_external_apps a where a.environment=c.environment and private.ride_external_app_listed(a)),'[]'::jsonb)
$$;

create function public.ride_external_leg_options(p_leg uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.require_ride_external_apps();
begin
 if p_leg is null then raise exception 'invalid_input'; end if;
 return private.ride_external_list(private.ride_external_leg_case(p_leg,u));
end $$;

-- The handoff of 20261212090000 with the case given by its caller, so the route and the leg
-- entries write the same record. p_case is checked by the caller.
create function private.ride_external_record(u uuid,p_key text,p_app text,c private.ride_route_cases) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a private.ride_external_apps; pt private.ride_route_points; h private.ride_external_handoffs; e jsonb;
 v_replayed boolean:=false; v_prefill boolean;
begin
 select * into h from private.ride_external_handoffs x where x.actor_id=u and x.request_key=p_key;
 if found then
   if h.app<>p_app or h.route_case_id<>c.id then raise exception 'idempotency_conflict'; end if;
   v_replayed:=true;
 end if;
 select * into a from private.ride_external_apps x where x.environment=c.environment and x.code=p_app;
 if not found or not private.ride_external_app_listed(a) then raise exception 'ride_external_app_unavailable'; end if;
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

create function public.ride_external_leg_handoff(p_key text,p_app text,p_leg uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=private.require_ride_external_apps();
begin
 if p_key is null or p_key !~ '^[A-Za-z0-9_-]{8,64}$' or p_app is null or p_leg is null then raise exception 'invalid_input'; end if;
 -- Serializes retries of one account, and with its erasure.
 perform private.ride_lock_live_profile();
 return private.ride_external_record(u,p_key,p_app,private.ride_external_leg_case(p_leg,u));
end $$;

revoke all on function private.ride_external_leg_case(uuid,uuid),private.ride_external_list(private.ride_route_cases),
 private.ride_external_record(uuid,text,text,private.ride_route_cases) from public,anon,authenticated,service_role;
-- Session RPCs: the passenger comes from the session, so service_role has none.
do $$ declare f regprocedure; begin
 foreach f in array array['public.ride_external_leg_options(uuid)','public.ride_external_leg_handoff(text,text,uuid)']::regprocedure[] loop
   execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
   execute format('grant execute on function %s to authenticated',f);
 end loop;
end $$;
