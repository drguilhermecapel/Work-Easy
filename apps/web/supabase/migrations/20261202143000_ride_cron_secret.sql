-- Mobility may use a dedicated credential without configuring unrelated schedulers.
-- Continue supporting projects that only have the original shared credential.
create or replace function private.dispatch_ride_alerts() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text; credential text;
begin
 delete from private.ride_devices where expires_at<=now();
 if not exists(select from private.ride_signal_settings where push_enabled) or not exists(select from private.ride_devices) then return; end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='ride_alerts_url';
 select nullif(btrim(decrypted_secret),'') into credential
 from vault.decrypted_secrets
 where name in ('ride_cron_secret','cron_secret') and nullif(btrim(decrypted_secret),'') is not null
 order by (name='ride_cron_secret') desc limit 1;
 if endpoint is not null and credential is not null then
  perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Authorization','Bearer '||credential,'Content-Type','application/json'),body:='{}'::jsonb);
 end if;
end $$;

create or replace function private.dispatch_ride_dossier_purge() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text; credential text;
begin
 delete from private.ride_upload_limits where day < (now() at time zone 'America/Sao_Paulo')::date;
 delete from private.ride_driver_credentials c using private.ride_dossiers d
   where c.driver_document_ref=d.id::text and d.expires_at<=now() and not exists(
     select from private.ride_dossier_holds h where h.dossier_id=d.id and h.until_at>now());
 perform public.ride_purge_dossier_rows();
 if not exists(select from public.ride_dossier_expired_files()) then return; end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='ride_dossier_purge_url';
 select nullif(btrim(decrypted_secret),'') into credential
 from vault.decrypted_secrets
 where name in ('ride_cron_secret','cron_secret') and nullif(btrim(decrypted_secret),'') is not null
 order by (name='ride_cron_secret') desc limit 1;
 if endpoint is not null and credential is not null then
  perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Authorization','Bearer '||credential,'Content-Type','application/json'),body:='{}'::jsonb);
 end if;
end $$;
