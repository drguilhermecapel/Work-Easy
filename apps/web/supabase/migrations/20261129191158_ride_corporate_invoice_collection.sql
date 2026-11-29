-- PAR-507: explicitly contracted, postpaid corporate invoices. An invoice remains
-- an immutable statement; its collection is a separate receivable, never another
-- ride order, driver payout or personal charge. Existing programs stay statement-only.
-- Linking a program requires that it has never issued a grant, under its row lock.
-- No live authorization, customer, program binding or payment is seeded here.

create table private.ride_org_billing_contracts (
 id uuid primary key, account_id uuid not null references private.ride_accounts(id) on delete cascade,
 environment text not null references private.ride_network(environment),
 customer text not null check(customer ~ '^cus_[A-Za-z0-9_-]{1,100}$'),
 contract_ref text not null check(length(trim(contract_ref)) between 1 and 160),
 fiscal_ref text not null check(length(trim(fiscal_ref)) between 1 and 160),
 psp_ref text not null check(length(trim(psp_ref)) between 1 and 160),
 evidence_ref text not null check(length(trim(evidence_ref)) between 1 and 160),
 due_days int not null check(due_days between 1 and 90),
 credit_limit_cents int not null check(credit_limit_cents between 1 and 100000000),
 valid_until timestamptz not null check(isfinite(valid_until)), enabled boolean not null,
 created_at timestamptz not null default now(), unique(account_id,contract_ref)
);
create index ride_org_billing_contracts_account on private.ride_org_billing_contracts(account_id);
create table private.ride_voucher_program_billing (
 program_id uuid primary key references private.ride_voucher_programs(id) on delete cascade,
 contract_id uuid not null references private.ride_org_billing_contracts(id)
);
create index ride_voucher_program_billing_contract on private.ride_voucher_program_billing(contract_id);
create table private.ride_voucher_billing (
 benefit_id uuid primary key references private.ride_voucher_grants(benefit_id),
 contract_id uuid not null references private.ride_org_billing_contracts(id),
 created_at timestamptz not null default now()
);
create index ride_voucher_billing_contract on private.ride_voucher_billing(contract_id);
create table private.ride_invoice_collections (
 invoice_id uuid primary key references private.ride_invoices(id),
 contract_id uuid not null references private.ride_org_billing_contracts(id),
 account_id uuid not null references private.ride_accounts(id), environment text not null,
 customer text not null check(customer ~ '^cus_[A-Za-z0-9_-]{1,100}$'),
 contract_ref text not null, fiscal_ref text not null, psp_ref text not null,
 statement_cents bigint not null, credit_before bigint not null check(credit_before>=0),
 credit_used bigint not null check(credit_used>=0), credit_after bigint not null check(credit_after>=0),
 amount_cents int not null check(amount_cents between 0 and 100000000),
 due_date date not null check(isfinite(due_date)),
 status text not null check(status in ('credit','ready','unknown','pending','settling','paid','refunded','cancelled','review')),
 sent boolean not null default false, payment_id text,
 received_cents int not null default 0, refunded_cents int not null default 0,
 fee_cents int not null default 0 check(fee_cents>=0), invoice_url text, review_reason text,
 created_by uuid not null, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(environment,payment_id),
 check(received_cents between 0 and amount_cents and refunded_cents between 0 and received_cents),
 check(credit_used=least(credit_before,greatest(statement_cents,0))),
 check(amount_cents=greatest(statement_cents-credit_before,0)),
 check(credit_after=greatest(credit_before-statement_cents,0)),
 check((amount_cents=0)=(status='credit'))
);
create index ride_invoice_collections_contract on private.ride_invoice_collections(contract_id);
create table private.ride_invoice_collection_events (
 id bigint generated always as identity primary key,
 invoice_id uuid not null references private.ride_invoice_collections(invoice_id),
 payment_id text, status text not null, received_cents int not null, refunded_cents int not null,
 fee_cents int not null, reason text, at timestamptz not null default now()
);
do $$ declare t text; begin
 foreach t in array array['ride_org_billing_contracts','ride_voucher_program_billing','ride_voucher_billing',
   'ride_invoice_collections','ride_invoice_collection_events'] loop
   execute format('alter table private.%I enable row level security',t);
   execute format('revoke all on private.%I from public,anon,authenticated,service_role',t);
 end loop;
end $$;

-- The same program lock used by voucher reservation closes the bind/reserve race.
create function private.guard_ride_program_billing() returns trigger language plpgsql security definer set search_path='' as $$
declare v uuid:=case when tg_op='DELETE' then old.program_id else new.program_id end; p private.ride_voucher_programs;
 c private.ride_org_billing_contracts;
