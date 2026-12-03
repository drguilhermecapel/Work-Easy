-- The subscriptions Edge Function reads a claim, inserts it and releases it
-- after a failed checkout. Reset inherited default table grants to that scope.
revoke all on table public.trial_claims from service_role;
grant select, insert, delete on table public.trial_claims to service_role;
