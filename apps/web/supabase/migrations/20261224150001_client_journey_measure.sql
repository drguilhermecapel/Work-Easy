-- Plan SC-14 (DD229), the part that measures. The switch of the new screens is not touched here.
--   * More steps of the client's journeys: each question of the request, and what comes after it is sent.
--   * private.search_misses: words of a search that found nothing, counted per day, so the word list can grow. No
--     account, no attempt id, no hour. Digits are removed, an e-mail is refused, 60 characters at most, 90 days.
--   * search_miss_log_enabled (public switch, starts off): it waits for the privacy review. The app sends nothing
--     while it is off, and the function stores nothing.

create or replace function private.journey_step_allowed(p_journey text, p_step text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_journey, p_step) in (
    ('pedido', 'jornada'), ('pedido', 'enviado'),
    ('pedido', 'busca'), ('pedido', 'sem_resultado'),
    ('pedido', 'oque'), ('pedido', 'onde'), ('pedido', 'quando'), ('pedido', 'confirmar'),
    ('contratar', 'novidade'), ('contratar', 'horario'), ('contratar', 'qr'), ('contratar', 'pago'),
    ('contratar', 'confirmado'), ('contratar', 'avaliado'),
    ('corrida', 'jornada'), ('corrida', 'preco'), ('corrida', 'pedida'),
    ('corrida', 'motorista'), ('corrida', 'sem_motorista'), ('corrida', 'busca_cancelada'),
    ('entrar', 'jornada'), ('entrar', 'codigo_enviado'), ('entrar', 'entrou'),
    ('cadastro', 'jornada'), ('cadastro', 'enviado'),
    ('resposta', 'jornada'), ('resposta', 'pedido_visto'), ('resposta', 'proposta_enviada')
  );
$$;

insert into public.platform_settings (key, value) values ('search_miss_log_enabled', 'false'::jsonb)
on conflict (key) do nothing;
alter table public.platform_settings add constraint search_miss_flag_boolean
  check (key <> 'search_miss_log_enabled' or jsonb_typeof(value) = 'boolean');

create table private.search_misses (
  day date not null,
  term text not null check (length(term) between 3 and 60 and term !~ '[0-9@]'),
  total int not null default 1 check (total > 0),
  primary key (day, term)
);
alter table private.search_misses enable row level security;
revoke all on private.search_misses from public, anon, authenticated, service_role;

create function public.log_search_miss(p_term text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := private.product_event_day(now());
  v_term text;
begin
  if coalesce((select value = 'true'::jsonb from public.platform_settings where key = 'search_miss_log_enabled'), false) is false then
    return;
  end if;
  -- An e-mail typed by mistake is not a service, and a pasted text is not a search
  if p_term is null or length(p_term) > 500 or p_term like '%@%' then return; end if;
  v_term := btrim(left(btrim(regexp_replace(regexp_replace(lower(p_term), '[0-9]', '', 'g'), '\s+', ' ', 'g')), 60));
  if length(v_term) < 3 then return; end if;
  -- Past 1000 different terms or 5000 searches in the day, the rest is not counted
  if (select count(*) >= 1000 or coalesce(sum(total), 0) >= 5000 from private.search_misses where day = v_day) then return; end if;
  insert into private.search_misses (day, term) values (v_day, v_term)
  on conflict (day, term) do update set total = private.search_misses.total + 1;
end;
$$;
revoke all on function public.log_search_miss(text) from public, anon, authenticated, service_role;
grant execute on function public.log_search_miss(text) to anon, authenticated;

-- The terms repeated at least 3 times, and how many searches used a rarer one: a rare term may be about a person.
create function public.admin_search_misses(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  return (
    with terms as (
      select term, sum(total)::int as total from private.search_misses where day between p_from and p_to group by term
    ),
    shown as (
      select term, total from terms where total >= 3 order by total desc, term limit 30
    )
    select jsonb_build_object(
      'terms', coalesce((select jsonb_agg(jsonb_build_object('term', term, 'total', total) order by total desc, term) from shown), '[]'::jsonb),
      'rare', coalesce((select sum(total) from terms where total < 3), 0))
  );
end;
$$;
revoke all on function public.admin_search_misses(date, date) from public, anon, authenticated, service_role;
grant execute on function public.admin_search_misses(date, date) to authenticated;

create function private.purge_search_misses()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.search_misses where day < private.product_event_day(now()) - 90;
$$;
revoke all on function private.purge_search_misses() from public, anon, authenticated, service_role;
select cron.schedule('search-misses-retention', '31 3 * * *', 'select private.purge_search_misses()');
