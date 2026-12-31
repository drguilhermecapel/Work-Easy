-- Rides: an older invite does not undo a later decision, money counts when it is paid, and who took part in a trip does
-- not decide its money.
--
-- 1. An account invite gives what its author can still give when it is answered: the role of who issued it is read again,
--    and who left the account, or was removed, comes back by an invite issued after that.
-- 2. The last decision of the person about a companion is the one in force: an invite written before the link was ended,
--    or before its terms changed, gives nothing back.
-- 3. After leaving a fleet, the driver does not bring along the cars it had by then, or ceded to the driver, as before.
--    A car the fleet registers later says nothing about who already left.
-- 4. People who do not travel together because of a block are not put in the same shared trip. A person under a restriction
--    does not ask for a shared trip, a car without a driver or a rental, as already happens with a van seat (PAR-308), and
--    what the person asked for before the restriction does not go ahead until it ends.
-- 5. The wallet of the driver: a part that nobody paid yet settles no debt, and a dispute keeps the amount in dispute
--    and not the rest. An order the provider put under review (the card issuer, or an amount that does not match) still
--    keeps everything, and the wallet says so. The statement of the trip and the payout of a sponsored part read the same
--    account.
-- 6. Who travelled, drove or paid leaves the money of that trip to another finance administrator, as the invoices, the
--    fleet assignments and the driver reviews already ask. Who rented a car leaves that rental to another one too.
-- 7. The cost of an interrupted trip, its payment, the decision of a refund and the closing of a pilot observation leave
--    a line in audit_log with the author. A refund prepared again keeps who prepared each attempt.
--
-- The functions keep their names, parameters and permissions, so the site published before this migration goes on
-- working. The wallet of public.ride_order_desk gets two more keys, `disputed` and `review`, and the statement of
-- public.ride_order_statement gets `driver_debt`. The new columns start empty and nothing already stored is changed: empty
-- means "not recorded", and those rows follow the rule they had.

-- 1 ---------------------------------------------------------------------------
create or replace function private.ride_consume_account_invite(p_token text, p_accept boolean)
returns private.ride_account_invites
language plpgsql
security definer
set search_path = '' as $$
declare me uuid:=auth.uid(); i private.ride_account_invites; a private.ride_accounts; desired text;
begin
 if not private.ride_active_user(me) or p_accept is null then raise exception 'not_allowed'; end if;
 i:=private.ride_find_account_invite(p_token);
 if i.id is null then raise exception 'ride_invite_unavailable'; end if;
 select * into a from private.ride_accounts where id=i.account_id and environment=private.ride_env() for update;
 if not found then raise exception 'ride_invite_unavailable'; end if;
 select * into strict i from private.ride_account_invites where id=i.id for update;
 desired:=case when p_accept then 'accepted' else 'declined' end;
 if i.status=desired and i.member_id=me then return i; end if;
 if i.status<>'pending' or i.expires_at<=now() or a.status<>'active' or a.owner_id=me or not exists(select from private.ride_account_members m
     where m.account_id=a.id and m.member_id=i.issued_by and m.status='active' and private.ride_active_user(m.member_id)
       -- the same rule of public.ride_invite_member: a manager invites members and drivers, an administrator any role
       and (m.role='admin' or (m.role='manager' and i.role in ('member','fleet_driver'))))
   then raise exception 'ride_invite_unavailable'; end if;
 if p_accept then
   if not private.ride_account_verified(a) or not private.ride_party_allowed(a.environment,a.kind,null,null,now()) then raise exception 'ride_invite_unavailable'; end if;
   -- Who left, or was removed, comes back by an invite issued after that.
   if exists(select from private.ride_account_members g where g.account_id=a.id and g.member_id=me and g.status='removed' and g.removed_at>i.created_at) then
     raise exception 'ride_invite_unavailable'; end if;
   -- Coming back is a new adhesion: group and individual limit are set again by the administrator.
   -- The removal key stays, so an old replay of that removal still answers without removing.
   insert into private.ride_account_members(account_id,member_id,role) values(a.id,me,i.role)
    on conflict(account_id,member_id) do update set status='active',role=excluded.role,joined_at=now(),removed_at=null,member_limit_cents=null,group_tag=null
    where private.ride_account_members.status='removed';
   if a.kind='family' and exists(select from private.ride_account_members where account_id=a.id and member_id=me and role='member')
      and not exists(select from private.ride_payer_mandates where account_id=a.id and rider_id=me and status='active') then
     insert into private.ride_payer_mandates(environment,kind,account_id,rider_id,payer_id) values(a.environment,'family',a.id,me,a.owner_id);
   end if;
 end if;
 update private.ride_account_invites set status=desired,member_id=me,answered_at=now() where id=i.id returning * into i;
 return i;
end $$;

-- 2 ---------------------------------------------------------------------------
-- When the person last decided what this link gives: the date of the invite accepted, or of the change made later. Empty in
-- the links made before this column, which follow the rule they had until the next change.
alter table private.ride_companions add column terms_at timestamptz;
comment on column private.ride_companions.terms_at is 'When the person last decided what the companion receives and pays; null = not recorded. An older invite does not replace it.';

create or replace function public.ride_answer_companion(p_token text, p_accept boolean)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare me uuid:=private.require_ride_feature('module'); i private.ride_companion_invites; desired text; ceiling int;
begin
 if p_accept is null then raise exception 'invalid_input'; end if;
 i:=private.ride_find_companion_invite(p_token);
 if i.id is null then raise exception 'ride_invite_unavailable'; end if;
 select * into strict i from private.ride_companion_invites where id=i.id for update;
 desired:=case when p_accept then 'accepted' else 'declined' end;
 if i.status=desired and i.companion_id=me then return desired; end if;
 if i.status<>'pending' or i.expires_at<=now() or i.owner_id=me or not private.ride_active_user(i.owner_id) then
   raise exception 'ride_invite_unavailable'; end if;
 if p_accept then
   perform pg_advisory_xact_lock(hashtextextended('ride-companions:'||i.owner_id::text,0));
   -- The link first: an end or a change of terms being saved right now is read below, and not undone.
   perform 1 from private.ride_companions where owner_id=i.owner_id and companion_id=me for update;
   if not private.ride_party_allowed(i.environment,'companion',null,null,now())
     or (select count(*) from private.ride_companions where owner_id=i.owner_id and status='active' and companion_id<>me)>=5
     -- An invite older than the end of the link, or than the terms in force, gives nothing back.
     or exists(select from private.ride_companions c where c.owner_id=i.owner_id and c.companion_id=me
       and i.created_at<case when c.status='revoked' then c.revoked_at else c.terms_at end) then
     raise exception 'ride_invite_unavailable'; end if;
   if i.pays then
     select ride_ceiling_cents into ceiling from private.ride_companion_terms where environment=i.environment and valid_until>now();
     if not found then raise exception 'ride_invite_unavailable'; end if;
   end if;
   insert into private.ride_companions(owner_id,companion_id,environment,notices,pays,terms_at) values(i.owner_id,me,i.environment,i.notices,i.pays,i.created_at)
    on conflict(owner_id,companion_id) do update set status='active',notices=excluded.notices,pays=excluded.pays,terms_at=excluded.terms_at,revoked_at=null,
      created_at=case when private.ride_companions.status='revoked' then now() else private.ride_companions.created_at end;
   if not i.pays then
     update private.ride_payer_mandates set status='revoked',revoked_at=now() where kind='companion' and rider_id=i.owner_id and payer_id=me and status='active';
   elsif not exists(select from private.ride_payer_mandates where kind='companion' and rider_id=i.owner_id and payer_id=me and status='active'
       and environment=i.environment) then
     perform private.ride_grant_mandate('companion',i.owner_id,me,ceiling,null,null);
   end if;
 end if;
 update private.ride_companion_invites set status=desired,companion_id=me,answered_at=now() where id=i.id;
 return desired;
end $$;

create or replace function public.ride_set_companion(p_companion uuid, p_notices text[], p_pays boolean)
returns boolean
language plpgsql
security definer
set search_path = '' as $$
declare me uuid:=private.require_ride_feature('module'); c private.ride_companions; wanted text[]:=private.ride_companion_notices(p_notices);
begin
 if p_companion is null or wanted is null or p_pays is null then raise exception 'invalid_input'; end if;
 select * into c from private.ride_companions where owner_id=me and companion_id=p_companion and status='active' and environment=private.ride_env() for update;
 if not found or (p_pays and not c.pays) then raise exception 'not_allowed'; end if;
 update private.ride_companions set notices=wanted,pays=p_pays,terms_at=now() where owner_id=me and companion_id=p_companion;
 if c.pays and not p_pays then
   update private.ride_payer_mandates set status='revoked',revoked_at=now() where kind='companion' and rider_id=me and payer_id=p_companion and status='active';
 end if;
 return true;
end $$;

