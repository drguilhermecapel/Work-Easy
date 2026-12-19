-- Invitation-only shift teams. Independent of household care, with the same
-- provider identities, appointment calendar and occupation approvals.
create table private.shift_teams (
  id uuid primary key default gen_random_uuid(),
  manager_id uuid not null references public.profiles on delete cascade,
  name text not null check (length(name) between 1 and 100),
  unit text not null check (length(unit) between 1 and 100),
  sector text not null check (length(sector) between 1 and 100),
  latitude numeric check (latitude between -90 and 90),
  longitude numeric check (longitude between -180 and 180),
  radius_m int not null default 150 check (radius_m between 25 and 2000),
  min_rest_hours int not null default 0 check (min_rest_hours between 0 and 48),
  max_weekly_hours int not null default 60 check (max_weekly_hours between 1 and 168),
  check ((latitude is null) = (longitude is null))
);
create index shift_team_manager on private.shift_teams(manager_id);

create table private.shift_members (
  team_id uuid not null references private.shift_teams on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  alerts boolean not null default true,
  primary key (team_id,user_id)
);
create index shift_members_by_user on private.shift_members(user_id,team_id);

-- Only the digest is kept. A code grants one seat and expires in seven days.
create table private.shift_invites (
  code_digest bytea primary key,
  team_id uuid not null references private.shift_teams on delete cascade,
  expires_at timestamptz not null default now()+interval '7 days'
);
create index shift_invites_team on private.shift_invites(team_id);

create table private.team_shifts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references private.shift_teams on delete cascade,
  occupation_slug text not null references public.occupations(slug) on update cascade,
  period tstzrange not null check (not isempty(period) and isfinite(lower(period)) and isfinite(upper(period))
      and lower(period) is not null and upper(period) is not null and upper(period)-lower(period)<=interval '24 hours'),
  rate_cents int not null check (rate_cents between 0 and 10000000),
  intermediated boolean not null,
  provider_id uuid references public.providers on delete set null,
  status text not null default 'open' check (status in ('open','assigned','confirmed','checked_in','completed','canceled','no_show')),
  check (not intermediated or rate_cents>0),
  check (provider_id is not null or status not in ('assigned','confirmed','checked_in')),
  constraint team_shifts_no_overlap exclude using gist(provider_id with =, period with &&)
    where (status in ('assigned','confirmed','checked_in')) deferrable initially immediate
);
create index team_shifts_by_team on private.team_shifts(team_id,lower(period));
create index team_shifts_by_member on private.team_shifts(provider_id,lower(period));

create table private.shift_applications (
  shift_id uuid not null references private.team_shifts on delete cascade,
  provider_id uuid not null references public.providers on delete cascade,
  status text not null check(status in ('applied','declined','selected')),
  primary key (shift_id,provider_id)
);
create index shift_applications_by_member on private.shift_applications(provider_id);

create table private.shift_changes (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references private.shift_teams on delete cascade,
  shift_id uuid not null references private.team_shifts on delete cascade,
  requester_id uuid not null references public.providers on delete cascade,
  kind text not null check (kind in ('cover','pass','swap')),
  target_id uuid references public.providers on delete cascade,
  other_shift_id uuid references private.team_shifts on delete cascade,
  status text not null default 'pending' check(status in ('pending','accepted','approved','rejected','canceled')),
  check (target_id <> requester_id),
  check (kind='cover' or target_id is not null),
  check ((kind='swap')=(other_shift_id is not null))
);
create index shift_changes_team on private.shift_changes(team_id);
create index shift_changes_requester on private.shift_changes(requester_id);
create index shift_changes_target on private.shift_changes(target_id);
create index shift_changes_link on private.shift_changes(other_shift_id);
create index shift_changes_source on private.shift_changes(shift_id);

create table private.shift_messages (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references private.shift_teams on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default clock_timestamp()
);
create index shift_messages_team on private.shift_messages(team_id,created_at desc);
create index shift_messages_by_member on private.shift_messages(user_id);
create table private.shift_alerts (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null,
  user_id uuid not null,
  body text not null,
  created_at timestamptz not null default clock_timestamp(),
  foreign key(team_id,user_id) references private.shift_members on delete cascade
);
create index shift_alerts_member on private.shift_alerts(user_id,team_id,created_at desc);

-- All writes are through checked operations, never a client-supplied row.
alter table private.shift_teams enable row level security;
alter table private.shift_members enable row level security;
alter table private.shift_invites enable row level security;
alter table private.team_shifts enable row level security;
alter table private.shift_applications enable row level security;
alter table private.shift_changes enable row level security;
alter table private.shift_messages enable row level security;
alter table private.shift_alerts enable row level security;
revoke all on private.shift_teams,private.shift_members,private.shift_invites,private.team_shifts,
  private.shift_applications,private.shift_changes,private.shift_messages,private.shift_alerts
  from public,anon,authenticated,service_role;

create function private.team_shift_user() returns uuid
language plpgsql stable set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null or not exists(select 1 from public.profiles where id=v_user and deleted_at is null) then
    raise exception 'not_allowed';
  end if;
  return v_user;
end $$;

create function private.team_shift_alert(p_team uuid,p_user uuid,p_body text) returns void
language sql set search_path='' as $$
  insert into private.shift_alerts(team_id,user_id,body)
  select m.team_id,m.user_id,p_body from private.shift_members m
  where m.team_id=p_team and m.alerts and (p_user is null or m.user_id=p_user)
    and (p_user is not null or m.user_id is distinct from auth.uid())
    and not private.blocked_between(m.user_id,auth.uid())