begin
 select * into p from private.ride_voucher_programs where id=v for update;
 if not found and tg_op='DELETE' then return old; end if;
 if not found then raise exception 'invalid_input'; end if;
 if tg_op='UPDATE' and (new.program_id,new.contract_id) is not distinct from (old.program_id,old.contract_id) then return new; end if;
 if exists(select from private.ride_voucher_grants g where g.program_id=v) then raise exception 'ride_invoice_program_frozen'; end if;
 if tg_op='DELETE' then return old; end if;
 select * into strict c from private.ride_org_billing_contracts where id=new.contract_id;
 if p.account_id<>c.account_id or p.environment<>c.environment or trim(p.funding_ref)<>c.contract_ref then
   raise exception 'ride_invoice_contract_required'; end if;
 return new;
end $$;
create trigger ride_program_billing_guard before insert or update or delete on private.ride_voucher_program_billing
 for each row execute function private.guard_ride_program_billing();
create function private.guard_ride_billing_program_ref() returns trigger language plpgsql set search_path='' as $$
begin
 if (new.account_id,new.environment,new.funding_ref) is distinct from (old.account_id,old.environment,old.funding_ref)
   and exists(select from private.ride_voucher_program_billing b where b.program_id=old.id) then
   raise exception 'ride_invoice_program_frozen'; end if;
 return new;
end $$;
create trigger ride_billing_program_ref_guard before update on private.ride_voucher_programs
 for each row execute function private.guard_ride_billing_program_ref();
create function private.guard_ride_billing_contract() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
   -- Only the erasure of an unused parent account may remove its configuration.
   -- Financial references keep used contracts through their foreign keys.
   if not exists(select from private.ride_accounts where id=old.account_id) then return old; end if;
   raise exception 'not_allowed';
 end if;
 if (new.id,new.account_id,new.environment,new.customer,new.contract_ref,new.fiscal_ref,new.psp_ref,new.due_days,new.created_at)
   is distinct from (old.id,old.account_id,old.environment,old.customer,old.contract_ref,old.fiscal_ref,old.psp_ref,old.due_days,old.created_at)
   and exists(select from private.ride_voucher_billing b where b.contract_id=old.id) then raise exception 'ride_invoice_contract_frozen'; end if;
 return new;
end $$;
create trigger ride_billing_contract_guard before update or delete on private.ride_org_billing_contracts
 for each row execute function private.guard_ride_billing_contract();
create function private.guard_ride_invoice_collection() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'not_allowed'; end if;
 if (new.invoice_id,new.contract_id,new.account_id,new.environment,new.customer,new.contract_ref,new.fiscal_ref,new.psp_ref,
     new.statement_cents,new.credit_before,new.credit_used,new.credit_after,new.amount_cents,new.due_date,new.created_by,new.created_at)
   is distinct from (old.invoice_id,old.contract_id,old.account_id,old.environment,old.customer,old.contract_ref,old.fiscal_ref,old.psp_ref,
     old.statement_cents,old.credit_before,old.credit_used,old.credit_after,old.amount_cents,old.due_date,old.created_by,old.created_at)
   or (old.payment_id is not null and new.payment_id is distinct from old.payment_id)
   or new.received_cents<old.received_cents or new.refunded_cents<old.refunded_cents or (old.sent and not new.sent) then
   raise exception 'ride_financial_mismatch'; end if;
 return new;
end $$;
create trigger ride_invoice_collection_guard before update or delete on private.ride_invoice_collections
 for each row execute function private.guard_ride_invoice_collection();
create trigger ride_invoice_collection_events_frozen before update or delete on private.ride_invoice_collection_events
 for each row execute function private.guard_ride_activation_stop();
create trigger ride_voucher_billing_frozen before update or delete on private.ride_voucher_billing
 for each row execute function private.guard_ride_activation_stop();

-- Exposure includes held vouchers, even after their redemption window, and is
-- reduced only by real benefit returns, accepted credits, or received company cash.
create function private.ride_org_billing_exposure(p_contract uuid) returns bigint language sql stable security definer set search_path='' as $$
 select greatest(0,
  coalesce((select sum(case when u.order_id is not null then u.applied_cents-u.restored_cents
     when l.status='cancelled' or exists(select from private.ride_voucher_holds h where h.benefit_id=g.benefit_id and h.resolution='returned') then 0
     else g.granted_cents end)
   from private.ride_voucher_billing x join private.ride_voucher_grants g using(benefit_id)
   join public.ride_legs l on l.id=g.leg_id left join private.ride_benefit_uses u on u.benefit_id=g.benefit_id where x.contract_id=p_contract),0)
  -coalesce((select sum(d.credit_cents) from private.ride_invoice_disputes d join private.ride_invoice_lines l on l.id=d.line_id
    join private.ride_voucher_grants g on g.leg_id=l.leg_id join private.ride_voucher_billing x using(benefit_id)
    where x.contract_id=p_contract and d.status='accepted'),0)
  -coalesce((select sum(c.received_cents-c.refunded_cents) from private.ride_invoice_collections c where c.contract_id=p_contract),0))::bigint
