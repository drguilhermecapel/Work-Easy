-- Plan FD-10: a notice on the device of any role (browser, installed site and, one day, the store apps), free of charge.
--
--   * device_push_enabled (public, off): while it is off no device registers, no notice starts on the device channel and
--     the app shows no card. web_push_public_key (public, empty) is the public half of the key pair that signs browser
--     notices; the workflow writes it next to the private half, a secret of the functions (scripts/supabase_web_push.py).
--   * private.user_devices: up to 5 active devices per account. The API never reads it. An address that belongs to a
--     device moves to whoever registers it last: the browser of a shared computer has one address, and the notices of the
--     previous account must stop there.
--   * private.notify puts 'push' first for a person with an active device, and that person gets the channel order of FD-09
--     (with fallback and direct link) even while notify_failover_enabled is off.
--   * notification_devices and forget_device are for notify-dispatch only: a 404 or 410 of the push service deletes the row.
--   * a device not seen for 60 days stops counting and is deleted: the push service would accept the notice and nobody
--     would read it. The app says "still here" when it opens.
-- The registers of the rides (private.ride_devices, ride-alerts) stay as they are, but public.ride_device is fixed at the
-- end: its regular expression asked for more repetitions than Postgres allows, so no driver's phone could register.

insert into public.platform_settings (key, value) values
  ('device_push_enabled', 'false'::jsonb),
  ('web_push_public_key', '""'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint device_push_flag_boolean
  check (key <> 'device_push_enabled' or jsonb_typeof(value) = 'boolean');
-- An uncompressed P-256 point in base64url: 65 bytes, 87 characters, the first byte 0x04
alter table public.platform_settings add constraint web_push_public_key_shape
  check (key <> 'web_push_public_key' or (jsonb_typeof(value) = 'string' and value #>> '{}' ~ '^(B[A-Za-z0-9_-]{86})?$'));

create table private.user_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  transport text not null check (transport in ('web', 'android', 'ios')),
  -- web: the address the browser's push service gave; android and ios: the token of the app
  token text not null check (length(token) between 20 and 4096),
  p256dh text,
  auth text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (transport, token),
  check ((transport = 'web') = (p256dh is not null and auth is not null))
);
create index user_devices_user_idx on private.user_devices (user_id, last_seen_at desc);
alter table private.user_devices enable row level security;
revoke all on private.user_devices from public, anon, authenticated, service_role;
comment on table private.user_devices is
  'Plan FD-10: where to send the notices of a person. Deleted when the person turns it off, leaves, deletes the account, when the push service refuses the address or after 60 days without opening the app.';

create function private.device_push_on()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value = 'true'::jsonb from public.platform_settings where key = 'device_push_enabled'), false);
$$;
revoke all on function private.device_push_on() from public, anon, authenticated, service_role;