$$;

-- Replaced by the attendance migration when it installs the financial snapshot.
create function private.team_shift_fee(p_shift uuid,p_user uuid) returns int
language sql stable set search_path='' as $$ select 0 $$;

create function private.team_shift_occupations(p_user uuid) returns text[]
language sql stable set search_path='' as $$
  select coalesce(array_agg(o.occupation_slug order by o.occupation_slug),'{}')
  from public.occupation_policies o
  where 'plantao'=any(o.price_units) and (p_user is null or o.occupation_slug in (
    select po.occupation_slug from public.provider_occupations po
    where po.provider_id=p_user and po.approved and private.offers_occupation(p_user,po.occupation_slug)
  ))
$$;

create function private.team_shift_conflict(p_provider uuid,p_period tstzrange,p_ignore uuid[] default '{}')
returns boolean language sql stable set search_path='' as $$
  select exists(select 1 from private.team_shifts where provider_id=p_provider and period && p_period
                   and status in ('assigned','confirmed','checked_in') and not (id=any(p_ignore)))
    or exists(select 1 from public.time_off where provider_id=p_provider and period && p_period)
    or exists(select 1 from public.bookings where provider_id=p_provider and period && p_period
              and status in ('requested','accepted','paid','in_progress'))
    or exists(select 1 from public.shifts where provider_id=p_provider and period && p_period
              and status in ('assigned','checked_in'))
$$;

-- The reverse path takes the same provider row lock as allocation. This closes the
-- race even for time off added by the existing Agenda, which allows direct writes.
create function private.check_team_shift_conflict() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.provider_id is null then return new; end if;
  perform 1 from public.providers where id=new.provider_id for no key update;
  if exists(select 1 from private.team_shifts where provider_id=new.provider_id and period && new.period
             and status in ('assigned','confirmed','checked_in')) then
    raise exception 'slot_unavailable';
  end if;
  return new;
end $$;
create trigger bookings_team_shift_conflict after insert or update of period,provider_id,status on public.bookings
  for each row when (new.status in ('requested','accepted','paid','in_progress')) execute function private.check_team_shift_conflict();
create trigger shifts_team_shift_conflict after insert or update of period,provider_id,status on public.shifts
  for each row when (new.status in ('assigned','checked_in')) execute function private.check_team_shift_conflict();
create trigger time_off_team_shift_conflict after insert or update of period,provider_id on public.time_off
  for each row execute function private.check_team_shift_conflict();

-- Domestic labor lock from 20261110600005, extended to accepted team shifts.
create or replace function private.labor_lock_check(
  p_provider uuid,
  p_client uuid,
  p_provider_client uuid,
  p_household uuid,
  p_period tstzrange,
  p_booking uuid,
  p_shift uuid,
  p_match_contacts boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit int := private.setting_int('labor_lock_days_per_week', 2);
  v_owner uuid;
  v_me_client uuid;
  v_seeds uuid[] := '{}';
  v_accounts uuid[] := '{}';
  v_cluster uuid[] := '{}';
  v_week date;
  v_days int;
begin
  if p_provider is null then
    return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('labor_lock:' || p_provider::text, 0));

  -- The household owner and the household are the same employer.
  if p_household is not null then
    select h.owner_id into v_owner from public.households h where h.id = p_household;
  end if;

  -- The account the platform linked to this provider's CRM entry (written only by the platform), when
  -- the check has an entry.
  select pc.client_id into v_me_client
    from public.provider_clients pc
   where pc.id = p_provider_client and pc.provider_id = p_provider;

  -- Accounts this check starts from: the client, the household owner, and the linked account.
  select coalesce(array_agg(x.id), '{}') into v_seeds
    from (
      select p_client as id
      union all
      select v_owner
      union all
      select v_me_client
    ) x
   where x.id is not null;

  -- Every account of the same employer: the seeds themselves, and any account whose confirmed phone
  -- or confirmed e-mail equals the confirmed phone or e-mail of a seed.
  select coalesce(array_agg(distinct m.id), '{}') into v_accounts
    from (
      select s.id from auth.users s where s.id = any (v_seeds)
      union
      select a.id
        from auth.users a
        join auth.users s on s.id = any (v_seeds)
       where a.phone_confirmed_at is not null and s.phone_confirmed_at is not null
         and private.norm_phone(a.phone) <> ''
         and private.norm_phone(a.phone) = private.norm_phone(s.phone)
      union
      select a.id
        from auth.users a
        join auth.users s on s.id = any (v_seeds)
       where a.email_confirmed_at is not null and s.email_confirmed_at is not null
         and lower(trim(coalesce(a.email, ''))) <> ''
         and lower(trim(a.email)) = lower(trim(s.email))
    ) m;

  -- The CRM entries of this provider that stand for the same employer. Each entry carries the contact
  -- that identifies its person: the confirmed phone and e-mail of its account when it is linked, and the
  -- phone and e-mail typed in the entry when it is not. An entry is in the cluster when it is linked to
  -- one of the accounts above, or when, with p_match_contacts, it carries the phone or the e-mail of this
  -- entry. Without p_match_contacts (a request on creation), only two entries without an account are
  -- compared by what they typed.
  with carried as (
    select pc.id, pc.client_id,
           case when pc.client_id is null then private.norm_phone(pc.phone)
                when u.phone_confirmed_at is not null then private.norm_phone(u.phone)
                else '' end as phone_key,
           case when pc.client_id is null then lower(trim(coalesce(pc.email, '')))
                when u.email_confirmed_at is not null then lower(trim(coalesce(u.email, '')))
                else '' end as email_key
      from public.provider_clients pc
      left join auth.users u on u.id = pc.client_id
     where pc.provider_id = p_provider
  ),
  me as (
    select c.id, c.client_id, c.phone_key, c.email_key from carried c where c.id = p_provider_client
  )
  select coalesce(array_agg(c.id), '{}') into v_cluster
    from carried c
   where c.client_id = any (v_accounts)
      or exists (select 1 from me
                  where (p_match_contacts or (me.client_id is null and c.client_id is null))
                    and ((me.phone_key <> '' and c.phone_key = me.phone_key)
                      or (me.email_key <> '' and c.email_key = me.email_key)));
  if p_provider_client is not null then
    v_cluster := array_append(v_cluster, p_provider_client);
  end if;

  for v_week in
    select distinct date_trunc('week', d)::date from private.local_days(p_period) d
  loop
    select count(distinct day) into v_days
      from (
        select d as day from private.local_days(p_period) d
        union all
        select d
          from public.bookings b
          join public.occupation_policies op on op.occupation_slug = b.occupation_slug and op.labor_lock
          cross join lateral private.local_days(b.period) d
         where b.provider_id = p_provider
           and b.id is distinct from p_booking
           and b.status <> 'canceled'
           and (b.client_id = any (v_accounts)
                or b.provider_client_id = any (v_cluster)
                or b.household_id = p_household
                -- a booking in any household owned by an account of the employer
                or b.household_id in (select h.id from public.households h where h.owner_id = any (v_accounts)))
        union all
        -- shifts and households are created in 09_care
        select d
          from public.shifts s
          join public.households h on h.id = s.household_id
          cross join lateral private.local_days(s.period) d
         where s.provider_id = p_provider
           and s.id is distinct from p_shift
           and s.status in ('assigned', 'checked_in', 'completed')
           and (s.household_id = p_household or h.owner_id = any (v_accounts))
        union all
        -- A team manager and the manager's client account are the same party.
        -- Counting distinct days avoids counting the settlement booking twice.
        select d
          from private.team_shifts ts
          join private.shift_teams st on st.id=ts.team_id
          join public.occupation_policies op on op.occupation_slug=ts.occupation_slug and op.labor_lock
          cross join lateral private.local_days(ts.period) d
         where ts.provider_id=p_provider and st.manager_id=any(v_accounts)
           and ts.status in ('assigned','confirmed','checked_in','completed')
      ) days
     where date_trunc('week', day)::date = v_week;

    if v_days > v_limit then
      raise exception 'labor_lock' using errcode = 'P0001',
        detail = format('week %s: %s days, limit %s', v_week, v_days, v_limit);
    end if;
  end loop;
