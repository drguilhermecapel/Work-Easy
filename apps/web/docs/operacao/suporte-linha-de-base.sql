-- IA-05. Medição agregada das fontes internas. Executar com acesso de leitura autorizado.
-- A janela corresponde aos 30 dias anteriores à execução. Casos de teste também
-- entram nos totais. A consulta não acessa conteúdo de chamados nem contatos do SAC.
begin read only;

select
  now() as observado_em,
  now() - interval '720 hours' as inicio_janela,
  (
    select count(*)
    from public.support_tasks
    where created_at >= now() - interval '720 hours' and created_at < now()
  ) as tarefas_abertas_na_janela,
  (
    select count(*)
    from public.support_tasks
    where created_at < now() and resolved_at is null
  ) as tarefas_pendentes,
  (
    select count(*)
    from public.support_tasks
    where resolved_at >= now() - interval '720 hours' and resolved_at < now()
  ) as tarefas_resolvidas_na_janela,
  (
    select count(*)
    from public.booking_events
    where to_status = 'disputed' and at >= now() - interval '720 hours' and at < now()
  ) as entradas_em_contestacao_na_janela,
  (
    select count(*)
    from public.bookings
    where status = 'disputed'
  ) as atendimentos_em_contestacao,
  (
    select count(*)
    from public.audit_log
    where action = 'dispute.resolved' and entity = 'booking'
      and at >= now() - interval '720 hours' and at < now()
  ) as decisoes_de_contestacao_na_janela;

rollback;
