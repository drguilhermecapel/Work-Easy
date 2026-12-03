/** Exercises the operational query on synthetic rows, with no access to hosted data. */
import { readFileSync } from 'node:fs';
import { run } from './ride-race-harness.mjs';

const report = readFileSync(new URL('../docs/operacao/projetos-indicadores.sql', import.meta.url), 'utf8');
const start = report.indexOf('with parametros as (');
const end = report.indexOf(';', start);
if (start < 0 || end < 0) throw new Error('Consulta IA-07 incompleta.');

const id = number => `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const tests = `{${id(209)},${id(299)}}`;
const step = (number, request) => ({ id: number, occupation: 'diarista', after: [], requestId: request ? id(request) : null });
const plan = (account, ...steps) => `('${id(account)}', '${JSON.stringify(steps)}')`;

function query({ pilot = '{}', excluded = tests } = {}) {
  return report.slice(start, end)
    .replaceAll(":'contas_piloto'", `'${pilot}'`)
    .replaceAll(":'contas_teste'", `'${excluded}'`);
}

const sql = `
begin;
set local search_path = pg_temp, pg_catalog;
create temp table service_project_plans (client_id uuid primary key, steps jsonb);
create temp table requests (id uuid primary key, client_id uuid, occupation_slug text);
create temp table bookings (id uuid primary key, client_id uuid, provider_id uuid, request_id uuid, origin text,
  period tstzrange, status text, created_at timestamptz);
create temp table booking_events (booking_id uuid, at timestamptz, to_status text);

insert into service_project_plans values
  ${plan(201, step(1, 1), step(2, 2))},
  ${plan(202, step(1, 3), step(2, 4), step(3, 5), step(4, 404))},
  ${plan(203, step(1, 6), step(2, null))},
  ${plan(209, step(1, 7), step(2, null))},
  ${plan(204, step(1, null))},
  ${plan(205)};
insert into requests values
  ('${id(1)}','${id(201)}','diarista'), ('${id(2)}','${id(201)}','diarista'),
  ('${id(3)}','${id(202)}','diarista'), ('${id(4)}','${id(202)}','diarista'), ('${id(5)}','${id(202)}','diarista'),
  ('${id(6)}','${id(203)}','diarista'), ('${id(7)}','${id(209)}','diarista');
insert into bookings values
  ('${id(11)}','${id(201)}','${id(221)}','${id(1)}','platform',tstzrange(now()-interval '12 days',now()-interval '11 days'),'canceled',now()-interval '14 days'),
  ('${id(12)}','${id(201)}','${id(221)}','${id(1)}','platform',tstzrange(now()-interval '4 days',now()-interval '3 days'),'completed',now()-interval '10 days'),
  ('${id(13)}','${id(201)}','${id(222)}','${id(2)}','platform',tstzrange(now()-interval '2 days',now()-interval '1 day'),'released',now()-interval '6 days'),
  ('${id(14)}','${id(202)}','${id(221)}','${id(3)}','platform',tstzrange(now()-interval '2 days',now()-interval '1 day'),'accepted',now()-interval '5 days'),
  ('${id(15)}','${id(202)}','${id(222)}','${id(4)}','platform',tstzrange(now()+interval '1 day',now()+interval '2 days'),'canceled',now()-interval '5 days'),
  ('${id(16)}','${id(202)}','${id(222)}','${id(5)}','platform',tstzrange(now()+interval '3 days',now()+interval '4 days'),'accepted',now()-interval '4 days'),
  ('${id(17)}','${id(202)}','${id(221)}','${id(5)}','platform',tstzrange(now()+interval '3 days',now()+interval '4 days'),'requested',now()-interval '2 days'),
  ('${id(18)}','${id(203)}','${id(299)}','${id(6)}','platform',tstzrange(now()+interval '3 days',now()+interval '4 days'),'requested',now()-interval '2 days'),
  ('${id(19)}','${id(207)}','${id(299)}','${id(3)}','platform',tstzrange(now()-interval '3 days',now()-interval '2 days'),'accepted',now()-interval '6 days');
insert into booking_events values
  ('${id(11)}',now()-interval '12 days','canceled'),
  ('${id(12)}',now()-interval '10 days','accepted'), ('${id(13)}',now()-interval '5 days','accepted'),
  ('${id(14)}',now()-interval '5 days','accepted'), ('${id(16)}',now()-interval '4 days','accepted');

create temp view report_all as ${query()};
create temp view report_unfiltered as ${query({ excluded: '{}' })};
create temp view report_pilot as ${query({ pilot: `{${id(201)}}` })};
create temp view report_empty as ${query({ pilot: `{${id(209)}}` })};

do $$
declare item record;
begin
  select * into strict item from report_all;
  if row(item.planos_salvos_de_varios_servicos, item.planos_com_aceite, item.etapas_planejadas,
         item.etapas_com_pedido, item.etapas_com_aceite_registrado, item.media_etapas_com_aceite_por_plano,
         item.planos_integralmente_concluidos, item.etapas_com_horario_vencido_e_ainda_abertas,
         item.etapas_com_apenas_atendimentos_cancelados, item.etapas_com_mais_de_um_atendimento_vigente,
         item.etapas_com_substituicao_no_mesmo_pedido)
     is distinct from row(2::bigint,2::bigint,6::numeric,5::numeric,4::numeric,2::numeric,1::bigint,
                          1::numeric,1::numeric,1::numeric,1::numeric) then
    raise exception 'Contagens divergentes para o recorte sem ensaios: %', item;
  end if;
  if (select planos_salvos_de_varios_servicos from report_unfiltered) <> 4 then
    raise exception 'A leitura sem exclusões precisa manter os dois planos de ensaio.';
  end if;
  if (select planos_integralmente_concluidos from report_pilot) <> 1
     or (select etapas_planejadas from report_pilot) <> 2 then
    raise exception 'O recorte de coorte precisa preservar somente o plano completo.';
  end if;
  if (select planos_salvos_de_varios_servicos from report_empty) <> 0
     or (select media_etapas_com_aceite_por_plano from report_empty) is not null then
    raise exception 'Uma coorte vazia deve ter contagem zero e média sem denominador.';
  end if;
end $$;
select 'Indicadores de projetos verificados com dados sintéticos.';
rollback;
`;

if (process.argv[2] === '--sql') process.stdout.write(sql);
else console.log(await run(process.env.PGDATABASE ?? 'postgres', sql));
