-- IA-00.3. Fotografia agregada das últimas 24 horas, por assistente.
-- Execute com acesso administrativo de leitura no ambiente da coorte.
-- Consolide os agregados antes do expurgo. Mantenha os ambientes de ensaio e
-- operação separados. A consulta mede tentativas admitidas, sem inferir o total
-- de formulários iniciados, serviços concluídos ou valores faturados pelo fornecedor.
begin read only;
set local timezone = 'UTC';

with janela as (
  select now() - interval '24 hours' as inicio, now() as fim
),
funcoes(nome) as (
  values ('request_assist'), ('quote_assist')
)
select j.inicio as inicio_janela, j.fim as observado_em, f.nome as funcao,
       count(a.feature) as tentativas,
       count(a.feature) filter (where a.outcome is null) as sem_desfecho,
       count(*) filter (where a.outcome = 'ok') as sugestoes_validas,
       count(*) filter (where a.outcome = 'refusal') as recusas,
       count(*) filter (where a.outcome = 'incomplete') as incompletas,
       count(*) filter (where a.outcome = 'invalid_output') as saidas_invalidas,
       count(*) filter (where a.outcome = 'error') as erros,
       count(distinct (a.account_id, a.task_id)) filter (where a.account_id is not null) as tarefas_com_tentativa,
       count(*) filter (where a.outcome = 'ok' and a.shown) as sugestoes_exibidas,
       count(*) filter (where a.outcome = 'ok' and a.applied) as sugestoes_aplicadas,
       count(*) filter (where a.outcome = 'ok' and a.edited) as sugestoes_editadas,
       count(*) filter (where a.outcome = 'ok' and a.rejected) as sugestoes_rejeitadas,
       count(a.latency_ms) as tentativas_com_latencia,
       percentile_cont(0.95) within group (order by a.latency_ms) as p95_latencia_ms,
       count(a.feature) filter (where a.input_tokens is null or a.output_tokens is null) as tentativas_sem_par_de_tokens,
       sum(a.input_tokens) as tokens_entrada_conhecidos,
       sum(a.output_tokens) as tokens_saida_conhecidos,
       count(a.feature) - count(a.cost_usd_micros) as tentativas_sem_custo_conhecido,
       sum(a.cost_usd_micros) as custo_estimado_conhecido_usd_micros,
       count(a.feature) filter (where a.account_id is null) as tentativas_sem_conta,
       sum(a.cost_usd_micros) filter (where a.account_id is null) as custo_estimado_sem_conta_usd_micros
  from funcoes f
 cross join janela j
  left join private.ai_pilot_calls a on a.feature = f.nome and a.started_at >= j.inicio and a.started_at < j.fim
 group by j.inicio, j.fim, f.nome
 order by f.nome;

rollback;
