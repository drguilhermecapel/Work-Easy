-- Plan FD-13: each payment says which provider holds it and under which reference.
--
-- There is one provider today. `provider_ref` is generated from asaas_payment_id, so it cannot drift from it, the
-- functions that write payments do not change, and there is no order between publishing the database and them. The
-- package that brings a second provider changes both lines: the list of codes and the expression.
--
-- Neither column is granted to the app: the reference it may read is still asaas_payment_id.

alter table public.payments
  add column provider text not null default 'asaas' constraint payments_provider_known check (provider in ('asaas')),
  add column provider_ref text generated always as (asaas_payment_id) stored;

create unique index payments_provider_ref_uidx on public.payments (provider, provider_ref);

comment on column public.payments.provider is 'Code of the payment provider that holds the charge (supabase/functions/_shared/payment-provider).';
comment on column public.payments.provider_ref is 'Reference of the charge at that provider. Generated from asaas_payment_id while Asaas is the only one.';
