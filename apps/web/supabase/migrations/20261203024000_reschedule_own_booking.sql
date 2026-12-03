-- A reminder belongs to a specific start time. A sent reminder stays in history;
-- a queued reminder discarded by a change does not block a later schedule.
alter table public.notifications add constraint notifications_booking_reminder_start_check check (
  template <> 'lembrete_atendimento' or status not in ('queued', 'sending')
  or (params ->> 'reminder_hours') is null
  or pg_input_is_valid(params ->> 'starts_at', 'timestamp with time zone') is true
) not valid;

create unique index notifications_booking_reminder_start_once_idx
  on public.notifications (user_id, (params ->> 'booking_id'), (params ->> 'starts_at'), (params ->> 'reminder_hours'))
  where template = 'lembrete_atendimento' and (params ->> 'reminder_hours') is not null
    and (status <> 'skipped' or error is distinct from 'booking rescheduled');

drop index public.notifications_booking_reminder_once_idx;

create index ride_service_windows_booking_idx on private.ride_service_windows (booking_id);
create index ride_legs_next_booking_idx on public.ride_legs (next_booking_id) where next_booking_id is not null;

create or replace function private.booking_reminder_queued(
  p_user uuid, p_booking uuid, p_hours int, p_moment timestamptz
)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notifications n
    where n.template = 'lembrete_atendimento'
      and n.user_id = p_user
      and n.params ->> 'booking_id' = p_booking::text
      and (n.status <> 'skipped' or n.error is distinct from 'booking rescheduled')
      and case when pg_input_is_valid(n.params ->> 'starts_at', 'timestamp with time zone')
        then (n.params ->> 'starts_at')::timestamptz = p_moment + make_interval(hours => p_hours)
        else n.scheduled_for = p_moment
      end
      and (n.params ->> 'reminder_hours' = p_hours::text or n.scheduled_for = p_moment)
  );
$$;

create function private.reschedule_own_booking(
  p_booking uuid, p_expected_period tstzrange, p_period tstzrange, p_client_confirmed boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.bookings;
  v_params jsonb;
begin
  if v_uid is null or p_client_confirmed is distinct from true or p_expected_period is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if p_period is null or isempty(p_period) or lower_inf(p_period) or upper_inf(p_period)
    or not isfinite(lower(p_period)) or not isfinite(upper(p_period))
    or not lower_inc(p_period) or upper_inc(p_period)
    or lower(p_period) <= now()
    or (lower(p_period) at time zone 'America/Sao_Paulo')::date
       <> (upper(p_period) at time zone 'America/Sao_Paulo')::date then
    raise exception 'invalid_input' using errcode = 'P0001';
  end if;

  select * into v_booking from public.bookings
  where id = p_booking and provider_id = v_uid
    and origin = 'own' and client_id is null
  for update;
  if not found or not exists (
    select from public.provider_clients c where c.id = v_booking.provider_client_id and c.provider_id = v_uid and c.origin = 'own'
  ) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  -- The provider row serializes the calendar with bookings, care shifts and rides.
  -- Avoid waiting on a provider that may already be waiting on this booking.
  begin
    perform 1 from public.providers where id = v_uid for no key update nowait;
  exception when lock_not_available then
    raise exception 'booking_reschedule_busy' using errcode = 'P0001';
  end;
  if not private.offers_occupation(v_uid, v_booking.occupation_slug) then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  if v_booking.status <> 'accepted' or lower(v_booking.period) <= now() then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_booking.period = p_period then return v_booking.id; end if;
  if v_booking.period <> p_expected_period then
    raise exception 'booking_period_changed' using errcode = 'P0001';
  end if;
  if exists (select from public.payments where booking_id = v_booking.id)
    or exists (select from public.rides where booking_id = v_booking.id)
    or exists (select from private.ride_quotes where booking_id = v_booking.id)
    or exists (select from private.ride_service_windows where booking_id = v_booking.id)
    or exists (select from public.ride_legs where next_booking_id = v_booking.id) then
    raise exception 'booking_reschedule_linked' using errcode = 'P0001';
  end if;
  if exists (
    select from public.shifts where provider_id = v_uid and status in ('assigned', 'checked_in') and period && p_period
  ) or exists (
    select from public.time_off where provider_id = v_uid and period && p_period
  ) then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end if;

  if lower(v_booking.period) <> lower(p_period) then
    -- The sweep must not enqueue the old date while this transaction moves it.
    perform pg_advisory_xact_lock(hashtextextended('booking_reminders', 0));
    perform 1 from public.notifications n
    where n.user_id = v_uid and n.params ->> 'booking_id' = v_booking.id::text
      and n.template in ('lembrete_atendimento', 'atendimento_confirmado') and n.status in ('queued', 'sending')
    order by n.id for update;
    if exists (
      select from public.notifications n
      where n.user_id = v_uid and n.params ->> 'booking_id' = v_booking.id::text
        and n.template in ('lembrete_atendimento', 'atendimento_confirmado') and n.status = 'sending'
    ) then
      raise exception 'booking_reschedule_busy' using errcode = 'P0001';
    end if;

    update public.notifications n set status = 'skipped', error = 'booking rescheduled'
    where n.user_id = v_uid and n.params ->> 'booking_id' = v_booking.id::text
      and n.template in ('lembrete_atendimento', 'atendimento_confirmado') and n.status = 'queued';
    v_params := jsonb_build_object(
      'booking_id', v_booking.id, 'starts_at', lower(p_period), 'occupation_slug', v_booking.occupation_slug,
      'provider_name', (select display_name from public.providers where id = v_uid)
    );
    perform private.notify(v_uid, 'atendimento_confirmado', v_params);
    if lower(p_period) - interval '24 hours' > now()
       and not private.booking_reminder_queued(v_uid, v_booking.id, 24, lower(p_period) - interval '24 hours') then
      perform private.notify(v_uid, 'lembrete_atendimento', v_params, lower(p_period) - interval '24 hours');
    end if;
  end if;

  begin
    update public.bookings set period = p_period where id = v_booking.id;
  exception when exclusion_violation then
    raise exception 'slot_unavailable' using errcode = 'P0001';
  end;
  perform private.audit('booking.rescheduled', 'booking', v_booking.id::text,
    jsonb_build_object('previous_period', v_booking.period, 'period', p_period, 'client_confirmed_by_provider', true));
  return v_booking.id;
end;
$$;

create function public.reschedule_own_booking(
  p_booking uuid, p_expected_period tstzrange, p_period tstzrange, p_client_confirmed boolean
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select private.reschedule_own_booking(p_booking, p_expected_period, p_period, p_client_confirmed)
$$;

revoke all on function private.reschedule_own_booking(uuid, tstzrange, tstzrange, boolean),
  public.reschedule_own_booking(uuid, tstzrange, tstzrange, boolean) from public, anon, authenticated, service_role;
grant execute on function private.reschedule_own_booking(uuid, tstzrange, tstzrange, boolean),
  public.reschedule_own_booking(uuid, tstzrange, tstzrange, boolean) to authenticated;
