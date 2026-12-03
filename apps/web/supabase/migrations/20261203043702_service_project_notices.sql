-- An active, fixed-format notice on the dependent appointment. It carries no
-- details of the other services or participants in the project.
create table public.service_project_notices (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.service_project_notices enable row level security;
revoke all on public.service_project_notices from public, anon, authenticated, service_role;
grant select on public.service_project_notices to authenticated;

create policy read_own_service_project_notice on public.service_project_notices for select to authenticated
using (exists (
  select from public.bookings b where b.id = booking_id and (select auth.uid()) in (b.client_id, b.provider_id)
    and b.status in ('accepted', 'paid', 'in_progress')
    and exists (select from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
));

create function private.publish_service_project_notice(p_booking uuid, p_expected_revision integer, p_expected_period tstzrange)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  provider uuid;
  participants integer;
  target public.bookings;
  saved_steps jsonb;
begin
  select b.provider_id into provider from public.bookings b
   where b.id = p_booking and b.client_id = me and b.origin = 'platform';
  if not found or provider is null or provider = me then raise exception 'not_allowed'; end if;

  -- Acquire the profile locks before the booking and plan. Erasure and plan
  -- saves also start with the profile, so the checks remain valid during insert.
  perform 1 from public.profiles p where p.id in (me, provider) and p.deleted_at is null order by p.id for share;
  get diagnostics participants = row_count;
  if participants <> 2 then raise exception 'not_allowed'; end if;

  select b.* into target from public.bookings b
   where b.id = p_booking and b.client_id = me and b.provider_id = provider and b.origin = 'platform'
     and b.request_id is not null and b.status in ('accepted', 'paid', 'in_progress')
   for share;
  if not found then raise exception 'not_allowed'; end if;
  if target.period is distinct from p_expected_period then raise exception 'slot_unavailable'; end if;

  select p.steps into saved_steps from public.service_project_plans p
   where p.client_id = me and p.revision = p_expected_revision;
  if not found or not exists (
    select from jsonb_array_elements(saved_steps) item
     where item->>'requestId' = target.request_id::text and jsonb_array_length(item->'after') > 0
  ) then raise exception 'not_allowed'; end if;

  insert into public.service_project_notices(booking_id) values (target.id)
  on conflict (booking_id) do nothing;
  return found;
end;
$$;
create function public.publish_service_project_notice(p_booking uuid, p_expected_revision integer, p_expected_period tstzrange)
returns boolean language sql security invoker set search_path = '' as $$
  select private.publish_service_project_notice(p_booking, p_expected_revision, p_expected_period);
$$;
revoke all on function private.publish_service_project_notice(uuid, integer, tstzrange),
  public.publish_service_project_notice(uuid, integer, tstzrange) from public, anon, authenticated, service_role;
grant execute on function private.publish_service_project_notice(uuid, integer, tstzrange),
  public.publish_service_project_notice(uuid, integer, tstzrange) to authenticated;

create function private.clear_service_project_notice() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.service_project_notices where booking_id = new.id;
  return null;
end;
$$;
create trigger clear_service_project_notice
after update of period, status, client_id, provider_id, request_id on public.bookings
for each row when (new.period is distinct from old.period
  or new.client_id is distinct from old.client_id or new.provider_id is distinct from old.provider_id
  or new.request_id is distinct from old.request_id or new.status not in ('accepted', 'paid', 'in_progress'))
execute function private.clear_service_project_notice();

create function private.erase_service_project_notices() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.service_project_notices n using public.bookings b
   where b.id = n.booking_id and new.id in (b.client_id, b.provider_id);
  return null;
end;
$$;
create trigger erase_service_project_notices
after update of deleted_at on public.profiles for each row
when (new.deleted_at is not null and old.deleted_at is null)
execute function private.erase_service_project_notices();
revoke all on function private.clear_service_project_notice(), private.erase_service_project_notices()
from public, anon, authenticated, service_role;
