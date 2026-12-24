-- Plan SC-07: someone outside the city of São Paulo learns it in one tap, leaves their city and goes on.
--
-- 1. register_city_interest(uf, city): open to visitors. Adds 1 to an aggregate counter per city and keeps
--    nothing about the person: no account, no IP, no device. Two ceilings bound what a script can inflate:
--    100 a day per city and 2,000 a day overall; past them the call answers normally and counts nothing.
-- 2. join_city_waitlist(uf, city): signed in. One row per person and city, at most 3 cities per person;
--    leave_city_waitlist() removes them, and a deleted account leaves none (same pattern as 20261221130001).
-- 3. admin_city_interest_summary(): administrators read the count and the people waiting per city, never who.
--
-- The city key is the state (UF) plus a slug of the name, the same shape the markets table of FD-08 will use.

create table private.city_interest (
  uf text not null check (uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                                 'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  city_slug text not null check (city_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(city_slug) <= 60),
  city_name text not null check (length(city_name) between 2 and 60),
  total integer not null default 0 check (total >= 0),
  day date not null default private.sp_date(now()),
  day_count integer not null default 0 check (day_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (uf, city_slug)
);
alter table private.city_interest enable row level security;
revoke all on private.city_interest from public, anon, authenticated, service_role;

create table private.city_waitlist (
  user_id uuid not null references public.profiles(id) on delete cascade,
  uf text not null,
  city_slug text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, uf, city_slug),
  foreign key (uf, city_slug) references private.city_interest (uf, city_slug)
);
alter table private.city_waitlist enable row level security;
revoke all on private.city_waitlist from public, anon, authenticated, service_role;
create index city_waitlist_city on private.city_waitlist (uf, city_slug);

-- Lowercase, no accents, words joined by "-": "São José dos Campos" -> "sao-jose-dos-campos".
create function private.city_slug(p_name text) returns text language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(
    translate(lower(btrim(coalesce(p_name, ''))), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
    '[^a-z0-9]+', '-', 'g'), '-')
$$;

-- Checks the input and makes sure the city row exists; answers the key and whether it is the city served today.
create function private.city_key(p_uf text, p_city text, out key_uf text, out key_slug text, out served boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_uf text := upper(btrim(coalesce(p_uf, '')));
  v_name text := regexp_replace(btrim(coalesce(p_city, '')), '\s+', ' ', 'g');
  v_slug text := private.city_slug(v_name);
begin
  if v_uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR',
                  'PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')
     or length(v_name) not between 2 and 60 or v_slug = '' or length(v_slug) > 60 then
    raise exception 'invalid_input';
  end if;
  key_uf := v_uf;
  key_slug := v_slug;
  served := v_uf = 'SP' and v_slug = 'sao-paulo';
  if not served then
    insert into private.city_interest as c (uf, city_slug, city_name) values (v_uf, v_slug, v_name)
    on conflict on constraint city_interest_pkey do nothing;
  end if;
end $$;

-- 1 ---------------------------------------------------------------------------
create function public.register_city_interest(p_uf text, p_city text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_key record;
  v_today date := private.sp_date(now());
begin
  select * into v_key from private.city_key(p_uf, p_city);
  if not v_key.served
     and (select coalesce(sum(c.day_count), 0) from private.city_interest c where c.day = v_today) < 2000 then
    update private.city_interest c
       set total = c.total + 1,
           day_count = case when c.day = v_today then c.day_count + 1 else 1 end,
           day = v_today,
           updated_at = now()
     where c.uf = v_key.key_uf and c.city_slug = v_key.key_slug
       and (c.day <> v_today or c.day_count < 100);
  end if;
  return jsonb_build_object('uf', v_key.key_uf, 'city_slug', v_key.key_slug, 'served', v_key.served);
end $$;

-- 2 ---------------------------------------------------------------------------
create function public.join_city_waitlist(p_uf text, p_city text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_key record;
  v_rows integer;
begin
  if v_uid is null or not exists (select from public.profiles p where p.id = v_uid and p.deleted_at is null) then
    raise exception 'not_allowed';
  end if;
  select * into v_key from private.city_key(p_uf, p_city);
  if v_key.served then
    return jsonb_build_object('uf', v_key.key_uf, 'city_slug', v_key.key_slug, 'served', true, 'created', false);
  end if;
  if not exists (select from private.city_waitlist w where w.user_id = v_uid and w.uf = v_key.key_uf and w.city_slug = v_key.key_slug)
     and (select count(*) from private.city_waitlist w where w.user_id = v_uid) >= 3 then
    raise exception 'rate_limited';
  end if;
  insert into private.city_waitlist (user_id, uf, city_slug) values (v_uid, v_key.key_uf, v_key.key_slug)
  on conflict do nothing;
  get diagnostics v_rows = row_count;
  return jsonb_build_object('uf', v_key.key_uf, 'city_slug', v_key.key_slug, 'served', false, 'created', v_rows = 1);
end $$;

create function public.leave_city_waitlist() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_rows integer;
begin
  if v_uid is null then raise exception 'not_allowed'; end if;
  delete from private.city_waitlist w where w.user_id = v_uid;
  get diagnostics v_rows = row_count;
  return v_rows;
end $$;

-- A deleted account leaves no city behind (profiles are soft-deleted, so the cascade alone is not enough).
create function private.city_waitlist_forget() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from private.city_waitlist w where w.user_id = new.id;
  return new;
end $$;
create trigger city_waitlist_forget after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.city_waitlist_forget();

-- 3 ---------------------------------------------------------------------------
create function public.admin_city_interest_summary() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('uf', c.uf, 'city_slug', c.city_slug, 'city_name', c.city_name,
                                                       'interest', c.total, 'waiting', c.waiting)
                                    order by c.waiting desc, c.total desc, c.uf, c.city_slug)
    from (select ci.uf, ci.city_slug, ci.city_name, ci.total,
                 (select count(*)::integer from private.city_waitlist w
                    join public.profiles p on p.id = w.user_id and p.deleted_at is null
                   where w.uf = ci.uf and w.city_slug = ci.city_slug) as waiting
            from private.city_interest ci) c
   where c.total > 0 or c.waiting > 0), '[]'::jsonb);
end $$;

-- ── Grants ──
revoke all on function private.city_slug(text), private.city_key(text, text), private.city_waitlist_forget()
  from public, anon, authenticated, service_role;
revoke all on function public.register_city_interest(text, text), public.join_city_waitlist(text, text),
  public.leave_city_waitlist(), public.admin_city_interest_summary() from public, anon, authenticated, service_role;
grant execute on function public.register_city_interest(text, text) to anon, authenticated;
grant execute on function public.join_city_waitlist(text, text), public.leave_city_waitlist(),
  public.admin_city_interest_summary() to authenticated;