end;
$$;

-- Never offer a booked team slot. Only the busy time is reflected here.
create or replace function public.available_slots(p_provider uuid, p_day date, p_duration_minutes int)
returns tstzrange[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_length interval := make_interval(mins => p_duration_minutes);
begin
  if p_duration_minutes is null or p_duration_minutes not between 5 and 1440
     or not public.is_provider_approved(p_provider)
     or p_day is null
     or p_day < (now() at time zone 'America/Sao_Paulo')::date
     or p_day > (now() at time zone 'America/Sao_Paulo')::date + 365 then
    return '{}';
  end if;

  return coalesce((
    select array_agg(slot order by lower(slot))
      from (
        select distinct tstzrange(s, s + v_length) as slot
          from public.availability a
          cross join lateral generate_series(
            (p_day + a.start_time) at time zone 'America/Sao_Paulo',
            ((p_day + a.end_time) at time zone 'America/Sao_Paulo') - v_length,
            interval '30 minutes') s
         where a.provider_id = p_provider
           and a.weekday = extract(dow from p_day)
      ) slots
     where lower(slot) > now()
       and not exists (select 1 from public.time_off t
                        where t.provider_id = p_provider and t.period && slots.slot)
       and not exists (select 1 from public.bookings b
                        where b.provider_id = p_provider and b.period && slots.slot
                          and b.status in ('requested', 'accepted', 'paid', 'in_progress'))
       and not exists (select 1 from private.team_shifts ts
                        where ts.provider_id=p_provider and ts.period && slots.slot
                          and ts.status in ('assigned','confirmed','checked_in'))
       -- care shifts: only the provider and the accounts with a household that holds a shift with this provider
       -- are checked against them. The leading "is not null" keeps the comparison from giving null for an
       -- anonymous visitor (auth.uid() is null there), which would hide the hour instead of showing it free.
       and not ((select auth.uid()) is not null
                and ((select auth.uid()) = p_provider
                     or exists (select 1 from public.shifts s
                                  join public.households h on h.id = s.household_id
                                 where s.provider_id = p_provider and h.owner_id = (select auth.uid())))
                and exists (select 1 from public.shifts sh -- created in 09_care
                             where sh.provider_id = p_provider and sh.period && slots.slot
                               and sh.status in ('assigned', 'checked_in')))
  ), '{}');
end;
$$;

-- Validate again at allocation. Both providers are locked in UUID order before
-- a swap, so neither the candidate nor the other party can double-book.
create function private.check_team_assignment(
  p_team private.shift_teams,p_shift private.team_shifts,p_provider uuid,p_ignore uuid[]
) returns void language plpgsql set search_path='' as $$
declare
  v_rest interval:=make_interval(hours=>p_team.min_rest_hours);
  v_week date;
  v_window tstzrange;
  v_seconds numeric;
begin
  perform 1 from public.providers where id=p_provider for no key update;
  if not found or p_provider=p_team.manager_id
     or not exists(select 1 from private.shift_members where team_id=p_team.id and user_id=p_provider)
     or not (p_shift.occupation_slug=any(private.team_shift_occupations(p_provider)))
     or private.blocked_between(p_provider,p_team.manager_id) then
    raise exception 'not_allowed';
  end if;
  if private.team_shift_conflict(p_provider,p_shift.period,p_ignore) then raise exception 'slot_unavailable'; end if;
  if exists(
    select 1 from private.team_shifts s join private.shift_teams t on t.id=s.team_id
    where s.provider_id=p_provider and s.status in ('assigned','confirmed','checked_in','completed')
      and not (s.id=any(p_ignore))
      and tstzrange(lower(s.period)-greatest(v_rest,make_interval(hours=>t.min_rest_hours)),
                    upper(s.period)+greatest(v_rest,make_interval(hours=>t.min_rest_hours))) && p_shift.period
  ) then raise exception 'team_rest_limit'; end if;

  -- Workload applies to the team. Split shifts crossing Monday at local midnight.
  for v_week in select distinct date_trunc('week',d)::date from private.local_days(p_shift.period) d loop
    v_window:=tstzrange(v_week::timestamp at time zone 'America/Sao_Paulo',
                       (v_week+7)::timestamp at time zone 'America/Sao_Paulo');
    select sum(extract(epoch from upper(part)-lower(part))) into v_seconds
    from (select period * v_window as part from private.team_shifts
          where team_id=p_team.id and provider_id=p_provider and period && v_window
            and status in ('assigned','confirmed','checked_in','completed') and not (id=any(p_ignore))
          union all select p_shift.period * v_window) spans;
    if v_seconds>3600*p_team.max_weekly_hours then raise exception 'team_hours_limit'; end if;
  end loop;
end $$;

-- Recheck the domestic day count after allocation (including both legs of
-- a swap). A rejection rolls the complete operation back.
create function private.team_shift_labor_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.occupation_policies where occupation_slug=new.occupation_slug and labor_lock) then
    perform private.check_labor_lock(new.provider_id,(select manager_id from private.shift_teams where id=new.team_id),
      null,null,new.period,null,null);
  end if;
  return new;