-- The date a link ended has to last as long as an earlier invite of the same person can still be answered: at most the 7
-- days of an invite. Then it goes, as before.
create or replace function private.purge_ride_parties()
returns void
language plpgsql
security definer
set search_path = '' as $$
begin
 perform private.purge_ride_delegation_invites();
 update private.ride_account_invites set status='expired',answered_at=expires_at where status='pending' and expires_at<=now();
 with gone as (update private.ride_guest_invites set status='expired',answered_at=expires_at where status='pending' and expires_at<=now() returning grant_id)
  update private.ride_trip_grants g set status='expired' from gone where g.id=gone.grant_id and g.status='approved';
 delete from private.ride_account_invites where status<>'pending' and coalesce(answered_at,expires_at)<=now()-interval '24 hours';
 delete from private.ride_rider_invites where status<>'pending' and coalesce(answered_at,expires_at)<=now()-interval '24 hours';
 delete from private.ride_companion_invites where status<>'pending' and coalesce(answered_at,expires_at)<=now()-interval '24 hours';
 delete from private.ride_guest_invites where status<>'pending' and coalesce(answered_at,expires_at)<=now()-interval '24 hours';
 delete from private.ride_companions c where c.status='revoked' and coalesce(c.revoked_at,c.created_at)<=now()-interval '24 hours'
   and not exists(select from private.ride_companion_invites i where i.owner_id=c.owner_id and i.status='pending' and i.expires_at>now() and i.created_at<c.revoked_at);
 delete from private.ride_payer_mandates m where (m.status<>'active' or m.valid_until<=now())
   and coalesce(m.revoked_at,m.valid_until,m.created_at)<=now()-interval '24 hours'
   and not exists(select from private.ride_quote_funding f where f.mandate_id=m.id) and not exists(select from private.ride_leg_funding f where f.mandate_id=m.id);
 delete from private.ride_trip_grants g where g.status<>'used'
   and (g.status in ('rejected','expired') or upper(g.validity)<=now())
   and case when g.status='rejected' then coalesce(g.decided_at,g.created_at) else upper(g.validity) end<=now()-interval '30 days'
   and not exists(select from private.ride_quote_funding f where f.grant_id=g.id) and not exists(select from private.ride_leg_funding f where f.grant_id=g.id)
   and not exists(select from private.ride_guest_invites i where i.grant_id=g.id);
 delete from private.ride_account_members m where m.status='removed' and m.removed_at<=now()-interval '30 days'
   and not exists(select from private.ride_accounts a where a.id=m.account_id and a.owner_id=m.member_id)
   and not exists(select from private.ride_leg_funding f where f.account_id=m.account_id and m.member_id in (f.member_id,f.payer_id))
   and not exists(select from private.ride_voucher_grants g where g.account_id=m.account_id and g.member_id=m.member_id)
   and not exists(select from private.ride_trip_grants g where g.account_id=m.account_id and m.member_id in (g.beneficiary_id,g.issued_by))
   and not exists(select from private.ride_fleet_assignments s where s.account_id=m.account_id and s.driver_id=m.member_id)
   and not exists(select from private.ride_leg_vehicles x where x.account_id=m.account_id and x.driver_id=m.member_id)
   and not exists(select from private.ride_dependents d where d.account_id=m.account_id and d.guardian_id=m.member_id)
   and not exists(select from private.ride_account_invites i where i.account_id=m.account_id and i.issued_by=m.member_id)
   and not exists(select from private.ride_guest_invites i where i.account_id=m.account_id and i.issued_by=m.member_id)
   and not exists(select from private.ride_invoice_disputes d where d.account_id=m.account_id and d.raised_by=m.member_id);
end $$;

-- 3 ---------------------------------------------------------------------------
create or replace function private.ride_fleet_can_serve(p_driver uuid, l public.ride_legs)
returns boolean
language sql
stable
security definer
set search_path = '' as $$
 select (not exists(select from private.ride_account_members m join private.ride_accounts a on a.id=m.account_id
       where m.member_id=p_driver and m.status='active' and m.role='fleet_driver' and a.kind='fleet' and a.status='active' and a.environment=l.environment)
     -- Leaving a fleet does not free a car the operation knows as a vehicle of that fleet: a new
     -- inspection of the driver's own vehicle, or a reviewed cession, is needed first. Only fleets
     -- the driver drove for count, and only the cars they had until the driver left or that they ceded to
     -- the driver; any other register says nothing about this driver.
     and not exists(select from private.ride_vehicle_capacity c join private.ride_fleet_vehicles v on v.vehicle_identifier=c.document_ref and v.status='active'
       join private.ride_accounts a on a.id=v.account_id and a.kind='fleet' and a.status='active' and a.environment=l.environment
       where c.driver_id=p_driver
         and (exists(select from private.ride_account_members m where m.account_id=a.id and m.member_id=p_driver and m.role='fleet_driver'
             and (m.removed_at is null or v.created_at<=m.removed_at))
           or exists(select from private.ride_fleet_assignments s where s.account_id=a.id and s.driver_id=p_driver
             and (s.vehicle_id=v.id or v.created_at<=coalesce(s.ended_at,s.reviewed_at,s.created_at))))))
   or private.ride_fleet_assignment(p_driver,l) is not null
$$;

-- 4 ---------------------------------------------------------------------------
create or replace function private.ride_pool_place(p_request uuid, p_key uuid, p_only_trip uuid default null)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare r private.ride_pool_requests; w private.ride_pool_requests; t private.ride_pool_trips; p private.ride_pool_policies; f record;
 v_reason text; a private.ride_pool_requests; b private.ride_pool_requests; v_best int; v_trip uuid;
 v_first private.ride_pool_requests; v_second private.ride_pool_requests; m_ab int; m_bd int; m_ad int; v_detour int; v_try text;
begin
 select * into r from private.ride_pool_requests where id=p_request for update;
 if r.state<>'waiting' or r.pickup_at<=now() then return 'no_match'; end if;
 for t in select x.* from private.ride_pool_trips x where x.environment=r.environment and x.kind=r.kind and x.destination_area=r.destination_area
    and x.state='forming' and x.departs_at>now() and x.corridor_id is not distinct from r.corridor_id and (p_only_trip is null or x.id=p_only_trip)
    and not exists(select from private.ride_pool_requests y where y.trip_id=x.id and private.ride_pool_holds(y)
      and not private.ride_pair_allowed(r.passenger_id,y.passenger_id,r.environment))
    order by x.departs_at,x.id limit 50 loop
   f:=private.ride_pool_fit(r,t);
   if f.reason is null then
     perform private.ride_pool_offer(r.id,t.id,f.stop_label,f.stop_at,f.detour,f.walk,p_key);
     return null;
   end if;
   v_reason:=private.ride_pool_reason(v_reason,f.reason);
 end loop;
 if r.kind='shared' and p_only_trip is null then
   select * into p from private.ride_pool_policies where environment=r.environment and destination_area=r.destination_area and enabled and valid_until>now();
   for w in select x.* from private.ride_pool_requests x where x.environment=r.environment and x.kind='shared' and x.destination_area=r.destination_area
      and x.state='waiting' and x.pickup_at>now() and x.id<>r.id and x.passenger_id<>r.passenger_id
      and private.ride_pair_allowed(r.passenger_id,x.passenger_id,r.environment) order by x.created_at,x.id limit 50 for update loop
     exit when p.environment is null;
     if r.seats+w.seats>p.seats_total then v_reason:=private.ride_pool_reason(v_reason,'seats_full'); continue; end if;
     v_best:=null; v_try:=null;
     if w.origin_area=r.origin_area then
       if abs(extract(epoch from w.pickup_at-r.pickup_at))>p.window_minutes*60 then v_try:='outside_window';
       else v_best:=0; v_first:=case when w.pickup_at<=r.pickup_at then w else r end; v_second:=v_first; end if;
     else
       foreach a in array array[r,w] loop
         b:=case when a.id=r.id then w else r end;
         m_ab:=private.ride_pool_minutes(r.environment,a.origin_area,b.origin_area); m_bd:=private.ride_pool_minutes(r.environment,b.origin_area,r.destination_area);
         m_ad:=private.ride_pool_minutes(r.environment,a.origin_area,r.destination_area);
         if m_ab is null or m_bd is null or m_ad is null or m_ab+m_bd>240 then v_try:=private.ride_pool_reason(v_try,'no_match'); continue; end if;
         v_detour:=m_ab+m_bd-m_ad;
         if abs(extract(epoch from a.pickup_at+make_interval(mins=>m_ab)-b.pickup_at))>p.window_minutes*60 then v_try:=private.ride_pool_reason(v_try,'outside_window');
         elsif v_detour>a.max_detour_minutes then v_try:=private.ride_pool_reason(v_try,'detour_above_limit');
         elsif v_best is null or v_detour<v_best then v_best:=v_detour; v_first:=a; v_second:=b; end if;
       end loop;
     end if;
     if v_best is null then v_reason:=private.ride_pool_reason(v_reason,coalesce(v_try,'no_match')); continue; end if;
     if v_first.origin_area=v_second.origin_area then
       insert into private.ride_pool_trips(environment,kind,destination_area,stops,offsets,departs_at,minutes,seats_total)
       values(r.environment,'shared',r.destination_area,array[v_first.origin_area],array[0],v_first.pickup_at,
         private.ride_pool_minutes(r.environment,v_first.origin_area,r.destination_area),p.seats_total) returning id into v_trip;
     else
       m_ab:=private.ride_pool_minutes(r.environment,v_first.origin_area,v_second.origin_area);
       insert into private.ride_pool_trips(environment,kind,destination_area,stops,offsets,departs_at,minutes,seats_total)
       values(r.environment,'shared',r.destination_area,array[v_first.origin_area,v_second.origin_area],array[0,m_ab],v_first.pickup_at,
         m_ab+private.ride_pool_minutes(r.environment,v_second.origin_area,r.destination_area),p.seats_total) returning id into v_trip;
     end if;
     select * into strict t from private.ride_pool_trips where id=v_trip;
     foreach a in array array[w,r] loop
       f:=private.ride_pool_fit(a,t);
       if f.reason is not null then raise exception 'ride_pool_closed'; end if;
       perform private.ride_pool_offer(a.id,t.id,f.stop_label,f.stop_at,f.detour,f.walk,p_key);
     end loop;
     return null;
   end loop;
 end if;
 v_reason:=coalesce(v_reason,'no_match');
 update private.ride_pool_requests set reason=v_reason where id=r.id and reason is distinct from v_reason;
 return v_reason;
