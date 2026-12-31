-- Reviews, closed accounts, blocks and a record of what is changed by hand.
--
-- A review helps somebody choose a professional only while its words are the words of who hired, so each side does its own
-- part and the administration leaves a record of what it hides:
--
-- 1. public.reviews: through the API a review arrives with the booking, the rating and the comment. After that only the
--    rating, the comment and the publication change; the identifier, the date and the two people stay as they were written.
-- 2. private.guard_review_update: the author corrects the rating and the comment, the administration hides or shows.
--    Neither does the part of the other.
-- 3. private.audit_review_publication: hiding a review, or showing it again, leaves a line in audit_log.
-- 4. private.check_review, private.guard_profile_update and private.guard_provider_update: a closed account writes no
--    review and does not fill its profile or its professional page again. What the closure cleared stays cleared, also
--    while the login waits to be removed (DD69).
-- 5. public.user_blocks.ref: the reference shown to who blocked is drawn at random and kept with the block, so it says
--    nothing about the other person (DD63, DD81). A provider is still unblocked by the id, which is public.
-- 6. private.audit_catalog_write: the catalog decides which services ask for a registry, how they are charged and where a
--    rating is public. A change made by hand, in the session of an administrator, leaves who, when and what. The
--    publication of supabase/catalog.sql has nobody in the session: its history is the repository, and it adds no line.

-- 1 ---------------------------------------------------------------------------
-- The permission of the whole table gives place to the permission of each column. Reading does not change: who writes a
-- review still reads the row back. provider_id is accepted and replaced by the one of the booking (private.check_review).
revoke insert, update on table public.reviews from authenticated;
grant insert (booking_id, client_id, provider_id, rating, comment, published) on public.reviews to authenticated;
grant update (rating, comment, published) on public.reviews to authenticated;

-- 2 ---------------------------------------------------------------------------
-- Security invoker (it must see the API role). The server itself is not limited here: closing an account clears the
-- comment, and removing the login leaves the review without the person.
create or replace function private.guard_review_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_client_context() and (
       -- only an admin can hide or show a review
       (new.published is distinct from old.published and not public.is_admin())
       -- the rating and the comment belong to who wrote them, whoever else can reach the row
       or ((new.rating is distinct from old.rating or new.comment is distinct from old.comment)
           and old.client_id is distinct from auth.uid())
       -- nothing else changes, whatever the permissions of the columns say
       or (to_jsonb(new) - array['published', 'rating', 'comment'])
          is distinct from (to_jsonb(old) - array['published', 'rating', 'comment'])
       -- the comment of a closed account was cleared: it does not write another one
       or exists (select 1 from public.profiles p where p.id = auth.uid() and p.deleted_at is not null)
     ) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- 3 ---------------------------------------------------------------------------
-- review.hidden_by_rule is nobody's decision: the occupation has no public rating, so private.check_review took the review
-- off the page, and actor_id is only who saved the row (often the author, correcting a word). A change made without a
-- session has no actor.
create function private.audit_review_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_action text := 'review.shown';
begin
  if not new.published then
    v_action := case when exists (select 1 from public.bookings b
                                    join public.occupation_policies op on op.occupation_slug = b.occupation_slug
                                   where b.id = new.booking_id and op.rating_ranking)
                     then 'review.hidden' else 'review.hidden_by_rule' end;
  end if;
  perform private.audit(v_action, 'review', new.id::text, jsonb_build_object('booking_id', new.booking_id));
  return null;
end;
$$;
revoke all on function private.audit_review_publication() from public, anon, authenticated, service_role;

create trigger reviews_audit_publication
  after update on public.reviews
  for each row when (new.published is distinct from old.published)
  execute function private.audit_review_publication();

-- 4 ---------------------------------------------------------------------------
create or replace function private.check_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_ranking boolean;
begin
  select * into v_booking from public.bookings where id = new.booking_id;

  if tg_op = 'INSERT' then
    if not found
       or v_booking.client_id is null
       or v_booking.origin <> 'platform'
       or v_booking.client_id is not distinct from v_booking.provider_id
       -- with the insert policy (client_id = auth.uid()) only the booking's client passes
       or new.client_id is distinct from v_booking.client_id
       or v_booking.status not in ('completed', 'released')
       or not (
         exists (select 1 from public.payments p
                  where p.booking_id = v_booking.id and p.status in ('received', 'confirmed', 'released'))
         or (v_booking.status = 'released'
             and exists (select 1 from public.booking_events e
                          where e.booking_id = v_booking.id and e.to_status = 'released' and e.actor_id = v_booking.client_id)
             and not exists (select 1 from public.payments p
                              where p.booking_id = v_booking.id and p.status in ('held', 'refunded')))
       ) then
      raise exception 'review_not_allowed' using errcode = 'P0001';
    end if;
    -- A closed account reviews nothing. The review and a closure in progress wait for each other: no comment stays behind it
    perform 1 from public.profiles p where p.id = new.client_id and p.deleted_at is null for share;
    if not found then
      raise exception 'not_allowed' using errcode = 'P0001';
    end if;
    new.provider_id := v_booking.provider_id;
  -- The parties never change; they only become null when an account is deleted.
  elsif new.booking_id is distinct from old.booking_id
        or (new.client_id is distinct from old.client_id and new.client_id is not null)
        or (new.provider_id is distinct from old.provider_id and new.provider_id is not null) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  select op.rating_ranking into v_ranking
    from public.occupation_policies op where op.occupation_slug = v_booking.occupation_slug;
  if not coalesce(v_ranking, false) then
    new.published := false;
  end if;
  return new;
