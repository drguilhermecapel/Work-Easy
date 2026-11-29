-- Administrative editing needs a zone's own switch, separately from the effective
-- passenger availability (zone AND partner). Keep the public zone projection unchanged.
create or replace function public.admin_ride_av_registry() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 return jsonb_build_object('simulation',v_env='simulation','areas',private.ride_registry_areas(v_env),
  'partners',coalesce((select jsonb_agg(private.ride_av_partner_view(p) order by p.name,p.id)
     from (select x.* from private.ride_av_partners x where x.environment=v_env order by x.name,x.id limit 100) p),'[]'),
  'zones',coalesce((select jsonb_agg(private.ride_av_zone_view(z)||jsonb_build_object('configured_enabled',z.enabled) order by z.name,z.id)
     from (select x.* from private.ride_av_zones x where x.environment=v_env order by x.name,x.id limit 200) z),'[]'),
  'trips',coalesce((select jsonb_agg(private.ride_av_trip_view(t) order by t.created_at desc,t.id)
     from (select x.* from private.ride_av_trips x where x.environment=v_env order by x.created_at desc,x.id limit 100) t),'[]'));
end $$;

alter function public.admin_save_ride_av_zone(uuid,uuid,text,text[],time,time,text,text,int,boolean) set schema private;
alter function private.admin_save_ride_av_zone(uuid,uuid,text,text[],time,time,text,text,int,boolean)
 rename to ride_av_save_zone_before_configured_view;
create function public.admin_save_ride_av_zone(p_id uuid,p_partner uuid,p_name text,p_areas text[],p_open_from time,p_open_until time,
 p_conditions text,p_paused_reason text,p_fare_cents int,p_enabled boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_result jsonb;
begin
 v_result:=private.ride_av_save_zone_before_configured_view(p_id,p_partner,p_name,p_areas,p_open_from,p_open_until,
   p_conditions,p_paused_reason,p_fare_cents,p_enabled);
 return v_result||jsonb_build_object('configured_enabled',p_enabled);
end $$;

-- An operational reference may be older than the bounded registry list. Exact reads use
-- the same administrator gate and the same projection, without changing list limits,
-- relying on passenger feature flags, or exposing whether an id exists elsewhere.
create function public.admin_ride_av_trip(p_trip uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); t private.ride_av_trips;
begin
 select * into t from private.ride_av_trips where id=p_trip and environment=v_env;
 if not found then raise exception 'not_allowed'; end if;
 return private.ride_av_trip_view(t);
end $$;
create function public.admin_ride_rental_booking(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); b private.ride_rental_bookings;
begin
 select * into b from private.ride_rental_bookings where id=p_booking and environment=v_env;
 if not found then raise exception 'not_allowed'; end if;
 return private.ride_rental_booking_view(b);
end $$;

revoke all on function private.ride_av_save_zone_before_configured_view(uuid,uuid,text,text[],time,time,text,text,int,boolean)
 from public,anon,authenticated,service_role;
revoke all on function public.admin_ride_av_registry(),
 public.admin_save_ride_av_zone(uuid,uuid,text,text[],time,time,text,text,int,boolean),
 public.admin_ride_av_trip(uuid),public.admin_ride_rental_booking(uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.admin_ride_av_registry(),
 public.admin_save_ride_av_zone(uuid,uuid,text,text[],time,time,text,text,int,boolean),
 public.admin_ride_av_trip(uuid),public.admin_ride_rental_booking(uuid) to authenticated;
