-- One rehearsal-reference rule for the whole ride product. The registries (100801) folded only
-- canonical accents; the activation console (100701) also folded compatibility forms and invisible
-- characters but refused every word starting with "test" (testemunho, testamento). Both now read:
-- compatibility-folded, marks and invisible characters stripped, leading punctuation ignored, and
-- ficticio/ensaio as a prefix or teste/test as a whole word.
create or replace function private.is_rehearsal_ref(p text) returns boolean language sql immutable strict set search_path='' as $$
 select lower(private.ride_activation_fold(p)) ~ '^[^a-z0-9]*(ficticio|ensaio|teste?([^a-z0-9]|$))'
$$;
create or replace function private.ride_activation_real_ref(p text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(length(trim(p)) between 1 and 160 and not private.is_rehearsal_ref(p),false)
$$;
-- The function body changed under existing check constraints: validate every live row again.
do $$
declare r record;
begin
 for r in select conrelid::regclass t,conname from pg_constraint
   where contype='c' and connamespace='private'::regnamespace and pg_get_constraintdef(oid) like '%is_rehearsal_ref%' loop
   execute format('alter table %s drop constraint %I, add constraint %I %s',r.t,r.conname,r.conname,
     (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid=r.t and c.conname=r.conname));
 end loop;
end $$;

-- The dedicated autonomous panel closes a safe-stop case with the general queue rules: the
-- closer is on shift, and a case taken by another operator is theirs to close.
alter function public.admin_resolve_ride_av_support(uuid,text) rename to ride_before_shift_av_resolve;
alter function public.ride_before_shift_av_resolve(uuid,text) set schema private;
create function public.admin_resolve_ride_av_support(p_trip uuid,p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); c private.ride_av_support_cases; a private.ride_support_assignments;
begin
 perform private.ride_registry_admin();
 if p_trip is null or p_code is null or p_code not in ('assisted','rebooked','escalated') then raise exception 'invalid_input'; end if;
 select * into c from private.ride_av_support_cases where trip_id=p_trip order by opened_at desc limit 1;
 if found and not exists(select from public.support_tasks s where s.id=c.task_id and s.resolved_at is not null) then
   if private.ride_support_shift(v_uid) is null then raise exception 'ride_support_off_duty'; end if;
   select * into a from private.ride_support_assignments where task_id=c.task_id;
   if found and a.claimed_by is distinct from v_uid then raise exception 'ride_support_claimed'; end if;
 end if;
 return private.ride_before_shift_av_resolve(p_trip,p_code);
end $$;
revoke all on function private.ride_before_shift_av_resolve(uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.admin_resolve_ride_av_support(uuid,text) from public,anon,service_role;
grant execute on function public.admin_resolve_ride_av_support(uuid,text) to authenticated;
