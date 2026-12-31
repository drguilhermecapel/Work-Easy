-- The registration of professionals, the registry of their profession, reports and sizes.
--
-- 1. Who reports something reads what they wrote and how it ended. Who is behind the content and the note of the team
--    stay with the team.
-- 2. A document enters the registration only through the upload function, which checks the file and gives it an address
--    of its own. The purge of withdrawn certificates leaves a file alone while another document still uses it.
-- 3. An approval belongs to the registry number and the state the team saw. Another number asks for another approval, and
--    what was open under the old one ends. A number the team refused stays refused when it is typed again, also in
--    another way.
-- 4. A decision against a professional says why, and the history of a registry tells which number was decided by its last 3
--    digits and the state: audit_log is never erased, so it does not keep the number.
-- 5. A largest size for two texts: the address of the photo and the city of the profile.
-- 6. At most 200 prices and 10 services for one professional, whichever screen adds them.

-- 1 ---------------------------------------------------------------------------
-- Which reports each person reads does not change (content_reports_select), only the columns do. The team reads the other
-- ones in public.admin_list_reports.
revoke select on table public.content_reports from authenticated;
grant select (id, reporter_id, target_type, target_id, reason, details, status, created_at, resolved_at)
  on public.content_reports to authenticated;

-- 2 ---------------------------------------------------------------------------
-- provider-document-upload writes the row with the service role, after it has read the file. The person goes on reading
-- and removing their own documents.
revoke insert on table public.provider_documents from authenticated;
drop policy provider_documents_insert_own on public.provider_documents;

create or replace function public.background_check_purge_candidates()
returns setof public.provider_documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  retention_days constant int := 30;
begin
  if not private.is_service_role() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return query
    select d.*
      from public.provider_documents d
     where d.deletion_requested_at is not null
       and d.deletion_requested_at < now() - make_interval(days => retention_days)
       and d.storage_path is not null
       -- Two rows can name the same file: it stays while one of them was not withdrawn
       and not exists (select 1 from public.provider_documents o
                        where o.storage_path = d.storage_path and o.id <> d.id and o.deletion_requested_at is null)
     order by d.deletion_requested_at, d.id;
end;
$$;

-- 3 ---------------------------------------------------------------------------
-- The numbers the team refused, for one person and one service. provider_occupations keeps only the number of now.
create table private.registry_refusals (
  provider_id uuid not null references public.providers (id) on delete cascade,
  occupation_slug text not null references public.occupations (slug) on update cascade on delete cascade,
  registry_key text not null,
  created_at timestamptz not null default now(),
  primary key (provider_id, occupation_slug, registry_key)
);
create index registry_refusals_occupation_idx on private.registry_refusals (occupation_slug);
alter table private.registry_refusals enable row level security;
revoke all on private.registry_refusals from public, anon, authenticated, service_role;
comment on table private.registry_refusals is
  'Registry numbers the team refused, by person and service. Read only by private.registry_refused; erased with the account.';

