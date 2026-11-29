-- An invitation may create an obligation for two accounts. Lock both live profiles
-- in UUID order before the invite, quote, route or mandate; account erasure holds the
-- profile first. A stale snapshot can therefore never create a ride after erasure.
alter function public.ride_invite_rider(uuid,text,int,text,uuid) rename to ride_invite_rider_before_actor_lock;
alter function public.ride_invite_rider_before_actor_lock(uuid,text,int,text,uuid) set schema private;
create function public.ride_invite_rider(p_quote uuid,p_email text,p_minutes int,p_instructions text,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform private.ride_lock_live_profile();
 return private.ride_invite_rider_before_actor_lock(p_quote,p_email,p_minutes,p_instructions,p_key);
end $$;

alter function public.ride_answer_rider_invite(text,boolean,uuid) rename to ride_answer_rider_invite_before_actor_lock;
alter function public.ride_answer_rider_invite_before_actor_lock(text,boolean,uuid) set schema private;
create function public.ride_answer_rider_invite(p_token text,p_accept boolean,p_key uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=private.require_ride_feature('module'); i private.ride_rider_invites; p record; live_count int:=0;
begin
 if p_accept is null or p_key is null then raise exception 'invalid_input'; end if;
 i:=private.ride_find_rider_invite(p_token);
 if i.id is null or i.sponsor_id=me then raise exception 'ride_invite_unavailable'; end if;
 for p in select id,deleted_at from public.profiles where id in (me,i.sponsor_id) order by id for no key update loop
   if p.deleted_at is not null then raise exception 'ride_invite_unavailable'; end if;
   live_count:=live_count+1;
 end loop;
 if live_count<>2 then raise exception 'ride_invite_unavailable'; end if;
 -- The underlying entry point re-reads and locks the invite after these waits,
 -- preserving token checks, expiration, revocation, replay and the price ceiling.
 return private.ride_answer_rider_invite_before_actor_lock(p_token,p_accept,p_key);
end $$;
revoke all on function private.ride_invite_rider_before_actor_lock(uuid,text,int,text,uuid),
 private.ride_answer_rider_invite_before_actor_lock(text,boolean,uuid),
 public.ride_invite_rider(uuid,text,int,text,uuid),public.ride_answer_rider_invite(text,boolean,uuid)
 from public,anon,authenticated,service_role;
grant execute on function public.ride_invite_rider(uuid,text,int,text,uuid),public.ride_answer_rider_invite(text,boolean,uuid) to authenticated;

-- A row trigger runs after its departure/leg row is already locked. A concurrent
-- account erasure can own the driver's row and need that departure next. Do not
-- wait in the opposite order: refuse this calendar change for a fresh retry instead.
-- The normal provider -> driver order and all overlap checks remain in force.
create or replace function private.guard_ride_shuttle_schedule() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_minutes int;
begin
 if new.driver_id is null or new.state='cancelled' then new.driver_slot:=null; return new; end if;
 select l.minutes into v_minutes from private.ride_shuttle_lines l where l.id=new.line_id for share;
 if tg_op='UPDATE' and old.driver_slot is not null and (new.line_id,new.departs_at)=(old.line_id,old.departs_at) then
   new.driver_slot:=old.driver_slot;
 else
   new.driver_slot:=tstzrange(new.departs_at,new.departs_at+make_interval(mins=>v_minutes),'[)');
 end if;
 if tg_op='UPDATE' and old.state in ('open','departed') and new.driver_id is not distinct from old.driver_id
   and new.driver_slot is not distinct from old.driver_slot then return new; end if;
 begin
   perform 1 from public.providers where id=new.driver_id for no key update nowait;
   perform 1 from public.ride_drivers where id=new.driver_id for update nowait;
 exception when lock_not_available then raise exception 'driver_unavailable';
 end;
 if private.ride_shuttle_overlaps(new.driver_id,new.driver_slot,new.id)
   or exists(select from public.ride_legs l where l.driver_id=new.driver_id
     and l.status in ('accepted','arriving','boarded','unknown') and coalesce(l.driver_slot,l.slot) && new.driver_slot)
   or exists(select from public.bookings b where b.provider_id=new.driver_id
     and b.status in ('requested','accepted','paid','in_progress') and b.period && new.driver_slot)
   or exists(select from public.shifts s where s.provider_id=new.driver_id
     and s.status in ('assigned','checked_in') and s.period && new.driver_slot)
 then raise exception 'driver_unavailable'; end if;
 return new;
end $$;
create or replace function private.guard_ride_leg_shuttle_conflict() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.driver_id is null or new.status not in ('accepted','arriving','boarded','unknown') then return new; end if;
 -- State progress and account-erasure reconciliation keep the same commitment.
 -- They need no new calendar lock and must remain possible during a supply pause.
 if tg_op='UPDATE' and old.status in ('accepted','arriving','boarded','unknown')
   and new.driver_id is not distinct from old.driver_id
   and coalesce(new.driver_slot,new.slot) is not distinct from coalesce(old.driver_slot,old.slot) then return new; end if;
 begin
   perform 1 from public.providers where id=new.driver_id for no key update nowait;
   perform 1 from public.ride_drivers where id=new.driver_id for update nowait;
 exception when lock_not_available then raise exception 'driver_unavailable';
 end;
 if private.ride_shuttle_overlaps(new.driver_id,coalesce(new.driver_slot,new.slot)) then raise exception 'driver_unavailable'; end if;
 return new;
end $$;
revoke all on function private.guard_ride_shuttle_schedule(),private.guard_ride_leg_shuttle_conflict() from public,anon,authenticated,service_role;
