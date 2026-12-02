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

const sql = `
begin;
set local search_path = pg_temp, pg_catalog;
create temp table neighborhoods (id uuid primary key, slug text);
create temp table requests (id uuid primary key, occupation_slug text, neighborhood_id uuid,
  status text, client_id uuid, created_at timestamptz);
create temp table proposals (request_id uuid, provider_id uuid, created_at timestamptz, available_from date);
create temp table bookings (id uuid primary key, origin text, provider_id uuid, client_id uuid, occupation_slug text);
create temp table booking_events (booking_id uuid, at timestamptz, to_status text);
create temp table quotes (id uuid primary key, provider_id uuid, status text);
create temp table payments (id uuid primary key, booking_id uuid, quote_id uuid, payer_id uuid,
  status text, amount_cents integer, updated_at timestamptz, received_at timestamptz);
create temp table audit_log (entity_id text, action text, at timestamptz, data jsonb);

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
insert into booking_events select id, '${serviceDate}'::timestamptz, 'paid' from bookings;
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

create temp view g2 as ${query('Q02')};
create temp view g2_without_payment_exclusions as ${query('Q02', { pagamentos_teste: '{}' })};
create temp view q11 as ${query('Q11')};
create temp view q11_without_payment_exclusions as ${query('Q11', { pagamentos_teste: '{}' })};
create temp view g3_partial as ${proposalsAt('2026-12-04', '2026-12-04 12:10Z')};
create temp view g3_friday as ${proposalsAt('2026-12-04', '2026-12-06 14:00Z')};
create temp view g3_saturday as ${proposalsAt('2026-12-05', '2026-12-06 14:00Z')};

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
end $$;

select 'Regressões de G2, G3 e Q11 verificadas com dados sintéticos.';
rollback;
`;

if (process.argv[2] === '--sql') process.stdout.write(sql);
else console.log(await run(process.env.PGDATABASE ?? 'postgres', sql));