end $$;
create trigger team_shift_labor_lock after insert or update of provider_id,period on private.team_shifts
  for each row when (new.status in ('assigned','confirmed')) execute function private.team_shift_labor_lock();

create function private.publish_team_shifts(p_team private.shift_teams,p_data jsonb) returns jsonb
language plpgsql set search_path='' as $$
declare
  v_from timestamptz:=(p_data->>'starts_at')::timestamptz;
  v_until timestamptz:=(p_data->>'ends_at')::timestamptz;
  v_count int:=coalesce((p_data->>'count')::int,1);
  v_days int:=coalesce((p_data->>'repeat_days')::int,7);
  v_slug text:=p_data->>'occupation_slug';
  v_first uuid:=gen_random_uuid();
begin
  if p_team.manager_id<>auth.uid() then raise exception 'not_allowed'; end if;
  if v_count not between 1 and 52 or v_days not between 1 and 365
    or v_from is null or v_until is null or not isfinite(v_from) or not isfinite(v_until)
    or v_from<=now() or v_until<=v_from or v_until-v_from>interval '24 hours'
    or v_slug is null or not (v_slug=any(private.team_shift_occupations(null)))
    or (p_data->>'rate_cents') is null or (p_data->>'intermediated') is null then
    raise exception 'team_shift_invalid';
  end if;
  insert into private.team_shifts(id,team_id,occupation_slug,period,rate_cents,intermediated)
  select case when i=0 then v_first else gen_random_uuid() end,p_team.id,v_slug,
    tstzrange(((v_from at time zone 'America/Sao_Paulo')+make_interval(days=>i*v_days)) at time zone 'America/Sao_Paulo',
              ((v_until at time zone 'America/Sao_Paulo')+make_interval(days=>i*v_days)) at time zone 'America/Sao_Paulo'),
    (p_data->>'rate_cents')::int,(p_data->>'intermediated')::boolean
  from generate_series(0,v_count-1) i;
  perform private.team_shift_alert(p_team.id,m.user_id,
    case when v_count=1 then 'Novo plantão disponível.' else v_count||' novos plantões disponíveis.' end)
  from private.shift_members m where m.team_id=p_team.id and m.user_id<>p_team.manager_id
    and private.offers_occupation(m.user_id,v_slug);
  return jsonb_build_object('id',v_first);
end $$;

-- Once the attendance process starts neither side of an outstanding
-- proposal can be reassigned. The same applies to cancellations and absences.
create function private.end_shift_changes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update private.shift_changes set status='canceled' where status in ('pending','accepted')
    and new.id in (shift_id,other_shift_id);
  return new;
end $$;
create trigger end_shift_changes after update of status on private.team_shifts
  for each row when (new.status in ('checked_in','canceled','no_show'))
  execute function private.end_shift_changes();

-- The caller holds the team row lock for every operation on a team. Attendance
-- uses the shift row, so lock and re-read the actual assignments before acting.
create function private.request_team_change(
  p_team private.shift_teams,p_shift private.team_shifts,p_data jsonb
) returns jsonb language plpgsql set search_path='' as $$
declare
  v_kind text:=p_data->>'kind';
  v_target uuid:=(p_data->>'target_id')::uuid;
  v_other uuid:=(p_data->>'other_shift_id')::uuid;
  v_id uuid;