$$;
create function private.freeze_ride_voucher_billing() returns trigger language plpgsql security definer set search_path='' as $$
declare c private.ride_org_billing_contracts;
begin
 select x.* into c from private.ride_org_billing_contracts x join private.ride_voucher_program_billing b on b.contract_id=x.id
  where b.program_id=new.program_id for update of x;
 if not found then return null; end if;
 if not c.enabled or c.valid_until<=now() or c.environment<>private.ride_env()
   or exists(select from private.ride_invoice_collections s where s.contract_id=c.id and (s.refunded_cents>0 or s.status='review'))
   or c.valid_until<(select upper(l.slot) from public.ride_legs l where l.id=new.leg_id)
   or not exists(select from private.ride_accounts a where a.id=c.account_id and private.ride_account_verified(a)) then
   raise exception 'ride_invoice_contract_required'; end if;
 if private.ride_org_billing_exposure(c.id)+new.granted_cents>c.credit_limit_cents then raise exception 'ride_invoice_credit_limit'; end if;
 insert into private.ride_voucher_billing(benefit_id,contract_id) values(new.benefit_id,c.id);
 return null;
end $$;
create trigger ride_voucher_billing_freeze after insert on private.ride_voucher_grants
 for each row execute function private.freeze_ride_voucher_billing();

-- Live activation uses the existing proposal/approval/stop audit trail.
insert into private.ride_activation_domains(domain,label,position) values('org_billing','Cobrança de empresas',100);
create function private.ride_billing_target(p jsonb,p_extra text[] default '{}') returns jsonb language plpgsql immutable set search_path='' as $$
declare v_id uuid; v_account uuid;
begin
 if jsonb_typeof(p) is distinct from 'object' or exists(select from jsonb_object_keys(p) k where k not in ('id','account_id') and k<>all(p_extra)) then
   raise exception 'invalid_input'; end if;
 begin v_id:=(p->>'id')::uuid; v_account:=(p->>'account_id')::uuid; exception when others then raise exception 'invalid_input'; end;
 if v_id is null or v_account is null then raise exception 'invalid_input'; end if;
 return jsonb_build_object('id',v_id,'account_id',v_account);
end $$;
create function private.ride_billing_state(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',c.id,'account_id',c.account_id,'customer',c.customer,'contract_ref',c.contract_ref,
  'fiscal_ref',c.fiscal_ref,'psp_ref',c.psp_ref,'evidence_ref',c.evidence_ref,'due_days',c.due_days,
  'credit_limit_cents',c.credit_limit_cents,'enabled',c.enabled,'valid_until',private.ride_activation_ts(c.valid_until),
  'programs',coalesce((select jsonb_agg(b.program_id order by b.program_id) from private.ride_voucher_program_billing b where b.contract_id=c.id),'[]'::jsonb))
 from private.ride_org_billing_contracts c where c.id=p_id
