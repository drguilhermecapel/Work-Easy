-- FD-09 (docs/operacao/plano/FD-09.md), part 1 of 2: the device channel ('push') joins the notification
-- channels. Alone in its file because a new enum value cannot be used in the transaction that adds it.
-- Nothing queues 'push' yet: the channel order of private.notify (next migration) starts at WhatsApp
-- until FD-10 creates the device table, and notify-dispatch passes a 'push' row on to the next channel.
alter type public.notification_channel add value if not exists 'push';