create function private.has_device(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.device_push_on() and exists (
    select 1 from private.user_devices d where d.user_id = p_user and d.last_seen_at > now() - interval '60 days');
$$;
revoke all on function private.has_device(uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- What the app calls
-- ---------------------------------------------------------------------------

-- Turns the notices of this device on (true) or off (false) for the signed-in person. Turning off works with the switch
-- off too. The hosts are the push services of the browsers: the server will POST to this address, so no other is kept
-- (the same list is WEB_PUSH_HOSTS in supabase/functions/_shared/web-push.ts).
create function public.register_device(p_transport text, p_token text, p_keys jsonb default null, p_enable boolean default true)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_p256dh text := p_keys ->> 'p256dh';
  v_auth text := p_keys ->> 'auth';
begin
  -- Serialized with the deletion of the account, which clears every device
  perform 1 from public.profiles where id = v_user and deleted_at is null for share;
  if not found then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_enable is not true then
    delete from private.user_devices where user_id = v_user and transport = p_transport and token = p_token;
    return false;
  end if;
  if not private.device_push_on() then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if p_transport = 'web' then
    if p_token is null or length(p_token) > 2048
       or p_token !~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/[!-~]+$'
       or v_p256dh is null or v_p256dh !~ '^B[A-Za-z0-9_-]{86}$'
       or v_auth is null or v_auth !~ '^[A-Za-z0-9_-]{22}$' then
      raise exception 'invalid_input' using errcode = '23514';
    end if;
  elsif p_transport in ('android', 'ios') then
    -- The lengths apart: a regular expression of Postgres repeats 255 times at most
    if p_token is null or length(p_token) not between 20 and 4096 or p_token !~ '^[A-Za-z0-9:_-]+$'
       or (p_transport = 'ios' and (length(p_token) not between 64 and 256 or p_token !~ '^[0-9A-Fa-f]+$')) then
      raise exception 'invalid_input' using errcode = '23514';
    end if;
    v_p256dh := null;
    v_auth := null;
  else
    raise exception 'invalid_input' using errcode = '23514';
  end if;

  -- Two devices of the same person at the same time cannot both pass the limit
  perform pg_advisory_xact_lock(hashtextextended('user_devices:' || v_user::text, 0));
  insert into private.user_devices as d (user_id, transport, token, p256dh, auth)
  values (v_user, p_transport, p_token, v_p256dh, v_auth)
  on conflict (transport, token) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, last_seen_at = clock_timestamp(),
        created_at = case when d.user_id = excluded.user_id then d.created_at else now() end;
  delete from private.user_devices
   where id in (select d.id from private.user_devices d where d.user_id = v_user
                 order by (d.transport = p_transport and d.token = p_token) desc, d.last_seen_at desc, d.id offset 5);
  return true;
end;
$$;
revoke all on function public.register_device(text, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.register_device(text, text, jsonb, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- What notify-dispatch calls
-- ---------------------------------------------------------------------------

create function public.notification_devices(p_user uuid)
returns table (id uuid, transport text, token text, p256dh text, auth text)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.transport, d.token, d.p256dh, d.auth
    from private.user_devices d
   where private.device_push_on() and d.user_id = p_user and d.last_seen_at > now() - interval '60 days'
   order by d.last_seen_at desc;
$$;

-- The token goes along with the id: an address renewed in the meantime is not deleted by the answer about the old one
create function public.forget_device(p_id uuid, p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.user_devices where id = p_id and token = p_token;
$$;
revoke all on function public.notification_devices(uuid), public.forget_device(uuid, text) from public, anon, authenticated;
grant execute on function public.notification_devices(uuid), public.forget_device(uuid, text) to service_role;

-- ---------------------------------------------------------------------------
-- Rights of the person: deletion, copy of the data, retention
-- ---------------------------------------------------------------------------

create function private.erase_user_devices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.user_devices where user_id = new.id;
  return null;
end;
$$;
revoke all on function private.erase_user_devices() from public, anon, authenticated, service_role;
create trigger profiles_erase_devices
  after update of deleted_at on public.profiles
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function private.erase_user_devices();

-- Without the address or the keys: whoever holds them could send a notice to the device
create function public.my_devices()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('transport', d.transport, 'created_at', d.created_at, 'last_seen_at', d.last_seen_at)
                            order by d.created_at), '[]'::jsonb)
    from private.user_devices d where d.user_id = (select auth.uid());
$$;
revoke all on function public.my_devices() from public, anon, authenticated;
grant execute on function public.my_devices() to authenticated;

create view public.my_devices_export with (security_invoker = true) as
  select (select auth.uid()) as id, public.my_devices() as devices where (select auth.uid()) is not null;
revoke all on public.my_devices_export from public, anon, authenticated, service_role;
grant select on public.my_devices_export to authenticated;

create function private.purge_user_devices()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.user_devices where last_seen_at <= now() - interval '60 days';
$$;
revoke all on function private.purge_user_devices() from public, anon, authenticated, service_role;
select cron.schedule('user-devices-retention', '33 3 * * *', 'select private.purge_user_devices()');

-- ---------------------------------------------------------------------------
-- The device first
-- ---------------------------------------------------------------------------

-- Queues one message for a user. WhatsApp and e-mail use only the contacts confirmed by Auth (one-time code):
-- profiles.phone is typed by the user and is informative only. A destination that already got notification_daily_cap
-- messages today gets nothing more; a notice counts once, whatever channel delivers it in the end.
create or replace function private.notify(
  p_user uuid,
  p_template text,
  p_params jsonb,
  p_scheduled_for timestamptz default now()
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text;
  v_email text;
  v_device boolean;
  v_failover boolean;
  v_channels public.notification_channel[] := '{}';
  v_destination text;
begin
  if p_user is null then
    return;
  end if;
  select case when u.phone_confirmed_at is not null then nullif(u.phone, '') end,
         case when u.email_confirmed_at is not null then nullif(u.email, '') end
    into v_phone, v_email
    from public.profiles p
    join auth.users u on u.id = p.id
   where p.id = p_user and p.deleted_at is null;
  if not found then
    return;
  end if;

  v_device := private.has_device(p_user);
  if v_phone is null and v_email is null and not v_device then
    return;
  end if;

  if private.setting_int('notification_daily_cap', 50) <= 0 then
    return;
  end if;

  v_failover := v_device or private.setting_bool('notify_failover_enabled', false);
  if v_failover then
    if v_device then
      v_channels := v_channels || 'push'::public.notification_channel;
    end if;
    if v_phone is not null then
      v_channels := v_channels || 'whatsapp'::public.notification_channel;
    end if;
    if v_email is not null then
      v_channels := v_channels || 'email'::public.notification_channel;
    end if;
  else
    v_channels := array[case when v_phone is not null then 'whatsapp' else 'email' end::public.notification_channel];
  end if;

  -- The destination of the first channel; on the device channel it names the person, not a phone or address.
  v_destination := v_channels[1]::text || ':'
                   || case when v_device then p_user::text else lower(coalesce(v_phone, v_email)) end;

  -- Count and check in one statement: two concurrent writers cannot both pass the cap.
  insert into private.notification_daily_counts as c (day, recipient_key, sent)
  values (private.sp_date(now()), encode(sha256(convert_to(v_destination, 'UTF8')), 'hex'), 1)
  on conflict (day, recipient_key) do update set sent = c.sent + 1
  where c.sent < private.setting_int('notification_daily_cap', 50);
  if not found then
    return;
  end if;

  if v_failover then
    insert into public.notifications (user_id, phone, email, channel, next_channels, route, template, params, scheduled_for)
    values (p_user, v_phone, v_email, v_channels[1], v_channels[2:], private.notification_route(p_template, p_params),
            p_template, coalesce(p_params, '{}'), coalesce(p_scheduled_for, now()));
  else
    insert into public.notifications (user_id, phone, email, channel, template, params, scheduled_for)
    values (p_user, v_phone, v_email, v_channels[1], p_template,
            coalesce(p_params, '{}'), coalesce(p_scheduled_for, now()));
  end if;
end;
$$;

-- Sending right away: also when what was queued starts on the device channel.
create or replace function private.dispatch_notifications_now()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('workeasy.notify_dispatch_called', true), '') = 'on' then
    return null;
  end if;
  if not exists (select 1 from queued q where q.status = 'queued' and q.scheduled_for <= now()
                    and (q.channel = 'push' or private.setting_bool('notify_failover_enabled', false))) then
    return null;
  end if;
  perform set_config('workeasy.notify_dispatch_called', 'on', true);
  begin
    perform private.dispatch_notifications();
  exception when others then
    raise warning 'notify-dispatch call failed (the one-minute job will send): %', sqlerrm;
  end;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- The phone of a driver (fix)
-- ---------------------------------------------------------------------------

-- Same rules as in 20261127000401; only the length checks leave the regular expression, which failed with
-- "invalid repetition count(s)" (at most 255) on every registration. Never seen in production: the ride alerts are off.
create or replace function public.ride_device(p_transport text, p_token text, p_enable boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Serialize new token registration with account erasure, which clears every device.
  perform 1 from public.profiles where id = auth.uid() and deleted_at is null for share;
  if not found then
    raise exception 'not_allowed';
  end if;
  if p_enable is false then
    delete from private.ride_devices where driver_id = auth.uid() and transport = p_transport and token = p_token;
    return;
  end if;
  if p_enable is null or not public.ride_push_ready() then
    raise exception 'push_disabled';
  end if;
  if p_transport is null or p_transport not in ('ios', 'android')
     or p_token is null or length(p_token) not between 20 and 4096 or p_token !~ '^[A-Za-z0-9:_-]+$'
     or (p_transport = 'ios' and (length(p_token) not between 64 and 256 or p_token !~ '^[0-9A-Fa-f]+$')) then
    raise exception 'invalid_token';
  end if;
  -- Device tokens cannot be reassigned from a different account as a side effect of a conflict.
  delete from private.ride_devices where expires_at <= now();
  insert into private.ride_devices (driver_id, transport, token, expires_at)
  values (auth.uid(), p_transport, p_token, now() + interval '8 hours')
  on conflict (driver_id, transport) do update set token = excluded.token, expires_at = excluded.expires_at;
end;
$$;
