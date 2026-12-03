-- One saved plan per client. The plan contains catalog keys and the client's
-- own request references. Editing a plan does not edit those requests.
create table public.service_project_plans (
  client_id uuid primary key references public.profiles(id) on delete cascade,
  revision integer not null default 1 check (revision > 0),
  steps jsonb not null check (jsonb_typeof(steps) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.service_project_plans enable row level security;
revoke all on public.service_project_plans from public, anon, authenticated, service_role;
grant select on public.service_project_plans to authenticated;

create policy read_own_service_project on public.service_project_plans for select to authenticated
using (client_id = (select auth.uid()) and exists (
  select from public.profiles p where p.id = client_id and p.deleted_at is null
));

create function private.save_my_service_project(p_expected_revision integer, p_steps jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  snapshot public.service_project_plans;
  item jsonb;
  step_id integer;
  occupation text;
  request_id uuid;
  seen_steps integer[] := '{}';
  seen_requests uuid[] := '{}';
begin
  -- Use the profile row for the first save too, and serialize with erasure.
  perform 1 from public.profiles where id = me and deleted_at is null for update;
  if not found then raise exception 'not_allowed'; end if;

  if p_expected_revision is null or p_expected_revision < 0
     or p_steps is null or jsonb_typeof(p_steps) <> 'array' or octet_length(p_steps::text) > 65536 then
    raise exception 'invalid_input';
  end if;

  select * into snapshot from public.service_project_plans where client_id = me;
  -- An identical retry can recover a lost response without advancing the revision.
  if snapshot.steps = p_steps then
    return jsonb_build_object('status', 'saved', 'revision', snapshot.revision);
  end if;
  if coalesce(snapshot.revision, 0) <> p_expected_revision then
    return jsonb_build_object('status', 'conflict');
  end if;

  for item in select value from jsonb_array_elements(p_steps) loop
    if jsonb_typeof(item) <> 'object' then raise exception 'invalid_input'; end if;
    if not (item ?& array['id', 'occupation', 'after', 'requestId'])
       or (item - array['id', 'occupation', 'after', 'requestId']) <> '{}'::jsonb
       or jsonb_typeof(item->'id') <> 'number' or item->>'id' !~ '^[1-9][0-9]{0,8}$'
       or jsonb_typeof(item->'occupation') <> 'string' or jsonb_typeof(item->'after') <> 'array'
       or jsonb_typeof(item->'requestId') not in ('string', 'null') then
      raise exception 'invalid_input';
    end if;
    step_id := (item->>'id')::integer;
    occupation := item->>'occupation';
    if step_id = any(seen_steps) or not exists (select from public.occupations o where o.slug = occupation)
       or exists (select from jsonb_array_elements(item->'after') d(value)
           where not exists (select from unnest(seen_steps) s(id) where d.value = to_jsonb(s.id)))
       or (select count(distinct value) from jsonb_array_elements(item->'after')) <> jsonb_array_length(item->'after') then
      raise exception 'invalid_input';
    end if;
    seen_steps := array_append(seen_steps, step_id);

    if item->>'requestId' is not null then
      if item->>'requestId' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'invalid_input';
      end if;
      request_id := (item->>'requestId')::uuid;
      if request_id = any(seen_requests) or not exists (
        select from public.requests r where r.id = request_id and r.client_id = me and r.occupation_slug = occupation
      ) then
        raise exception 'invalid_input';
      end if;
      seen_requests := array_append(seen_requests, request_id);
    end if;
  end loop;

  insert into public.service_project_plans(client_id, steps) values (me, p_steps)
  on conflict (client_id) do update set
    steps = excluded.steps, revision = service_project_plans.revision + 1, updated_at = now()
  returning * into snapshot;
  return jsonb_build_object('status', 'saved', 'revision', snapshot.revision);
end;
$$;

create function public.save_my_service_project(p_expected_revision integer, p_steps jsonb)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.save_my_service_project(p_expected_revision, p_steps);
$$;

revoke all on function private.save_my_service_project(integer, jsonb),
  public.save_my_service_project(integer, jsonb) from public, anon, authenticated, service_role;
grant execute on function private.save_my_service_project(integer, jsonb),
  public.save_my_service_project(integer, jsonb) to authenticated;

-- A soft-deleted profile can remain for existing obligations. The plan is disposable.
create function private.erase_service_project_plan()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.service_project_plans where client_id = new.id;
  return null;
end;
$$;
revoke all on function private.erase_service_project_plan() from public, anon, authenticated, service_role;

create trigger erase_service_project_plan
after update of deleted_at on public.profiles for each row
when (new.deleted_at is not null and old.deleted_at is null)
execute function private.erase_service_project_plan();
