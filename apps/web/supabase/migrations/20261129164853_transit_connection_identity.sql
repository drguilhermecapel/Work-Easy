-- A transit connection belongs to the two named stops whose access was checked. Stops
-- are addressed by (line, sequence), so reordering a line must not silently move an
-- existing connection onto another place. Remove that connection explicitly, revise
-- the line, then register the newly checked connection. Accessibility and access notes
-- remain editable without changing the identity of a stop.

-- Registry writers always lock the participating lines in UUID order before touching
-- stops or connections. A connection saved concurrently with a line revision therefore
-- observes either the old structure or the completed new one, never an in-between list.
create function private.ride_transit_registry_lock_lines(p_env text,p_lines uuid[]) returns void
language plpgsql security definer set search_path='' as $$
begin
 perform l.id from private.ride_transit_lines l
 where l.environment=p_env and l.id=any(p_lines) order by l.id for update;
end $$;

create function private.guard_ride_transit_connected_stop() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.line_id,new.seq,new.area,new.name) is not distinct from
   (old.line_id,old.seq,old.area,old.name) then return new; end if;
 if exists(select from private.ride_transit_connections c
   where (c.from_line,c.from_seq)=(old.line_id,old.seq) or (c.to_line,c.to_seq)=(old.line_id,old.seq)) then
   raise exception 'ride_transit_connection_in_use';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger ride_transit_connected_stop before update or delete on private.ride_transit_stops
 for each row execute function private.guard_ride_transit_connected_stop();

alter function public.admin_save_ride_transit_line(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb) set schema private;
alter function private.admin_save_ride_transit_line(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb)
 rename to ride_transit_line_before_connection_guard;
create function public.admin_save_ride_transit_line(p_id uuid,p_operator uuid,p_code text,p_name text,p_kind text,p_licence_ref text,
 p_licence_until timestamptz,p_enabled boolean,p_stops jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 -- Keep the original registry-id -> line lock order, including concurrent first saves.
 if p_id is not null then perform pg_advisory_xact_lock(hashtextextended('ride_registry:'||p_id::text,0)); end if;
 perform private.ride_transit_registry_lock_lines(v_env,array[p_id]);
 return private.ride_transit_line_before_connection_guard(p_id,p_operator,p_code,p_name,p_kind,p_licence_ref,
   p_licence_until,p_enabled,p_stops);
end $$;

alter function public.admin_save_ride_transit_connection(uuid,int,uuid,int,int,boolean,text) set schema private;
alter function private.admin_save_ride_transit_connection(uuid,int,uuid,int,int,boolean,text)
 rename to ride_transit_connection_before_line_lock;
create function public.admin_save_ride_transit_connection(p_from_line uuid,p_from_seq int,p_to_line uuid,p_to_seq int,p_walk_minutes int,
 p_step_free boolean,p_note text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin();
begin
 perform private.ride_transit_registry_lock_lines(v_env,array[p_from_line,p_to_line]);
 return private.ride_transit_connection_before_line_lock(p_from_line,p_from_seq,p_to_line,p_to_seq,p_walk_minutes,p_step_free,p_note);
end $$;

-- Repeating a removal of an already absent connection answers false and adds no audit
-- entry. Nothing else on either line is removed; the stops and all other links survive.
create function public.admin_remove_ride_transit_connection(p_from_line uuid,p_from_seq int,p_to_line uuid,p_to_seq int) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_env text:=private.ride_registry_admin(); o private.ride_transit_connections;
begin
 if p_from_line is null or p_to_line is null or p_from_line=p_to_line or p_from_seq is null or p_from_seq not between 1 and 40
   or p_to_seq is null or p_to_seq not between 1 and 40 then raise exception 'invalid_input'; end if;
 perform private.ride_transit_registry_lock_lines(v_env,array[p_from_line,p_to_line]);
 if (select count(*) from private.ride_transit_lines l where l.environment=v_env and l.id in (p_from_line,p_to_line))<>2 then
   raise exception 'invalid_input';
 end if;
 delete from private.ride_transit_connections c
 where (c.from_line,c.from_seq,c.to_line,c.to_seq)=(p_from_line,p_from_seq,p_to_line,p_to_seq) returning * into o;
 if not found then return false; end if;
 perform private.audit('ride.transit_connection_removed','ride_transit_connections',
   o.from_line::text||':'||o.from_seq||'>'||o.to_line::text||':'||o.to_seq,
   jsonb_build_object('walk_minutes',o.walk_minutes,'step_free',o.step_free,'environment',v_env));
 return true;
end $$;

revoke all on function private.ride_transit_registry_lock_lines(text,uuid[]),private.guard_ride_transit_connected_stop(),
 private.ride_transit_line_before_connection_guard(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb),
 private.ride_transit_connection_before_line_lock(uuid,int,uuid,int,int,boolean,text)
 from public,anon,authenticated,service_role;
revoke all on function public.admin_save_ride_transit_line(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb),
 public.admin_save_ride_transit_connection(uuid,int,uuid,int,int,boolean,text),
 public.admin_remove_ride_transit_connection(uuid,int,uuid,int)
 from public,anon,authenticated,service_role;
grant execute on function public.admin_save_ride_transit_line(uuid,uuid,text,text,text,text,timestamptz,boolean,jsonb),
 public.admin_save_ride_transit_connection(uuid,int,uuid,int,int,boolean,text),
 public.admin_remove_ride_transit_connection(uuid,int,uuid,int) to authenticated;
