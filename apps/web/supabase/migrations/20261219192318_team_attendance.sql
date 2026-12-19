-- The attendance record belongs only to the assigned person and the team manager.
-- The rate is fixed per shift. Recorded and planned hours are reported separately.
alter table private.team_shifts add column fee_terms_version text;

create table private.team_time_clocks (
  shift_id uuid not null references private.team_shifts(id) on delete cascade,
  kind text not null check (kind in ('in','out')),
  method text not null check (method in ('qr','gps','manual')),
  worked_at timestamptz not null,
  recorded_at timestamptz not null default statement_timestamp(),
  reason text check (length(reason) between 1 and 500),
  primary key (shift_id,kind)
);
-- Keeping a small, optional attachment in a separate private relation makes the file
-- and its justification atomic. There is no public URL or orphaned upload.
create table private.team_clock_files (
  shift_id uuid not null,
  kind text not null,
  media_type text not null check (media_type in ('application/pdf','image/jpeg','image/png','image/webp')),
  content bytea not null check (octet_length(content) between 10 and 2097152),
  primary key (shift_id,kind),
  foreign key (shift_id,kind) references private.team_time_clocks(shift_id,kind) on delete cascade
);
create table private.team_clock_codes (
  shift_id uuid primary key references private.team_shifts(id) on delete cascade,
  kind text not null check (kind in ('in','out')),
  code uuid not null,
  expires_at timestamptz not null
);
create table private.team_closures (
  shift_id uuid primary key references private.team_shifts(id) on delete cascade,
  validated_at timestamptz not null default statement_timestamp(),
  closed_at timestamptz,
  booking_id uuid unique references public.bookings(id) on delete set null deferrable initially deferred
);
alter table private.team_time_clocks enable row level security;
alter table private.team_clock_files enable row level security;
alter table private.team_clock_codes enable row level security;
alter table private.team_closures enable row level security;
revoke all on private.team_time_clocks,private.team_clock_files,private.team_clock_codes,private.team_closures
  from public,anon,authenticated,service_role;

-- Capture the final assignee's own terms. An agreement signed later or an intervening
-- change of policy must never add a charge to an already accepted shift.
create function private.team_fee_version(p_user uuid,p_occupation text)
returns text language sql stable set search_path='' as $$
  select a.version from private.service_commission_agreements a
  where a.provider_id=p_user and a.occupation_slug=p_occupation
    and a.version=private.agreed_service_commission(p_user,p_occupation,statement_timestamp())
    and a.applies_from<=statement_timestamp()
    and not exists(select from public.subscriptions sub where sub.provider_id=p_user
      and (sub.current_period_end>statement_timestamp()
        or (sub.asaas_subscription_id is not null and sub.status<>'canceled')))
    and private.service_commission_available(p_occupation,a.version,statement_timestamp())
$$;
create function private.team_stamp_terms() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' or old.provider_id is distinct from new.provider_id then
    new.fee_terms_version := case when new.intermediated and new.provider_id is not null
      then private.team_fee_version(new.provider_id,new.occupation_slug) end;
    delete from private.team_clock_codes where shift_id=new.id;
  end if;
  return new;
end $$;
create trigger stamp_team_shift_terms before insert or update of provider_id on private.team_shifts
  for each row execute function private.team_stamp_terms();

create or replace function private.team_shift_fee(p_shift uuid,p_user uuid)
returns int language sql stable set search_path='' as $$
  select case when c.closed_at is not null then case when s.provider_id=p_user then coalesce(b.platform_fee_cents,0) else 0 end
    when s.intermediated and s.status not in ('canceled','no_show')
      and f.version is not null and (s.provider_id is distinct from p_user or f.version=s.fee_terms_version)
    then s.rate_cents/10 else 0 end
  from private.team_shifts s left join private.team_closures c on c.shift_id=s.id
    left join public.bookings b on b.id=c.booking_id
    cross join lateral (select private.team_fee_version(p_user,s.occupation_slug) as version) f
  where s.id=p_shift
$$;

