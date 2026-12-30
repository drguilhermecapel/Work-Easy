/** Checks the report queries using temporary tables and synthetic records. */
import { readFileSync } from 'node:fs';
import { run } from './ride-race-harness.mjs';

const report = readFileSync(new URL('../docs/operacao/kpis.sql', import.meta.url), 'utf8');
const id = (number) => `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const serviceDate = '2026-12-04 16:00Z';
const params = {
  desde: '2026-12-04',
  ate: '2026-12-04',
  janela_g3: '2026-12-04',
  semana_ref: '2026-12-07',
  contas_teste: `{${id(299)}}`,
  pagamentos_teste: `{${id(401)},${id(406)}}`,
};

function query(section, overrides = {}) {
  const heading = report.indexOf(`\n-- ${section}. `);
  if (heading < 0) throw new Error(`Consulta ${section} ausente no kpis.sql.`);
  const start = report.indexOf('\nwith teste as (', heading);
  const end = report.indexOf(';\n', start);
  if (start < 0 || end < 0) throw new Error(`Instrução SQL de ${section} incompleta.`);
  const inputs = { ...params, ...overrides };
  return report.slice(start + 1, end).replace(/:'([a-z][a-z0-9_]*)'/g, (_, key) => {
    if (!(key in inputs)) throw new Error(`Parâmetro ${key} ausente em ${section}.`);
    return `'${inputs[key]}'`;
  });
}

function proposalsAt(date, observedAt) {
  return query('Q03', { ate: date }).replace('least(now(),', `least('${observedAt}'::timestamptz,`);
}

function careAt(observedAt) {
  return query('Q09').replace('least(now(),', `least('${observedAt}'::timestamptz,`);
}

const sql = `
begin;
set local search_path = pg_temp, pg_catalog;
create temp table neighborhoods (id uuid primary key, slug text);
create temp table requests (id uuid primary key, occupation_slug text, neighborhood_id uuid,
  status text, client_id uuid, created_at timestamptz);
create temp table proposals (request_id uuid, provider_id uuid, created_at timestamptz, available_from date);
create temp table bookings (id uuid primary key, origin text, provider_id uuid, client_id uuid, occupation_slug text);
create temp table booking_events (booking_id uuid, at timestamptz, to_status text, actor_id uuid);
create temp table quotes (id uuid primary key, provider_id uuid, status text);
create temp table payments (id uuid primary key, booking_id uuid, quote_id uuid, payer_id uuid,
  status text, amount_cents integer, updated_at timestamptz, received_at timestamptz);
create temp table audit_log (entity_id text, action text, at timestamptz, data jsonb);
create temp table providers (id uuid primary key, status text, display_name text);
create temp table availability (provider_id uuid, created_at timestamptz);
create temp table time_off (provider_id uuid, created_at timestamptz);
create temp table provider_occupations (provider_id uuid, occupation_slug text, approved boolean);
create temp table households (id uuid primary key, owner_id uuid, created_at timestamptz);
create temp table shifts (id uuid primary key, household_id uuid, provider_id uuid, period tstzrange, status text);
create temp table checkins (shift_id uuid, kind text, at timestamptz, unique (shift_id, kind));
create temp table daily_reports (shift_id uuid unique, created_at timestamptz);

insert into neighborhoods values ('${id(101)}', 'moema');
insert into requests values
  ('${id(1)}','diarista','${id(101)}','open','${id(201)}','2026-12-04 11:30Z'),
  ('${id(2)}','diarista','${id(101)}','open','${id(201)}','2026-12-04 21:00Z'),
  ('${id(3)}','diarista','${id(101)}','open','${id(201)}','2026-12-04 13:00Z'),
  ('${id(4)}','diarista','${id(101)}','open','${id(201)}','2026-12-04 14:00Z'),
  ('${id(5)}','diarista','${id(101)}','open','${id(201)}','2026-12-04 15:00Z'),
  ('${id(6)}','diarista','${id(101)}','canceled','${id(201)}','2026-12-04 15:00Z'),
  ('${id(7)}','diarista','${id(101)}','open','${id(299)}','2026-12-04 15:00Z');
-- An early test proposal, then an undated and a dated proposal at the two-hour limit.
insert into proposals values
  ('${id(1)}','${id(299)}','2026-12-04 11:40Z','2026-12-04'),
  ('${id(1)}','${id(202)}','2026-12-04 11:55Z',null),
  ('${id(1)}','${id(203)}','2026-12-04 13:30Z','2026-12-05'),
  ('${id(2)}','${id(202)}','2026-12-05 03:00Z','2026-12-05'),
  ('${id(3)}','${id(202)}','2026-12-04 12:59Z','2026-12-04'),
  ('${id(4)}','${id(202)}','2026-12-04 14:45Z',null);

insert into bookings values
  ('${id(31)}','platform','${id(202)}','${id(201)}','diarista'),
  ('${id(32)}','platform','${id(202)}','${id(299)}','diarista');
insert into booking_events (booking_id, at, to_status) select id, '${serviceDate}'::timestamptz, 'paid' from bookings;
insert into quotes values
  ('${id(21)}','${id(202)}','accepted'), ('${id(22)}','${id(202)}','accepted'),
  ('${id(23)}','${id(202)}','accepted'), ('${id(24)}','${id(202)}','accepted'),
  ('${id(25)}','${id(202)}','declined');
-- These include a legitimate R$ 1 receipt, test receipts, a mixed booking and
-- a quote received before the reporting window but updated within it.
insert into payments values
  ('${id(401)}',null,'${id(21)}',null,'received',100,'${serviceDate}','${serviceDate}'),
  ('${id(402)}',null,'${id(22)}',null,'received',100,'${serviceDate}','${serviceDate}'),
  ('${id(403)}',null,'${id(23)}','${id(201)}','received',900,'${serviceDate}','${serviceDate}'),
  ('${id(404)}',null,'${id(23)}','${id(299)}','received',2000,'${serviceDate}','${serviceDate}'),
  ('${id(405)}','${id(31)}',null,'${id(201)}','confirmed',1500,'${serviceDate}','${serviceDate}'),
  ('${id(406)}','${id(31)}',null,null,'received',100,'${serviceDate}','${serviceDate}'),
  ('${id(407)}','${id(32)}',null,null,'received',100,'${serviceDate}','${serviceDate}'),
  ('${id(408)}',null,'${id(24)}',null,'received',500,'${serviceDate}','2026-12-03 16:00Z'),
  ('${id(409)}',null,'${id(25)}',null,'received',500,'${serviceDate}','${serviceDate}');

insert into providers values
  ('${id(202)}','approved','Aceitou'), ('${id(203)}','approved','Comprou'),
  ('${id(204)}','approved','Cancelou'), ('${id(205)}','approved','Cadastrou horário'),
  ('${id(206)}','approved','Cadastrou folga'), ('${id(207)}','approved','Primeiro evento na semana seguinte'),
  ('${id(208)}','approved','Atendeu conta de teste'), ('${id(209)}','suspended','Suspenso'),
  ('${id(210)}','approved','Criou atendimento'), ('${id(299)}','approved','Conta de teste');
insert into bookings values
  ('${id(33)}','platform','${id(202)}','${id(203)}','diarista'),
  ('${id(34)}','platform','${id(204)}','${id(201)}','diarista'),
  ('${id(35)}','platform','${id(208)}','${id(299)}','diarista'),
  ('${id(36)}','own','${id(210)}',null,'diarista');
insert into booking_events values
  ('${id(33)}','2026-12-07 02:59:59Z','accepted','${id(202)}'),
  ('${id(33)}','2026-12-08 12:00Z','requested','${id(203)}'),
  ('${id(33)}','2026-12-09 12:00Z','in_progress','${id(202)}'),
  ('${id(33)}','2026-12-10 12:00Z','completed','${id(202)}'),
  ('${id(34)}','2026-12-09 12:00Z','canceled','${id(204)}'),
  ('${id(35)}','2026-12-09 12:00Z','accepted','${id(208)}'),
  ('${id(36)}','2026-12-07 03:00Z','accepted','${id(210)}');
insert into availability values
  ('${id(205)}','2026-12-08 12:00Z'), ('${id(209)}','2026-12-08 12:00Z'),
  ('${id(299)}','2026-12-08 12:00Z'), ('${id(207)}','2026-12-14 03:00Z');
insert into time_off values ('${id(206)}','2026-12-14 02:59:59Z'), ('${id(205)}','2026-12-09 12:00Z');

create temp table care_fixture (
  shift_id uuid, household_id uuid, started_at timestamptz, ended_at timestamptz, reported_at timestamptz
);
insert into care_fixture values
  -- Two eligible shifts for the same household.
  ('${id(601)}','${id(501)}','2026-12-04 08:00Z','2026-12-04 10:00Z','2026-12-04 10:30Z'),
  ('${id(602)}','${id(501)}','2026-12-04 11:00Z','2026-12-04 13:00Z','2026-12-04 13:30Z'),
  -- Only the check-out is in scope at the start of the observation window.
  ('${id(603)}','${id(502)}','2026-12-04 01:00Z','2026-12-04 03:00Z','2026-12-04 04:00Z'),
  -- Local midnight at the end of the window is excluded.
  ('${id(604)}','${id(503)}','2026-12-05 01:00Z','2026-12-05 03:00Z','2026-12-05 03:30Z'),
  ('${id(605)}','${id(504)}','2026-12-05 00:00Z','2026-12-05 02:00Z','2026-12-05 03:00Z'),
  ('${id(606)}','${id(505)}','2026-12-04 08:00Z','2026-12-04 10:00Z','2026-12-04 10:30Z'),
  ('${id(607)}','${id(506)}','2026-12-04 08:00Z','2026-12-04 10:00Z','2026-12-04 10:30Z'),
  ('${id(608)}','${id(507)}','2026-12-04 08:00Z','2026-12-04 10:00Z','2026-12-04 10:30Z'),
  -- The report arrives exactly at the first measurement cut and is counted later.
  ('${id(609)}','${id(508)}','2026-12-04 13:00Z','2026-12-04 15:00Z','2026-12-04 16:00Z'),
  ('${id(610)}','${id(509)}','2026-12-04 08:00Z','2026-12-04 10:00Z',null),
  ('${id(611)}','${id(510)}','2026-12-04 08:00Z','2026-12-04 10:00Z','2026-12-04 10:30Z');
insert into households
select distinct household_id,
       case when household_id = '${id(506)}' then '${id(299)}'::uuid else '${id(201)}'::uuid end,
       '2026-12-01 12:00Z'::timestamptz
from care_fixture;
insert into shifts
select shift_id, household_id,
       case when shift_id = '${id(608)}' then '${id(299)}'::uuid else '${id(202)}'::uuid end,
       tstzrange(started_at, ended_at), 'completed'
from care_fixture;
insert into checkins
select shift_id, 'in', started_at from care_fixture where shift_id <> '${id(606)}'
union all
select shift_id, 'out', ended_at from care_fixture where shift_id <> '${id(611)}';
insert into daily_reports
select shift_id, reported_at from care_fixture where reported_at is not null;

-- Launch cell (Q14 to Q16): Moema saved, two approved diaristas, a suspended one and a test account.
create temp table platform_settings (key text primary key, value jsonb);
create temp table provider_neighborhoods (provider_id uuid, neighborhood_id uuid);
create temp table occupation_policies (occupation_slug text);
alter table bookings add column request_id uuid;
insert into platform_settings values ('pilot_neighborhoods', '["moema"]');
insert into provider_occupations values
  ('${id(202)}','diarista',true), ('${id(203)}','diarista',true),
  ('${id(209)}','diarista',true), ('${id(299)}','diarista',true), ('${id(204)}','diarista',false);
insert into provider_neighborhoods
select provider_id, '${id(101)}' from provider_occupations;
insert into occupation_policies values ('diarista');
update bookings set request_id = '${id(1)}' where id in ('${id(31)}', '${id(32)}');
create temp view q14 as ${query('Q14')};
create temp view q15 as ${query('Q15')};
-- The same two without a saved list (DD246): one row, the whole region
create temp table q14_region as select * from q14 where false;
create temp table q15_region as select * from q15 where false;
update platform_settings set value = '[]';
insert into q14_region select * from q14;
insert into q15_region select * from q15;
update platform_settings set value = '["moema"]';
create temp view q16 as ${query('Q16')};
-- Recruiting channel (Q17): providers get a creation date; two came by link, one did not, one is a test account.
alter table providers add column created_at timestamptz default '2026-12-04 15:00Z';
create temp table provider_signup_sources (provider_id uuid primary key, source text);
insert into provider_signup_sources values ('${id(202)}','portaria'), ('${id(203)}','portaria'), ('${id(209)}','escola'), ('${id(299)}','escola');
update providers set created_at = '2026-11-01 12:00Z' where id = '${id(204)}';
create temp view q17 as ${query('Q17')};
-- Answers to the requests (Q18): one of the bookings of the first request is done, paid and not reviewed.
alter table bookings add column status text default 'requested';
update bookings set status = 'completed' where id = '${id(31)}';
create temp table reviews (booking_id uuid);
create temp view q18 as ${query('Q18').replaceAll('now()', "'2026-12-06 14:00Z'::timestamptz")};
create temp view g2 as ${query('Q02')};
create temp view g2_without_payment_exclusions as ${query('Q02', { pagamentos_teste: '{}' })};
create temp view q11 as ${query('Q11')};
create temp view q11_without_payment_exclusions as ${query('Q11', { pagamentos_teste: '{}' })};
create temp view g3_partial as ${proposalsAt('2026-12-04', '2026-12-04 12:10Z')};
create temp view g3_friday as ${proposalsAt('2026-12-04', '2026-12-06 14:00Z')};
create temp view g3_saturday as ${proposalsAt('2026-12-05', '2026-12-06 14:00Z')};
create temp view g1 as ${query('Q04', { desde: '2026-12-06', ate: '2026-12-14' })};
create temp view ativacao as ${query('Q04b')};
create temp view g4_partial as ${careAt('2026-12-04 16:00Z')};
create temp view g4_closed as ${careAt('2026-12-06 14:00Z')};

do $$
declare item record;
begin
  if (select row(sum(servicos_pagos), sum(valor_reais)) from g2) is distinct from row(3::numeric,25::numeric)
     or (select valor from q11 where metrica like 'servicos pagos no periodo%') is distinct from 3::numeric then
    raise exception 'G2 e Q11 devem usar os mesmos 3 serviços elegíveis e excluir as cobranças de ensaio.';
  end if;
  if (select row(sum(servicos_pagos), sum(valor_reais)) from g2_without_payment_exclusions) is distinct from row(4::numeric,27::numeric)
     or (select valor from q11_without_payment_exclusions where metrica like 'servicos pagos no periodo%') is distinct from 4::numeric then
    raise exception 'A lista vazia de pagamentos deve preservar os recebimentos elegíveis sem conta vinculada.';
  end if;

  select * into strict item from g3_partial where categoria='TOTAL' and distrito='TODOS';
  if row(item.pedidos_validos,item.com_proposta_em_2h,item.com_disponibilidade_em_2h,item.pedidos_com_janela_aberta_no_corte)
     is distinct from row(1::bigint,1::bigint,0::bigint,1::bigint) then
    raise exception 'G3 parcial deve respeitar o horário da leitura.';
  end if;
  select * into strict item from g3_friday where categoria='TOTAL' and distrito='TODOS';
  if row(item.pedidos_validos,item.com_proposta_em_2h,item.com_disponibilidade_em_2h,item.pedidos_com_janela_aberta_no_corte)
     is distinct from row(5::bigint,2::bigint,1::bigint,1::bigint) then
    raise exception 'G3 de sexta deve excluir a proposta no corte e a proposta anterior ao pedido.';
  end if;
  select * into strict item from g3_saturday where categoria='TOTAL' and distrito='TODOS';
  if row(item.pedidos_validos,item.com_proposta_em_2h,item.com_disponibilidade_em_2h,item.pedidos_com_janela_aberta_no_corte)
     is distinct from row(5::bigint,3::bigint,2::bigint,0::bigint) then
    raise exception 'G3 de sábado deve incorporar a proposta válida e fechar a janela.';
  end if;

  if (select array_agg(semana_inicio || ':' || prestadores_ativos order by semana_inicio) from g1)
     is distinct from array['2026-11-30:1', '2026-12-07:4', '2026-12-14:1'] then
    raise exception 'G1 deve contar apenas ações de agenda elegíveis e separar as semanas pela hora de São Paulo.';
  end if;
  if (select array_agg(prestador_id order by prestador_id) from ativacao)
     is distinct from array['${id(203)}','${id(204)}','${id(207)}','${id(208)}']::uuid[] then
    raise exception 'Q04b deve listar aprovados sem atividade elegível na semana, excluindo contas de teste.';
  end if;
  if (select valor from g4_partial where metrica like '%(G4)') is distinct from 2::numeric
     or (select valor from g4_closed where metrica like '%(G4)') is distinct from 3::numeric then
    raise exception 'G4 deve contar casas distintas pela saída e exigir o relatório antes do corte.';
  end if;
end $$;

do $$
begin
  -- 5 valid requests (one canceled, one from a test account); 2 with a real proposal within 2 h.
  if (select row(aprovados, pedidos_14d, com_proposta_2h, pagos_30d, politica_conferida) from q14
       where ocupacao = 'diarista' and distrito = 'moema')
     is distinct from row(2::bigint, 5::bigint, 2::bigint, 1::bigint, true) then
    raise exception 'Q14 deve contar aprovados, pedidos válidos, propostas em 2 h e pagos da célula.';
  end if;
  if (select row(aprovados, pedidos_14d, politica_conferida) from q14 where ocupacao = 'passadeira')
     is distinct from row(0::bigint, 0::bigint, false) then
    raise exception 'Q14 deve listar a passadeira mesmo sem dados.';
  end if;
  if (select array_agg(row(q.distrito, q.aprovados, q.pedidos_14d >= m.pedidos_14d)::text) from q14_region q join q14 m using (ocupacao) where ocupacao = 'diarista')
     is distinct from array['(grande-sao-paulo,2,t)'] or (select count(*) from q15_region) <> 8 then
    raise exception 'Sem lista gravada, Q14 e Q15 devem ler a região inteira como um lugar só.';
  end if;
  if (select count(*) from q15) <> 8
     or (select row(incompleta, pedidos, com_proposta_2h, pct_2h, verde) from q15 where semana_inicio = '2026-11-30')
        is distinct from row(true, 5::bigint, 2::bigint, 40.0::numeric, false) then
    raise exception 'Q15 deve mostrar 8 semanas por distrito e fechar a semana abaixo de 8 pedidos.';
  end if;
  if (select array_agg(origem || ':' || cadastros || ':' || enviados || ':' || aprovados || ':' || aprovados_na_celula order by origem) from q17)
     is distinct from array['escola:1:1:0:0', 'nao-registrada:5:5:5:0', 'portaria:2:2:2:2'] then
    raise exception 'Q17 deve contar cadastros, enviados e aprovados por origem, sem contas de teste e só no período.';
  end if;
  if (select row(pedidos, pct_1_resposta_30min, pct_3_respostas_24h, min_ate_primeira, concluidos, pct_pago_no_app, pct_avaliado)
        from q18 where semana = '2026-11-30')
     is distinct from row(5::bigint, 20.0::numeric, 0.0::numeric, 45.0::numeric, 1::bigint, 100.0::numeric, 0.0::numeric) then
    raise exception 'Q18 deve medir a primeira resposta, as três em 24 h, o pago no app e o avaliado, sem contas de teste.';
  end if;
  if (select row(pagos_total, pagos_30d, clientes_recompra_base, pagos_com_disputa) from q16)
     is distinct from row(1::bigint, 1::bigint, 0::bigint, 0::bigint) then
    raise exception 'Q16 deve contar o serviço pago fora das contas e dos pagamentos de teste.';
  end if;
end $$;

select 'Regressões de G1, G2, G3, G4, Q04b, Q11, do placar da célula (Q14 a Q16) do recrutamento por canal (Q17) e das respostas ao pedido (Q18) verificadas com dados sintéticos.';
rollback;
`;

if (process.argv[2] === '--sql') process.stdout.write(sql);
else console.log(await run(process.env.PGDATABASE ?? 'postgres', sql));