begin
  if p_shift.provider_id is distinct from auth.uid() or p_shift.status not in ('assigned','confirmed') then
    raise exception 'not_allowed';
  end if;
  if v_kind is null or v_kind not in ('cover','pass','swap') or (v_kind='cover')<>(v_target is null)
    or (v_kind='swap')<>(v_other is not null) then raise exception 'team_shift_invalid'; end if;
  if v_target is not null and (v_target in (auth.uid(),p_team.manager_id)
      or not exists(select 1 from private.shift_members m where m.team_id=p_team.id and m.user_id=v_target)
      or private.blocked_between(auth.uid(),v_target)
      or not private.offers_occupation(v_target,p_shift.occupation_slug)) then raise exception 'not_allowed'; end if;
  if v_other is not null and not exists(select 1 from private.team_shifts s
      where s.id=v_other and s.team_id=p_team.id and s.provider_id=v_target and s.status in ('assigned','confirmed')
        and lower(s.period)>now() and private.offers_occupation(auth.uid(),s.occupation_slug)) then
    raise exception 'team_shift_closed';
  end if;
  if exists(select 1 from private.shift_changes c where c.status in ('pending','accepted')
            and (c.shift_id in (p_shift.id,v_other) or c.other_shift_id in (p_shift.id,v_other))) then
    raise exception 'team_change_pending';
  end if;
  insert into private.shift_changes(team_id,shift_id,requester_id,kind,target_id,other_shift_id)
    values(p_team.id,p_shift.id,auth.uid(),v_kind,v_target,v_other) returning id into v_id;
  perform private.team_shift_alert(p_team.id,v_target,
    case v_kind when 'swap' then 'Você recebeu uma proposta de troca.'
                when 'pass' then 'Um colega quer passar um plantão para você.'
                else 'Um colega pediu substituição ao grupo.' end);
  return jsonb_build_object('id',v_id);
end $$;

create function private.resolve_team_change(p_team private.shift_teams,p_change uuid,p_action text)
returns void language plpgsql set search_path='' as $$
declare
  v_user uuid:=auth.uid();
  c private.shift_changes;
  s private.team_shifts;
  other private.team_shifts;
  v_skip uuid[];
begin
  -- Lock the shift before its proposal, the same order as end_shift_changes.
  perform 1 from private.team_shifts where id in (
    select unnest(array[shift_id,other_shift_id]) from private.shift_changes where id=p_change and team_id=p_team.id
  ) order by id for update;
  select * into c from private.shift_changes where id=p_change and team_id=p_team.id for update;
  if not found or c.status not in ('pending','accepted') then raise exception 'team_shift_closed'; end if;
  if p_action='cancel_change' and c.requester_id=v_user then
    update private.shift_changes set status='canceled' where id=c.id;
    if c.target_id is not null then
      perform private.team_shift_alert(p_team.id,c.target_id,'O colega cancelou a solicitação de mudança.');
    end if;
    return;
  elsif p_action='reject_change' and v_user in (c.target_id,p_team.manager_id) then
    update private.shift_changes set status='rejected' where id=c.id;
    perform private.team_shift_alert(p_team.id,c.requester_id,'A solicitação de mudança foi recusada.');
    if c.target_id is not null and v_user<>c.target_id then
      perform private.team_shift_alert(p_team.id,c.target_id,'A gestão recusou a solicitação de mudança.');
    end if;
    return;
  elsif p_action='accept_change' and c.status='pending' and v_user not in (p_team.manager_id,c.requester_id)
      and (c.target_id is null or c.target_id=v_user) then
    c.target_id:=v_user;
  elsif p_action='approve_change' and c.status='accepted' and p_team.manager_id=v_user then
    null;
  else
    raise exception 'not_allowed';
  end if;
  if private.blocked_between(c.requester_id,c.target_id) then raise exception 'not_allowed'; end if;
  select * into s from private.team_shifts where id=c.shift_id and team_id=p_team.id for update;
  if not found or s.provider_id is distinct from c.requester_id or s.status not in ('assigned','confirmed')
       or lower(s.period)<=now() then raise exception 'team_shift_closed'; end if;
  if c.kind='swap' then
    select * into other from private.team_shifts where id=c.other_shift_id and team_id=p_team.id for update;
    if not found or other.provider_id is distinct from c.target_id or other.status not in ('assigned','confirmed')
         or lower(other.period)<=now() then raise exception 'team_shift_closed'; end if;
  end if;
  perform 1 from public.providers where id in (c.target_id,c.requester_id) order by id for no key update;
  v_skip:=array_remove(array[s.id,other.id],null);
  perform private.check_team_assignment(p_team,s,c.target_id,v_skip);
  if c.kind='swap' then perform private.check_team_assignment(p_team,other,c.requester_id,v_skip); end if;
  if p_action='accept_change' then
    update private.shift_changes set status='accepted',target_id=c.target_id where id=c.id;
    perform private.team_shift_alert(p_team.id,p_team.manager_id,'Mudança de plantão aguarda sua aprovação.');
    perform private.team_shift_alert(p_team.id,c.requester_id,'Um colega aceitou. Falta a aprovação da gestão.');
    return;
  end if;
  update private.team_shifts
     set provider_id=case when id=s.id then c.target_id else c.requester_id end,status='assigned'
   where id=any(v_skip);
  update private.shift_changes set status='approved' where id=c.id;
  perform private.team_shift_alert(p_team.id,c.requester_id,
    case when c.kind='swap' then 'Troca aprovada. Confirme o novo plantão.'
         else 'Mudança aprovada. Confira a agenda atualizada.' end);
  perform private.team_shift_alert(p_team.id,c.target_id,'Mudança aprovada. Confirme o novo plantão.');