$$;
create function private.ride_activation_check_org_billing(p jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare t jsonb:=private.ride_billing_target(p->'target'); x jsonb:=p->'payload'; a private.ride_accounts;
 c private.ride_org_billing_contracts; v_days int; v_limit int; v_programs uuid[]; v_after jsonb;
begin
 if exists(select from jsonb_object_keys(x) k where k not in ('customer','contract_ref','fiscal_ref','psp_ref','due_days','credit_limit_cents','programs'))
   or jsonb_typeof(x->'customer') is distinct from 'string' or trim(x->>'customer') !~ '^cus_[A-Za-z0-9_-]{1,100}$'
   or jsonb_typeof(x->'programs') is distinct from 'array' or jsonb_array_length(x->'programs') not between 1 and 50
   or jsonb_typeof(x->'due_days') is distinct from 'number' or jsonb_typeof(x->'credit_limit_cents') is distinct from 'number'
   or (x->>'due_days') !~ '^[0-9]+$' or (x->>'credit_limit_cents') !~ '^[0-9]+$' then raise exception 'invalid_input'; end if;
 begin
  v_days:=(x->>'due_days')::int; v_limit:=(x->>'credit_limit_cents')::int;
  select array_agg(v::uuid order by v::uuid) into v_programs from jsonb_array_elements_text(x->'programs') v;
 exception when others then raise exception 'invalid_input'; end;
 if v_days not between 1 and 90 or v_limit not between 1 and 100000000
   or cardinality(v_programs)<>(select count(distinct v) from unnest(v_programs) v) then raise exception 'invalid_input'; end if;
 perform private.ride_activation_evidence(array[trim(x->>'contract_ref'),trim(x->>'fiscal_ref'),trim(x->>'psp_ref')],(p->>'valid_until')::timestamptz);
 select * into a from private.ride_accounts where id=(t->>'account_id')::uuid and kind='organization' and environment='live';
 if not found or not private.ride_account_verified(a) then raise exception 'ride_invoice_contract_required'; end if;
 select * into c from private.ride_org_billing_contracts where id=(t->>'id')::uuid;
 if found and (c.account_id<>a.id or c.environment<>'live') then raise exception 'invalid_input'; end if;
 if exists(select from private.ride_voucher_billing b where b.contract_id=c.id)
   and (c.customer,c.contract_ref,c.fiscal_ref,c.psp_ref,c.due_days) is distinct from
     (trim(x->>'customer'),trim(x->>'contract_ref'),trim(x->>'fiscal_ref'),trim(x->>'psp_ref'),v_days) then
   raise exception 'ride_invoice_contract_frozen'; end if;
 if (select count(*) from private.ride_voucher_programs v where v.id=any(v_programs) and v.account_id=a.id and v.environment='live'
     and trim(v.funding_ref)=trim(x->>'contract_ref'))<>cardinality(v_programs) then raise exception 'ride_invoice_contract_required'; end if;
 if exists(select from private.ride_voucher_programs v where v.id=any(v_programs)
     and not exists(select from private.ride_voucher_program_billing b where b.program_id=v.id and b.contract_id=(t->>'id')::uuid)
     and exists(select from private.ride_voucher_grants g where g.program_id=v.id))
   or exists(select from private.ride_voucher_program_billing b where b.contract_id=c.id and not b.program_id=any(v_programs)
     and exists(select from private.ride_voucher_grants g where g.program_id=b.program_id)) then raise exception 'ride_invoice_program_frozen'; end if;
 if v_limit<private.ride_org_billing_exposure(c.id) then raise exception 'ride_invoice_credit_limit'; end if;
 x:=jsonb_build_object('customer',trim(x->>'customer'),'contract_ref',trim(x->>'contract_ref'),'fiscal_ref',trim(x->>'fiscal_ref'),
   'psp_ref',trim(x->>'psp_ref'),'due_days',v_days,'credit_limit_cents',v_limit,'programs',to_jsonb(v_programs));
 v_after:=t||x||jsonb_build_object('enabled',true,'evidence_ref',p->>'evidence_ref','valid_until',p->>'valid_until');
 return jsonb_build_object('target',t,'payload',x,'after',v_after);
end $$;
create function private.ride_activation_state_org_billing(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select private.ride_billing_state((p->'target'->>'id')::uuid)
$$;
create function private.ride_activation_apply_org_billing(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=p->'target'; x jsonb:=p->'payload'; v_programs uuid[]; c jsonb;
begin
 select array_agg(v::uuid order by v::uuid) into v_programs from jsonb_array_elements_text(x->'programs') v;
 -- Matches account -> program in the existing program editor; NO KEY UPDATE
 -- remains compatible with the grant's foreign-key reference to this account.
 perform from private.ride_accounts where id=(t->>'account_id')::uuid for no key update;
 -- Program -> contract is also the reservation order; approval rechecks after locking.
 perform from private.ride_voucher_programs v where v.id=any(v_programs)
   or exists(select from private.ride_voucher_program_billing b where b.program_id=v.id and b.contract_id=(t->>'id')::uuid)
   order by v.id for update;
 perform from private.ride_org_billing_contracts where id=(t->>'id')::uuid for update;
 c:=private.ride_activation_check_org_billing(p);
 if c->'after' is distinct from p->'after' then raise exception 'ride_activation_stale'; end if;
 insert into private.ride_org_billing_contracts(id,account_id,environment,customer,contract_ref,fiscal_ref,psp_ref,evidence_ref,due_days,credit_limit_cents,valid_until,enabled)
 values((t->>'id')::uuid,(t->>'account_id')::uuid,'live',x->>'customer',x->>'contract_ref',x->>'fiscal_ref',x->>'psp_ref',p->>'evidence_ref',
   (x->>'due_days')::int,(x->>'credit_limit_cents')::int,(p->>'valid_until')::timestamptz,true)
 on conflict(id) do update set customer=excluded.customer,contract_ref=excluded.contract_ref,fiscal_ref=excluded.fiscal_ref,psp_ref=excluded.psp_ref,
   evidence_ref=excluded.evidence_ref,due_days=excluded.due_days,credit_limit_cents=excluded.credit_limit_cents,valid_until=excluded.valid_until,enabled=true;
 delete from private.ride_voucher_program_billing where contract_id=(t->>'id')::uuid and not program_id=any(v_programs);
 insert into private.ride_voucher_program_billing(program_id,contract_id) select v,(t->>'id')::uuid from unnest(v_programs) v
 on conflict(program_id) do update set contract_id=excluded.contract_id;
 return private.ride_billing_state((t->>'id')::uuid);
end $$;
create function private.ride_activation_disable_org_billing(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t jsonb:=private.ride_billing_target(p->'target',array['until']); cut timestamptz:=private.ride_activation_cut(p->'target'); b jsonb; a jsonb;
begin
 perform from private.ride_org_billing_contracts where id=(t->>'id')::uuid and account_id=(t->>'account_id')::uuid and environment='live' for update;
 if not found then raise exception 'ride_activation_not_found'; end if;
 b:=private.ride_billing_state((t->>'id')::uuid);
 if p->'target' ? 'until' then
   update private.ride_org_billing_contracts set valid_until=least(valid_until,cut) where id=(t->>'id')::uuid;
 else update private.ride_org_billing_contracts set enabled=false where id=(t->>'id')::uuid; end if;
 a:=private.ride_billing_state((t->>'id')::uuid);
 return jsonb_build_object('target',t,'before',b,'after',a);
end $$;
create function private.ride_activation_live_org_billing(p jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('contracts',coalesce((select jsonb_agg(private.ride_billing_state(c.id)||jsonb_build_object('account_name',a.name)
    order by a.name,c.created_at) from private.ride_org_billing_contracts c join private.ride_accounts a on a.id=c.account_id where c.environment='live'),'[]'::jsonb),
  'organizations',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'verified',private.ride_account_verified(a),
    'programs',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'funding_ref',v.funding_ref,'contract_id',b.contract_id,
      'used',exists(select from private.ride_voucher_grants g where g.program_id=v.id)) order by v.label,v.id)
      from private.ride_voucher_programs v left join private.ride_voucher_program_billing b on b.program_id=v.id where v.account_id=a.id),'[]'::jsonb)) order by a.name,a.id)
    from private.ride_accounts a where a.kind='organization' and a.environment='live' and a.status='active'),'[]'::jsonb))
