-- Plan CP-05: the notice shown above the button on the first ride ("Concordar e pedir") is recorded in the consent
-- history, with its version, like the other texts a person accepts. In its own file: a new enum value cannot be used
-- in the transaction that adds it.
alter type public.consent_purpose add value if not exists 'ride_notice';
