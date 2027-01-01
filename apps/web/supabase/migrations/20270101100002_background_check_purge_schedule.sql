-- DD259: the files of a withdrawn background check are removed every day without a manual step.
-- The Edge Function background-check-purge already existed; its schedule was left for the owner to create by hand
-- (docs/operacao/11-agendamento-de-rotinas.md). The address comes from the one of notify-dispatch and the credential is
-- the same cron_secret, both already stored in the Vault by the publication. Without them nothing is sent.

create function private.dispatch_background_check_purge()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  -- An address stored by hand, as the document used to ask, still wins
  select coalesce(
      (select nullif(btrim(ds.decrypted_secret), '') from vault.decrypted_secrets ds where ds.name = 'background_check_purge_url'),
      (select regexp_replace(ds.decrypted_secret, '/notify-dispatch/?$', '/background-check-purge')
         from vault.decrypted_secrets ds where ds.name = 'notify_dispatch_url'))
    into v_url;
  select nullif(btrim(ds.decrypted_secret), '') into v_secret from vault.decrypted_secrets ds where ds.name = 'cron_secret';
  if v_url is null or v_url not like '%/background-check-purge' or v_secret is null then
    return;
  end if;
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function private.dispatch_background_check_purge() from public, anon, authenticated, service_role;

-- Same name as the schedule the document taught: one created by hand is replaced, never doubled
select cron.schedule('workeasy-background-check-purge', '20 3 * * *', 'select private.dispatch_background_check_purge()');