$$;

-- A statement is collectable only when every billable line was reserved against
-- the same postpaid contract. Unbound legacy/prepaid lines never become a bill.
create function private.ride_invoice_billing_contract(p_invoice uuid) returns uuid language sql stable security definer set search_path='' as $$
 select case when count(*)>0 and count(b.contract_id)=count(*) and count(distinct b.contract_id)=1 then min(b.contract_id::text)::uuid end
 from private.ride_invoice_lines l left join private.ride_voucher_grants g on g.leg_id=l.leg_id
 left join private.ride_voucher_billing b on b.benefit_id=g.benefit_id where l.invoice_id=p_invoice and l.billable
$$;
create function private.ride_invoice_collection_allowed(p_contract uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select c.enabled and c.valid_until>now() and private.ride_account_verified(a)
   and not exists(select from private.ride_invoice_collections s where s.contract_id=c.id and (s.refunded_cents>0 or s.status='review'))
   and c.environment=private.ride_env() and private.ride_party_allowed(c.environment,'invoice',null,null,now())
   and n.module_enabled and (c.environment='simulation' or (n.monetization_enabled and (n.release_until is null or n.release_until>now())
     and exists(select from private.ride_live_finance_release f where f.enabled and f.until_at>now())))
 from private.ride_org_billing_contracts c join private.ride_accounts a on a.id=c.account_id
 join private.ride_network n on n.environment=c.environment where c.id=p_contract),false)