end $$;


create function private.handle_shift_offer(p_team private.shift_teams,p_action text,p_data jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  v_user uuid:=auth.uid();
  s private.team_shifts;
  v_provider uuid;
begin
  select * into s from private.team_shifts where id=(p_data->>'shift_id')::uuid and team_id=p_team.id for update;
  if not found or s.status not in ('open','assigned','confirmed') then raise exception 'team_shift_closed'; end if;
  if p_action='cancel' and v_user=p_team.manager_id then
    update private.team_shifts set status='canceled' where id=s.id;
    if s.provider_id is not null then
      perform private.team_shift_alert(p_team.id,s.provider_id,'A gestão cancelou um plantão. Confira a agenda.');
    else
      perform private.team_shift_alert(p_team.id,a.provider_id,'A gestão cancelou uma vaga à qual você se candidatou.')
        from private.shift_applications a where a.shift_id=s.id and a.status='applied';
    end if;
    return '{}';
  end if;
  if lower(s.period)<=now() then raise exception 'team_shift_closed'; end if;
  if p_action='change' then return private.request_team_change(p_team,s,p_data); end if;

  if p_action in ('apply','decline') and v_user<>p_team.manager_id then
    if s.status<>'open' then raise exception 'team_shift_closed'; end if;
    if p_action='apply' then
      perform private.check_team_assignment(p_team,s,v_user,'{}');
    elsif not private.offers_occupation(v_user,s.occupation_slug) then
      raise exception 'not_allowed';
    end if;
    insert into private.shift_applications(shift_id,provider_id,status)
      values(s.id,v_user,case when p_action='apply' then 'applied' else 'declined' end)
      on conflict (shift_id,provider_id) do update set status=excluded.status
      where private.shift_applications.status<>excluded.status;
    if found and p_action='apply' then
      perform private.team_shift_alert(p_team.id,p_team.manager_id,'Nova candidatura para um plantão.');
    end if;
  elsif p_action='select' and v_user=p_team.manager_id then
    if s.status<>'open' then raise exception 'team_shift_closed'; end if;
    v_provider:=(p_data->>'provider_id')::uuid;
    if not exists(select 1 from private.shift_applications
                  where shift_id=s.id and provider_id=v_provider and status='applied') then raise exception 'not_allowed'; end if;
    perform private.check_team_assignment(p_team,s,v_provider,'{}');
    update private.team_shifts set provider_id=v_provider,status='assigned' where id=s.id;
    update private.shift_applications set status=case when provider_id=v_provider then 'selected' else 'declined' end
      where shift_id=s.id and status='applied';
    perform private.team_shift_alert(p_team.id,v_provider,'Você foi selecionado. Confirme a presença no plantão.');
  elsif p_action='confirm' and s.provider_id=v_user and s.status='assigned' then
    perform private.check_team_assignment(p_team,s,v_user,array[s.id]);
    update private.team_shifts set status='confirmed' where id=s.id;
    perform private.team_shift_alert(p_team.id,p_team.manager_id,'O profissional confirmou a presença no plantão.');
  else raise exception 'not_allowed';
  end if;
  return '{}';
end $$;

create function private.drop_shift_member(p_team private.shift_teams,p_user uuid)
returns void language plpgsql set search_path='' as $$
begin
  if p_user is null or p_user=p_team.manager_id or auth.uid() not in (p_user,p_team.manager_id)
      or not exists(select 1 from private.shift_members where team_id=p_team.id and user_id=p_user) then
    raise exception 'not_allowed';
  end if;
  if exists(select 1 from private.team_shifts where provider_id=p_user and team_id=p_team.id
                and status in ('assigned','confirmed','checked_in')) then raise exception 'active_team_shift'; end if;
  update private.shift_changes set status='canceled' where team_id=p_team.id and p_user in (requester_id,target_id)
    and status in ('pending','accepted');
  delete from private.shift_applications a using private.team_shifts s
    where s.id=a.shift_id and s.team_id=p_team.id and a.provider_id=p_user and s.status='open';
  delete from private.shift_members where team_id=p_team.id and user_id=p_user;
end $$;

-- A single narrow API. Resolve each team's id from the object being acted upon;
-- membership of an unrelated team supplied in p_data never authorizes access.
create function public.team_shifts_action(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid:=private.team_shift_user();
  v_id uuid;
  v_team_id uuid;
  t private.shift_teams;
  v_code text;
  v_from timestamptz;
  v_until timestamptz;
  v_result jsonb:='{}';
begin
  if p_action is null or p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>8192 then
    raise exception 'team_shift_invalid';
  end if;
  perform 1 from public.profiles where id=v_user and deleted_at is null for share;
  if not found then raise exception 'not_allowed'; end if;
  if p_action='create_team' then
    insert into private.shift_teams(manager_id,name,unit,sector,min_rest_hours,max_weekly_hours,latitude,longitude,radius_m)
    values (v_user,btrim(p_data->>'name'),btrim(p_data->>'unit'),btrim(p_data->>'sector'),
      coalesce((p_data->>'min_rest_hours')::int,0),coalesce((p_data->>'max_weekly_hours')::int,60),
      (p_data->>'latitude')::numeric,(p_data->>'longitude')::numeric,coalesce((p_data->>'radius_m')::int,150))
    returning id into v_team_id;
    insert into private.shift_members(team_id,user_id) values(v_team_id,v_user);
    v_result:=jsonb_build_object('id',v_team_id);
  elsif p_action in ('block','unblock') then
    if not exists(select 1 from public.providers where id=v_user) then raise exception 'not_allowed'; end if;
    if p_action='block' then
      v_from:=(p_data->>'starts_at')::timestamptz;
      v_until:=(p_data->>'ends_at')::timestamptz;
      if v_from is null or v_until is null or not isfinite(v_from) or not isfinite(v_until)
         or v_until<=v_from or v_until<=now() then raise exception 'team_shift_invalid'; end if;
      perform 1 from public.providers where id=v_user for no key update;
      if private.team_shift_conflict(v_user,tstzrange(v_from,v_until)) then raise exception 'slot_unavailable'; end if;
      insert into public.time_off(provider_id,period) values(v_user,tstzrange(v_from,v_until)) returning id into v_id;
      v_result:=jsonb_build_object('id',v_id);
    else
      delete from public.time_off where id=(p_data->>'id')::uuid and provider_id=v_user returning id into v_id;
      if not found then raise exception 'not_allowed'; end if;
    end if;
  else
    if p_action='join' then
      v_code:=lower(btrim(p_data->>'code'));
      select team_id into v_team_id from private.shift_invites
        where code_digest=sha256(convert_to(v_code,'UTF8')) and expires_at>now();
      if not found then raise exception 'team_invite_invalid'; end if;
    elsif p_action in ('invite','leave','remove','alerts','message','publish') then
      v_team_id:=(p_data->>'team_id')::uuid;
    elsif p_action in ('apply','decline','select','confirm','cancel','change') then
      v_id:=(p_data->>'shift_id')::uuid;
      select team_id into v_team_id from private.team_shifts where id=v_id;
    elsif p_action in ('accept_change','reject_change','approve_change','cancel_change') then
      v_id:=(p_data->>'change_id')::uuid;
      select team_id into v_team_id from private.shift_changes where id=v_id;
    else raise exception 'team_shift_invalid';
    end if;
    select st.* into t from private.shift_teams st
      where st.id=v_team_id and (p_action='join' or exists(select 1 from private.shift_members
                              where team_id=st.id and user_id=v_user)) for update;
    if not found then raise exception 'not_allowed'; end if;
    if p_action='join' then
      if cardinality(private.team_shift_occupations(v_user))=0 or private.blocked_between(t.manager_id,v_user)
        or exists(select 1 from private.shift_members where team_id=t.id and user_id=v_user) then
        raise exception 'not_allowed';
      end if;
      delete from private.shift_invites where team_id=t.id and code_digest=sha256(convert_to(v_code,'UTF8'))
        and expires_at>clock_timestamp();
      if not found then raise exception 'team_invite_invalid'; end if;
      insert into private.shift_members(team_id,user_id) values(t.id,v_user);
      perform private.team_shift_alert(t.id,t.manager_id,'Um profissional aceitou o convite para a equipe.');
      v_result:=jsonb_build_object('id',t.id);
    elsif not exists(select 1 from private.shift_members where team_id=t.id and user_id=v_user) then
      raise exception 'not_allowed';
    elsif p_action in ('leave','remove') then
      if p_action='remove' and t.manager_id<>v_user then raise exception 'not_allowed'; end if;
      perform private.drop_shift_member(t,case when p_action='leave' then v_user else (p_data->>'user_id')::uuid end);
    elsif private.blocked_between(t.manager_id,v_user) then raise exception 'not_allowed';
    elsif p_action='invite' then
      if t.manager_id<>v_user then raise exception 'not_allowed'; end if;
      delete from private.shift_invites where team_id=t.id and expires_at<=now();
      v_code:=replace(gen_random_uuid()::text,'-','');
      insert into private.shift_invites(code_digest,team_id) values(sha256(convert_to(v_code,'UTF8')),t.id);
      v_result:=jsonb_build_object('code',v_code);
    elsif p_action='alerts' then
      update private.shift_members set alerts=(p_data->>'enabled')::boolean where user_id=v_user and team_id=t.id;
    elsif p_action='message' then
      insert into private.shift_messages(team_id,user_id,body) values(t.id,v_user,btrim(p_data->>'body')) returning id into v_id;
      perform private.team_shift_alert(t.id,m.user_id,'Novo recado na equipe.')
        from private.shift_members m where m.team_id=t.id and m.user_id<>v_user
          and not private.blocked_between(m.user_id,v_user);
      v_result:=jsonb_build_object('id',v_id);
    elsif p_action='publish' then
      v_result:=private.publish_team_shifts(t,p_data);
    elsif p_action in ('apply','decline','select','confirm','cancel','change') then
      v_result:=private.handle_shift_offer(t,p_action,p_data);
    else
      perform private.resolve_team_change(t,v_id,p_action);
    end if;
  end if;
  -- Do not put codes, GPS, names or message bodies in the audit trail.
  perform private.audit('team_shift.'||p_action,'team_shifts',coalesce(v_id,v_team_id)::text,
      jsonb_strip_nulls(jsonb_build_object('team_id',v_team_id,'created_id',v_result->>'id',
        'provider_id',case when p_action='select' then p_data->>'provider_id' end)));
  return v_result;
exception when check_violation or not_null_violation or data_exception then
  raise exception 'team_shift_invalid';
end $$;


-- Historical assignments remain visible to the former assignee. The rest of
-- an exited team's schedule, conversations and applications do not.
create function public.team_shifts_dashboard() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  u uuid:=private.team_shift_user();
  ids uuid[];
begin
  select coalesce(array_agg(team_id),'{}') into ids from private.shift_members where user_id=u;
  return jsonb_build_object(
    'user_id',u,'occupations',private.team_shift_occupations(u),
    'publish_occupations',private.team_shift_occupations(null),
    'teams',coalesce((select jsonb_agg(
      to_jsonb(t)||jsonb_build_object('alerts',m.alerts,'gps_enabled',t.latitude is not null,
        'latitude',case when t.manager_id=u then t.latitude end,
        'longitude',case when t.manager_id=u then t.longitude end) order by t.name,t.id)
      from private.shift_teams t join private.shift_members m on t.id=m.team_id where m.user_id=u),'[]'),
    'members',coalesce((select jsonb_agg(jsonb_build_object(
      'team_id',m.team_id,'user_id',m.user_id,'name',coalesce(p.display_name,f.full_name,'Integrante'),
      'occupations',case when m.user_id=t.manager_id then '{}'::text[] else private.team_shift_occupations(m.user_id) end
    ) order by coalesce(p.display_name,f.full_name),m.user_id)
      from private.shift_members m join private.shift_teams t on t.id=m.team_id
      join public.profiles f on f.id=m.user_id left join public.providers p on p.id=m.user_id
      where m.team_id=any(ids) and f.deleted_at is null),'[]'),
    'shifts',coalesce((select jsonb_agg(jsonb_build_object(
      'id',s.id,'team_id',s.team_id,'occupation_slug',s.occupation_slug,
      'starts_at',lower(s.period),'ends_at',upper(s.period),'rate_cents',s.rate_cents,
      'fee_cents',case when s.status='completed' and s.provider_id is distinct from u then 0
                       else private.team_shift_fee(s.id,u) end,'intermediated',s.intermediated,
      'provider_id',s.provider_id,'status',s.status,
      'conflict',s.status in ('open','assigned','confirmed') and private.team_shift_conflict(u,s.period,array[s.id])
    ) order by lower(s.period),s.id) from private.team_shifts s
      where s.team_id=any(ids) or s.provider_id=u),'[]'),
    'applications',coalesce((select jsonb_agg(to_jsonb(a) order by a.shift_id,a.provider_id)
      from private.shift_applications a join private.team_shifts s on s.id=a.shift_id
      join private.shift_teams t on t.id=s.team_id where t.id=any(ids) and (a.provider_id=u or t.manager_id=u)),'[]'),
    'changes',coalesce((select jsonb_agg(to_jsonb(c) order by c.id)
      from private.shift_changes c join private.shift_teams t on t.id=c.team_id
      where c.team_id=any(ids) and (u in (c.requester_id,c.target_id,t.manager_id)
         or (c.kind='cover' and c.status='pending' and not private.blocked_between(c.requester_id,u)))),'[]'),
    'blocks',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'starts_at',lower(b.period),'ends_at',upper(b.period))
      order by lower(b.period)) from public.time_off b where b.provider_id=u and upper(b.period)>now()),'[]'),
    'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at desc) from (
      select * from private.shift_messages where team_id=any(ids) and not private.blocked_between(user_id,u)
      order by created_at desc limit 200) m),'[]'),
    'alerts',coalesce((select jsonb_agg(to_jsonb(a)-'user_id' order by a.created_at desc) from (
      select * from private.shift_alerts where user_id=u order by created_at desc limit 100) a),'[]')
  );
