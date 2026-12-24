-- Plan SC-05: the request in 3 decisions (what, where, when). "When" becomes structured: the day wanted and a
-- period of the day. preferred_dates keeps the same answer in words, so the provider's screens do not change.
--
-- The sheet also proposed lat and lng in neighborhoods, to find the nearest district from the device. There is
-- no public source for the 96 centers in this repository and none is invented here: the screen uses the
-- fallback of the sheet (the list of districts with typed search and the last one used).

alter table public.requests
  add column wanted_day date,
  add column wanted_period text check (wanted_period in ('manha', 'tarde', 'noite', 'qualquer'));

comment on column public.requests.wanted_day is 'Day the client wants the service (plan SC-05); null = not said.';
comment on column public.requests.wanted_period is 'Period of that day: manha, tarde, noite or qualquer (plan SC-05).';

-- Same rules as 20261109300004_request_description_lock.sql, plus: the day and period change only while the
-- request is open.
create or replace function private.guard_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not private.is_client_context() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.status := 'open';
    new.expires_at := least(coalesce(new.expires_at, now() + interval '7 days'), now() + interval '30 days');
    return new;
  end if;

  if new.client_id is distinct from old.client_id
     or new.occupation_slug is distinct from old.occupation_slug
     or new.neighborhood_id is distinct from old.neighborhood_id
     or new.expires_at is distinct from old.expires_at then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;

  if new.description is distinct from old.description
     and exists (select 1 from public.proposals p where p.request_id = old.id and p.status in ('sent', 'accepted')) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if (new.wanted_day is distinct from old.wanted_day or new.wanted_period is distinct from old.wanted_period)
     and old.status <> 'open' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  if new.status is distinct from old.status
     and not (old.status = 'open' and new.status = 'canceled') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