-- Run after bookings_20_fee. Never expand the set of chargeable services.
create function private.team_protect_booking_terms() returns trigger
language plpgsql security definer set search_path='' as $$
declare s private.team_shifts;
begin
  select t.* into s from private.team_closures c join private.team_shifts t on t.id=c.shift_id
   where c.booking_id=new.id;
  if found and (s.fee_terms_version is null or s.fee_terms_version is distinct from new.service_fee_policy_version
    or s.fee_terms_version is distinct from private.team_fee_version(s.provider_id,s.occupation_slug)) then
    new.service_fee_offered:=false;
    new.platform_fee_cents:=0;
  end if;
  return new;
end $$;
create trigger bookings_21_team_terms before insert on public.bookings
  for each row execute function private.team_protect_booking_terms();

create function private.team_attach_proof(p_shift uuid,p_kind text,p_file jsonb)
returns void language plpgsql set search_path='' as $$
declare content_bytes bytea; media text:=p_file->>'type';
begin
  if coalesce(length(p_file->>'base64'),0) not between 16 and 2796204 then raise exception 'proof_invalid'; end if;
  content_bytes:=decode(p_file->>'base64','base64');
  if octet_length(content_bytes)>2097152 or not coalesce(case media
    when 'application/pdf' then substring(content_bytes,1,5)=decode('255044462d','hex')
    when 'image/jpeg' then substring(content_bytes,1,3)=decode('ffd8ff','hex')
    when 'image/png' then substring(content_bytes,1,8)=decode('89504e470d0a1a0a','hex')
    when 'image/webp' then substring(content_bytes,1,4)=decode('52494646','hex')
      and substring(content_bytes,9,4)=decode('57454250','hex')
    end,false) then raise exception 'proof_invalid'; end if;
  insert into private.team_clock_files values(p_shift,p_kind,media,content_bytes);
end $$;

create function private.erase_team_proof() returns trigger language plpgsql security definer set search_path='' as $$
begin
  delete from private.team_clock_files f using private.team_shifts s
    where f.shift_id=s.id and s.provider_id=new.id;
  update private.team_time_clocks a set reason=null from private.team_shifts s
    where a.shift_id=s.id and s.provider_id=new.id and a.reason is not null;
  return new;
end $$;
create trigger erase_team_proof before update of deleted_at on public.profiles
  for each row when (new.deleted_at is not null and old.deleted_at is null) execute function private.erase_team_proof();

revoke all on function private.team_fee_version(uuid,text),private.team_stamp_terms(),
  private.team_shift_fee(uuid,uuid),private.team_protect_booking_terms(),private.team_attach_proof(uuid,text,jsonb),
  private.erase_team_proof() from public,anon,authenticated,service_role;

create function public.team_attendance_dashboard() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=private.team_shift_user();
begin
  return jsonb_build_object('user_id',u,'shifts',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',s.id,'team_id',s.team_id,'team_name',t.name,'manager',t.manager_id=u,
      'unit',t.unit,'sector',t.sector,'occupation_slug',s.occupation_slug,'provider_id',s.provider_id,
      'provider_name',p.display_name,'status',s.status,'starts_at',lower(s.period),'ends_at',upper(s.period),
      'rate_cents',s.rate_cents,'fee_cents',private.team_shift_fee(s.id,s.provider_id),'intermediated',s.intermediated,
      'radius_m',case when t.latitude is not null and t.longitude is not null then t.radius_m end,
      'validated_at',c.validated_at,'closed_at',c.closed_at,'booking_id',c.booking_id,'booking_status',b.status,
      'marks',coalesce((select jsonb_agg(jsonb_build_object(
        'kind',a.kind,'worked_at',a.worked_at,'method',a.method,'reason',a.reason,
        'attachment',exists(select 1 from private.team_clock_files f where f.shift_id=a.shift_id and f.kind=a.kind)
      ) order by a.kind) from private.team_time_clocks a where a.shift_id=s.id),'[]'::jsonb)
    ) order by lower(s.period) desc)
    from private.team_shifts s join private.shift_teams t on t.id=s.team_id
      join public.providers p on p.id=s.provider_id
      left join private.team_closures c on c.shift_id=s.id left join public.bookings b on b.id=c.booking_id
    where (s.provider_id=u or t.manager_id=u) and s.status not in ('open','canceled')
  ),'[]'::jsonb));