$$;
create function private.ride_invoice_collection_view(p_invoice uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when c.invoice_id is null then jsonb_build_object('status',case when private.ride_invoice_billing_contract(p_invoice) is null then 'statement_only' else 'available' end,
    'can_prepare',private.ride_invoice_collection_allowed(private.ride_invoice_billing_contract(p_invoice)),
    'finance_review',exists(select from private.ride_invoice_collections s where s.contract_id=private.ride_invoice_billing_contract(p_invoice)
      and (s.refunded_cents>0 or s.status='review')))
 else jsonb_build_object('status',c.status,'amount_cents',c.amount_cents,'statement_cents',c.statement_cents,
   'credit_used',c.credit_used,'credit_remaining',c.credit_after,'received_cents',c.received_cents,'refunded_cents',c.refunded_cents,
   'fee_cents',c.fee_cents,'due_date',c.due_date,'contract_ref',c.contract_ref,'review_reason',c.review_reason,
   'finance_review',exists(select from private.ride_invoice_collections s where s.contract_id=c.contract_id and (s.refunded_cents>0 or s.status='review')),
   'invoice_url',case when c.status='pending' and c.refunded_cents=0 then c.invoice_url end,
   'can_prepare',c.amount_cents>0 and (c.sent or private.ride_invoice_collection_allowed(c.contract_id))) end
 from (select p_invoice as id) x left join private.ride_invoice_collections c on c.invoice_id=x.id
$$;
-- Only the same active company roles that read its invoice may open a payment.
create function private.require_ride_invoice_actor(p_invoice uuid,p_user uuid,p_env text) returns private.ride_invoices
language plpgsql stable security definer set search_path='' as $$
declare i private.ride_invoices;
begin
 if p_env is distinct from private.ride_env() or not private.ride_active_user(p_user) then raise exception 'not_allowed'; end if;
 select x.* into i from private.ride_invoices x join private.ride_accounts a on a.id=x.account_id and a.status='active'
 join private.ride_account_members m on m.account_id=a.id and m.member_id=p_user and m.status='active' and m.role in ('admin','manager')
 where x.id=p_invoice and x.environment=p_env and x.status='closed';
 if not found then raise exception 'not_allowed'; end if;
 return i;
end $$;
create function private.open_ride_invoice_collection(p_invoice uuid,p_user uuid,p_env text) returns private.ride_invoice_collections
language plpgsql security definer set search_path='' as $$
declare i private.ride_invoices:=private.require_ride_invoice_actor(p_invoice,p_user,p_env); c private.ride_org_billing_contracts;
 s private.ride_invoice_collections; credit bigint:=0; v_contract uuid;
begin
 v_contract:=private.ride_invoice_billing_contract(i.id);
 if v_contract is null then raise exception 'ride_invoice_contract_required'; end if;
 select * into strict c from private.ride_org_billing_contracts where id=v_contract for update;
 select * into s from private.ride_invoice_collections where invoice_id=i.id;
 if found then return s; end if;
 if not private.ride_invoice_collection_allowed(c.id) then raise exception 'ride_invoice_contract_required'; end if;
 -- Every prior statement of this contract is processed first, including credits.
 if exists(select from private.ride_invoices x where x.account_id=i.account_id and x.month<i.month and x.status='closed'
     and private.ride_invoice_billing_contract(x.id)=c.id and not exists(select from private.ride_invoice_collections z where z.invoice_id=x.id))
   or exists(select from private.ride_invoice_collections z join private.ride_invoices x on x.id=z.invoice_id
     where z.contract_id=c.id and x.month>i.month) then raise exception 'ride_invoice_period_order'; end if;
 select z.credit_after into credit from private.ride_invoice_collections z join private.ride_invoices x on x.id=z.invoice_id
   where z.contract_id=c.id order by x.month desc limit 1;
 credit:=coalesce(credit,0);
 if greatest(i.total_cents-credit,0)>100000000 then raise exception 'ride_invoice_credit_limit'; end if;
 insert into private.ride_invoice_collections(invoice_id,contract_id,account_id,environment,customer,contract_ref,fiscal_ref,psp_ref,
   statement_cents,credit_before,credit_used,credit_after,amount_cents,due_date,status,created_by)
 values(i.id,c.id,i.account_id,i.environment,c.customer,c.contract_ref,c.fiscal_ref,c.psp_ref,i.total_cents,credit,
   least(credit,greatest(i.total_cents,0)),greatest(credit-i.total_cents,0),greatest(i.total_cents-credit,0),private.sp_date(now())+c.due_days,
   case when i.total_cents<=credit then 'credit' else 'ready' end,p_user) returning * into s;
 perform private.audit('ride.invoice_collection_open','ride_invoice_collections',i.id::text,
   jsonb_build_object('contract',c.id,'amount',s.amount_cents,'credit_used',s.credit_used,'credit_remaining',s.credit_after,'environment',p_env));
 return s;
end $$;
create function public.ride_open_invoice_payment(p_invoice uuid) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform private.open_ride_invoice_collection(p_invoice,auth.uid(),private.ride_env());
 return private.ride_invoice_collection_view(p_invoice);
end $$;
-- Finance can locate an old obligation by its exact statement reference. This
-- projection carries no passenger identity, route, personal top-up or API secret.
create function public.admin_ride_invoice_collection(p_invoice uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s private.ride_invoice_collections; i private.ride_invoices;
begin
 perform private.require_ride_finance_admin();
 select * into i from private.ride_invoices where id=p_invoice and environment=private.ride_env() and status='closed';
 if not found then raise exception 'not_allowed'; end if;
 select * into s from private.ride_invoice_collections where invoice_id=i.id;
 return private.ride_invoice_collection_view(i.id)||jsonb_build_object('invoice_id',i.id,'month',i.month,'statement_cents',i.total_cents,
   'account_name',(select a.name from private.ride_accounts a where a.id=i.account_id),'payment_id',s.payment_id);
end $$;
alter function public.ride_invoice(uuid) rename to ride_invoice_before_collection;
create function public.ride_invoice(p_invoice uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 return public.ride_invoice_before_collection(p_invoice)||jsonb_build_object('payment',private.ride_invoice_collection_view(p_invoice));
end $$;

-- PSP bridge, service role only. IDs in the bridge are invoice IDs, never leg IDs.
create function private.ride_invoice_provider_intent(p_invoice uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('leg_id',c.invoice_id,'customer',c.customer,'amount_cents',c.amount_cents,'payment_id',c.payment_id,
   'due_date',c.due_date,'method','PIX','create',not c.sent and c.status='ready' and private.ride_invoice_collection_allowed(c.contract_id))
 from private.ride_invoice_collections c where c.invoice_id=p_invoice and c.environment=private.ride_env() and c.amount_cents>0
$$;
create function public.ride_prepare_invoice_payment(p_invoice uuid,p_user uuid,p_environment text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s private.ride_invoice_collections:=private.open_ride_invoice_collection(p_invoice,p_user,p_environment);
begin
 if s.amount_cents=0 then raise exception 'ride_invoice_no_payment'; end if;
 return private.ride_invoice_provider_intent(p_invoice);
end $$;
create function public.ride_find_invoice_payment(p_invoice uuid,p_environment text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_environment is distinct from private.ride_env() then raise exception 'not_allowed'; end if;
 return private.ride_invoice_provider_intent(p_invoice);
end $$;
create function public.ride_claim_invoice_send(p_invoice uuid,p_environment text) returns boolean
language plpgsql security definer set search_path='' as $$
declare s private.ride_invoice_collections;
begin
 if p_environment is distinct from private.ride_env() then raise exception 'not_allowed'; end if;
 -- Contract -> collection is also the prepare/observe order; the lease is permanent.
 perform from private.ride_org_billing_contracts c join private.ride_invoice_collections x on x.contract_id=c.id where x.invoice_id=p_invoice for update of c;
 select * into s from private.ride_invoice_collections where invoice_id=p_invoice and environment=p_environment for update;
 if not found or s.sent or s.status<>'ready' or not private.ride_invoice_collection_allowed(s.contract_id) then return false; end if;
 update private.ride_invoice_collections set sent=true,status='unknown',updated_at=now() where invoice_id=p_invoice;
 return true;
end $$;
create function public.ride_observe_invoice_payment(p_invoice uuid,p_environment text,p_fact jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s private.ride_invoice_collections; payment text:=p_fact->>'payment'; state text:=p_fact->>'status';
 v_refunded int; v_fee int; v_received int; reason text; v_url text:=p_fact->>'invoice'; v_prefix text;
begin
 if p_environment is distinct from private.ride_env() then raise exception 'not_allowed'; end if;
 perform from private.ride_org_billing_contracts c join private.ride_invoice_collections x on x.contract_id=c.id where x.invoice_id=p_invoice for update of c;
 select * into s from private.ride_invoice_collections where invoice_id=p_invoice and environment=p_environment for update;
 if not found or s.amount_cents<=0 then raise exception 'not_allowed'; end if;
 -- A duplicate reference is sticky even if a later malformed observation arrives.
 -- No subsequent payment can erase the investigation or release a checkout link.
 if s.review_reason='ambiguous_reference' then return private.ride_invoice_collection_view(p_invoice); end if;
 v_prefix:=case when p_environment='live' then '^https://www[.]asaas[.]com/i/[A-Za-z0-9_-]+$' else '^https://sandbox[.]asaas[.]com/i/[A-Za-z0-9_-]+$' end;
 begin
  v_refunded:=(p_fact->>'refunded')::int; v_fee:=(p_fact->>'pspFee')::int;
  if state='review' or payment is null or payment !~ '^pay_[A-Za-z0-9_-]{1,100}$'
   or (s.payment_id is not null and s.payment_id<>payment) or p_fact->>'customer' is distinct from s.customer
   or (p_fact->>'amount')::int is distinct from s.amount_cents
   or state is null or state not in ('pending','settling','paid','cancelled')
   or v_refunded is null or v_refunded not between 0 and s.amount_cents or v_fee is null or v_fee not between 0 and s.amount_cents
   or (v_refunded>0 and state<>'paid') or (state='pending' and (v_url is null or v_url !~ v_prefix)) then
   reason:='unverified_payment';
  end if;
 exception when others then reason:='unverified_payment'; end;
 if reason is not null then
  if s.status<>'review' or s.review_reason is distinct from coalesce(left(p_fact->>'reason',100),reason) then
   update private.ride_invoice_collections set status='review',invoice_url=null,review_reason=coalesce(left(p_fact->>'reason',100),reason),updated_at=now() where invoice_id=p_invoice;
   insert into private.ride_invoice_collection_events(invoice_id,payment_id,status,received_cents,refunded_cents,fee_cents,reason)
    values(p_invoice,case when payment ~ '^pay_[A-Za-z0-9_-]{1,100}$' then payment end,'review',s.received_cents,s.refunded_cents,s.fee_cents,reason);
  end if;
  return private.ride_invoice_collection_view(p_invoice);
 end if;
 -- An ambiguous reference requires operator investigation; a later single hit
 -- must not silently release it. No automatic retry creates another remote charge.
 if (s.status in ('settling','cancelled') and state='pending') or (s.status='cancelled' and state='settling') then
  return private.ride_invoice_collection_view(p_invoice); end if;
 v_received:=case when state='paid' then s.amount_cents else s.received_cents end;
 if s.received_cents>0 and state in ('pending','settling','cancelled') or v_refunded<s.refunded_cents then
  return private.ride_invoice_collection_view(p_invoice); end if;
 state:=case when v_refunded>0 then 'refunded' else state end;
 if (s.payment_id,s.status,s.received_cents,s.refunded_cents,s.fee_cents,s.invoice_url,s.review_reason)
  is distinct from (payment,state,v_received,v_refunded,v_fee,case when state='pending' then v_url end,null::text) then
  update private.ride_invoice_collections set payment_id=payment,sent=true,status=state,received_cents=v_received,refunded_cents=v_refunded,
    fee_cents=v_fee,invoice_url=case when state='pending' then v_url end,review_reason=null,updated_at=now() where invoice_id=p_invoice;
  insert into private.ride_invoice_collection_events(invoice_id,payment_id,status,received_cents,refunded_cents,fee_cents)
   values(p_invoice,payment,state,v_received,v_refunded,v_fee);
 end if;
 return private.ride_invoice_collection_view(p_invoice);
end $$;

-- Private code and the old wrapper never become a second API path.
do $$ declare f record; begin
 for f in select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='private' and p.proname in ('guard_ride_program_billing','guard_ride_billing_program_ref','guard_ride_billing_contract',
     'guard_ride_invoice_collection','ride_org_billing_exposure','freeze_ride_voucher_billing','ride_billing_target','ride_billing_state',
     'ride_activation_check_org_billing','ride_activation_state_org_billing','ride_activation_apply_org_billing','ride_activation_disable_org_billing',
     'ride_activation_live_org_billing','ride_invoice_billing_contract','ride_invoice_collection_allowed','ride_invoice_collection_view',
     'require_ride_invoice_actor','open_ride_invoice_collection','ride_invoice_provider_intent') loop
   execute format('revoke all on function %I.%I(%s) from public,anon,authenticated,service_role',f.nspname,f.proname,f.args);
 end loop;
end $$;
revoke all on function public.ride_invoice_before_collection(uuid) from public,anon,authenticated,service_role;
revoke all on function public.ride_invoice(uuid),public.ride_open_invoice_payment(uuid),public.admin_ride_invoice_collection(uuid) from public,anon,service_role;
grant execute on function public.ride_invoice(uuid),public.ride_open_invoice_payment(uuid),public.admin_ride_invoice_collection(uuid) to authenticated;
revoke all on function public.ride_prepare_invoice_payment(uuid,uuid,text),public.ride_find_invoice_payment(uuid,text),
 public.ride_claim_invoice_send(uuid,text),public.ride_observe_invoice_payment(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.ride_prepare_invoice_payment(uuid,uuid,text),public.ride_find_invoice_payment(uuid,text),
 public.ride_claim_invoice_send(uuid,text),public.ride_observe_invoice_payment(uuid,text,jsonb) to service_role;
