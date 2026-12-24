-- Plan FD-08: the place where the platform works, its currency and its time zone become data. Nothing opens outside São
-- Paulo: it is the only market, the only active one, and the default of every row. No function changes its signature.

-- 1. Markets --------------------------------------------------------------------------------------------------
create table public.markets (
  id text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id) between 2 and 40),
  country text not null check (country ~ '^[A-Z]{2}$'),
  city text not null check (length(trim(city)) between 1 and 80),
  locale text not null check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  minor_unit smallint not null check (minor_unit between 0 and 3),
  timezone text not null check (length(timezone) between 1 and 64),
  status text not null default 'planejada' check (status in ('planejada', 'ativa')),
  created_at timestamptz not null default now()
);
comment on table public.markets is 'Praças da plataforma. Só as ativas são visíveis e aceitam pedidos (docs/arquitetura/pracas-e-moedas.md).';

-- Same rule as the ride markets: the zone has to exist in the IANA base
create trigger market_timezone before insert or update of timezone on public.markets
  for each row execute function private.check_ride_market();

insert into public.markets (id, country, city, locale, currency, minor_unit, timezone, status)
select m.code, m.country, m.city, m.language, m.currency, m.minor_unit, m.timezone, 'ativa'
  from private.ride_markets m where m.code = 'sao-paulo' order by m.environment limit 1;

alter table public.markets enable row level security;
revoke all on public.markets from public, anon, authenticated, service_role;
grant select on public.markets to anon, authenticated, service_role;
create policy markets_read_active on public.markets for select to anon, authenticated using (status = 'ativa');

-- The ride configuration stays where it is, per environment, and names a market of the platform
alter table private.ride_markets add constraint ride_markets_platform_market foreign key (code) references public.markets (id);

-- 2. Market and currency of each record -----------------------------------------------------------------------
alter table public.requests add column market_id text not null default 'sao-paulo' references public.markets (id);
alter table public.providers add column market_id text not null default 'sao-paulo' references public.markets (id);
alter table public.proposals add column market_id text not null default 'sao-paulo' references public.markets (id),
  add column currency char(3) not null default 'BRL';
alter table public.bookings add column market_id text not null default 'sao-paulo' references public.markets (id),
  add column currency char(3) not null default 'BRL';
alter table public.payments add column market_id text not null default 'sao-paulo' references public.markets (id),
  add column currency char(3) not null default 'BRL';
alter table public.quotes add column market_id text not null default 'sao-paulo' references public.markets (id),
  add column currency char(3) not null default 'BRL';

-- People write straight to some of these tables, so the rule is here and holds for every writer: a record is born in an
-- active market, in the currency of that market, and never changes either.
create function private.guard_market() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_new jsonb := to_jsonb(new);
  v_market public.markets;
begin
  if tg_op = 'UPDATE' then
    if new.market_id is distinct from old.market_id or v_new -> 'currency' is distinct from to_jsonb(old) -> 'currency' then
      raise exception 'invalid_input' using errcode = 'P0001';
    end if;
    return new;
  end if;
  select * into v_market from public.markets m where m.id = new.market_id and m.status = 'ativa';
  if v_market.id is null or (v_new ? 'currency' and v_new ->> 'currency' is distinct from v_market.currency::text) then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;
  return new;
end $$;

create trigger requests_market before insert or update of market_id on public.requests
  for each row execute function private.guard_market();
create trigger providers_market before insert or update of market_id on public.providers
  for each row execute function private.guard_market();
create trigger proposals_market before insert or update of market_id, currency on public.proposals
  for each row execute function private.guard_market();
create trigger bookings_market before insert or update of market_id, currency on public.bookings
  for each row execute function private.guard_market();
create trigger payments_market before insert or update of market_id, currency on public.payments
  for each row execute function private.guard_market();
create trigger quotes_market before insert or update of market_id, currency on public.quotes
  for each row execute function private.guard_market();

-- 3. Zone and day of a market, for new rules. private.sp_date and the rules that use it stay as they are --------
create function private.market_timezone(p_market text) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v_zone text;
begin
  select m.timezone into v_zone from public.markets m where m.id = p_market;
  if v_zone is null then raise exception 'invalid_input' using errcode = 'P0001'; end if;
  return v_zone;
end $$;

create function private.market_date(p_at timestamptz, p_market text) returns date
language sql stable security definer set search_path = '' as $$
  select (p_at at time zone private.market_timezone(p_market))::date
$$;

revoke all on function private.guard_market(), private.market_timezone(text), private.market_date(timestamptz, text)
  from public, anon, authenticated, service_role;
