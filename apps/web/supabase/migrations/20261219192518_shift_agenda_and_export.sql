-- Small, caller-only read for the standard agenda. No other members' schedules,
-- invitations, GPS settings, messages or evidence need to travel with that page.
create function public.team_shift_agenda() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.team_shift_user();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',s.id,'team',t.name,'unit',t.unit,'sector',t.sector,'occupation_slug',s.occupation_slug,
      'starts_at',lower(s.period),'ends_at',upper(s.period),'status',s.status
    ) order by lower(s.period))
    from private.team_shifts s join private.shift_teams t on t.id=s.team_id
    where s.provider_id=u and s.status in ('assigned','confirmed','checked_in')
  ),'[]'::jsonb);
end $$;

-- Keep the export scoped to the caller even for a manager. Never include invite
-- or attendance codes, other people's posts, or the bytes of an attachment.
create function public.team_shift_export() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.team_shift_user();
begin
  return jsonb_build_object(
    'memberships',array(select jsonb_build_object('team_id',m.team_id,'name',t.name,'unit',t.unit,
      'sector',t.sector,'manager',t.manager_id=u,'alerts',m.alerts)
      from private.shift_members m join private.shift_teams t on t.id=m.team_id where m.user_id=u),
    'applications',array(select jsonb_build_object('shift_id',s.shift_id,'status',s.status)
      from private.shift_applications s where s.provider_id=u),
    'shifts',array(select jsonb_build_object('id',s.id,'team_id',s.team_id,'occupation_slug',s.occupation_slug,
      'period',s.period,'rate_cents',s.rate_cents,'intermediated',s.intermediated,'status',s.status,
      'fee_terms_version',s.fee_terms_version,'validated_at',c.validated_at,'closed_at',c.closed_at,'booking_id',c.booking_id)
      from private.team_shifts s left join private.team_closures c on c.shift_id=s.id where s.provider_id=u),
    'attendance',array(select to_jsonb(a) || jsonb_build_object('attachment_type',f.media_type)
      from private.team_time_clocks a join private.team_shifts s on s.id=a.shift_id
      left join private.team_clock_files f using (shift_id,kind) where s.provider_id=u),
    'messages',array(select to_jsonb(m)-'user_id' from private.shift_messages m where m.user_id=u),
    'alerts',array(select to_jsonb(a)-'user_id' from private.shift_alerts a where a.user_id=u),
    'changes',array(select (to_jsonb(c)-'requester_id'-'target_id') || jsonb_build_object('requested_by_me',c.requester_id=u)
      from private.shift_changes c where c.target_id=u or c.requester_id=u)
  );
end $$;
revoke all on function public.team_shift_agenda(), public.team_shift_export() from public, anon, authenticated, service_role;
grant execute on function public.team_shift_agenda(), public.team_shift_export() to authenticated;