end $$;

-- The refusal a van seat already gives (private.guard_ride_shuttle_seat_pairing), in these modes too: when the person asks,
-- and at the step that would confirm or hand over what was asked before. Declining, and marking a rental as unavailable,
-- stay open. These two only read: the functions that write already hold the person, and no lock is taken in another order.
create function private.guard_ride_suspended_person() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if private.ride_person_restricted((to_jsonb(new)->>tg_argv[0])::uuid,new.environment) then raise exception 'ride_pair_unavailable'; end if;
 return new;
end $$;
-- An offer waits for the answer of the person. What changed in the meantime, a restriction or a block with somebody of the
-- group, is read again when the person accepts. Declining stays open.
create function private.guard_ride_pool_pairing() returns trigger language plpgsql security definer set search_path = '' as $$
begin
 if private.ride_person_restricted(new.passenger_id,new.environment) then raise exception 'ride_pair_unavailable'; end if;
 if exists(select from private.ride_pool_requests y where y.trip_id=new.trip_id and y.id<>new.id and private.ride_pool_holds(y)
     and not private.ride_pair_allowed(new.passenger_id,y.passenger_id,new.environment)) then raise exception 'ride_pool_closed'; end if;
 return new;
end $$;
revoke all on function private.guard_ride_suspended_person(), private.guard_ride_pool_pairing() from public, anon, authenticated, service_role;
create trigger ride_pool_suspended before insert on private.ride_pool_requests
 for each row execute function private.guard_ride_suspended_person('passenger_id');
create trigger ride_pool_pairing before update of state on private.ride_pool_requests
 for each row when (old.state='offered' and new.state='accepted') execute function private.guard_ride_pool_pairing();
create trigger ride_av_suspended before insert on private.ride_av_trips
 for each row execute function private.guard_ride_suspended_person('passenger_id');
create trigger ride_av_suspended_step before update of state on private.ride_av_trips
 for each row when (old.state='awaiting_confirmation' and new.state='confirmed') execute function private.guard_ride_suspended_person('passenger_id');
create trigger ride_rental_suspended before insert on private.ride_rental_bookings
 for each row execute function private.guard_ride_suspended_person('renter_id');
create trigger ride_rental_suspended_step before update of state on private.ride_rental_bookings
 for each row when (new.state in ('confirmed','picked_up') and new.state is distinct from old.state) execute function private.guard_ride_suspended_person('renter_id');

-- 5 ---------------------------------------------------------------------------
-- The part of the driver in what is still unpaid in the orders of a leg: the split that would be sent for the rest (see
-- public.ride_prepare_order_payment and private.allocate_funded_split). The book counts the whole fare as earned when the
-- trip ends. Until it is paid, this part is not money, so it does not settle what the driver owes there. With p_fleet it
-- counts the fare a fleet receives too: private.ride_financial_balances holds both in one number.
create function private.ride_unpaid_driver_share(p_leg uuid, p_fleet boolean default false) returns bigint language sql stable set search_path = '' as $$
 select coalesce(sum(case when exists(select from private.ride_benefit_uses u where u.order_id=o.id)
     then (o.amount_cents-o.commission_cents)::bigint*(o.amount_cents-o.received_cents)/o.amount_cents
     else least(o.amount_cents-o.received_cents,greatest(0,o.amount_cents-o.commission_cents-o.received_cents)) end),0)::bigint
 from private.ride_payment_orders o where o.leg_id=p_leg
   and (p_fleet or o.component='tip' or not exists(select from private.ride_leg_receiving r where r.leg_id=o.leg_id and r.beneficiary='fleet'))
$$;
-- What a passenger disputes and the driver may have to give back: the amount of each request open or approved, never more
-- than what is left to give back in that order, or the whole order when the payer answered "no" to the cash. The fare a
-- fleet receives never enters the wallet of the driver.
create function private.ride_wallet_disputed(p_driver uuid, p_env text) returns bigint language sql stable set search_path = '' as $$
 select coalesce(sum(case when o.status='review' and o.method='cash' then o.amount_cents
     else (select case when count(*)>0 then least(sum(c.requested_cents),o.received_cents-o.refunded_cents) end
       from private.ride_order_cases c where c.order_id=o.id and c.status in ('open','approved')) end),0)::bigint
 from private.ride_payment_orders o join public.ride_legs l on l.id=o.leg_id where l.driver_id=p_driver and l.environment=p_env
   and (o.component='tip' or not exists(select from private.ride_leg_receiving r where r.leg_id=o.leg_id and r.beneficiary='fleet'))
$$;
revoke all on function private.ride_unpaid_driver_share(uuid, boolean), private.ride_wallet_disputed(uuid, text) from public, anon, authenticated, service_role;

create or replace function private.ride_wallet_available(p_driver uuid, p_env text)
returns bigint
language sql
stable
set search_path = '' as $$
 select coalesce((select sum(o.driver_paid-o.driver_returned) from private.ride_payment_orders o join public.ride_legs l on l.id=o.leg_id
    join private.ride_order_psp s on s.order_id=o.id join private.ride_withdrawal_terms t on t.driver_id=p_driver and t.environment=p_env and t.wallet=s.wallet
    where l.driver_id=p_driver and l.environment=p_env and s.beneficiary='driver'),0)
   -coalesce((select sum(w.gross_cents) from private.ride_withdrawals w join private.ride_withdrawal_terms t
      on t.driver_id=w.driver_id and t.environment=w.environment and t.wallet=w.wallet
      where w.driver_id=p_driver and w.environment=p_env and w.status<>'failed'),0)
   +coalesce((select sum(least(0,b.balance-private.ride_unpaid_driver_share(b.leg_id))) from (
      select e.leg_id,sum(m.income-m.paid) balance from private.ride_financial_events e
      join private.ride_financial_accounts a using(leg_id) cross join lateral private.ride_driver_event_amounts(e) m
      where a.driver_id=p_driver and a.environment=p_env and a.settlement_source='orders' group by e.leg_id) b),0)
$$;

create or replace function public.ride_request_withdrawal(p_key uuid, p_cents integer, p_fee integer)
returns uuid
language plpgsql
security definer
set search_path = '' as $$
declare w private.ride_withdrawals; t private.ride_withdrawal_terms; env text:=private.ride_env();
begin
 if not private.ride_active_user(auth.uid()) or p_key is null or p_cents is null or p_fee is null then raise exception 'not_allowed'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride-wallet:'||env||auth.uid(),0));
 select * into w from private.ride_withdrawals where id=p_key;
 if found then
  if (w.driver_id,w.environment,w.gross_cents,w.fee_cents) is distinct from (auth.uid(),env,p_cents,p_fee) then raise exception 'ride_operation_conflict'; end if;
  return w.id;
 end if;
 select * into t from private.ride_withdrawal_terms where driver_id=auth.uid() and environment=env and valid_until>now();
 if not found or t.fee_cents<>p_fee or p_cents not between p_fee+1 and t.limit_cents
   or not exists(select from public.ride_legs l join private.ride_order_psp s on s.wallet=t.wallet
     join private.ride_payment_orders o on o.leg_id=l.id and o.id=s.order_id and o.driver_paid>o.driver_returned
     where l.driver_id=auth.uid() and l.environment=env and private.ride_method(l,'withdrawal') is not null)
   or exists(select from private.ride_payment_orders o join public.ride_legs l on l.id=o.leg_id where l.driver_id=auth.uid() and l.environment=env and o.status='review' and o.method<>'cash')
   or p_cents>private.ride_wallet_available(auth.uid(),env)-private.ride_wallet_disputed(auth.uid(),env) then raise exception 'ride_financial_state'; end if;
 insert into private.ride_withdrawals(id,driver_id,environment,wallet,bank_ref,gross_cents,fee_cents) values(p_key,auth.uid(),env,t.wallet,t.bank_ref,p_cents,t.fee_cents);
 return p_key;
end $$;

create or replace function public.ride_claim_withdrawal_send(p_key uuid, p_environment text)
returns boolean
language plpgsql
security definer
set search_path = '' as $$
declare w private.ride_withdrawals;
begin
 select * into w from private.ride_withdrawals where id=p_key and environment=private.ride_env() and environment=p_environment for update;
 if not found or w.sent or w.status<>'reserved' then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended('ride-wallet:'||w.environment||w.driver_id,0));
 if not private.ride_active_user(w.driver_id) or not exists(select from private.ride_withdrawal_terms t where t.driver_id=w.driver_id and t.environment=w.environment
    and t.wallet=w.wallet and t.bank_ref=w.bank_ref and t.bank_pix_key=w.destination and t.pix_key_type=w.pix_type and t.fee_cents=w.fee_cents
    and t.valid_until>now() and t.limit_cents>=w.gross_cents)
    or exists(select from private.ride_payment_orders o join public.ride_legs l on l.id=o.leg_id
      where l.driver_id=w.driver_id and l.environment=w.environment and o.status='review' and o.method<>'cash')
    -- the balance already counts this withdrawal: what is left has to cover what is in dispute
    or private.ride_wallet_available(w.driver_id,w.environment)<private.ride_wallet_disputed(w.driver_id,w.environment) or not exists(select from public.ride_legs l
      join private.ride_payment_orders o on o.leg_id=l.id join private.ride_order_psp s on s.order_id=o.id and s.wallet=w.wallet
      where l.driver_id=w.driver_id and l.environment=w.environment and private.ride_method(l,'withdrawal') is not null) then return false; end if;
 update private.ride_withdrawals set sent=true,status='unknown' where id=p_key;
 return true;
end $$;

