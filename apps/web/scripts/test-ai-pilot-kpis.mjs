/** Exercises the Phase A report on an isolated fixture without live data. */
import { readFileSync } from 'node:fs';
import { run } from './ride-race-harness.mjs';

const report = readFileSync(new URL('../docs/operacao/ia-fase-a-indicadores.sql', import.meta.url), 'utf8');
const start = report.indexOf('with janela as (');
const end = report.indexOf(';', start);
if (start < 0 || end < 0) throw new Error('Consulta da fase A incompleta.');
const query = report.slice(start, end)
  .replaceAll('now()', "'2026-12-03 12:00Z'::timestamptz")
  .replace('private.ai_pilot_calls', 'pg_temp.ai_pilot_calls');

const sql = `
begin;
set local search_path = pg_temp, pg_catalog;
create temp table ai_pilot_calls (
  account_id text, task_id text, feature text, started_at timestamptz, outcome text,
  shown boolean, applied boolean, edited boolean, rejected boolean,
  latency_ms int, input_tokens int, output_tokens int, cost_usd_micros int
);
insert into ai_pilot_calls values
  ('conta-a','t1','request_assist','2026-12-02 12:00Z','ok',true,true,true,false,100,10,20,11),
  ('conta-a','t1','request_assist','2026-12-02 13:00Z','error',false,false,false,false,300,null,null,null),
  ('conta-b','t1','request_assist','2026-12-02 14:00Z','ok',true,false,false,true,200,20,30,null),
  (null,'t1','request_assist','2026-12-02 15:00Z','refusal',false,false,false,false,400,5,null,2),
  ('conta-a','t2','request_assist','2026-12-03 11:59:59Z',null,false,false,false,false,null,null,null,null),
  ('conta-b','t2','request_assist','2026-12-02 11:59:59Z','ok',true,true,false,false,1000,5,5,3),
  ('conta-b','t3','request_assist','2026-12-03 12:00Z','ok',true,true,false,false,1000,5,5,3);
create temp view snapshot as ${query};

do $$
declare item record;
begin
  select * into strict item from snapshot where funcao = 'request_assist';
  if row(item.tentativas,item.sem_desfecho,item.sugestoes_validas,item.recusas,item.erros,item.tarefas_com_tentativa)
     is distinct from row(5::bigint,1::bigint,2::bigint,1::bigint,1::bigint,3::bigint) then
    raise exception 'A leitura deve respeitar os cortes, contar tentativas e deduplicar tarefa por conta.';
  end if;
  if row(item.sugestoes_exibidas,item.sugestoes_aplicadas,item.sugestoes_editadas,item.sugestoes_rejeitadas)
     is distinct from row(2::bigint,1::bigint,1::bigint,1::bigint) then
    raise exception 'Os eventos da interface devem conservar os denominadores das sugestões válidas.';
  end if;
  if row(item.tentativas_com_latencia,item.p95_latencia_ms,item.tentativas_sem_par_de_tokens,
         item.tokens_entrada_conhecidos,item.tokens_saida_conhecidos,item.tentativas_sem_custo_conhecido,
         item.custo_estimado_conhecido_usd_micros,item.tentativas_sem_conta,item.custo_estimado_sem_conta_usd_micros)
     is distinct from row(4::bigint,385::double precision,3::bigint,35::bigint,50::bigint,3::bigint,13::bigint,1::bigint,2::bigint) then
    raise exception 'Os custos, tokens e latências conhecidos devem ficar separados dos ausentes.';
  end if;

  select * into strict item from snapshot where funcao = 'quote_assist';
  if item.tentativas <> 0 or item.sem_desfecho <> 0 or item.tentativas_sem_custo_conhecido <> 0
     or item.p95_latencia_ms is not null or item.custo_estimado_conhecido_usd_micros is not null then
    raise exception 'Uma função sem tentativas deve ter contagens zeradas e consumo sem medição.';
  end if;
end $$;

insert into ai_pilot_calls values
  ('conta-a','t1','quote_assist','2026-12-02 12:00Z','incomplete',false,false,false,false,500,50,500,255),
  ('conta-b','t1','quote_assist','2026-12-03 11:00Z','invalid_output',false,false,false,false,600,21,21,13);
do $$
begin
  if (select row(tentativas,incompletas,saidas_invalidas,tarefas_com_tentativa,custo_estimado_conhecido_usd_micros)
        from snapshot where funcao = 'quote_assist')
     is distinct from row(2::bigint,1::bigint,1::bigint,2::bigint,268::bigint)
     or (select tentativas from snapshot where funcao = 'request_assist') <> 5 then
    raise exception 'O consumo de orçamentos deve ficar separado do de pedidos.';
  end if;
end $$;

select 'Indicadores da fase A verificados com dados sintéticos.';
rollback;
`;

if (process.argv[2] === '--sql') process.stdout.write(sql);
else console.log(await run(process.env.PGDATABASE ?? 'postgres', sql));