end $$;

-- Runs after any proof erasure on the same profile. Never leave a vacant
-- assignment in a busy state or an invite that gives access to a deleted team.
create function private.erase_shift_membership() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  delete from private.shift_teams where manager_id=new.id;
  delete from private.shift_changes where requester_id=new.id or target_id=new.id;
  delete from private.shift_applications where provider_id=new.id;
  delete from private.shift_messages where user_id=new.id;
  delete from private.shift_members where user_id=new.id;
  perform private.team_shift_alert(s.team_id,t.manager_id,'Plantão cancelado por exclusão da conta do profissional.')
    from private.team_shifts s join private.shift_teams t on t.id=s.team_id
    where s.provider_id=new.id and s.status in ('assigned','confirmed','checked_in');
  update private.team_shifts set status='canceled' where provider_id=new.id
    and status in ('assigned','confirmed','checked_in');
  return new;
end $$;
create trigger erase_shift_membership after update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null)
  execute function private.erase_shift_membership();

revoke all on function
  private.team_shift_user(),private.team_shift_alert(uuid,uuid,text),private.team_shift_fee(uuid,uuid),
  private.team_shift_occupations(uuid),private.team_shift_conflict(uuid,tstzrange,uuid[]),
  private.check_team_shift_conflict(),private.team_shift_labor_lock(),private.erase_shift_membership(),private.end_shift_changes(),
  private.check_team_assignment(private.shift_teams,private.team_shifts,uuid,uuid[]),
  private.publish_team_shifts(private.shift_teams,jsonb),
  private.request_team_change(private.shift_teams,private.team_shifts,jsonb),
  private.resolve_team_change(private.shift_teams,uuid,text),
  private.handle_shift_offer(private.shift_teams,text,jsonb),private.drop_shift_member(private.shift_teams,uuid),
  public.team_shifts_action(text,jsonb),public.team_shifts_dashboard()
  from public,anon,authenticated,service_role;
grant execute on function public.team_shifts_action(text,jsonb),public.team_shifts_dashboard() to authenticated;