-- "available" is what can be withdrawn now, and "disputed" what waits for a decision. "review" tells that an order the
-- provider put under review keeps everything for now, the condition public.ride_request_withdrawal refuses.
create or replace function public.ride_order_desk(p_leg uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = '' as $$
declare u uuid:=auth.uid(); env text:=private.ride_env(); l public.ride_legs; methods jsonb:='[]'; receipt jsonb; items jsonb;
 pending jsonb:='[]'; own_benefits jsonb; own_orders jsonb; earnings jsonb; is_driver boolean:=false; is_operator boolean; terms jsonb; measured jsonb;
begin
 if not private.ride_active_user(u) then raise exception 'not_allowed'; end if;
 is_operator:=public.is_admin();
 if p_leg is not null then
   select * into l from public.ride_legs where id=p_leg and environment=env;
   if not found or (u is distinct from l.payer_id and u is distinct from l.driver_id and not is_operator and not exists(
     select from private.ride_payment_orders o where o.leg_id=p_leg and o.payer=u)) then return null; end if;
   is_driver:=l.driver_id=u;
   if u=l.payer_id then
     select coalesce(jsonb_agg(m order by m),'[]') into methods from unnest(array['card','cash','pix','tips','benefit']) m
       where private.ride_method(l,m) is not null and (m<>'cash' or l.status in ('requested','accepted','arriving'));
     select q.price_rules->(l.quote_seq::text) into terms from private.ride_quotes q where q.id=l.source_quote_id;
     select jsonb_build_object('minutes',greatest(0,floor(extract(epoch from (min(e.at)-a.arrived_at))/60)::int),
       'cents',greatest(0,floor(extract(epoch from (min(e.at)-a.arrived_at))/60)::integer-(terms->>'free_wait_minutes')::int)*(terms->>'wait_cents_per_minute')::int)
       into measured from private.ride_pickup_arrivals a join private.ride_events e on e.leg_id=a.leg_id and e.to_status='boarded'
       where a.leg_id=l.id and terms is not null group by a.arrived_at;
   end if;
 end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'leg_id',o.leg_id,'component',o.component,'method',o.method,
   'total',o.amount_cents,'extras',o.extras_cents,'commission',case when is_operator or o.payer=u then o.commission_cents end,'received',o.received_cents,
   'refunded',o.refunded_cents,'status',o.status,'mine',o.payer=u,'can_invite',o.payer=u and o.payer=plan.original_payer and o.component='fare'
     and o.method<>'cash' and o.status='open' and o.received_cents=0,'can_report_cash',l.driver_id=u and o.method='cash' and o.status='open' and l.status='completed',
   'invoice',case when o.payer=u and o.status='pending' then s.invoice end,
   'receipts',(select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'tendered',r.tendered_cents,'change',r.change_cents,'status',r.status)),'[]') from private.ride_cash_receipts r where r.order_id=o.id),
   'cases',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'amount',c.requested_cents,'status',c.status,'decision',c.decision,
      'reason',case when o.payer=u or is_operator then c.reason end)),'[]') from private.ride_order_cases c where c.order_id=o.id and (is_operator or o.payer=u)),
   'benefit',coalesce(b.applied_cents,0),'benefit_returned',coalesce(b.restored_cents,0)) order by o.created_at),'[]') into own_orders
 from private.ride_payment_orders o join private.ride_order_plans plan on plan.leg_id=o.leg_id and plan.environment=env
 left join private.ride_order_psp s on s.order_id=o.id left join private.ride_benefit_uses b on b.order_id=o.id
 where (p_leg is null and o.payer=u or p_leg=o.leg_id and (o.payer=u or is_operator or (is_driver and o.method='cash')));
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'cents',i.cents,'expires',i.expires_at,
   'status',case when i.status='pending' and i.expires_at<=now() then 'expired' else i.status end,'incoming',i.recipient=u) order by i.created_at desc),'[]')
 into pending from private.ride_share_invites i join private.ride_payment_orders o on o.id=i.source_order join private.ride_order_plans p on p.leg_id=o.leg_id
 where p.environment=env and (i.recipient=u or o.payer=u) and (p_leg is null or o.leg_id=p_leg);
 select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'source',b.source,'available',b.available_cents,'until',b.valid_until)),'[]') into own_benefits
 from private.ride_benefits b where b.owner_id=u and b.environment=env and b.available_cents>0 and b.valid_until>now();
 select jsonb_build_object('available',case when parked.review then 0 else greatest(0,private.ride_wallet_available(u,env)-private.ride_wallet_disputed(u,env)) end,
   'disputed',private.ride_wallet_disputed(u,env),'review',parked.review,'fee',t.fee_cents,'limit',t.limit_cents,
   'withdrawals',(select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'gross',w.gross_cents,'fee',w.fee_cents,'status',w.status) order by w.submitted_at desc),'[]')
   from private.ride_withdrawals w where w.driver_id=u and w.environment=env)) into earnings from private.ride_withdrawal_terms t
 cross join (select exists(select from private.ride_payment_orders o join public.ride_legs g on g.id=o.leg_id
   where g.driver_id=u and g.environment=env and o.status='review' and o.method<>'cash') review) parked
 where t.driver_id=u and t.environment=env and t.valid_until>now();
 return jsonb_build_object('environment',env,'methods',methods,'terms',terms,'wait',measured,'orders',own_orders,'invites',pending,'benefits',own_benefits,
   'wallet',earnings,'operator',is_operator,'has_plan',exists(select from private.ride_order_plans where leg_id=p_leg),
   'can_open',l.payer_id=u and l.status not in ('cancelled','unknown') and not exists(select from private.ride_financial_accounts where leg_id=l.id and settlement_source<>'unclaimed'));
end $$;

-- "driver_debt" is what the driver owes in the trip once the parts nobody paid are left out: the most that
-- public.admin_settle_ride_cash_commission receives. It receives less while the provider has not sent back the driver's part
-- of a refund.
create or replace function public.ride_order_statement(p_leg uuid)
returns jsonb
language sql
stable
security definer
set search_path = '' as $$
 select jsonb_build_object('gross',sum(o.amount_cents),'received',sum(o.received_cents),'refunded',sum(o.refunded_cents),
   'funded',coalesce(sum(b.applied_cents-b.restored_cents),0),'commission',max(fin.commission_cents),'driver_balance',max(fin.driver_balance_cents),
   'driver_debt',greatest(0,private.ride_unpaid_driver_share(p_leg,true)-max(fin.driver_balance_cents)),
   'receivable',max(fin.receivable_cents),'processor',max(fin.processing_cost_cents),'driver_paid',sum(o.driver_paid),'driver_recovered',sum(o.driver_returned),
   'cash_received',coalesce((select sum(r.tendered_cents-r.change_cents) from private.ride_cash_receipts r
       join private.ride_payment_orders c on c.id=r.order_id where c.leg_id=p_leg and r.status='confirmed'),0),
   'has_cash',exists(select from private.ride_cash_receipts r join private.ride_payment_orders c on c.id=r.order_id where c.leg_id=p_leg and r.status='confirmed'))
 from private.ride_payment_orders o join public.ride_legs l on l.id=o.leg_id and l.environment=private.ride_env()
 left join private.ride_benefit_uses b on b.order_id=o.id left join private.ride_financial_balances fin on fin.leg_id=l.id
 where l.id=p_leg and private.ride_active_user(auth.uid()) and (l.driver_id=auth.uid() or public.is_admin()) group by l.id
$$;

-- 6 ---------------------------------------------------------------------------
-- The driver, the passenger, who pays the trip and who pays a part of its fare. The second parameter is for the act a
-- server function sends in the name of an administrator.
create function private.refuse_own_ride(p_leg uuid, p_user uuid default auth.uid()) returns void language plpgsql stable security definer set search_path = '' as $$
begin
 if exists(select from public.ride_legs l join public.rides r on r.id=l.ride_id where l.id=p_leg and p_user in (l.driver_id,l.payer_id,r.passenger_id))
   or exists(select from private.ride_payment_orders o where o.leg_id=p_leg and o.payer=p_user) then
   raise exception 'not_allowed' using errcode='P0001'; end if;