end $$;

-- Each mutation locks its occurrence, so two taps, a QR rotation and a swap cannot race.
create function public.team_attendance_action(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid:=private.team_shift_user(); s private.team_shifts; t private.shift_teams; c private.team_closures;
  stamp timestamptz:=statement_timestamp(); principal public.profiles;
  k text:=p_data->>'kind'; m text:=p_data->>'method'; reason text:=nullif(trim(p_data->>'reason'),'');
  observed timestamptz:=stamp; anchor_at timestamptz; latitude_in double precision; longitude_in double precision;
  target uuid; payload jsonb:='{}'::jsonb; pin uuid; expiration timestamptz; booking uuid;
begin
  select * into s from private.team_shifts where id=(p_data->>'shift_id')::uuid for update;
  if not found or s.provider_id is null or s.status in ('open','canceled') then raise exception 'not_allowed'; end if;
  select * into strict t from private.shift_teams where id=s.team_id;
  if u is distinct from s.provider_id and u is distinct from t.manager_id then raise exception 'not_allowed'; end if;
  select * into c from private.team_closures where shift_id=s.id;
  if p_action='proof' then
    select jsonb_build_object('type',f.media_type,'base64',encode(f.content,'base64')) into payload
      from private.team_clock_files f where f.shift_id=s.id and f.kind=k;
    if not found then raise exception 'not_allowed'; end if;
    perform private.audit('team.proof_read','team_shift',s.id::text,jsonb_build_object('kind',k));
    return payload;
  end if;
  if p_action='mark' then
    if u<>s.provider_id or not private.offers_occupation(u,s.occupation_slug) then raise exception 'not_allowed'; end if;
  elsif u is distinct from t.manager_id then raise exception 'not_allowed'; end if;

  if p_action in ('mark','code') then
    if k is null or k not in ('in','out') or s.status<>(case k when 'in' then 'confirmed' else 'checked_in' end)
       or c.shift_id is not null or exists(select from private.team_time_clocks a where a.shift_id=s.id and a.kind=k)
       then raise exception 'invalid_transition'; end if;
    anchor_at:=case k when 'in' then lower(s.period) else upper(s.period) end;
    if p_action='code' then
      if stamp not between anchor_at-interval '2 hours' and anchor_at+interval '2 hours' then raise exception 'checkin_window'; end if;
      pin:=gen_random_uuid();
      expiration:=stamp+interval '60 seconds';
      insert into private.team_clock_codes values(s.id,k,pin,expiration)
        on conflict(shift_id) do update set kind=k,code=pin,expires_at=expiration;
      return jsonb_build_object('code',pin,'expires_at',expiration);
    end if;
    if m='manual' then
      observed:=(p_data->>'worked_at')::timestamptz;
      if reason is null or length(reason)>500 or observed is null or observed>stamp then raise exception 'invalid_justification'; end if;
    elsif m='gps' then
      latitude_in:=(p_data->>'lat')::double precision;
      longitude_in:=(p_data->>'lng')::double precision;
      if not private.has_location_consent(u) or t.latitude is null or t.longitude is null
        or latitude_in is null or longitude_in is null or latitude_in not between -90 and 90
        or longitude_in not between -180 and 180 or t.radius_m is null then raise exception 'gps_unavailable'; end if;
      -- Only the method is saved. No location history is collected.
      if 12742000*asin(sqrt(least(1,
          sin(radians(latitude_in-t.latitude)/2)^2
          +cos(radians(t.latitude))*cos(radians(latitude_in))*sin(radians(longitude_in-t.longitude)/2)^2
        )))>t.radius_m then raise exception 'outside_radius'; end if;
    elsif m='qr' then
      if not exists(select from private.team_clock_codes q where q.shift_id=s.id and q.kind=k
        and q.code::text=p_data->>'code' and q.expires_at>stamp) then raise exception 'expired_qr'; end if;
    else raise exception 'not_allowed';
    end if;
    if observed not between anchor_at-interval '2 hours' and anchor_at+interval '2 hours' then raise exception 'checkin_window'; end if;
    if k='out' and not exists(select from private.team_time_clocks a where a.shift_id=s.id and a.kind='in' and a.worked_at<observed)
      then raise exception 'invalid_justification'; end if;
    insert into private.team_time_clocks(shift_id,kind,method,worked_at,reason)
      values(s.id,k,m,observed,case when m='manual' then reason end);
    if m='manual' and p_data->'file' is not null then perform private.team_attach_proof(s.id,k,p_data->'file'); end if;
    delete from private.team_clock_codes where shift_id=s.id;
    if k='in' then update private.team_shifts set status='checked_in' where id=s.id; end if;
    target:=t.manager_id;
    perform private.team_shift_alert(s.team_id,target,case k when 'in' then 'Entrada registrada no plantão.' else 'Saída registrada. Confira os horários do plantão.' end);
  elsif p_action='no_show' then
    if s.status not in ('assigned','confirmed') or stamp<upper(s.period) then raise exception 'invalid_transition'; end if;
    update private.team_shifts set status='no_show' where id=s.id;
    delete from private.team_clock_codes where shift_id=s.id;
    perform private.team_shift_alert(s.team_id,s.provider_id,'O gestor marcou ausência no plantão.');
  elsif p_action='return' then
    if s.status<>'checked_in' or c.shift_id is not null or k is null or k not in ('in','out')
      or not exists(select from private.team_time_clocks a where a.shift_id=s.id and a.kind=k)
      then raise exception 'invalid_transition'; end if;
    if reason is null or length(reason)>350 then raise exception 'invalid_justification'; end if;
    delete from private.team_time_clocks a where a.shift_id=s.id and (k='in' or a.kind='out');
    delete from private.team_clock_codes where shift_id=s.id;
    if k='in' then update private.team_shifts set status='confirmed' where id=s.id; end if;
    perform private.team_shift_alert(s.team_id,s.provider_id,'Revise o ponto do plantão. '||reason);
  elsif p_action='validate' then
    if s.status<>'checked_in' or c.shift_id is not null
       or (select count(*) from private.team_time_clocks a where a.shift_id=s.id)<>2 then raise exception 'invalid_transition'; end if;
    insert into private.team_closures(shift_id) values(s.id);
    update private.team_shifts set status='completed' where id=s.id;
    perform private.team_shift_alert(s.team_id,s.provider_id,'O gestor validou os horários do plantão.');
  elsif p_action='close' then
    if s.status<>'completed' or c.shift_id is null then raise exception 'invalid_transition'; end if;
    if c.closed_at is not null then return jsonb_build_object('booking_id',c.booking_id); end if;
    if s.intermediated and s.rate_cents>0 then
      select * into strict principal from public.profiles where id=u and deleted_at is null;
      perform 1 from public.providers where id=s.provider_id for no key update;
      booking:=gen_random_uuid();
      update private.team_closures set closed_at=stamp,booking_id=booking where shift_id=s.id;
      insert into public.bookings(id,client_id,provider_client_id,provider_id,occupation_slug,period,price_cents,status,origin,notes)
        values(booking,u,private.ensure_provider_client(s.provider_id,principal),s.provider_id,s.occupation_slug,
          s.period,s.rate_cents,'accepted','platform','Plantão validado pelo gestor.');
    else
      update private.team_closures set closed_at=stamp where shift_id=s.id;
    end if;
    payload:=jsonb_build_object('booking_id',booking);
    perform private.team_shift_alert(s.team_id,s.provider_id,'Fechamento do plantão disponível em Plantões.');
  else raise exception 'not_allowed';
  end if;
  perform private.audit('team.'||p_action,'team_shift',s.id::text,jsonb_build_object('kind',left(k,3),'booking',booking));
  return payload;
end $$;
revoke all on function public.team_attendance_dashboard(),public.team_attendance_action(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.team_attendance_dashboard(),public.team_attendance_action(text,jsonb) to authenticated;
