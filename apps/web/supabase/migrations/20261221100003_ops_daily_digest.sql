-- Plan LO-04: the daily check by e-mail instead of SQL by hand.
--  * private.ops_daily_counts() counts the signals of the manual panel (scripts/ops-daily-checks.sql,
--    S01 to S21; S14 left out because the Pro plan was retired) and four launch signals.
--  * private.ops_daily_digest(), once a day from pg_cron, e-mails the admins only when a signal has
--    occurrences, at most once a day. On Mondays it e-mails a weekly summary even on a clean day,
--    with the numbers of the launch gates.
--  * Counts only: no name, e-mail, address or free text (private.alert_admins requires fixed text).

alter table private.ops_alerts drop constraint ops_alerts_kind_check;
alter table private.ops_alerts add constraint ops_alerts_kind_check
  check (kind in ('site_down', 'client_errors', 'daily_digest', 'weekly_digest'));

create function private.ops_daily_counts(p_now timestamptz default now())
returns table (id text, label text, occurrences bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (values
    ('S01', 'Eventos de pagamento não concluídos há mais de 10 min',
      (select count(*) from public.payment_events
        where processed_at is null and created_at < p_now - interval '10 minutes')),
    ('S03', 'Falhas e não verificados do webhook (2 dias)',
      (select count(*) from public.audit_log
        where action in ('payment_event.failed', 'payment_event.unverified') and at > p_now - interval '2 days')),
    ('S06', 'Pago com atendimento que não avançou',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status in ('received', 'confirmed') and b.status in ('requested', 'accepted', 'canceled'))),
    ('S07', 'Cobrança pendente vencida com atendimento aceito',
      (select count(*) from public.payments p join public.bookings b on b.id = p.booking_id
        where p.status = 'pending' and b.status = 'accepted' and p.due_date < (p_now at time zone 'America/Sao_Paulo')::date)),
    ('S10', 'Conta de recebimento presa',
      (select count(*) from public.provider_payment_accounts a
        where a.status in ('creating', 'key_not_stored', 'key_not_returned')
           or (a.status = 'active' and a.api_key_secret_id is null))),
    ('S16', 'Avisos que falharam nas últimas 24 horas',
      (select count(*) from public.notifications where status = 'failed' and created_at > p_now - interval '24 hours')),
    ('S17', 'Avisos presos em envio',
      (select count(*) from public.notifications
        where status = 'sending' and (claimed_at is null or claimed_at < p_now - interval '10 minutes'))),
    ('S18', 'Avisos na fila vencidos há mais de 5 min',
      (select count(*) from public.notifications where status = 'queued' and scheduled_for < p_now - interval '5 minutes')),
    ('S20', 'Fila vencida e nenhuma chamada do despachante em 10 min',
      (select case when exists (select 1 from public.notifications
                                 where status = 'queued' and scheduled_for < p_now - interval '5 minutes')
                    and not exists (select 1 from private.notify_dispatch_http_responses()
                                     where created > p_now - interval '10 minutes')
                   then 1 else 0 end::bigint)),
    ('S20b', 'Respostas do despachante com erro (24 h)',
      (select count(*) from private.notify_dispatch_http_responses()
        where created > p_now - interval '24 hours'
          and (status_code is distinct from 200 or timed_out or transport_error))),
    ('S21', 'Chaves do despachante ausentes no cofre (de 2)',
      (select 2 - count(*) from vault.secrets where name in ('notify_dispatch_url', 'cron_secret'))),
    -- Launch signals. The queue uses the date of the profile until QT-05 records when it was sent.
    ('L01', 'Profissional em análise há mais de 48 h',
      (select count(*) from public.providers where status = 'pending_review' and created_at < p_now - interval '48 hours')),
    ('L02', 'Pedido aberto sem proposta há mais de 2 h',
      (select count(*) from public.requests r
        where r.status = 'open' and r.created_at < p_now - interval '2 hours'
          and not exists (select 1 from public.proposals pr where pr.request_id = r.id))),
    ('L03', 'Disputa aberta há mais de 24 h',
      (select count(*) from public.bookings b
        where b.status = 'disputed'
          and coalesce((select max(e.at) from public.booking_events e
                         where e.booking_id = b.id and e.to_status = 'disputed'), b.created_at) < p_now - interval '24 hours'))
  ) as signals(id, label, occurrences);
$$;
revoke all on function private.ops_daily_counts(timestamptz) from public, anon, authenticated, service_role;

create function private.ops_daily_digest(p_now timestamptz default now())
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (p_now at time zone 'America/Sao_Paulo')::date;
  v_attention text;
  v_count int := 0;
begin
  select string_agg(id || ' ' || label || ': ' || occurrences, '; ' order by id)
    into v_attention
    from private.ops_daily_counts(p_now)
   where occurrences > 0;

  if v_attention is not null
     and not exists (select 1 from private.ops_alerts
                      where kind = 'daily_digest' and (opened_at at time zone 'America/Sao_Paulo')::date = v_today) then
    insert into private.ops_alerts (kind, opened_at, closed_at) values ('daily_digest', p_now, p_now);
    v_count := v_count + private.alert_admins(
      'Verificação diária do WorkEasy: pontos de atenção',
      'Contagens de hoje (o que fazer em cada uma: docs/operacao/12-checagens-diarias.md). ' || v_attention || '.');
  end if;

  -- Monday: the week in numbers, even on a clean day (the gates of docs/operacao/08-metricas-e-portoes.md)
  if extract(isodow from (p_now at time zone 'America/Sao_Paulo')) = 1
     and not exists (select 1 from private.ops_alerts
                      where kind = 'weekly_digest' and (opened_at at time zone 'America/Sao_Paulo')::date = v_today) then
    insert into private.ops_alerts (kind, opened_at, closed_at) values ('weekly_digest', p_now, p_now);
    v_count := v_count + private.alert_admins(
      'Resumo semanal do WorkEasy',
      format('Últimos 7 dias: %s pedido(s), %s com proposta em até 2 h, %s atendimento(s) pago(s). '
             || 'Profissionais aprovados: %s; em análise: %s. Pontos de atenção hoje: %s.',
        (select count(*) from public.requests where created_at > p_now - interval '7 days'),
        (select count(*) from public.requests r where r.created_at > p_now - interval '7 days'
           and exists (select 1 from public.proposals pr where pr.request_id = r.id and pr.created_at <= r.created_at + interval '2 hours')),
        (select count(*) from public.payments where status in ('received', 'confirmed') and created_at > p_now - interval '7 days'),
        (select count(*) from public.providers where status = 'approved'),
        (select count(*) from public.providers where status = 'pending_review'),
        coalesce(v_attention, 'nenhum')));
  end if;
  return v_count;
end;
$$;
revoke all on function private.ops_daily_digest(timestamptz) from public, anon, authenticated, service_role;

-- 10:17 UTC = 07:17 in São Paulo, before the day's work
select cron.schedule('workeasy-ops-daily', '17 10 * * *', 'select private.ops_daily_digest()');