end $$;
revoke all on function private.refuse_own_ride(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.admin_settle_ride_cash_commission(p_leg uuid, p_cents integer, p_reference text, p_key uuid)
returns uuid
language plpgsql
security definer
set search_path = '' as $$
declare e private.ride_cash_commission_receipts; balance bigint; o private.ride_payment_orders;
begin
 perform private.require_ride_finance_admin();
 perform private.refuse_own_ride(p_leg);
 perform 1 from private.ride_financial_accounts where leg_id=p_leg and environment=private.ride_env() and settlement_source='orders' for update;
 if not found or p_key is null or p_cents is null or p_cents<=0 or length(trim(coalesce(p_reference,''))) not between 1 and 160 then raise exception 'invalid_input'; end if;
 select * into e from private.ride_cash_commission_receipts where id=p_key;
 if found then
   if (e.leg_id,e.cents,e.bank_ref) is distinct from (p_leg,p_cents,trim(p_reference)) then raise exception 'ride_operation_conflict'; end if;
   return e.id;
 end if;
 select po.* into o from private.ride_payment_orders po where po.leg_id=p_leg and exists(select from private.ride_cash_receipts r where r.order_id=po.id and r.status='confirmed');
 select driver_balance_cents-private.ride_unpaid_driver_share(p_leg,true) into balance from private.ride_financial_balances where leg_id=p_leg;
 if o.id is null or p_cents> -balance or p_cents>o.commission_cents-coalesce((select sum(cents) from private.ride_cash_commission_receipts where leg_id=p_leg),0)
    then raise exception 'ride_financial_state'; end if;
 insert into private.ride_cash_commission_receipts values(p_key,p_leg,p_cents,trim(p_reference),auth.uid(),now());
 insert into private.ride_financial_events(leg_id,operation_id,kind,amount_cents,cash_delta,driver_delta,recorded_by)
 values(p_leg,p_key,'cash_commission_settled',p_cents,p_cents,p_cents,auth.uid());
 insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(o.id,'cash_commission_settled',p_key,auth.uid(),jsonb_build_object('cents',p_cents));
 return p_key;
end $$;

create or replace function public.admin_void_ride_cash_report(p_receipt uuid, p_reference text)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare r private.ride_cash_receipts; o private.ride_payment_orders;
begin
 perform private.require_ride_finance_admin();
 select rc.* into r from private.ride_cash_receipts rc join private.ride_payment_orders po on po.id=rc.order_id
 join private.ride_order_plans p on p.leg_id=po.leg_id and p.environment=private.ride_env() where rc.id=p_receipt;
 if not found or length(trim(coalesce(p_reference,''))) not between 1 and 160 then raise exception 'invalid_input'; end if;
 perform private.refuse_own_ride((select leg_id from private.ride_payment_orders where id=r.order_id));
 select * into strict o from private.ride_payment_orders where id=r.order_id for update;
 select * into strict r from private.ride_cash_receipts where id=p_receipt for update;
 if r.status='voided' then
   if not exists(select from private.ride_order_events where order_id=o.id and action='cash_voided' and operation_id=r.id
      and data->>'evidence'=trim(p_reference)) then raise exception 'ride_operation_conflict'; end if;
   return 'voided';
 end if;
 if r.status<>'contested' or o.status<>'review' or o.method<>'cash' then raise exception 'ride_financial_state'; end if;
 update private.ride_cash_receipts set status='voided' where id=r.id;
 update private.ride_payment_orders set status='open' where id=o.id;
 insert into private.ride_order_events(order_id,operation_id,action,actor,data) values(o.id,r.id,'cash_voided',auth.uid(),jsonb_build_object('evidence',trim(p_reference)));
 return 'voided';
end $$;

create or replace function public.admin_record_issuer_split_return(p_order uuid, p_cents integer, p_reference text, p_key uuid)
returns uuid
language plpgsql
security definer
set search_path = '' as $$
declare o private.ride_payment_orders; s private.ride_order_psp; d private.ride_issuer_decisions; r private.ride_issuer_returns; driver uuid;
begin
 perform private.require_ride_finance_admin();
 perform private.refuse_own_ride((select leg_id from private.ride_payment_orders where id=p_order));
 select * into o from private.ride_payment_orders where id=p_order for update;
 select * into s from private.ride_order_psp where order_id=p_order and environment=private.ride_env() for update;
 select * into d from private.ride_issuer_decisions where order_id=o.id and lost;
 if not found or s.order_id is null or p_key is null or p_cents is null or p_cents<=0 or length(trim(coalesce(p_reference,''))) not between 1 and 160 then raise exception 'ride_financial_state'; end if;
 select * into r from private.ride_issuer_returns where id=p_key;
 if found then
  if (r.order_id,r.cents,r.evidence_ref) is distinct from(o.id,p_cents,trim(p_reference)) then raise exception 'ride_operation_conflict'; end if;
  return p_key;
 end if;
 perform 1 from private.ride_financial_accounts where leg_id=o.leg_id for update;
 select driver_id into strict driver from public.ride_legs where id=o.leg_id;
 perform pg_advisory_xact_lock(hashtextextended('ride-wallet:'||s.environment||driver,0));
 if p_cents>least(o.driver_paid-o.driver_returned,s.reversed_cents-s.refunded_split_cents,
       (select -e.driver_delta from private.ride_financial_events e where e.leg_id=o.leg_id
         and e.kind='chargeback' and e.operation_id=md5('issuer-decision/'||o.id)::uuid)
       -coalesce((select sum(cents) from private.ride_issuer_returns where order_id=o.id),0))
     then raise exception 'ride_financial_mismatch'; end if;
 insert into private.ride_issuer_returns values(p_key,o.id,p_cents,trim(p_reference),auth.uid(),now());
 insert into private.ride_financial_events(leg_id,operation_id,kind,amount_cents,cash_delta,driver_delta,observed_driver_split_cents,recorded_by)
 values(o.leg_id,p_key,'payout_reversal',p_cents,p_cents,p_cents,p_cents,auth.uid());
 update private.ride_order_psp set refunded_split_cents=refunded_split_cents+p_cents where order_id=o.id;
 update private.ride_payment_orders set driver_returned=driver_returned+p_cents where id=o.id;
 insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(o.id,'issuer_return',p_key,auth.uid(),jsonb_build_object('cents',p_cents));
 return p_key;
end $$;

create or replace function public.admin_resolve_ride_issuer(p_order uuid, p_lost boolean, p_amount integer, p_extras integer, p_reference text)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare o private.ride_payment_orders; s private.ride_order_psp; d private.ride_issuer_decisions; op uuid; held uuid;
begin
 perform private.require_ride_finance_admin();
 perform private.refuse_own_ride((select leg_id from private.ride_payment_orders where id=p_order));
 select id into held from private.ride_order_cases where order_id=p_order and status in ('open','approved') for update;
 select * into o from private.ride_payment_orders where id=p_order for update;
 select * into s from private.ride_order_psp where order_id=p_order and environment=private.ride_env() for update;
 if not found or s.method<>'card' or s.payment_id is null or not exists(select from private.ride_order_provider_reviews
   where order_id=o.id and payment_id=s.payment_id and reason='card_chargeback') then raise exception 'ride_financial_state'; end if;
 select * into d from private.ride_issuer_decisions where order_id=o.id;
 if found then
   if (d.lost,d.cents,d.extras,d.evidence_ref) is distinct from (p_lost,p_amount,p_extras,trim(p_reference)) then raise exception 'ride_operation_conflict'; end if;
   return case when d.lost then 'debited' else 'released' end;
 end if;
 if p_lost is null or p_amount is null or p_extras is null or length(trim(coalesce(p_reference,''))) not between 1 and 160
   or (p_lost and (not s.captured or p_amount not between 1 and s.amount_cents-s.reversed_cents))
   or (not p_lost and (p_amount<>0 or p_extras<>0)) then raise exception 'ride_financial_state'; end if;
 -- A refund already sent to the provider must be booked or voided before the same money is debited.
 if p_lost and exists(select from private.ride_order_refunds x join private.ride_order_cases c on c.id=x.case_id
   where x.order_id=o.id and x.sent and x.voided_at is null and c.status='approved') then raise exception 'ride_operation_conflict'; end if;
 perform 1 from private.ride_financial_accounts where leg_id=o.leg_id for update;
 perform pg_advisory_xact_lock(hashtextextended('ride-wallet:'||s.environment||(select driver_id from public.ride_legs where id=o.leg_id),0));
 op:=md5('issuer-decision/'||o.id)::uuid;
 insert into private.ride_issuer_decisions values(o.id,p_lost,p_amount,p_extras,trim(p_reference),auth.uid(),now());
 if p_lost then
   perform private.ride_order_reverse(o.id,p_amount,p_extras,'issuer',op);
   update private.ride_order_psp set reversed_cents=reversed_cents+p_amount where order_id=o.id;
   -- The debit shrank what is left to refund, so an attempt reserved before it (unsent, per the guard above) is
   -- voided and must be reserved again against the new balance.
   perform private.ride_void_order_refund(held,'issuer:'||trim(p_reference));
   -- Only the case locked above may close, and only when the debit is exactly its approved amount.
   update private.ride_order_cases set status='settled' where id=held and status='approved' and requested_cents=p_amount;
 end if;
 -- A provider refund still parked for review keeps the order there after the issuer decision.
 update private.ride_payment_orders set status=case when private.ride_order_parked_refund(o.id) is not null then 'review'
   when s.captured then 'paid' else 'unknown' end where id=o.id;
 insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(o.id,'issuer_decision',op,auth.uid(),
   jsonb_build_object('lost',p_lost,'amount',p_amount,'extras',p_extras));
 return case when p_lost then 'debited' else 'released' end;
end $$;

-- A refund approved by another administrator is still prepared, declared as paid from another source, voided or matched with
-- what the provider already gave back: each of these acts moves the money of the trip, so the same person does none of them.
create or replace function public.ride_prepare_order_refund(p_case uuid, p_actor uuid, p_environment text, p_extras integer, p_evidence text)
returns jsonb
language plpgsql
security definer
set search_path = '' as $$
declare c private.ride_order_cases; o private.ride_payment_orders; s private.ride_order_psp; r private.ride_order_refunds; basis bigint; fee int; returned int;
begin
 if not private.ride_active_user(p_actor) or not exists(select from public.admins where user_id=p_actor)
   or p_environment is distinct from private.ride_env() or length(trim(coalesce(p_evidence,''))) not between 1 and 160 then raise exception 'not_allowed'; end if;
 select * into c from private.ride_order_cases where id=p_case for update;
 select * into o from private.ride_payment_orders where id=c.order_id for update;
 select * into s from private.ride_order_psp where order_id=o.id and environment=p_environment for update;
 if not found or not s.captured or s.payment_id is null then raise exception 'ride_financial_state'; end if;
 perform private.refuse_own_ride(o.leg_id,p_actor);
 select * into r from private.ride_order_refunds where case_id=p_case;
 if found and (r.sent or r.voided_at is null) then
  -- A voided attempt that reached the provider is final. One that never left it is reserved again below.
  if r.voided_at is not null then raise exception 'ride_financial_state'; end if;
  if (r.extras_cents,r.evidence_ref) is distinct from (p_extras,trim(p_evidence)) then raise exception 'ride_operation_conflict'; end if;
 else
  if c.status<>'approved' or c.requested_cents>s.amount_cents-s.reversed_cents or p_extras is null
    or p_extras not between 0 and least(c.requested_cents,o.extras_cents-o.refunded_extras)
    or c.requested_cents-p_extras>o.amount_cents-o.extras_cents-o.refunded_cents+o.refunded_extras then raise exception 'ride_financial_state'; end if;
  perform 1 from private.ride_financial_accounts where leg_id=o.leg_id for update;
  select sum(amount_cents-extras_cents-refunded_cents+refunded_extras) into basis from private.ride_payment_orders where leg_id=o.leg_id and component=o.component;
  fee:=case when exists(select from private.ride_payment_orders where leg_id=o.leg_id and component=o.component and commission_cents>0)
         then (basis/10-(basis-c.requested_cents+p_extras)/10)::int else 0 end;
  returned:=least(s.split_cents-s.refunded_split_cents,c.requested_cents-fee);
  insert into private.ride_order_refunds(case_id,order_id,amount_cents,target_cents,extras_cents,return_split_cents,recorded_by,evidence_ref)
   values(p_case,o.id,c.requested_cents,s.reversed_cents-private.ride_order_issuer_debit(o.id)+c.requested_cents,p_extras,returned,p_actor,trim(p_evidence))
   on conflict(case_id) do update set amount_cents=excluded.amount_cents,target_cents=excluded.target_cents,extras_cents=excluded.extras_cents,
     return_split_cents=excluded.return_split_cents,recorded_by=excluded.recorded_by,evidence_ref=excluded.evidence_ref,voided_at=null,void_ref=null returning * into r;
  insert into private.ride_order_refund_allocation values(o.id,r.target_cents,p_extras,trim(p_evidence))
   on conflict(order_id,cumulative_cents) do update set extras_cents=excluded.extras_cents,evidence_ref=excluded.evidence_ref;
  -- The row of a refund keeps the last attempt only: who prepared each one stays in the history of the order
  insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(o.id,'refund_prepared',gen_random_uuid(),p_actor,
    jsonb_build_object('case',p_case,'target',r.target_cents,'extras',p_extras,'evidence',trim(p_evidence)));
 end if;
 return jsonb_build_object('case_id',r.case_id,'order_id',o.id,'payment',s.payment_id,'amount',r.amount_cents,'target',r.target_cents,
   'split_return',r.return_split_cents,'wallet',s.wallet,'create',not r.sent and c.status='approved','method',s.method);
end $$;

create or replace function public.ride_refund_order_source(p_case uuid, p_origin text, p_extras integer, p_reference text)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare c private.ride_order_cases; o private.ride_payment_orders;
begin
 perform private.require_ride_finance_admin();
 select * into c from private.ride_order_cases where id=p_case for update;
 select po.* into o from private.ride_payment_orders po join private.ride_order_plans pl on pl.leg_id=po.leg_id and pl.environment=private.ride_env() where po.id=c.order_id for update of po;
 if not found or c.status not in ('approved','settled') or p_origin is null or p_origin not in ('benefit','cash')
   or length(trim(coalesce(p_reference,''))) not between 1 and 160 then raise exception 'ride_financial_state'; end if;
 perform private.refuse_own_ride(o.leg_id);
 -- A live provider attempt owns the case until it is booked or voided.
 if exists(select from private.ride_order_refunds where case_id=c.id and voided_at is null) then raise exception 'ride_operation_conflict'; end if;
 if c.status='settled' then
   if not exists(select from private.ride_order_events where order_id=o.id and operation_id=c.id and action='refund_evidence'
     and data=jsonb_build_object('origin',p_origin,'reference',trim(p_reference),'extras',p_extras)) then raise exception 'ride_operation_conflict'; end if;
   return c.status;
 end if;
 -- A provider refund parked for review already left this order: accept or clear it before paying from another source.
 if private.ride_order_parked_refund(o.id) is not null then raise exception 'ride_operation_conflict'; end if;
 perform private.ride_order_reverse(o.id,c.requested_cents,p_extras,p_origin,c.id);
 insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(o.id,'refund_evidence',c.id,auth.uid(),
   jsonb_build_object('origin',p_origin,'reference',trim(p_reference),'extras',p_extras));
 update private.ride_order_cases set status='settled' where id=c.id;
 return 'settled';
end $$;

create or replace function public.admin_void_order_refund(p_case uuid, p_reference text)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare c private.ride_order_cases; o private.ride_payment_orders; r private.ride_order_refunds; ref text:=trim(coalesce(p_reference,''));
begin
 perform private.require_ride_finance_admin();
 select * into c from private.ride_order_cases where id=p_case for update;
 select po.* into o from private.ride_payment_orders po join private.ride_order_plans pl on pl.leg_id=po.leg_id and pl.environment=private.ride_env() where po.id=c.order_id for update of po;
 perform private.refuse_own_ride(o.leg_id);
 select * into r from private.ride_order_refunds where case_id=c.id and order_id=o.id for update;
 if not found or length(ref) not between 1 and 160 then raise exception 'ride_financial_state'; end if;
 if r.voided_at is not null then
   if r.void_ref<>ref then raise exception 'ride_operation_conflict'; end if;
   return 'voided';
 end if;
 if c.status<>'approved' then raise exception 'ride_financial_state'; end if;
 perform private.ride_void_order_refund(c.id,ref);
 return 'voided';
end $$;

create or replace function public.admin_accept_provider_refund(p_order uuid, p_cumulative integer, p_extras integer, p_reference text)
returns uuid
language plpgsql
security definer
set search_path = '' as $$
declare c private.ride_order_cases; o private.ride_payment_orders; s private.ride_order_psp; r private.ride_order_refunds;
 ref text:=trim(coalesce(p_reference,'')); amount int;
begin
 perform private.require_ride_finance_admin();
 perform private.refuse_own_ride((select leg_id from private.ride_payment_orders where id=p_order));
 select * into c from private.ride_order_cases where order_id=p_order and status in ('open','approved') for update;
 select po.* into o from private.ride_payment_orders po join private.ride_order_plans pl on pl.leg_id=po.leg_id and pl.environment=private.ride_env() where po.id=p_order for update of po;
 select * into s from private.ride_order_psp where order_id=o.id and environment=private.ride_env() for update;
 if not found or p_cumulative is null or p_extras is null or length(ref) not between 1 and 160 then raise exception 'ride_financial_state'; end if;
 select * into r from private.ride_order_refunds where order_id=o.id and target_cents=p_cumulative and sent and voided_at is null;
 if found then
   if (r.extras_cents,r.evidence_ref) is distinct from (p_extras,ref) then raise exception 'ride_operation_conflict'; end if;
   return r.case_id;
 end if;
 amount:=p_cumulative-(s.reversed_cents-private.ride_order_issuer_debit(o.id));
 -- Only the latest parked provider total can be accepted, and only while the order still has that much to refund.
 if p_cumulative is distinct from private.ride_order_parked_refund(o.id)
    or amount>o.received_cents-o.refunded_cents+(case when s.captured then 0 else s.amount_cents end)
    or p_extras not between 0 and least(amount,o.extras_cents-o.refunded_extras)
    or amount-p_extras>o.amount_cents-o.extras_cents-o.refunded_cents+o.refunded_extras then raise exception 'ride_financial_state'; end if;
 select * into r from private.ride_order_refunds where case_id=c.id;
 -- A case this function opened for an older provider total is replaced, never left pending beside the new one.
 if c.status='approved' and c.requested_cents<>amount and c.id=md5('provider-refund/'||o.id||'/'||r.target_cents)::uuid then
   perform private.ride_void_order_refund(c.id,'superseded:'||ref);
   update private.ride_order_cases set status='declined',decision='Substituída por novo extrato do provedor' where id=c.id;
   c:=null;
 end if;
 if c.id is null then
   insert into private.ride_order_cases as k(id,order_id,payer_id,reason,requested_cents,status,decision,decided_by)
   values(md5('provider-refund/'||o.id||'/'||p_cumulative)::uuid,o.id,o.payer,'Devolução feita direto no provedor de pagamento',amount,'approved',
     'Conferida com o extrato do provedor',auth.uid())
   on conflict(id) do update set status='approved',requested_cents=excluded.requested_cents,decision=excluded.decision,decided_by=excluded.decided_by
     where k.status='declined' returning * into c;
   if c.id is null then raise exception 'ride_operation_conflict'; end if;
 -- The approved request of this exact amount is the one the provider already paid: its unsent or voided attempt is
 -- adopted. Any other pending case is decided first; an approval nothing was sent for can be withdrawn.
 elsif c.status<>'approved' or c.requested_cents<>amount or (r.sent and r.voided_at is null) then raise exception 'ride_operation_conflict';
 end if;
 insert into private.ride_order_refunds(case_id,order_id,amount_cents,target_cents,extras_cents,return_split_cents,sent,recorded_by,evidence_ref)
 values(c.id,o.id,amount,p_cumulative,p_extras,0,true,auth.uid(),ref)
 on conflict(case_id) do update set amount_cents=excluded.amount_cents,target_cents=excluded.target_cents,extras_cents=excluded.extras_cents,return_split_cents=0,
   sent=true,recorded_by=excluded.recorded_by,evidence_ref=excluded.evidence_ref,voided_at=null,void_ref=null;
 insert into private.ride_order_refund_allocation values(o.id,p_cumulative,p_extras,ref)
 on conflict(order_id,cumulative_cents) do update set extras_cents=excluded.extras_cents,evidence_ref=excluded.evidence_ref;
 insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(o.id,'provider_refund_accepted',
   md5('provider-accept/'||c.id||'/'||p_cumulative||'/'||ref)::uuid,auth.uid(),
   jsonb_build_object('case',c.id,'cumulative',p_cumulative,'extras',p_extras,'reference',ref)) on conflict do nothing;
 return c.id;
end $$;

-- The payout of a sponsored part follows rule 5 as well: what nobody paid yet is not money to send.
create or replace function public.admin_record_order_funding_payout(p_order uuid, p_cents integer, p_reference text, p_key uuid)
returns uuid
language plpgsql
security definer
set search_path = '' as $$
declare o private.ride_payment_orders; u private.ride_benefit_uses; old private.ride_funding_payouts; paid int; outstanding int;
begin
 perform private.require_ride_finance_admin();
 select ord.* into o from private.ride_payment_orders ord join private.ride_order_plans p on p.leg_id=ord.leg_id
   and p.environment=private.ride_env() where ord.id=p_order for update of ord;
 if not found or p_key is null or p_cents is null or p_cents<=0 or length(trim(coalesce(p_reference,''))) not between 1 and 160 then raise exception 'invalid_input'; end if;
 perform private.refuse_own_ride(o.leg_id);
 select * into old from private.ride_funding_payouts where id=p_key;
 if found then
  if (old.order_id,old.cents,old.reference) is distinct from (o.id,p_cents,trim(p_reference)) then raise exception 'ride_operation_conflict'; end if;
  return old.id;
 end if;
 select * into u from private.ride_benefit_uses where order_id=o.id;
 if not found or o.received_cents<>o.amount_cents or o.status<>'paid' or u.applied_cents=u.restored_cents
    or exists(select from private.ride_order_cases where order_id=o.id and status in ('open','approved')) then raise exception 'ride_financial_state'; end if;
 perform 1 from private.ride_financial_accounts where leg_id=o.leg_id for update;
 select coalesce(sum(cents),0) into paid from private.ride_funding_payouts where order_id=o.id;
 -- Proportional PSP allocation leaves the fractional residual with the sponsor.
 outstanding:=ceil((o.amount_cents-o.commission_cents)::numeric*(u.applied_cents-u.restored_cents)/o.amount_cents)::int-paid;
 if p_cents>outstanding or p_cents>(select driver_balance_cents-private.ride_unpaid_driver_share(o.leg_id,true) from private.ride_financial_balances where leg_id=o.leg_id) then raise exception 'ride_financial_state'; end if;
 insert into private.ride_funding_payouts values(p_key,o.id,trim(p_reference),p_cents,auth.uid(),now());
 insert into private.ride_financial_events(leg_id,operation_id,kind,amount_cents,cash_delta,driver_delta,recorded_by)
 values(o.leg_id,p_key,'payout',p_cents,-p_cents,-p_cents,auth.uid());
 insert into private.ride_order_events(order_id,action,operation_id,actor,data)
 values(o.id,'funding_payout',p_key,auth.uid(),jsonb_build_object('cents',p_cents));
 return p_key;
end $$;

-- Nobody of the company decides a held voucher, as before, and now neither does who drove or travelled.
create or replace function public.admin_resolve_ride_voucher_hold(p_leg uuid, p_action text, p_reference text, p_key uuid)
returns jsonb
language plpgsql
security definer
set search_path = '' as $$
declare me uuid:=auth.uid(); env text:=private.ride_env(); ref text:=trim(p_reference); h private.ride_voucher_holds; l public.ride_legs;
 g private.ride_voucher_grants; b private.ride_benefits; o private.ride_payment_orders; m text; was text; opened uuid; applied int; outcome jsonb;
 choice boolean:=false;
begin
 perform private.require_ride_finance_admin();
 if p_leg is null or p_key is null or p_action is null or p_action not in ('apply','return') or ref is null or length(ref) not between 1 and 160 then
   raise exception 'invalid_input'; end if;
 perform pg_advisory_xact_lock(hashtextextended(me::text||p_key::text,0));
 select * into h from private.ride_voucher_holds where resolution_key=p_key;
 if found then
   if (h.leg_id,h.resolution,h.reference,h.resolved_by) is distinct from (p_leg,case p_action when 'apply' then 'applied' else 'returned' end,ref,me) then
     raise exception 'idempotency_conflict'; end if;
   return h.result;
 end if;
 select * into l from public.ride_legs where id=p_leg and environment=env for update;
 if not found then raise exception 'ride_voucher_unavailable'; end if;
 select * into g from private.ride_voucher_grants where leg_id=l.id and member_id=l.payer_id;
 if not found then raise exception 'ride_voucher_unavailable'; end if;
 perform private.refuse_own_ride(l.id);
 if exists(select from private.ride_account_members where account_id=g.account_id and member_id=me and status='active') then
   raise exception 'not_allowed'; end if;
 perform private.ride_voucher_note_holds(env,l.id);
 select * into h from private.ride_voucher_holds where benefit_id=g.benefit_id and resolution is null for update;
 if not found then
   if exists(select from private.ride_voucher_holds where benefit_id=g.benefit_id) then raise exception 'ride_operation_conflict'; end if;
   raise exception 'ride_voucher_unavailable'; end if;
 if not private.ride_voucher_waiting(l.id,l.payer_id) then raise exception 'ride_voucher_unavailable'; end if;
 select * into strict b from private.ride_benefits where id=g.benefit_id for update;
 if p_action='apply' then
   if private.ride_method(l,'benefit') is null then raise exception 'ride_feature_disabled'; end if;
   -- The commitment kept the cents while the voucher was held: a new window spends nothing new.
   if b.valid_until<=now() then update private.ride_benefits set valid_until=now()+interval '30 days' where id=b.id; end if;
   select * into o from private.ride_payment_orders where leg_id=l.id and payer=l.payer_id and component='fare';
   -- The method of the difference is the payer's: without an order a partial voucher is only
   -- released, and the payer uses it from the leg (ride_redeem_voucher) with the method chosen.
   choice:=o.id is null and b.available_cents<l.fare_cents;
   if not choice then
     m:=coalesce(o.method,case when private.ride_method(l,'pix') is not null then 'pix' when private.ride_method(l,'card') is not null then 'card' end);
     if m is null or m='cash' then raise exception 'ride_feature_disabled'; end if;
     was:=current_setting('request.jwt.claim.sub',true);
     perform set_config('request.jwt.claim.sub',l.payer_id::text,true);
     opened:=public.ride_open_payment_order(l.id,m);
     perform set_config('request.jwt.claim.sub',coalesce(was,''),true);
     select u.applied_cents into applied from private.ride_benefit_uses u where u.benefit_id=b.id;
     if applied is null then raise exception 'ride_financial_state'; end if;
   end if;
 else
   update private.ride_benefits set available_cents=0 where id=b.id;
 end if;
 outcome:=jsonb_build_object('leg_id',l.id,'action',p_action,'reason',coalesce(private.ride_voucher_hold_reason(l,b.valid_until),h.reason),
   'cents',b.available_cents,'applied_cents',applied,'order_id',opened,'payer_choice',choice,'reference',ref);
 update private.ride_voucher_holds set resolution=case p_action when 'apply' then 'applied' else 'returned' end,resolution_key=p_key,reference=ref,
   resolved_by=me,resolved_at=now(),result=outcome where id=h.id;
 perform private.audit('ride.voucher_hold','ride_voucher_grants',b.id::text,outcome||jsonb_build_object('account',g.account_id,'program',g.program_id,'environment',env));
 return outcome;
end $$;

create or replace function public.admin_advance_ride_rental(p_booking uuid, p_action text, p_key uuid, p_cents integer default null, p_note text default null,
 p_licence_checked boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = '' as $$
declare v_env text:=private.ride_registry_admin(); v_uid uuid:=auth.uid(); b private.ride_rental_bookings; v_from text; v_to text;
 v_note text:=nullif(trim(p_note),''); v_data jsonb; v_prior jsonb;
begin
 if p_booking is null or p_key is null or p_action is null or p_action not in ('confirm','unavailable','pickup','return','return_deposit','close')
   or (p_cents is not null and p_cents not between 0 and 10000000) or (v_note is not null and length(v_note)>200) then raise exception 'invalid_input'; end if;
 v_data:=jsonb_build_object('cents',p_cents,'note',v_note,'licence_checked',p_licence_checked);
 perform pg_advisory_xact_lock(hashtextextended(v_uid::text||p_key::text,0));
 select * into b from private.ride_rental_bookings where id=p_booking and environment=v_env for update;
 -- Who rented the car leaves the steps of the contract, the damage and the deposit to another administrator.
 if not found or b.renter_id=v_uid then raise exception 'not_allowed'; end if;
 v_prior:=private.ride_rental_replay(v_uid,p_key,b.id,p_action,v_data);
 if v_prior is not null then return v_prior; end if;
 v_from:=b.state;
 v_to:=case p_action when 'confirm' then case when v_from='requested' then 'confirmed' end
   when 'unavailable' then case when v_from in ('requested','confirmed') then 'unavailable_at_pickup' end
   when 'pickup' then case when v_from='confirmed' then 'picked_up' end
   when 'return' then case when v_from='picked_up' then 'returned' end
   when 'return_deposit' then case when v_from in ('returned','damage_contested') then 'deposit_returned' end
   when 'close' then case when v_from in ('deposit_returned','unavailable_at_pickup') then 'closed' end end;
 if v_to is null then raise exception 'ride_rental_state_invalid'; end if;
 if p_action in ('confirm','pickup') then
   if exists(select from private.ride_rental_partners p where p.id=b.partner_id and (not p.enabled or p.valid_until<upper(b.period))) then
     raise exception 'offer_unavailable'; end if;
   perform private.require_ride_modality('rental',b.pickup_area,b.return_area,upper(b.period),lower(b.period));
 end if;
 if p_action in ('unavailable','pickup') and not private.ride_rental_at_pickup(b.period) then raise exception 'ride_rental_outside_pickup_window'; end if;
 if p_action='pickup' and p_licence_checked is not true then raise exception 'ride_rental_requirement_unmet'; end if;
 if p_action='return' and p_cents is null then raise exception 'invalid_input'; end if;
 if p_action='return' and p_cents>0 and v_note is null then raise exception 'invalid_input'; end if;
 if p_action='return_deposit' and (p_cents is null or p_cents>least(b.deposit_cents,b.damage_claim_cents)) then raise exception 'ride_rental_deposit_invalid'; end if;
 if p_action='return_deposit' and v_from='damage_contested' and v_note is null then raise exception 'invalid_input'; end if;
 update private.ride_rental_bookings set state=v_to,updated_at=now(),
   unavailable=unavailable or p_action='unavailable',
   damage_claim_cents=case when p_action='return' then p_cents else damage_claim_cents end,
   damage_note=case when p_action='return' then v_note else damage_note end,
   retained_cents=case when p_action='return_deposit' then p_cents else retained_cents end,
   returned_cents=case when p_action='return_deposit' then deposit_cents-p_cents else returned_cents end,
   resolution_note=case when p_action='return_deposit' then v_note else resolution_note end
 where id=b.id returning * into b;
 insert into private.ride_rental_events(booking_id,actor_id,operation_key,action,from_state,to_state,data) values(b.id,v_uid,p_key,p_action,v_from,v_to,v_data);
 perform private.audit('ride.rental_'||p_action,'ride_rental_bookings',b.id::text,jsonb_build_object('from',v_from,'to',v_to,'cents',p_cents,'environment',v_env));
 return private.ride_rental_booking_view(b);
end $$;

-- 7 ---------------------------------------------------------------------------
-- The decision of a refund, the confirmation of a cost and its payment follow rule 6 too.
create or replace function public.ride_decide_order_review(p_case uuid, p_approve boolean, p_reason text)
returns text
language plpgsql
security definer
set search_path = '' as $$
declare c private.ride_order_cases; target text;
begin
 perform private.require_ride_finance_admin();
 select rc.* into c from private.ride_order_cases rc join private.ride_payment_orders o on o.id=rc.order_id
 join private.ride_order_plans p on p.leg_id=o.leg_id and p.environment=private.ride_env() where rc.id=p_case for update of rc;
 if not found or p_approve is null or length(trim(coalesce(p_reason,''))) not between 1 and 500 then raise exception 'invalid_input'; end if;
 perform private.refuse_own_ride((select leg_id from private.ride_payment_orders where id=c.order_id));
 target:=case when p_approve then 'approved' else 'declined' end;
 if c.status='approved' and not p_approve then
   if exists(select from private.ride_order_refunds where case_id=c.id and sent and voided_at is null) then raise exception 'ride_operation_conflict'; end if;
   perform private.ride_void_order_refund(c.id,'declined:'||trim(p_reason));
   insert into private.ride_order_events(order_id,action,operation_id,actor,data) values(c.order_id,'approval_withdrawn',c.id,auth.uid(),
     jsonb_build_object('approval',c.decision,'approved_by',c.decided_by,'reason',trim(p_reason)));
 elsif c.status<>'open' then
   if c.status<>target or c.decision<>trim(p_reason) then raise exception 'ride_operation_conflict'; end if; return target;
 end if;
 update private.ride_order_cases set status=target,decision=trim(p_reason),decided_by=auth.uid() where id=c.id;
 perform private.audit('ride.refund_'||target,'ride_order_cases',c.id::text,jsonb_build_object('order',c.order_id,'cents',c.requested_cents,'environment',private.ride_env()));
 return target;
end $$;

create or replace function private.confirm_ride_cost(p_environment text, p_leg uuid, p_operation uuid, p_cost_cents integer, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = '' as $$
declare
  c private.ride_interruption_costs%rowtype;
begin
  perform private.require_ride_finance_admin();
  perform private.refuse_own_ride(p_leg);
  if p_operation is null or p_cost_cents is null or p_cost_cents<0 or p_reference is null
    or length(trim(p_reference)) not between 1 and 160 then raise exception 'invalid_input' using errcode='P0001'; end if;
  if not exists(select 1 from public.ride_legs l join private.ride_deployment d using(environment)
    where l.id=p_leg and l.status='cancelled' and d.environment=p_environment) then
    raise exception 'ride_financial_state' using errcode='P0001';
  end if;
  select * into c from private.ride_interruption_costs where leg_id=p_leg for update;
  if not found then raise exception 'not_found' using errcode='P0001'; end if;
  if p_environment='live' and coalesce(c.live_release_ref,private.ride_cost_release(p_leg)) is null then
    raise exception 'not_allowed' using errcode='P0001';
  elsif p_environment='simulation' and not exists(select 1 from private.ride_network where environment='simulation' and module_enabled) then
    raise exception 'not_allowed' using errcode='P0001';
  end if;
  if c.cost_cents is not null then
    if c.operation_id<>p_operation or c.cost_cents<>p_cost_cents or c.evidence_ref<>trim(p_reference) then
      raise exception 'ride_operation_conflict' using errcode='P0001';
    end if;
  else
    update private.ride_interruption_costs set live_release_ref=coalesce(c.live_release_ref,private.ride_cost_release(p_leg)),cost_cents=p_cost_cents,evidence_ref=trim(p_reference),operation_id=p_operation,
      reviewed_by=auth.uid(),reviewed_at=now() where leg_id=p_leg;
    perform private.audit('ride.cost_confirmed','ride_legs',p_leg::text,jsonb_build_object('cents',p_cost_cents,'reference',trim(p_reference),'environment',p_environment));
  end if;
  return private.ride_settlement_snapshot(p_leg);
end; $$;

create or replace function public.admin_record_ride_cost_disbursement(p_leg uuid, p_operation uuid, p_amount_cents integer, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = '' as $$
declare
  c private.ride_interruption_costs%rowtype;
  prior private.ride_cost_disbursements%rowtype;
  paid bigint;
  env text;
begin
  perform private.require_ride_finance_admin();
  perform private.refuse_own_ride(p_leg);
  if p_operation is null or p_amount_cents is null or p_amount_cents<=0 or p_reference is null
    or length(trim(p_reference)) not between 1 and 160 then raise exception 'invalid_input' using errcode='P0001'; end if;
  select l.environment into env from public.ride_legs l join private.ride_deployment d using(environment)
    where l.id=p_leg and l.status='cancelled';
  if not found then raise exception 'ride_financial_state' using errcode='P0001'; end if;
  select * into c from private.ride_interruption_costs where leg_id=p_leg for update;
  if not found or c.cost_cents is null then raise exception 'ride_financial_state' using errcode='P0001'; end if;
  if env='live' and c.live_release_ref is null then raise exception 'not_allowed' using errcode='P0001'; end if;
  select * into prior from private.ride_cost_disbursements where operation_id=p_operation;
  if found then
    if prior.leg_id<>p_leg or prior.amount_cents<>p_amount_cents or prior.payment_ref<>trim(p_reference) then
      raise exception 'ride_operation_conflict' using errcode='P0001'; end if;
  else
    select coalesce(sum(amount_cents),0) into paid from private.ride_cost_disbursements where leg_id=p_leg;
    if paid+p_amount_cents>c.cost_cents then raise exception 'ride_financial_state' using errcode='P0001'; end if;
    insert into private.ride_cost_disbursements(operation_id,leg_id,amount_cents,payment_ref,recorded_by)
      values(p_operation,p_leg,p_amount_cents,trim(p_reference),auth.uid());
    perform private.audit('ride.cost_paid','ride_legs',p_leg::text,jsonb_build_object('cents',p_amount_cents,'reference',trim(p_reference),'operation',p_operation,'environment',env));
  end if;
  return private.ride_settlement_snapshot(p_leg);
end; $$;

-- Who closed the observation. recorded_by keeps who opened it. Empty in the observations closed before this column.
alter table private.ride_pilot_entries add column closed_by uuid references private.ride_subjects(id);
comment on column private.ride_pilot_entries.closed_by is 'Administrator who closed the observation; null = still open, or closed before the author was recorded.';

create or replace function public.ride_close_observation(p_reference uuid, p_completed boolean, p_margin_cents integer, p_support_minutes integer)
returns void
language plpgsql
security definer
set search_path = '' as $$
declare e private.ride_pilot_entries;
begin
 perform private.require_admin();
 select * into e from private.ride_pilot_entries where id=p_reference and environment=private.ride_env() for update;
 if not found or p_completed is null or p_margin_cents is null or p_support_minutes is null or p_support_minutes<0 then raise exception 'invalid_input'; end if;
 if e.closed_at is not null then
  if (e.completed,e.margin_cents,e.support_minutes) is distinct from (p_completed,p_margin_cents,p_support_minutes) then raise exception 'observation_already_closed'; end if;
  return;
 end if;
 update private.ride_pilot_entries set closed_at=now(),closed_by=auth.uid(),completed=p_completed,margin_cents=p_margin_cents,support_minutes=p_support_minutes where id=e.id;
 perform private.audit('ride.observation_closed','ride_pilot_entries',e.id::text,
   jsonb_build_object('completed',p_completed,'margin_cents',p_margin_cents,'support_minutes',p_support_minutes,'environment',e.environment));
end $$;
