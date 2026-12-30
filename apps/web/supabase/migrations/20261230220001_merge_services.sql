-- Owner's request of 30/12/2026 (DD253): the catalog keeps the main services, not several slices of the same one. A
-- slice becomes part of its main service: the row stays with is_active = false (DD252) and says which one it is now.
--
-- catalog/areas.json is the source ("into") and supabase/catalog.sql writes the column on every publication. What people
-- already have with the old service follows it when that transaction ends, by the trigger below: by then the rules of the
-- main service are the new ones too. Nothing is lost on the way: what cannot follow stays as DD252 left it.

-- 1 ---------------------------------------------------------------------------
alter table public.occupations add column merged_into text references public.occupations (slug) on update cascade;
-- Not "and not is_active": the catalog of a version before this one does not write the column, and has to load again if
-- this one is taken back. An active service is itself, whatever this says.
alter table public.occupations add constraint occupations_merged_into_check check (merged_into <> slug);
comment on column public.occupations.merged_into is
  'The main service this one became part of (DD253), read only while is_active is false; null for one that simply left.';

-- 2 ---------------------------------------------------------------------------
-- Who still asks by the old name (an app not updated yet, a draft) asks for the main service. A profile is different:
-- the main service may ask for other documents, so the person has to choose it, and the old name is refused as before.
create or replace function private.require_active_occupation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active boolean;
  v_into text;
begin
  select o.is_active, o.merged_into into v_active, v_into from public.occupations o where o.slug = new.occupation_slug;
  if found and not v_active then
    if v_into is null or tg_table_name = 'provider_occupations'
       or not exists (select 1 from public.occupations o where o.slug = v_into and o.is_active) then
      raise exception 'service_retired' using errcode = 'P0001';
    end if;
    new.occupation_slug := v_into;
  end if;
  return new;
end;
$$;
revoke all on function private.require_active_occupation() from public, anon, authenticated, service_role;

-- 3 ---------------------------------------------------------------------------
-- Takes to the main service what is still going on with the old one. Bookings and closed requests are history and keep
-- the name they had. It can run again at any time: it finds only what is left.
create function private.move_merged_occupation(p_from text, p_into text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.provider_occupations;
  v_required boolean := private.requires_registry(p_into);
  v_same_registry boolean;
begin
  update public.requests r set occupation_slug = p_into where r.occupation_slug = p_from and r.status = 'open';

  update private.worker_waitlist w set occupation_slug = p_into where w.occupation_slug = p_from;

  -- One place per person, neighborhood and service. Who waited for two slices keeps one of them as it was
  update public.waitlist_entries w set occupation_slug = p_into
   where w.id in (select distinct on (e.user_id, e.neighborhood_id) e.id from public.waitlist_entries e
                   where e.occupation_slug = p_from
                     and not exists (select 1 from public.waitlist_entries o where o.user_id = e.user_id
                                        and o.neighborhood_id = e.neighborhood_id and o.occupation_slug = p_into)
                   order by e.user_id, e.neighborhood_id, e.created_at);

  if not private.occupation_has_policy(p_into) then
    return;
  end if;
  select not v_required or a.registry_name = b.registry_name into v_same_registry
    from public.occupation_policies a, public.occupation_policies b
   where a.occupation_slug = p_from and b.occupation_slug = p_into;

  for v_row in select * from public.provider_occupations po where po.occupation_slug = p_from for update loop
    if not exists (select 1 from public.provider_occupations po where po.provider_id = v_row.provider_id and po.occupation_slug = p_into) then
      -- The main service asks for a registry the person never gave: they choose it themselves, on their own screen
      continue when v_required and nullif(btrim(v_row.registry_number), '') is null;
      insert into public.provider_occupations (provider_id, occupation_slug, registry_number, registry_uf)
      values (v_row.provider_id, p_into, v_row.registry_number, v_row.registry_uf);
      -- What was checked stays checked only when the main service asks for nothing else
      if v_required and v_same_registry and v_row.registry_status in ('confirmed', 'rejected') then
        update public.provider_occupations po set registry_status = v_row.registry_status
         where po.provider_id = v_row.provider_id and po.occupation_slug = p_into;
      end if;
      if v_row.approved and coalesce(v_same_registry, false)
         and cardinality(private.occupation_missing_steps(v_row.provider_id, p_into)) = 0 then
        update public.provider_occupations po set approved = true
         where po.provider_id = v_row.provider_id and po.occupation_slug = p_into and po.registry_status <> 'rejected';
      end if;
    end if;

    if v_row.is_primary then
      update public.provider_occupations po set is_primary = false
       where po.provider_id = v_row.provider_id and po.occupation_slug = p_from;
      update public.provider_occupations po set is_primary = true
       where po.provider_id = v_row.provider_id and po.occupation_slug = p_into;
    end if;

    -- The prices follow when the main service is charged the same way (by the hour, by the day...)
    update public.services s set occupation_slug = p_into
      from public.occupation_policies p
     where s.provider_id = v_row.provider_id and s.occupation_slug = p_from
       and p.occupation_slug = p_into and s.unit = any (p.price_units);

    -- The old one leaves the profile only empty: taking it away would erase its prices and cancel what waits for an answer
    delete from public.provider_occupations po
     where po.provider_id = v_row.provider_id and po.occupation_slug = p_from
       and not exists (select 1 from public.services s where s.provider_id = po.provider_id and s.occupation_slug = p_from)
       and not exists (select 1 from public.bookings b where b.provider_id = po.provider_id and b.occupation_slug = p_from
                                                         and b.status = 'requested');
  end loop;
end;
$$;
revoke all on function private.move_merged_occupation(text, text) from public, anon, authenticated, service_role;

create function private.on_occupation_merged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Every publication writes the whole catalog again: only a merge that is new moves anything. Who took the main service
  -- off the profile since then does not get it back
  if tg_op = 'UPDATE' and old.merged_into is not distinct from new.merged_into and old.is_active = new.is_active then
    return null;
  end if;
  -- As it is at the end of the transaction, not when the row was written
  if exists (select 1 from public.occupations o where o.slug = new.slug and o.merged_into = new.merged_into and not o.is_active) then
    perform private.move_merged_occupation(new.slug, new.merged_into);
  end if;
  return null;
end;
$$;
revoke all on function private.on_occupation_merged() from public, anon, authenticated, service_role;

create constraint trigger occupations_merged
  after insert or update of merged_into, is_active on public.occupations
  deferrable initially deferred
  for each row when (new.merged_into is not null and not new.is_active)
  execute function private.on_occupation_merged();
