-- Optional study of format preference. A response has no order reference,
-- free text or media. Keeping one current response avoids counting retries.
create table public.request_media_preferences (
  account_id uuid primary key references public.profiles(id) on delete cascade,
  choice text not null check (choice in ('text', 'audio', 'photo', 'both')),
  recorded_at timestamptz not null default now()
);
alter table public.request_media_preferences enable row level security;
revoke all on public.request_media_preferences from public, anon, authenticated, service_role;
grant select on public.request_media_preferences to authenticated;

create policy read_own_request_media_preference on public.request_media_preferences
for select to authenticated using (account_id = (select auth.uid())
  and recorded_at >= now() - interval '30 days'
  and exists (select from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null));

insert into public.platform_settings(key, value) values ('request_media_study_enabled', 'false')
on conflict (key) do nothing;

create function private.request_media_study(p_choice text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  study_open boolean;
  response text;
begin
  if p_choice is not null then
    -- Serialize writes with deletion. An expired session cannot recreate a response.
    perform 1 from public.profiles where id = me and deleted_at is null for share;
  else
    perform 1 from public.profiles where id = me and deleted_at is null;
  end if;
  if not found then return jsonb_build_object('available', false, 'choice', null); end if;

  study_open := exists (
    select from public.platform_settings where key = 'request_media_study_enabled' and value = 'true'::jsonb
  ) and exists (
    select from private.ai_pilot_accounts
     where account_id = me and feature = 'request_assist' and expires_at > now()
  );

  if p_choice = 'clear' then
    delete from public.request_media_preferences where account_id = me;
  elsif p_choice is not null and study_open then
    if p_choice not in ('text', 'audio', 'photo', 'both') then raise exception 'invalid_input'; end if;
    insert into public.request_media_preferences(account_id, choice) values (me, p_choice)
    on conflict (account_id) do update set choice = excluded.choice, recorded_at = now()
    where request_media_preferences.choice is distinct from excluded.choice
       or request_media_preferences.recorded_at < now() - interval '30 days';
  end if;

  select p.choice into response from public.request_media_preferences p
   where p.account_id = me and p.recorded_at >= now() - interval '30 days';
  return jsonb_build_object('available', study_open, 'choice', response);
end;
$$;

create function public.request_media_study(p_choice text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.request_media_study(p_choice);
$$;
revoke all on function private.request_media_study(text), public.request_media_study(text)
from public, anon, authenticated, service_role;
grant execute on function private.request_media_study(text), public.request_media_study(text) to authenticated;

create function private.erase_request_media_preference() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.request_media_preferences where account_id = new.id;
  return null;
end;
$$;
revoke all on function private.erase_request_media_preference() from public, anon, authenticated, service_role;
create trigger erase_request_media_preference
after update of deleted_at on public.profiles for each row
when (new.deleted_at is not null and old.deleted_at is null)
execute function private.erase_request_media_preference();

create or replace function public.run_retention_purge()
returns jsonb
language plpgsql security definer
set search_path = ''
as $$
declare
  v_consent_proofs bigint;
  v_access_events bigint;
begin
  select count(*) into v_consent_proofs from public.consent_proofs where retain_until <= now();
  select count(*) into v_access_events from public.access_events where occurred_at < now() - interval '6 months';
  perform private.purge_expired_consent_proofs();
  perform private.purge_access_events();
  delete from public.assist_usage_events where used_at < now() - interval '1 day';
  delete from private.ai_pilot_calls where started_at < now() - interval '1 day';
  delete from private.ai_pilot_accounts where expires_at <= now();
  delete from public.request_media_preferences where recorded_at < now() - interval '30 days';
  return jsonb_build_object('consent_proofs_removed', v_consent_proofs, 'access_events_removed', v_access_events);
end;
$$;
