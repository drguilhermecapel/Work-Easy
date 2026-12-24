-- Plan QT-11: "Recebido este mês" needs the day the money came in. payments.received_at is stamped by the database
-- (20261124100003) but was never readable. Only the column is opened: the rows stay those of payments_select (payer,
-- provider and admin), nobody but the server writes it, and `raw` stays closed.
grant select (received_at) on public.payments to authenticated;