end;
$$;

-- Users edit their own name, phone and city, while the account is open; id, role and deleted_at are server-owned.
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_client_context() and (
       new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.deleted_at is distinct from old.deleted_at
       or old.deleted_at is not null -- a closed account does not fill its profile again
     ) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Providers edit their own page, while the account is open; id, status, plan and the dates of the review are server-owned.
create or replace function private.guard_provider_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if private.is_client_context() and (
       new.id is distinct from old.id
       or new.status is distinct from old.status
       or new.plan is distinct from old.plan
       or new.submitted_at is distinct from old.submitted_at
       or new.review_due_at is distinct from old.review_due_at
       or exists (select 1 from public.profiles p where p.id = old.id and p.deleted_at is not null)
     ) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- 5 ---------------------------------------------------------------------------
-- The default is drawn again for each row, also for the blocks that already exist. No API role reads the table.
alter table public.user_blocks add column ref uuid not null default gen_random_uuid();
comment on column public.user_blocks.ref is
  'What my_blocks() shows for a block made from a request, and unblock_user() takes back. It says nothing about the person.';

create or replace function public.my_blocks()
returns table (ref uuid, label text, origin text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select case when b.origin = 'provider' then b.blocked_id else b.ref end,
         case when b.origin = 'provider' then pr.display_name end,
         b.origin,
         b.created_at
    from public.user_blocks b
    left join public.providers pr on pr.id = b.blocked_id and pr.status = 'approved'
   where b.blocker_id = (select auth.uid())
   order by b.created_at desc;
$$;

-- Takes the `ref` of my_blocks(): the provider id of a provider block, the reference of a request block. The id of a
-- client is not accepted, and the answer is the same as for any other id.
-- A page left open from before this migration holds a reference in another format, which is not a random uuid (version 4):
-- it gets 'not_found', and the page works after it is loaded again.
create or replace function public.unblock_user(p_blocked uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.user_blocks b
   where b.blocker_id = (select auth.uid())
     and ((b.origin = 'provider' and b.blocked_id = p_blocked)
          or (b.origin = 'request' and b.ref = p_blocked));
  if not found and p_blocked::text !~ '^.{14}4.{4}[89ab]' then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
end;
$$;

drop function private.block_ref(uuid, uuid);

-- 6 ---------------------------------------------------------------------------
-- One line for each row that really changed, with the columns that changed: "from" is what it was, "to" is what it became.
-- The argument of the trigger is the name of the entity, and entity_id is the slug (of the occupation, for a policy).
create function private.audit_catalog_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_row jsonb := coalesce(v_new, v_old);
  v_data jsonb;
begin
  if tg_op = 'UPDATE' then
    if v_new = v_old then
      return null;
    end if;
    select jsonb_build_object('from', jsonb_object_agg(o.key, o.value), 'to', jsonb_object_agg(n.key, n.value)) into v_data
      from jsonb_each(v_old) o join jsonb_each(v_new) n on n.key = o.key
     where n.value <> o.value;
  elsif tg_op = 'INSERT' then
    v_data := jsonb_build_object('to', v_new);
  else
    v_data := jsonb_build_object('from', v_old);
  end if;

  -- audit_log takes 8 kB in a line, and a list of synonyms can have 7. A longer line keeps the beginning of each value:
  -- the record never stops the change.
  if pg_column_size(v_data) > 8000 then
    select jsonb_object_agg(s.key, (select jsonb_object_agg(c.key, left(c.value #>> '{}', 80)) from jsonb_each(s.value) c))
           || jsonb_build_object('shortened', true) into v_data
      from jsonb_each(v_data) s;
  end if;

  perform private.audit(
    case tg_op when 'INSERT' then 'catalog.created' when 'UPDATE' then 'catalog.changed' else 'catalog.removed' end,
    tg_argv[0], coalesce(v_row ->> 'occupation_slug', v_row ->> 'slug'), v_data);
  return null;
end;
$$;
revoke all on function private.audit_catalog_write() from public, anon, authenticated, service_role;

create trigger areas_audit
  after insert or update or delete on public.areas
  for each row when (auth.uid() is not null) execute function private.audit_catalog_write('area');
create trigger occupations_audit
  after insert or update or delete on public.occupations
  for each row when (auth.uid() is not null) execute function private.audit_catalog_write('occupation');
create trigger occupation_policies_audit
  after insert or update or delete on public.occupation_policies
  for each row when (auth.uid() is not null) execute function private.audit_catalog_write('occupation_policy');
create trigger neighborhoods_audit
  after insert or update or delete on public.neighborhoods
  for each row when (auth.uid() is not null) execute function private.audit_catalog_write('neighborhood');
