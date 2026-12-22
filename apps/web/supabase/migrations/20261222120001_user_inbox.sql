-- Plan FD-07: one row per person and subject, whose number goes up when something of that person changed. Realtime
-- carries this row and nothing else; the screen then rereads through the same protected reads as before.
--
--   * public.user_inbox(user_id, topic, revision, updated_at): the person reads only their own rows, and nobody writes
--     through the API. `notices` is in the closed list for the notice center and has no trigger yet.
--   * private.bump_inbox(users, topic): never breaks the business transaction (its errors stay in its own block, and it
--     waits at most half a second for a row, and a screen that is open rereads once a minute anyway). Rows are taken in the order of the user id, so two events cannot
--     lock each other. While live_updates_enabled is off it writes nothing.
--   * drivers stay in ride_driver_inbox, untouched.

insert into public.platform_settings (key, value) values ('live_updates_enabled', 'false'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint live_updates_flag_boolean
  check (key <> 'live_updates_enabled' or jsonb_typeof(value) = 'boolean');

create table public.user_inbox (
  user_id uuid not null references public.profiles (id) on delete cascade,
  topic text not null check (topic in ('requests', 'proposals', 'bookings', 'payments', 'provider', 'rides', 'notices')),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, topic)
);
comment on table public.user_inbox is
  'Plan FD-07: tells the screens of a person to reread. Carries no name, price, address or id of anything else.';

alter table public.user_inbox enable row level security;
revoke all on public.user_inbox from public, anon, authenticated;
grant select on public.user_inbox to authenticated;
create policy user_inbox_select_own on public.user_inbox
  for select to authenticated using (user_id = (select auth.uid()));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.user_inbox;
  end if;
end;
$$;

create function private.live_updates_on()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value = 'true'::jsonb from public.platform_settings where key = 'live_updates_enabled'), false);
$$;
revoke all on function private.live_updates_on() from public, anon, authenticated;

create function private.bump_inbox(p_users uuid[], p_topic text)
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '500ms'
as $$
begin
  if not private.live_updates_on() then
    return;
  end if;
  insert into public.user_inbox as i (user_id, topic)
  -- Rides keep the id of a deleted account: only a living profile has an inbox
  select p.id, p_topic from public.profiles p where p.id = any (p_users) and p.deleted_at is null order by p.id
  on conflict (user_id, topic) do update set revision = i.revision + 1, updated_at = now();
exception when others then
  -- The screen still rereads on its own from time to time; the request, the payment or the ride must go through
  raise warning 'user_inbox: % (%)', sqlerrm, p_topic;
end;
$$;
revoke all on function private.bump_inbox(uuid[], text) from public, anon, authenticated;

-- The client, and the providers who may answer (the same rule as open_requests_for_me). Above 200 the others see the
-- change on the next reread of their screen.
create function private.inbox_request_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.live_updates_on() then
    return null;
  end if;
  perform private.bump_inbox(array[new.client_id]
    || array(select c.id from private.request_candidates(new.id) as c(id) order by random() limit 200), 'requests');
  return null;
exception when others then
  raise warning 'user_inbox: % (requests)', sqlerrm;
  return null;
end;
$$;

create function private.inbox_proposal_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_inbox(array[new.provider_id, (select r.client_id from public.requests r where r.id = new.request_id)], 'proposals');
  return null;
end;
$$;

create function private.inbox_booking_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_inbox(array[new.client_id, new.provider_id], 'bookings');
  return null;
end;
$$;

create function private.inbox_payment_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_inbox(array[new.payer_id, new.provider_id], 'payments');
  return null;
end;
$$;

create function private.inbox_provider_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_inbox(array[new.id], 'provider');
  return null;
end;
$$;

create function private.inbox_ride_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_inbox(array[new.payer_id, (select r.passenger_id from public.rides r where r.id = new.ride_id)], 'rides');
  return null;
end;
$$;

revoke all on function private.inbox_request_changed(), private.inbox_proposal_changed(), private.inbox_booking_changed(),
  private.inbox_payment_changed(), private.inbox_provider_changed(), private.inbox_ride_changed()
  from public, anon, authenticated;

create trigger requests_95_inbox_insert after insert on public.requests
  for each row execute function private.inbox_request_changed();
create trigger requests_95_inbox_update after update on public.requests
  for each row when (
    (old.status, old.description, old.preferred_dates, old.urgent, old.wanted_day, old.wanted_period, old.expires_at)
    is distinct from (new.status, new.description, new.preferred_dates, new.urgent, new.wanted_day, new.wanted_period, new.expires_at))
  execute function private.inbox_request_changed();
create trigger proposals_95_inbox after insert or update on public.proposals
  for each row execute function private.inbox_proposal_changed();
create trigger bookings_95_inbox after insert or update on public.bookings
  for each row execute function private.inbox_booking_changed();
create trigger payments_95_inbox after insert or update on public.payments
  for each row execute function private.inbox_payment_changed();
create trigger providers_95_inbox after update on public.providers
  for each row when ((old.status, old.plan, old.submitted_at, old.review_due_at)
    is distinct from (new.status, new.plan, new.submitted_at, new.review_due_at))
  execute function private.inbox_provider_changed();
create trigger zz_ride_leg_inbox_insert after insert on public.ride_legs
  for each row execute function private.inbox_ride_changed();
create trigger zz_ride_leg_inbox_update after update on public.ride_legs
  for each row when ((old.status, old.driver_id, old.fare_cents, old.pickup_at)
    is distinct from (new.status, new.driver_id, new.fare_cents, new.pickup_at))
  execute function private.inbox_ride_changed();