-- The same number with other spaces, dots or letter case, with zeros or any letters before it (council, state, category),
-- with its own state again after it ("123456-SP"), or in digits of another width, is the same number. Other letters after
-- it are its category and count. So does "TO", a state that is also the category of the occupational therapist ("12345-TO").
create function private.registry_key(p_number text, p_uf text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when k.uf not in ('', 'TO') and right(k.n, length(k.uf)) = k.uf then left(k.n, -length(k.uf)) else k.n end || '|' || k.uf
    from (select regexp_replace(upper(regexp_replace(normalize(coalesce(p_number, ''), NFKC), '[^0-9A-Za-z]', '', 'g')), '^[A-Z]*0*(?=[0-9])', '') as n,
                 upper(btrim(coalesce(p_uf, ''))) as uf) k;
$$;

-- If two keys are of the same registry. Written without the state, on one side or on the other, the number alone decides.
create function private.registry_same(p_key text, p_other text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_key = p_other
      or (split_part(p_key, '|', 1) = split_part(p_other, '|', 1)
          and '' in (split_part(p_key, '|', 2), split_part(p_other, '|', 2)));
$$;

create function private.registry_refused(p_provider uuid, p_occupation text, p_number text, p_uf text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.registry_refusals r
                  where r.provider_id = p_provider and r.occupation_slug = p_occupation
                    and private.registry_same(r.registry_key, private.registry_key(p_number, p_uf)));
$$;
revoke all on function private.registry_key(text, text), private.registry_same(text, text),
  private.registry_refused(uuid, text, text, text) from public, anon, authenticated, service_role;
-- private.apply_registry_rule runs as whoever writes the row
grant execute on function private.registry_refused(uuid, text, text, text) to authenticated, service_role;

-- The numbers that are refused today. The ones refused before and already changed are not on file, and a closed account has
-- none here.
insert into private.registry_refusals (provider_id, occupation_slug, registry_key)
select po.provider_id, po.occupation_slug, private.registry_key(po.registry_number, po.registry_uf)
  from public.provider_occupations po
 where po.registry_status = 'rejected' and po.registry_number is not null
   and not exists (select 1 from public.profiles p where p.id = po.provider_id and p.deleted_at is not null)
on conflict do nothing;

create or replace function private.apply_registry_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_required boolean := private.requires_registry(new.occupation_slug);
  v_provider_status public.provider_status;
begin
  new.registry_number := nullif(trim(new.registry_number), '');

  -- An occupation without a policy cannot be taken (become_provider and adding an
  -- occupation both land here), whoever writes the row.
  if (tg_op = 'INSERT' or new.occupation_slug is distinct from old.occupation_slug)
     and not private.occupation_has_policy(new.occupation_slug) then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'policy missing';
  end if;

  if v_required and new.registry_number is null then
    raise exception 'registry_required' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' then
    if private.is_client_context() then
      v_provider_status := private.provider_status_of(new.provider_id);
      if v_provider_status is distinct from 'draft' and v_provider_status is distinct from 'approved' then
        raise exception 'not_allowed' using errcode = 'P0001';
      end if;
      new.approved := false;
    end if;
  else
    if private.is_client_context() then
      if new.provider_id is distinct from old.provider_id
         or new.occupation_slug is distinct from old.occupation_slug
         or new.registry_status is distinct from old.registry_status
         or new.approved is distinct from old.approved then
        raise exception 'not_allowed' using errcode = 'P0001';
      end if;
    elsif new.registry_status is distinct from old.registry_status then
      return new; -- explicit decision by an admin function or the service role
    end if;

    -- Only a new number (or UF) sends the registry back to review. A service that got another name in the catalog (the old
    -- name is not there any more) is the same service.
    if new.registry_number is not distinct from old.registry_number
       and new.registry_uf is not distinct from old.registry_uf
       and (new.occupation_slug is not distinct from old.occupation_slug
            or not exists (select 1 from public.occupations o where o.slug = old.occupation_slug)) then
      return new;
    end if;

    -- A rejected or confirmed registry does not keep its approval through a change of number or state. Neither does an
    -- occupation approved with the number only informed: the team approved it with the other number in front of them.
    if old.approved or old.registry_status in ('rejected', 'confirmed') then
      new.approved := false;
    end if;
  end if;

  -- A number the team refused for this person and this service comes back refused.
  new.registry_status := case
    when not v_required then 'not_required'
    when private.registry_refused(new.provider_id, new.occupation_slug, new.registry_number, new.registry_uf) then 'rejected'
    else 'informed' end;
  if new.registry_status = 'rejected' then
    new.approved := false;
  end if;
  return new;
end;
$$;

-- Without a list of columns: the approval above is taken away by a trigger, not by the statement of the person, and an
-- "update of approved" does not see it. The condition is the same as before.
create or replace trigger provider_occupations_90_unapproved
  after update on public.provider_occupations
  for each row
  when ((old.approved and not new.approved)
     or (new.registry_status = 'rejected' and old.registry_status is distinct from 'rejected'))
  execute function private.on_occupation_unapproved();

-- The refused numbers leave when the account is erased, even if the login could not be removed at that moment.
create function private.registry_refusals_forget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.registry_refusals r where r.provider_id = new.id;
  return null;
end;
$$;
revoke all on function private.registry_refusals_forget() from public, anon, authenticated, service_role;
create trigger registry_refusals_forget
  after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.registry_refusals_forget();

-- 4 ---------------------------------------------------------------------------
-- One decision at a time about one professional: it takes the lock of public.save_my_occupations before any row. A decision
-- ends offers, quotes and shifts, and two of them at once would take the same rows in different orders: one would fail.
create function private.lock_registration(p_provider uuid)
returns void
language sql
set search_path = ''
as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('save_my_occupations:' || p_provider::text, 0));
$$;
revoke all on function private.lock_registration(uuid) from public, anon, authenticated, service_role;

-- The same rule as admin_review_document: approving or confirming needs no words, the rest does.
create or replace function public.admin_set_provider_status(
  p_provider uuid,
  p_status public.provider_status,
  p_reason text default null
)
returns public.provider_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old public.provider_status;
  v_approved text[] := '{}';
begin
  perform private.require_admin();
  perform private.lock_registration(p_provider);
  select status into v_old from public.providers where id = p_provider for update;
  if not found or p_status is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_status <> 'approved' and nullif(trim(p_reason), '') is null then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason required';
  end if;

  update public.providers set status = p_status where id = p_provider;
  -- The first approval (from draft or review) approves the occupations on file whose policy
  -- is fully covered: every verification step with an accepted document and a registry that was
  -- not rejected (the same rule as admin_set_occupation_approval). The others stay to be
  -- approved one by one, as do the occupations added later; reinstating a suspended provider
  -- approves nothing.
  if p_status = 'approved' and v_old in ('draft', 'pending_review') then
    with done as (
      update public.provider_occupations po
         set approved = true
       where po.provider_id = p_provider and not po.approved and po.registry_status <> 'rejected'
         and private.occupation_has_policy(po.occupation_slug)
         and cardinality(private.occupation_missing_steps(po.provider_id, po.occupation_slug)) = 0
      returning po.occupation_slug
    )
    select coalesce(array_agg(occupation_slug order by occupation_slug), '{}') into v_approved from done;
  end if;
  perform private.audit('provider.status', 'provider', p_provider::text,
                        jsonb_build_object('from', v_old, 'to', p_status, 'reason', p_reason,
                                           'occupations_approved', to_jsonb(v_approved)));
  return p_status;
end;
$$;

create or replace function public.admin_set_occupation_approval(
  p_provider uuid,
  p_occupation text,
  p_approved boolean,
  p_reason text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.provider_occupations;
  v_missing public.verification_step[];
begin
  perform private.require_admin();
  perform private.lock_registration(p_provider);
  select * into v_row from public.provider_occupations
   where provider_id = p_provider and occupation_slug = p_occupation for update;
  if not found or p_approved is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if not p_approved and nullif(trim(p_reason), '') is null then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason required';
  end if;

  if p_approved then
    if v_row.registry_status = 'rejected' then
      raise exception 'not_allowed' using errcode = 'P0001', detail = 'registry rejected';
    end if;
    -- Without a policy nothing says which documents are required, so nothing can be approved.
    if not private.occupation_has_policy(p_occupation) then
      raise exception 'not_allowed' using errcode = 'P0001', detail = 'policy missing';
    end if;
    v_missing := private.occupation_missing_steps(p_provider, p_occupation);
    if cardinality(v_missing) > 0 then
      raise exception 'documents_missing' using errcode = 'P0001', detail = array_to_string(v_missing, ',');
    end if;
  end if;

  update public.provider_occupations set approved = p_approved
   where provider_id = p_provider and occupation_slug = p_occupation;
  perform private.audit('occupation.approval', 'provider_occupation', p_provider::text || ':' || p_occupation,
                        jsonb_build_object('approved', p_approved, 'reason', p_reason));
  return p_approved;
end;
$$;

create or replace function public.admin_set_registry_status(
  p_provider uuid,
  p_occupation text,
  p_status public.registry_status,
  p_reason text default null
)
returns public.registry_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.provider_occupations;
begin
  perform private.require_admin();
  perform private.lock_registration(p_provider);
  -- The professional before the service, the order of the removal of a login: a refusal on file refers to both
  perform 1 from public.providers p where p.id = p_provider for key share;
  select * into v_row from public.provider_occupations
   where provider_id = p_provider and occupation_slug = p_occupation for update;
  if not found or p_status is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_status <> 'confirmed' and nullif(trim(p_reason), '') is null then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason required';
  end if;

  update public.provider_occupations set registry_status = p_status
   where provider_id = p_provider and occupation_slug = p_occupation;

  -- The refusal is of the number, and the last decision about a number is the one that counts
  if p_status <> 'rejected' then
    delete from private.registry_refusals r
     where r.provider_id = p_provider and r.occupation_slug = p_occupation
       and private.registry_same(r.registry_key, private.registry_key(v_row.registry_number, v_row.registry_uf));
  elsif v_row.registry_number is not null then
    insert into private.registry_refusals (provider_id, occupation_slug, registry_key)
    values (p_provider, p_occupation, private.registry_key(v_row.registry_number, v_row.registry_uf))
    on conflict do nothing;
  end if;

  -- Digits only: many councils end the number with letters, the same ones for everybody ("123456-ENF")
  perform private.audit('registry.status', 'provider_occupation', p_provider::text || ':' || p_occupation,
                        jsonb_build_object('from', v_row.registry_status, 'to', p_status, 'reason', p_reason,
                                           'registry_end', right(regexp_replace(coalesce(v_row.registry_number, ''), '[^0-9]', '', 'g'), 3),
                                           'registry_uf', v_row.registry_uf));
  return p_status;
end;
$$;

-- Only the lock of the person is new here
create or replace function public.admin_review_document(
  p_document uuid,
  p_accept boolean,
  p_reason text default null
)
returns public.document_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status public.document_status := case when p_accept then 'accepted' else 'rejected' end;
begin
  perform private.require_admin();
  perform private.lock_registration(d.provider_id) from public.provider_documents d where d.id = p_document;
  if p_accept is null or (not p_accept and nullif(trim(p_reason), '') is null) then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'reason required to reject';
  end if;
  -- A document is accepted only when its file is in the bucket.
  if p_accept and not exists (
       select 1 from public.provider_documents d
         join storage.objects o on o.bucket_id = 'provider-documents' and o.name = d.storage_path
        where d.id = p_document) then
    raise exception 'not_allowed' using errcode = 'P0001', detail = 'file missing';
  end if;

  update public.provider_documents
     set status = v_status,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         rejection_reason = case when p_accept then null else p_reason end
   where id = p_document;
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  perform private.audit('document.' || v_status::text, 'provider_document', p_document::text,
                        jsonb_build_object('reason', p_reason));
  return v_status;
end;
$$;

-- "no key": it still makes two corrections wait for each other, and no longer waits for a decision about the registry, which
-- refers to the professional before it takes the service
create or replace function private.refresh_review_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two corrections at the same time: the second waits here and then sees the first
  perform from public.providers p
    where p.id = case when tg_op = 'DELETE' then old.provider_id else new.provider_id end and p.status = 'pending_review'
      for no key update;
  if not found then return null; end if;
  update public.providers p
     set review_due_at = case when private.review_waits_for_provider(p.id) then null
                              else coalesce(p.review_due_at, private.next_review_date()) end
   where p.id = case when tg_op = 'DELETE' then old.provider_id else new.provider_id end
     and p.status = 'pending_review'
     and (p.review_due_at is null) is distinct from private.review_waits_for_provider(p.id);
  return null;
end $$;

-- 5 ---------------------------------------------------------------------------
-- Only a new text is checked. A longer one already on file stays, and does not stop another change of the same row, such as a
-- suspension or the closing of the account, as a constraint of the table would. The screen of the account sends the name, the
-- phone and the city together, so the same text written again is no change.
create function private.refuse_long_text()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(new) -> tg_argv[0] is not distinct from to_jsonb(old) -> tg_argv[0] then
    return new;
  end if;
  raise exception 'invalid_input' using errcode = 'P0001', detail = tg_argv[0] || ' too long';
end;
$$;
revoke all on function private.refuse_long_text() from public, anon, authenticated, service_role;
create trigger providers_10_avatar_path
  before insert or update of avatar_path on public.providers
  for each row when (char_length(new.avatar_path) > 300) execute function private.refuse_long_text('avatar_path');
create trigger profiles_10_city
  before insert or update of city on public.profiles
  for each row when (char_length(new.city) > 120) execute function private.refuse_long_text('city');

-- 6 ---------------------------------------------------------------------------
create function private.limit_provider_services()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Two inserts of one person are counted one after the other
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('services:' || n.provider_id::text, 0))
    from (select distinct s.provider_id from new_services s order by s.provider_id) n;
  if exists (
    select 1 from public.services s
     where s.provider_id in (select n.provider_id from new_services n)
     group by s.provider_id
    having count(*) > 200
  ) then
    raise exception 'invalid_input' using errcode = 'P0001', detail = 'too many services';
  end if;
  return null;
end;
$$;
revoke all on function private.limit_provider_services() from public, anon, authenticated, service_role;
create trigger services_limit
  after insert on public.services
  referencing new table as new_services
  for each statement execute function private.limit_provider_services();
-- For the count above. The index that existed (services_provider_idx) holds only the active prices
create index services_provider_all_idx on public.services (provider_id);

-- The same 10 as private.other_services. It is counted when the transaction ends: save_my_occupations adds the new
-- services before it takes the others away. Only for what people write for themselves, so that the merge of a service in
-- the catalog (private.move_merged_occupation), which can leave one more on a profile, never stops here. The condition of
-- the trigger leaves those writes out of the queue: a table with events waiting for the end of the transaction cannot be
-- altered in it, and a migration can need to write here and to alter this table.
create function private.limit_provider_occupations()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.is_client_context() or new.provider_id is distinct from (select auth.uid()) then
    return null;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('provider-occupations:' || new.provider_id::text, 0));
  if (select count(*) from public.provider_occupations po where po.provider_id = new.provider_id) > 10 then
    raise exception 'too_many_services' using errcode = 'P0001';
  end if;
  return null;
end;
$$;
revoke all on function private.limit_provider_occupations() from public, anon, authenticated, service_role;
create constraint trigger provider_occupations_limit
  after insert on public.provider_occupations
  deferrable initially deferred
  for each row when (new.provider_id = auth.uid())
  execute function private.limit_provider_occupations();
