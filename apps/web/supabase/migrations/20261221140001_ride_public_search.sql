-- Plan CP-02: one address field for the single ride screen.
--
-- Decision 18 of the plan: each address change that sends more to the address provider has its own switch,
-- goes on in the rehearsal first and reaches production only with the lawyer's written answer. The three
-- switches live in one public row, `ride_address`, so the screen knows what it may do; the server checks
-- the two that it can see:
--   autosearch  the field asks the provider after a 400 ms pause, without a tap (the screen alone can tell);
--   reverse     a position or a map pin becomes a street name ({ point } in ride-geocode);
--   guest       a person without an account searches addresses, under an anonymous limit.
-- All three start off. Until then, today's rule holds: outside search only after a tap, and only with an account.
--
-- Also here: Casa and Trabalho, one tag each, on the person's own saved favorites.

-- ── Switches ──
insert into public.platform_settings (key, value) values
  ('ride_address', '{"autosearch": false, "reverse": false, "guest": false}'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint ride_address_shape check (
  key <> 'ride_address' or (
    jsonb_typeof(value) = 'object'
    and value - array['autosearch', 'reverse', 'guest'] = '{}'::jsonb
    and jsonb_typeof(coalesce(value -> 'autosearch', 'false')) = 'boolean'
    and jsonb_typeof(coalesce(value -> 'reverse', 'false')) = 'boolean'
    and jsonb_typeof(coalesce(value -> 'guest', 'false')) = 'boolean'));

create function private.ride_address_flag(p_flag text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value ->> p_flag)::boolean from public.platform_settings s where s.key = 'ride_address'), false)
$$;

-- The same "has a use here" rule as ride_geocode_gate: the direct entry or the ride request is on.
create function private.ride_address_in_use() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_external_direct_on() or exists (select from private.ride_network n where n.environment = private.ride_env()
    and n.module_enabled and n.quote_enabled and (n.environment <> 'live' or private.ride_activation_network_current()))
$$;

-- ── Anonymous limit ──
-- One row per salted digest of the caller's address and day, plus one '*' row per day for the whole service.
-- The digest is made in the Edge Function with a secret salt that includes the day: it cannot be turned back
-- into an address and does not link two days. Rows older than two days are removed on each call.
create table private.ride_public_usage (
  bucket text not null check (bucket = '*' or bucket ~ '^[0-9a-f]{64}$'),
  day date not null,
  calls integer not null default 1 check (calls > 0),
  primary key (bucket, day)
);
alter table private.ride_public_usage enable row level security;
revoke all on private.ride_public_usage from public, anon, authenticated, service_role;

-- Called by ride-geocode for a visitor's text search. Answers 'ok', or 'capped' when the service reached its
-- daily ceiling (the function then answers no place and the screen keeps the local suggestions). Raises
-- not_allowed while the guest switch is off, ride_feature_disabled without a use here and rate_limited above
-- 30 searches a day for one digest.
create function public.ride_public_gate(p_key text) returns text language plpgsql security definer set search_path = '' as $$
declare
  v_day date := private.sp_date(now());
  v_total integer;
  v_calls integer;
begin
  if not private.ride_address_flag('guest') then raise exception 'not_allowed'; end if;
  if p_key is null or p_key !~ '^[0-9a-f]{64}$' then raise exception 'invalid_input'; end if;
  if not private.ride_address_in_use() then raise exception 'ride_feature_disabled'; end if;
  delete from private.ride_public_usage u where u.day < v_day - 1;
  select u.calls into v_total from private.ride_public_usage u where u.bucket = '*' and u.day = v_day;
  if coalesce(v_total, 0) >= 2000 then return 'capped'; end if;
  insert into private.ride_public_usage (bucket, day) values (p_key, v_day)
    on conflict (bucket, day) do update set calls = private.ride_public_usage.calls + 1 returning calls into v_calls;
  if v_calls > 30 then raise exception 'rate_limited'; end if;
  insert into private.ride_public_usage (bucket, day) values ('*', v_day)
    on conflict (bucket, day) do update set calls = private.ride_public_usage.calls + 1;
  return 'ok';
end $$;

-- Called by ride-geocode before turning a point into a street name.
create function public.ride_address_reverse_allowed() returns boolean language sql stable security definer set search_path = '' as $$
  select private.ride_address_flag('reverse')
$$;

-- ── Casa and Trabalho ──
alter table private.ride_place_history add column tag text check (tag in ('casa', 'trabalho')),
  add constraint ride_place_history_tag_favorite check (tag is null or category = 'favorite');
create unique index ride_place_history_one_tag on private.ride_place_history (owner_id, tag) where tag is not null;

-- Puts a tag on one of the caller's favorites (null removes it). The tag leaves any other favorite of the caller.
create function public.ride_set_place_tag(p_id uuid, p_tag text) returns void language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.ride_active_user(v_uid) then raise exception 'not_allowed'; end if;
  if p_tag is not null and p_tag not in ('casa', 'trabalho') then raise exception 'invalid_input'; end if;
  perform 1 from public.profiles where id = v_uid for no key update;
  if not exists (select from private.ride_place_history h where h.id = p_id and h.owner_id = v_uid and h.category = 'favorite') then
    raise exception 'not_found';
  end if;
  if p_tag is not null then
    update private.ride_place_history h set tag = null where h.owner_id = v_uid and h.tag = p_tag and h.id <> p_id;
  end if;
  update private.ride_place_history h set tag = p_tag where h.id = p_id and h.owner_id = v_uid;
end $$;

-- The same list as before, with the tag of each favorite (null for the others).
create or replace function public.ride_my_places() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', category, 'point', point, 'tag', tag) order by used_at desc), '[]')
    from private.ride_place_history where owner_id = u and (category = 'favorite' or used_at > now() - interval '7 days'));
end $$;

-- ── Grants ──
revoke all on function private.ride_address_flag(text), private.ride_address_in_use() from public, anon, authenticated, service_role;
revoke all on function public.ride_public_gate(text), public.ride_address_reverse_allowed(), public.ride_set_place_tag(uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.ride_public_gate(text), public.ride_address_reverse_allowed() to service_role;
grant execute on function public.ride_set_place_tag(uuid, text) to authenticated;
