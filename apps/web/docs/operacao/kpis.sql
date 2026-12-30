-- =============================================================================
-- kpis.sql: consultas das métricas e dos portões do WorkEasy (documento O08,
-- docs/operacao/08-metricas-e-portoes.md). Só leitura.
--
-- Uso (banco de produção ou local; PGURL é a URL de conexão, guarde-a fora do repositório):
--   psql "$PGURL" -X -v desde=2026-11-09 -v ate=2026-12-23 -v janela_g3=2026-11-30 \
--        -v semana_ref=2026-11-23 -v "contas_teste={<uuid>,<uuid>}" \
--        -v "pagamentos_teste={<uuid>}" -f kpis.sql
--
-- Parâmetros (todos têm padrão, ver os blocos \if abaixo):
--   desde        primeiro dia do período de medição (D1 = 2026-11-09)
--   ate          último dia incluído (D45 = 2026-12-23)
--   janela_g3    início da janela do G3 (D22 = 2026-11-30). Para o acumulado desde o D1,
--                rode de novo com -v janela_g3=2026-11-09
--   semana_ref   segunda-feira da semana de referência da lista de ativação (Q04b)
--   contas_teste array de user ids das contas de teste (planilha contas_de_teste).
--                Padrão {} (nenhuma excluída). Um id de prestador vale também para
--                o cliente e o pagador da mesma conta.
--   pagamentos_teste array de payments.id dos pagamentos de ensaio conciliados.
--                    Padrão {}. Serve também quando não há conta do pagador vinculada.
--
-- Regras gerais:
--   - Tudo roda dentro de BEGIN READ ONLY ... ROLLBACK: um comando de escrita falha
--     aqui e nada é gravado.
--   - Semana = ISO (segunda a domingo) no fuso America/Sao_Paulo. Mês = mês civil de São Paulo.
--     Semana sem linha no resultado significa zero.
--   - Pagamento recebido = payments.status em ('received', 'confirmed'). Se o escrow for
--     ligado, 'held' e 'released' também são dinheiro recebido: revise antes.
--   - Valores em centavos na tabela; as consultas de valor já dividem por 100 (reais).
--   - Só nomes UNQUALIFIED de tabela (sem prefixo public.): a verificação roda o mesmo
--     arquivo sobre cópias das tabelas em um schema temporário.
--   - O resultado pode conter nomes de prestadores (Q04b) e de pessoas. Não o cole no
--     repositório: guarde em pasta privada (O01, seção 11.4).
-- =============================================================================

\if :{?desde}
\else
\set desde '2026-11-09'
\endif
\if :{?ate}
\else
\set ate '2026-12-23'
\endif
\if :{?janela_g3}
\else
\set janela_g3 '2026-11-30'
\endif
\if :{?semana_ref}
\else
\set semana_ref '2026-11-23'
\endif
\if :{?contas_teste}
\else
\set contas_teste '{}'
\endif
\if :{?pagamentos_teste}
\else
\set pagamentos_teste '{}'
\endif

\set ON_ERROR_STOP on

begin read only;
-- Q17 lê a tabela privada de origens (provider_signup_sources); as demais tabelas são de public.
set local search_path = public, private, pg_catalog;

-- =============================================================================
-- Q01. ESTRELA: serviços concluídos e pagos no app, por mês.
--   Agendamento: status completed ou released e pagamento recebido/confirmado.
--     Mês = data do evento 'completed' em booking_events (conclusão registrada).
--     origem 'agendamento_plataforma' = Trilha A (cobrança com split);
--     origem 'agendamento_proprio'    = agendamento do CRM do prestador (cobrança pela conta dele).
--   Orçamento aceito e pago (Trilha B): não tem ocupação nem etapa de conclusão no banco.
--     Conta-se pelo mês do pagamento: payments.received_at (desde 24/11/2026); linhas
--     anteriores não têm essa data e caem em payments.updated_at, uma aproximação.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
concluidos as (
  select e.booking_id, min(e.at) as em
    from booking_events e
   where e.to_status = 'completed'
   group by e.booking_id
),
agendamentos as (
  select case when b.origin = 'platform' then 'agendamento_plataforma'
              else 'agendamento_proprio' end as origem,
         c.em
    from bookings b
    join concluidos c on c.booking_id = b.id
   cross join teste t
   where b.status in ('completed', 'released')
     and exists (select 1 from payments p
                  where p.booking_id = b.id and p.status in ('received', 'confirmed')
                    and not coalesce(p.payer_id = any (t.ids), false)
                    and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false))
     and not coalesce((b.provider_id = any (t.ids)) or (b.client_id = any (t.ids)), false)
),
orcamentos as (
  select 'orcamento_pago'::text as origem, min(coalesce(p.received_at, p.updated_at)) as em
    from quotes q
    join payments p on p.quote_id = q.id and p.status in ('received', 'confirmed')
   cross join teste t
   where q.status = 'accepted'
     and not coalesce(q.provider_id = any (t.ids), false)
     and not coalesce(p.payer_id = any (t.ids), false)
     and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false)
   group by q.id
)
select to_char(date_trunc('month', x.em at time zone 'America/Sao_Paulo'), 'YYYY-MM') as mes,
       x.origem,
       count(*) as servicos
  from (select origem, em from agendamentos
        union all
        select origem, em from orcamentos) x
 cross join periodo pr
 where x.em >= pr.ini and x.em < pr.fim
 group by 1, 2
 order by 1, 2;

-- =============================================================================
-- Q02. G2: serviços pagos pela plataforma no período (O01, seção 5.1).
--   Um serviço conta uma vez (atendimento ou orçamento com ao menos um pagamento recebido
--   ou confirmado). Reembolso ou estorno tira o serviço, porque o status deixa de ser
--   recebido/confirmado.
--   Momento do pagamento: evento 'paid' em booking_events (atendimento); payments.received_at
--   (orçamento; cai em payments.updated_at, aproximação, nas linhas sem a data). Valor = soma dos pagamentos recebidos do serviço.
--   Exclui prestadores, clientes e pagadores identificados em contas_teste e os
--   recebimentos listados pelo payments.id em pagamentos_teste (O01, 5.1).
--   Categoria = categoria de lançamento da ocupação. Orçamento sai como "sem categoria de
--   lancamento": o banco não guarda a ocupação do orçamento.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
categorias(ocupacao, categoria) as (values
  ('psicologo', 'liberais'), ('fisioterapeuta', 'liberais'), ('nutricionista', 'liberais'),
  ('personal-trainer', 'liberais'), ('cabeleireiro', 'liberais'),
  ('manicure-e-pedicure', 'liberais'), ('barbeiro', 'liberais'), ('esteticista', 'liberais'),
  ('professor-particular', 'liberais'), ('aulas-de-ingles', 'liberais'),
  ('reforco-escolar', 'liberais'), ('aulas-de-idiomas', 'liberais'),
  ('diarista', 'limpeza'), ('limpeza-pesada-e-pre-mudanca', 'limpeza'), ('limpeza-pos-obra', 'limpeza'),
  ('limpeza-de-estofados', 'limpeza'), ('higienizacao-de-colchao', 'limpeza'),
  ('encanador', 'reparos'), ('pintor', 'reparos'), ('montador-de-moveis', 'reparos'),
  ('tecnico-de-eletrodomesticos', 'reparos'),
  ('cuidador-de-idosos', 'cuidado')
),
pagamentos_recebidos as (
  select p.booking_id, p.quote_id, p.amount_cents, p.received_at, p.updated_at
    from payments p
   cross join teste t
   where p.status in ('received', 'confirmed')
     and not coalesce(p.payer_id = any (t.ids), false)
     and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false)
),
servicos as (
  select case when b.origin = 'platform' then 'A (conta da plataforma)'
              else 'B (conta do prestador)' end as trilha,
         'atendimento'::text as tipo,
         b.provider_id,
         b.client_id,
         b.occupation_slug as ocupacao,
         (select min(e.at) from booking_events e
           where e.booking_id = b.id and e.to_status = 'paid') as pago_em,
         (select sum(p.amount_cents) from pagamentos_recebidos p
           where p.booking_id = b.id) as valor_cents
    from bookings b
   where exists (select 1 from pagamentos_recebidos p where p.booking_id = b.id)
  union all
  select 'B (conta do prestador)'::text, 'orcamento'::text,
         q.provider_id, null::uuid, null::text,
         (select min(coalesce(p.received_at, p.updated_at)) from pagamentos_recebidos p
           where p.quote_id = q.id),
         (select sum(p.amount_cents) from pagamentos_recebidos p where p.quote_id = q.id)
    from quotes q
   where q.status = 'accepted'
     and exists (select 1 from pagamentos_recebidos p where p.quote_id = q.id)
)
select s.trilha,
       s.tipo,
       coalesce(cat.categoria, 'sem categoria de lancamento') as categoria,
       count(*) as servicos_pagos,
       count(distinct s.provider_id) as prestadores,
       round(sum(s.valor_cents) / 100.0, 2) as valor_reais
  from servicos s
  left join categorias cat on cat.ocupacao = s.ocupacao
 cross join teste t
 cross join periodo pr
 where s.pago_em >= pr.ini and s.pago_em < pr.fim
   and not coalesce((s.provider_id = any (t.ids)) or (s.client_id = any (t.ids)), false)
 group by 1, 2, 3
 order by 1, 2, 3;

-- =============================================================================
-- Q03. LIQUIDEZ E G3: pedidos válidos por categoria e distrito, e tempo até a primeira proposta.
--   Janela: pedidos criados de janela_g3 até ate (G3 = D22 a D45).
--   Pedido válido: ocupação de categoria de lançamento, distrito do piloto, sem contas de
--     teste, sem status 'canceled' (cancelado pelo cliente, O01 5.1).
--   Relógio: requests.created_at, ou a abertura da janela de atendimento se o pedido chegou
--     fora dela (segunda a sexta 8h a 17h30; sábado 8h a 14h; domingo, abre na segunda 8h).
--     Feriados não são descontados: ajuste à mão nesses dias.
--   Proposta: primeira proposta registrada entre a abertura do pedido e o corte observado,
--     sem prestador de teste. A contagem geral é um teto para G3.
--     O corte é o menor valor entre o fim de ate e o horário da consulta.
--   Medimos também a primeira proposta com available_from preenchido e data compatível
--     com o dia do envio. O indicador usa a data disponível na leitura da proposta.
--   Linha TOTAL: confronte entrega, qualificação, pedidos com janela aberta e Trilha B
--     com a planilha antes de decidir o portão (>= 70% com pelo menos 30 pedidos válidos).
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'janela_g3')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         least(now(), (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo')) as fim
),
categorias(ocupacao, categoria) as (values
  ('psicologo', 'liberais'), ('fisioterapeuta', 'liberais'), ('nutricionista', 'liberais'),
  ('personal-trainer', 'liberais'), ('cabeleireiro', 'liberais'),
  ('manicure-e-pedicure', 'liberais'), ('barbeiro', 'liberais'), ('esteticista', 'liberais'),
  ('professor-particular', 'liberais'), ('aulas-de-ingles', 'liberais'),
  ('reforco-escolar', 'liberais'), ('aulas-de-idiomas', 'liberais'),
  ('diarista', 'limpeza'), ('limpeza-pesada-e-pre-mudanca', 'limpeza'), ('limpeza-pos-obra', 'limpeza'),
  ('limpeza-de-estofados', 'limpeza'), ('higienizacao-de-colchao', 'limpeza'),
  ('encanador', 'reparos'), ('pintor', 'reparos'), ('montador-de-moveis', 'reparos'),
  ('tecnico-de-eletrodomesticos', 'reparos'),
  ('cuidador-de-idosos', 'cuidado')
),
piloto(slug) as (values
  ('moema'), ('vila-mariana'), ('saude'), ('campo-belo'), ('jabaquara')
),
pedidos_base as (
  select r.id,
         cat.categoria,
         n.slug as distrito,
         r.created_at as criado_em,
         (r.created_at at time zone 'America/Sao_Paulo') as local_ts
    from requests r
    join categorias cat on cat.ocupacao = r.occupation_slug
    join neighborhoods n on n.id = r.neighborhood_id
    join piloto pl on pl.slug = n.slug
   cross join teste t
   cross join periodo pr
   where r.created_at >= pr.ini and r.created_at < pr.fim
     and r.status <> 'canceled'
     and not coalesce(r.client_id = any (t.ids), false)
),
pedidos as (
  select b.id,
         b.categoria,
         b.distrito,
         (case
           when extract(isodow from b.local_ts) between 1 and 5 and b.local_ts::time < time '08:00'
             then date_trunc('day', b.local_ts) + interval '8 hours'
           when extract(isodow from b.local_ts) between 1 and 5 and b.local_ts::time >= time '17:30'
             then date_trunc('day', b.local_ts) + interval '1 day 8 hours'
           when extract(isodow from b.local_ts) = 6 and b.local_ts::time < time '08:00'
             then date_trunc('day', b.local_ts) + interval '8 hours'
           when extract(isodow from b.local_ts) = 6 and b.local_ts::time >= time '14:00'
             then date_trunc('day', b.local_ts) + interval '2 days 8 hours'
           when extract(isodow from b.local_ts) = 7
             then date_trunc('day', b.local_ts) + interval '1 day 8 hours'
           else b.local_ts
         end at time zone 'America/Sao_Paulo') as relogio
    from pedidos_base b
),
primeira_proposta as (
  select pr.request_id,
         min(pr.created_at) as primeira,
         min(pr.created_at) filter (
           where pr.available_from >= (pr.created_at at time zone 'America/Sao_Paulo')::date
         ) as primeira_com_disponibilidade
    from proposals pr
    join pedidos_base b on b.id = pr.request_id
   cross join teste t
   cross join periodo corte
   where pr.created_at >= b.criado_em and pr.created_at < corte.fim
     and not coalesce(pr.provider_id = any (t.ids), false)
   group by pr.request_id
),
resultado as (
  select p.categoria,
         p.distrito,
         pp.primeira as proposta_em,
         greatest(0, extract(epoch from (pp.primeira - p.relogio)) / 60.0) as minutos_ate_proposta,
         pp.primeira <= p.relogio + interval '2 hours' as em_2h,
         pp.primeira_com_disponibilidade <= p.relogio + interval '2 hours' as com_disponibilidade_em_2h,
         p.relogio + interval '2 hours' >= corte.fim as janela_aberta_no_corte
    from pedidos p
    left join primeira_proposta pp on pp.request_id = p.id
   cross join periodo corte
)
select coalesce(categoria, 'TOTAL') as categoria,
       coalesce(distrito, 'TODOS') as distrito,
       count(*) as pedidos_validos,
       count(*) filter (where em_2h) as com_proposta_em_2h,
       round(100.0 * count(*) filter (where em_2h) / nullif(count(*), 0), 1) as percentual_2h,
       round((percentile_cont(0.5) within group (order by minutos_ate_proposta)
              filter (where proposta_em is not null))::numeric, 0) as mediana_minutos,
       count(*) filter (where com_disponibilidade_em_2h) as com_disponibilidade_em_2h,
       round(100.0 * count(*) filter (where com_disponibilidade_em_2h) / nullif(count(*), 0), 1)
         as percentual_com_disponibilidade_2h,
       count(*) filter (where janela_aberta_no_corte) as pedidos_com_janela_aberta_no_corte
  from resultado
 group by rollup (categoria, distrito)
 order by 1, 2;

-- =============================================================================
-- Q03b. DEMANDA FORA DO ESCOPO: pedidos do período que não entram no G3 (ocupação fora das
--   categorias de lançamento ou distrito fora do piloto). Conte à parte como demanda
--   (O01, seção 5.1). Mesmas exclusões de teste e de cancelados do Q03.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
categorias(ocupacao, categoria) as (values
  ('psicologo', 'liberais'), ('fisioterapeuta', 'liberais'), ('nutricionista', 'liberais'),
  ('personal-trainer', 'liberais'), ('cabeleireiro', 'liberais'),
  ('manicure-e-pedicure', 'liberais'), ('barbeiro', 'liberais'), ('esteticista', 'liberais'),
  ('professor-particular', 'liberais'), ('aulas-de-ingles', 'liberais'),
  ('reforco-escolar', 'liberais'), ('aulas-de-idiomas', 'liberais'),
  ('diarista', 'limpeza'), ('limpeza-pesada-e-pre-mudanca', 'limpeza'), ('limpeza-pos-obra', 'limpeza'),
  ('limpeza-de-estofados', 'limpeza'), ('higienizacao-de-colchao', 'limpeza'),
  ('encanador', 'reparos'), ('pintor', 'reparos'), ('montador-de-moveis', 'reparos'),
  ('tecnico-de-eletrodomesticos', 'reparos'),
  ('cuidador-de-idosos', 'cuidado')
),
piloto(slug) as (values
  ('moema'), ('vila-mariana'), ('saude'), ('campo-belo'), ('jabaquara')
)
select to_char(date_trunc('week', (r.created_at at time zone 'America/Sao_Paulo')), 'YYYY-MM-DD') as semana_inicio,
       count(*) as pedidos_fora_do_escopo
  from requests r
  left join categorias cat on cat.ocupacao = r.occupation_slug
  left join neighborhoods n on n.id = r.neighborhood_id
  left join piloto pl on pl.slug = n.slug
 cross join teste t
 cross join periodo pr
 where r.created_at >= pr.ini and r.created_at < pr.fim
   and r.status <> 'canceled'
   and not coalesce(r.client_id = any (t.ids), false)
   and (cat.categoria is null or pl.slug is null)
 group by 1
 order by 1;

-- =============================================================================
-- Q04. G1 E GUARDA: prestadores ativos na agenda, por semana ISO (O01, 5.1).
--   Ativo na semana = prestador APROVADO com ao menos um evento de agenda na semana:
--     booking_events.actor_id = prestador (criou, aceitou, iniciou ou concluiu um atendimento);
--     availability.created_at (horário cadastrado); time_off.created_at (folga cadastrada).
--   Não conta: ação do cliente, cancelamento, eventos de atendimentos de contas de teste (cliente ou prestador
--   na lista), plantão do Cuidado (shifts), evento feito por você no aparelho do prestador.
--   Aprovação é a atual (providers.status = 'approved'): não há histórico.
--   Desde 24/11/2026 existe providers.approved_at (primeira aprovação); a consulta ainda usa a
--   situação atual, porque as linhas antigas não têm a data.
--   G1 passa com 30 ou mais prestadores nas semanas 5 (07/12) e 6 (14/12) do D1 ao D45.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
aprovados as (
  select p.id
    from providers p
   cross join teste t
   where p.status = 'approved'
     and not coalesce(p.id = any (t.ids), false)
),
eventos_agenda as (
  select e.actor_id as prestador_id, e.at as em
    from booking_events e
    join bookings b on b.id = e.booking_id
   cross join teste t
   where e.actor_id = b.provider_id
     and e.to_status in ('requested', 'accepted', 'in_progress', 'completed')
     and not coalesce((b.client_id = any (t.ids)) or (b.provider_id = any (t.ids)), false)
  union all
  select a.provider_id, a.created_at from availability a
  union all
  select f.provider_id, f.created_at from time_off f
)
select to_char(date_trunc('week', (ev.em at time zone 'America/Sao_Paulo')), 'YYYY-MM-DD') as semana_inicio,
       count(distinct ev.prestador_id) as prestadores_ativos
  from eventos_agenda ev
  join aprovados ap on ap.id = ev.prestador_id
 cross join periodo pr
 where ev.em >= pr.ini and ev.em < pr.fim
 group by 1
 order by 1;

-- =============================================================================
-- Q04b. LISTA DE ATIVAÇÃO (D22, O01 seção 13): aprovados sem evento de agenda na semana de
--   referência (semana_ref, segunda a domingo). DADO PESSOAL: não sai da pasta privada.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
semana as (
  select ((:'semana_ref')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'semana_ref')::date + 7)::timestamp at time zone 'America/Sao_Paulo') as fim
),
eventos_agenda as (
  select e.actor_id as prestador_id, e.at as em
    from booking_events e
    join bookings b on b.id = e.booking_id
   cross join teste t
   where e.actor_id = b.provider_id
     and e.to_status in ('requested', 'accepted', 'in_progress', 'completed')
     and not coalesce((b.client_id = any (t.ids)) or (b.provider_id = any (t.ids)), false)
  union all
  select a.provider_id, a.created_at from availability a
  union all
  select f.provider_id, f.created_at from time_off f
)
select p.id as prestador_id,
       p.display_name as nome,
       (select string_agg(po.occupation_slug, ', ' order by po.occupation_slug)
          from provider_occupations po
         where po.provider_id = p.id and po.approved) as ocupacoes_aprovadas
  from providers p
 cross join teste t
 cross join semana s
 where p.status = 'approved'
   and not coalesce(p.id = any (t.ids), false)
   and not exists (select 1 from eventos_agenda ev
                    where ev.prestador_id = p.id and ev.em >= s.ini and ev.em < s.fim)
 order by p.display_name;

-- =============================================================================
-- Q05. FUNIL DE PRESTADORES (O01, 5.2), acumulado até ate.
--   Cadastro enviado: audit_log 'provider.submitted' no período (distinto por prestador).
--   Aprovado: providers.status = 'approved' hoje (sem histórico de datas).
--   Para coorte por data de aprovação, usar providers.approved_at (desde 24/11/2026).
--   Agenda ativa: 5 dos 6 itens do checklist, os que o banco vê:
--     (1) availability; (2) services ativo com duração; (3) onde o
--     prestador está (DD246); (5) ao menos 3 provider_clients; (6) ao menos 1 atendimento
--     origem 'own' criado pelo prestador. O item 4 (página lida pelo prestador) não está no banco.
--   Recebimento ativo: provider_payment_accounts.status = 'active'.
--   1ª proposta: proposals do prestador. 1º serviço pago: atendimento ou orçamento com
--     pagamento recebido ou confirmado.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
aprovados as (
  select p.id, p.base_neighborhood_id
    from providers p
   cross join teste t
   where p.status = 'approved'
     and not coalesce(p.id = any (t.ids), false)
),
agenda_ativa as (
  select a.id
    from aprovados a
   where exists (select 1 from availability av where av.provider_id = a.id)
     and exists (select 1 from services s
                  where s.provider_id = a.id and s.active and s.duration_minutes is not null)
     and a.base_neighborhood_id is not null
     and (select count(*) from provider_clients pc where pc.provider_id = a.id) >= 3
     and exists (select 1 from bookings b where b.provider_id = a.id and b.origin = 'own')
),
pagou as (
  select b.provider_id as prestador_id
    from bookings b
   cross join teste t
   where not coalesce(b.client_id = any (t.ids), false)
     and exists (select 1 from payments p
                  where p.booking_id = b.id and p.status in ('received', 'confirmed')
                    and not coalesce(p.payer_id = any (t.ids), false)
                    and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false))
  union
  select q.provider_id
    from quotes q
   cross join teste t
   where exists (select 1 from payments p
                  where p.quote_id = q.id and p.status in ('received', 'confirmed')
                    and not coalesce(p.payer_id = any (t.ids), false)
                    and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false))
)
select 1 as ordem,
       'cadastro enviado para analise (no periodo)' as etapa,
       (select count(distinct x.entity_id)
          from audit_log x, periodo pr, teste t
         where x.action = 'provider.submitted'
           and x.at >= pr.ini and x.at < pr.fim
           and not coalesce(
                 (case when x.entity_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                       then x.entity_id::uuid end) = any (t.ids), false)) as prestadores
union all
select 2, 'aprovados (hoje)', (select count(*) from aprovados)
union all
select 3, 'agenda ativa (5 dos 6 itens que o banco ve)', (select count(*) from agenda_ativa)
union all
select 4, 'recebimento ativo (conta Asaas active)',
       (select count(*) from aprovados a
          join provider_payment_accounts pa on pa.provider_id = a.id and pa.status = 'active')
union all
select 5, '1a proposta enviada',
       (select count(distinct pr.provider_id)
          from proposals pr join aprovados a on a.id = pr.provider_id)
union all
select 6, '1o servico pago (atendimento ou orcamento)',
       (select count(distinct w.prestador_id)
          from pagou w join aprovados a on a.id = w.prestador_id)
order by 1;

-- =============================================================================
-- Q06. PARCELA PAGA NO APP (indício de vazamento; O01, 11.1), por semana.
--   Só agendamentos de origem 'platform' concluídos no período (evento 'completed').
--   Pago no app = pagamento recebido ou confirmado do atendimento. Orçamento não entra
--   (sem etapa de conclusão no banco).
--   Leitura: queda da parcela pede investigação (combinado por fora? pagamento falhou?)
--   antes de qualquer ação. Não há tática contra o cliente (O01, 10.4).
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
concluidos as (
  select b.id,
         b.provider_id,
         b.client_id,
         min(e.at) as em,
         exists (select 1 from payments p cross join teste t
                  where p.booking_id = b.id and p.status in ('received', 'confirmed')
                    and not coalesce(p.payer_id = any (t.ids), false)
                    and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false)) as pago
    from bookings b
    join booking_events e on e.booking_id = b.id and e.to_status = 'completed'
   where b.origin = 'platform'
     and b.status in ('completed', 'released')
   group by b.id, b.provider_id, b.client_id
)
select to_char(date_trunc('week', (c.em at time zone 'America/Sao_Paulo')), 'YYYY-MM-DD') as semana_inicio,
       count(*) as concluidos,
       count(*) filter (where c.pago) as pagos_no_app,
       round(100.0 * count(*) filter (where c.pago) / nullif(count(*), 0), 1) as parcela_paga_no_app_pct
  from concluidos c
 cross join teste t
 cross join periodo pr
 where c.em >= pr.ini and c.em < pr.fim
   and not coalesce((c.provider_id = any (t.ids)) or (c.client_id = any (t.ids)), false)
 group by 1
 order by 1;

-- =============================================================================
-- Q07 e Q08 (Pro) foram aposentadas em 21/12/2026 (plano LO-06): o Pro deixou de existir
--   e a receita é a comissão de 10% por serviço, sem mensalidade (D14). Os números ficam
--   reservados para não confundir memorandos antigos. Placar da célula e portões: Q14 a Q16.
-- =============================================================================

-- =============================================================================
-- Q09. CUIDADO: G4 e plantões por semana (O01, 5.1 e 12).
--   Família G4 = casa com ao menos 1 plantão completed cuja saída ocorreu no período.
--     A entrada precede a saída e o relatório foi enviado antes do corte da leitura.
--     Incidente grave aberto não está no banco: confira a planilha cuidado antes de contar.
--   Plantões por semana ISO do início do plantão. Marcado = com cuidador designado
--     (assigned, checked_in, completed, no_show).
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         least(now(), (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo')) as fim
),
familias_g4 as (
  select h.id as casa
    from households h
   cross join teste t
   cross join periodo pr
   where not coalesce(h.owner_id = any (t.ids), false)
     and exists (
       select 1
         from shifts s
         join checkins saida on saida.shift_id = s.id and saida.kind = 'out'
         join daily_reports relatorio on relatorio.shift_id = s.id
        where s.household_id = h.id
          and s.status = 'completed'
          and saida.at >= pr.ini and saida.at < pr.fim
          and relatorio.created_at < pr.fim
          and not coalesce(s.provider_id = any (t.ids), false)
          and exists (select 1 from checkins entrada
                       where entrada.shift_id = s.id and entrada.kind = 'in' and entrada.at <= saida.at)
     )
)
select 'familias com plantao concluido e relatorio (G4)'::text as metrica,
       (select count(*) from familias_g4)::numeric as valor
union all
select 'casas cadastradas no periodo',
       (select count(*) from households h, teste t, periodo pr
         where h.created_at >= pr.ini and h.created_at < pr.fim
           and not coalesce(h.owner_id = any (t.ids), false))::numeric;

with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
)
select to_char(date_trunc('week', (lower(s.period) at time zone 'America/Sao_Paulo')), 'YYYY-MM-DD') as semana_inicio,
       count(*) filter (where s.status in ('assigned', 'checked_in', 'completed', 'no_show')) as marcados,
       count(*) filter (where s.status = 'completed') as concluidos,
       count(*) filter (where s.status = 'canceled') as cancelados,
       count(*) filter (where s.status = 'no_show') as faltas,
       count(*) filter (where s.status in ('open', 'offered')) as sem_cuidador
  from shifts s
  join households h on h.id = s.household_id
 cross join teste t
 cross join periodo pr
 where lower(s.period) >= pr.ini and lower(s.period) < pr.fim
   and not coalesce(h.owner_id = any (t.ids), false)
   and not coalesce(s.provider_id = any (t.ids), false)
 group by 1
 order by 1;

-- =============================================================================
-- Q10. DISPUTAS, ALERTAS DE DINHEIRO E SUSPENSÕES (O01, 11.1 e 13.4; DECISOES, seção 4).
--   Taxa de disputa (coorte): atendimentos com pagamento confirmado no período (evento 'paid')
--     que alguma vez foram para 'disputed'. Meta do DECISOES, seção 4: menos de 10%.
--   Alertas de dinheiro (audit_log, sem filtro de teste: são integridade): ver a lista abaixo.
--     Em aberto = sem payment.refunded_after_cancel nem payment.reviewed depois, no mesmo pagamento.
--   Suspensões: provider.status para 'suspended' no período (gatilho 13.4, item 1).
--   A meta de zero violação de regra não está no banco: promessa proibida e documento fora
--   do app vêm da planilha incidentes.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
pagos_no_periodo as (
  select e.booking_id
    from booking_events e, periodo pr
   where e.to_status = 'paid' and e.at >= pr.ini and e.at < pr.fim
     and exists (select 1 from payments p cross join teste t
                  where p.booking_id = e.booking_id and p.status in ('received', 'confirmed')
                    and not coalesce(p.payer_id = any (t.ids), false)
                    and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false))
   group by e.booking_id
),
coorte as (
  select b.id,
         exists (select 1 from booking_events d
                  where d.booking_id = b.id and d.to_status = 'disputed') as foi_disputado
    from bookings b
    join pagos_no_periodo p on p.booking_id = b.id
   cross join teste t
   where not coalesce((b.provider_id = any (t.ids)) or (b.client_id = any (t.ids)), false)
)
select 'atendimentos pagos no periodo (coorte)'::text as metrica,
       count(*)::numeric as valor
  from coorte
union all
select 'desses, alguma vez em disputa', count(*) filter (where foi_disputado)::numeric from coorte
union all
select 'taxa de disputa da coorte (%)',
       round(100.0 * count(*) filter (where foi_disputado) / nullif(count(*), 0), 1) from coorte
union all
select 'disputas abertas agora (todo o banco)',
       (select count(*) from bookings where status = 'disputed')::numeric
union all
select 'alerta de dinheiro em aberto (refund_failed ou received_after_cancel)',
       (select count(*)
          from audit_log e
         where e.entity = 'payments'
           and e.action in ('payment.refund_failed', 'payment.received_after_cancel')
           and not exists (select 1 from audit_log h
                            where h.entity = 'payments' and h.entity_id = e.entity_id
                              and h.action in ('payment.refunded_after_cancel', 'payment.reviewed')
                              and h.id > e.id))::numeric
union all
select 'suspensoes no periodo (provider.status = suspended)',
       (select count(*)
          from audit_log a, periodo pr
         where a.action = 'provider.status' and a.data->>'to' = 'suspended'
           and a.at >= pr.ini and a.at < pr.fim)::numeric;

-- Alertas de integridade por tipo, no período (sem filtro de teste de propósito).
-- Entradas que o banco grava quando algo sai do esperado (O01, 13.4 item 2 e 11.1).
with periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
)
select a.action as alerta,
       count(*) as ocorrencias
  from audit_log a, periodo pr
 where a.at >= pr.ini and a.at < pr.fim
   and a.action in ('payment.refund_failed', 'payment.received_after_cancel', 'payment.void_paid',
                    'payment_event.failed', 'payment_event.unverified',
                    'occupation.approval_revoked')
 group by 1
 order by 1;

-- =============================================================================
-- Q11. CUSTO POR PRESTADOR APROVADO E POR SERVIÇO PAGO (O01, 11.1; cálculo único no D45).
--   O banco só dá os denominadores. Os numeradores estão fora do banco:
--     gasto de aquisição: planilha dinheiro (linha de aquisição);
--     horas: planilha horas (categorias R e O, e D se for aquisição).
--   Custo por prestador = (gasto + horas x valor da hora) / prestadores aprovados.
--   Custo por serviço pago = (gasto + horas x valor da hora) / serviços pagos.
--   Serviços pagos usam o mesmo conjunto e a mesma janela de Q02.
--   Aprovado no período = primeira aprovação (audit 'provider.status' de draft ou
--   pending_review para approved). Reativação de suspenso não conta.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
pagamentos_recebidos as (
  select p.booking_id, p.quote_id, p.received_at, p.updated_at
    from payments p
   cross join teste t
   where p.status in ('received', 'confirmed')
     and not coalesce(p.payer_id = any (t.ids), false)
     and not coalesce(p.id = any (:'pagamentos_teste'::uuid[]), false)
),
servicos_pagos as (
  select min(e.at) as pago_em
    from booking_events e
    join bookings b on b.id = e.booking_id
   cross join teste t
   where e.to_status = 'paid'
     and exists (select 1 from pagamentos_recebidos p where p.booking_id = b.id)
     and not coalesce((b.provider_id = any (t.ids)) or (b.client_id = any (t.ids)), false)
   group by b.id
  union all
  select min(coalesce(p.received_at, p.updated_at)) as pago_em
    from quotes q
    join pagamentos_recebidos p on p.quote_id = q.id
   cross join teste t
   where q.status = 'accepted'
     and not coalesce(q.provider_id = any (t.ids), false)
   group by q.id
)
select 'prestadores aprovados no periodo (primeira aprovacao)'::text as metrica,
       count(distinct a.entity_id)::numeric as valor
  from audit_log a, periodo pr, teste t
 where a.action = 'provider.status'
   and a.data->>'to' = 'approved'
   and a.data->>'from' in ('draft', 'pending_review')
   and a.at >= pr.ini and a.at < pr.fim
   and not coalesce(
         (case when a.entity_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
               then a.entity_id::uuid end) = any (t.ids), false)
union all
select 'servicos pagos no periodo (atendimento e orcamento; sem a regra de categoria)',
       count(*)::numeric
  from servicos_pagos s, periodo pr
 where s.pago_em >= pr.ini and s.pago_em < pr.fim;

-- =============================================================================
-- Q12. COBERTURA E FREIO DE OFERTA (O01, seção 4 e D16/D24).
--   Oferta = prestadores aprovados na ocupação e no distrito (registro não rejeitado).
--   Demanda = pedidos dos 14 dias até 'ate' na mesma ocupação e distrito (sem cancelados e testes).
--   freio    : 8 ou mais aprovados e menos de 3 pedidos em 14 dias (não recrutar mais).
--   reposicao: menos de 5 aprovados (recrutar reposição).
--   Pares sem nenhum aprovado não aparecem aqui: aparecem como pedidos sem proposta no Q03.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
piloto(slug) as (values
  ('moema'), ('vila-mariana'), ('saude'), ('campo-belo'), ('jabaquara')
),
categorias(ocupacao, categoria) as (values
  ('psicologo', 'liberais'), ('fisioterapeuta', 'liberais'), ('nutricionista', 'liberais'),
  ('personal-trainer', 'liberais'), ('cabeleireiro', 'liberais'),
  ('manicure-e-pedicure', 'liberais'), ('barbeiro', 'liberais'), ('esteticista', 'liberais'),
  ('professor-particular', 'liberais'), ('aulas-de-ingles', 'liberais'),
  ('reforco-escolar', 'liberais'), ('aulas-de-idiomas', 'liberais'),
  ('diarista', 'limpeza'), ('limpeza-pesada-e-pre-mudanca', 'limpeza'), ('limpeza-pos-obra', 'limpeza'),
  ('limpeza-de-estofados', 'limpeza'), ('higienizacao-de-colchao', 'limpeza'),
  ('encanador', 'reparos'), ('pintor', 'reparos'), ('montador-de-moveis', 'reparos'),
  ('tecnico-de-eletrodomesticos', 'reparos'),
  ('cuidador-de-idosos', 'cuidado')
),
oferta as (
  select po.occupation_slug as ocupacao,
         n.slug as distrito,
         count(distinct p.id) as aprovados
    from providers p
    join provider_occupations po
      on po.provider_id = p.id and po.approved and po.registry_status <> 'rejected'
    join categorias cat on cat.ocupacao = po.occupation_slug
    join provider_neighborhoods pn on pn.provider_id = p.id
    join neighborhoods n on n.id = pn.neighborhood_id
    join piloto pl on pl.slug = n.slug
   cross join teste t
   where p.status = 'approved'
     and not coalesce(p.id = any (t.ids), false)
   group by 1, 2
),
demanda as (
  select r.occupation_slug as ocupacao,
         n.slug as distrito,
         count(*) as pedidos_14d
    from requests r
    join neighborhoods n on n.id = r.neighborhood_id
    join piloto pl on pl.slug = n.slug
   cross join teste t
   where r.created_at >= (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') - interval '14 days'
     and r.created_at < (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo')
     and r.status <> 'canceled'
     and not coalesce(r.client_id = any (t.ids), false)
   group by 1, 2
)
select cat.categoria,
       o.distrito,
       o.ocupacao,
       o.aprovados,
       coalesce(d.pedidos_14d, 0) as pedidos_14d,
       case
         when o.aprovados >= 8 and coalesce(d.pedidos_14d, 0) < 3 then 'freio'
         when o.aprovados < 5 then 'reposicao'
         else 'ok'
       end as alerta
  from oferta o
  join categorias cat on cat.ocupacao = o.ocupacao
  left join demanda d on d.ocupacao = o.ocupacao and d.distrito = o.distrito
 order by 1, 2, 3;

-- =============================================================================
-- Q13. HORAS DO FUNDADOR, CAIXA E CONVERSÃO DA PLANILHA: fora do banco.
--   Horas (planilha horas, teto de 60 h por semana), gastos (planilha dinheiro) e a
--   lista de contas de teste (planilha contas_de_teste) não estão no banco. Nenhuma
--   consulta deste arquivo as lê. Use os totais da planilha no memorando do D45.
-- =============================================================================

-- =============================================================================
-- Q14. PLACAR DA CÉLULA (plano LO-06; O08, seção 3.1): por ocupação e distrito.
--   Célula = ocupações diarista e passadeira (edite a lista "ocupacoes" para ler outra
--     categoria) nos distritos gravados em platform_settings.pilot_neighborhoods. Lista vazia
--     (DD246): uma linha, a cidade de São Paulo e a região metropolitana inteiras.
--   Aprovados = prestador aprovado, com a ocupação aprovada e o distrito entre os que atende.
--   Pedido válido = não cancelado, sem contas de teste, criado nos 14 dias até ate.
--   Proposta em 2 h = proposta de prestador fora de contas_teste até 2 h depois da criação
--     (simplificação do relógio do Q03, que também pula para a janela de atendimento).
--   Pago = atendimento do pedido com pagamento recebido (received, confirmed, held,
--     released) nos 30 dias até ate, fora de contas_teste e pagamentos_teste.
--   Mesma conta da tela "Portões de abertura" do admin (admin_liquidity_gates).
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids, :'pagamentos_teste'::uuid[] as pagamentos
),
corte as (
  select (:'ate')::date as dia
),
ocupacoes(slug) as (values ('diarista'), ('passadeira')),
gravados as (
  select n.id, n.slug from neighborhoods n
   where n.slug in (select jsonb_array_elements_text(coalesce(
           (select s.value from platform_settings s where s.key = 'pilot_neighborhoods'), '[]'::jsonb)))
),
-- Sem lista gravada (DD246), a região inteira é uma linha só, com id nulo
distritos as (
  select * from gravados
  union all
  select null::uuid, 'grande-sao-paulo' where not exists (select from gravados)
),
pedidos as (
  select r.occupation_slug as ocupacao, r.neighborhood_id as distrito,
         exists (select from proposals p cross join teste t2
                  where p.request_id = r.id and p.created_at >= r.created_at
                    and p.created_at <= r.created_at + interval '2 hours'
                    and not coalesce(p.provider_id = any (t2.ids), false)) as em_2h
    from requests r cross join teste t cross join corte c
   where r.status <> 'canceled'
     and not coalesce(r.client_id = any (t.ids), false)
     and (r.created_at at time zone 'America/Sao_Paulo')::date between c.dia - 13 and c.dia
),
pagos as (
  select b.occupation_slug as ocupacao, r.neighborhood_id as distrito
    from bookings b
    join requests r on r.id = b.request_id
    join payments pay on pay.booking_id = b.id and pay.status in ('received', 'confirmed', 'held', 'released')
   cross join teste t cross join corte c
   where not coalesce(b.client_id = any (t.ids), false)
     and not (pay.id = any (t.pagamentos))
   group by b.id, b.occupation_slug, r.neighborhood_id, c.dia
  having (min(coalesce(pay.received_at, pay.updated_at)) at time zone 'America/Sao_Paulo')::date between c.dia - 29 and c.dia
)
select o.slug as ocupacao,
       d.slug as distrito,
       (select count(distinct pr.id) from providers pr
          join provider_occupations po on po.provider_id = pr.id and po.occupation_slug = o.slug and po.approved
          left join provider_neighborhoods pn on pn.provider_id = pr.id and pn.neighborhood_id = d.id
         cross join teste t
         where pr.status = 'approved' and (d.id is null or pn.provider_id is not null) and not coalesce(pr.id = any (t.ids), false)) as aprovados,
       (select count(*) from pedidos x where x.ocupacao = o.slug and (d.id is null or x.distrito = d.id)) as pedidos_14d,
       (select count(*) from pedidos x where x.ocupacao = o.slug and (d.id is null or x.distrito = d.id) and x.em_2h) as com_proposta_2h,
       (select count(*) from pagos x where x.ocupacao = o.slug and (d.id is null or x.distrito = d.id)) as pagos_30d,
       exists (select from occupation_policies op where op.occupation_slug = o.slug) as politica_conferida
  from ocupacoes o cross join distritos d
 order by 1, 2;

-- =============================================================================
-- Q15. PORTÃO DE DISTRITO (O08, seção 3.2): as 8 semanas ISO até a semana de ate, por distrito.
--   Semana verde = pelo menos 8 pedidos válidos da célula e 70% deles com proposta em 2 h.
--   O portão abre com 2 semanas COMPLETAS verdes seguidas, 5 aprovados no distrito novo e
--   o dono abaixo de 10 h por semana (fora do banco). A semana de ate pode estar incompleta.
--   Mesmas regras de pedido válido e de proposta do Q14.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
corte as (
  select (:'ate')::date as dia, date_trunc('week', (:'ate')::date)::date as semana
),
ocupacoes(slug) as (values ('diarista'), ('passadeira')),
gravados as (
  select n.id, n.slug from neighborhoods n
   where n.slug in (select jsonb_array_elements_text(coalesce(
           (select s.value from platform_settings s where s.key = 'pilot_neighborhoods'), '[]'::jsonb)))
),
-- Sem lista gravada (DD246), a região inteira é uma linha só, com id nulo
distritos as (
  select * from gravados
  union all
  select null::uuid, 'grande-sao-paulo' where not exists (select from gravados)
),
semanas as (
  select c.semana - 7 * k as inicio, k = 0 as incompleta from corte c cross join generate_series(0, 7) k
),
pedidos as (
  select r.neighborhood_id as distrito,
         date_trunc('week', (r.created_at at time zone 'America/Sao_Paulo')::date)::date as semana,
         exists (select from proposals p cross join teste t2
                  where p.request_id = r.id and p.created_at >= r.created_at
                    and p.created_at <= r.created_at + interval '2 hours'
                    and not coalesce(p.provider_id = any (t2.ids), false)) as em_2h
    from requests r cross join teste t cross join corte c
   where r.status <> 'canceled'
     and r.occupation_slug in (select slug from ocupacoes)
     and not coalesce(r.client_id = any (t.ids), false)
     and (r.created_at at time zone 'America/Sao_Paulo')::date <= c.dia
)
select d.slug as distrito,
       s.inicio as semana_inicio,
       s.incompleta,
       count(x.distrito) as pedidos,
       count(x.distrito) filter (where x.em_2h) as com_proposta_2h,
       round(100.0 * count(x.distrito) filter (where x.em_2h) / nullif(count(x.distrito), 0), 1) as pct_2h,
       count(x.distrito) >= 8 and count(x.distrito) filter (where x.em_2h) * 10 >= count(x.distrito) * 7 as verde
  from distritos d
 cross join semanas s
  left join pedidos x on (d.id is null or x.distrito = d.id) and x.semana = s.inicio
 group by d.slug, s.inicio, s.incompleta
 order by 1, 2 desc;

-- =============================================================================
-- Q16. PORTÃO DE CIDADE E DE PAÍS (O08, seções 3.3 e 3.4): números do banco, até ate.
--   Pago = atendimento com pagamento recebido, no dia do primeiro recebimento (Q14).
--   Recompra = clientes cujo segundo serviço pago veio até 30 dias depois do primeiro, entre
--     os clientes com o primeiro pago há pelo menos 30 dias.
--   Disputa = atendimento pago que passou pelo estado disputed.
--   Distritos verdes por 8 semanas: leia o Q15. Itens fora do banco (comissão conciliada,
--   pagos sem toque, segunda pessoa, responsável local, custo fixo, moeda, parecer): à mão.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids, :'pagamentos_teste'::uuid[] as pagamentos
),
corte as (
  select (:'ate')::date as dia
),
pagos as (
  select b.id, b.client_id,
         (min(coalesce(pay.received_at, pay.updated_at)) at time zone 'America/Sao_Paulo')::date as dia,
         exists (select from booking_events e where e.booking_id = b.id and e.to_status = 'disputed') as disputa
    from bookings b
    join payments pay on pay.booking_id = b.id and pay.status in ('received', 'confirmed', 'held', 'released')
   cross join teste t
   where not coalesce(b.client_id = any (t.ids), false)
     and not (pay.id = any (t.pagamentos))
   group by b.id, b.client_id
),
validos as (
  select p.* from pagos p cross join corte c where p.dia <= c.dia
),
clientes as (
  select v.client_id, min(v.dia) as primeiro, (array_agg(v.dia order by v.dia))[2] as segundo
    from validos v where v.client_id is not null group by v.client_id
)
select (select count(*) from validos) as pagos_total,
       (select count(*) from validos v cross join corte c where v.dia > c.dia - 30) as pagos_30d,
       (select count(*) from clientes cl cross join corte c where cl.primeiro <= c.dia - 30) as clientes_recompra_base,
       (select count(*) from clientes cl cross join corte c
         where cl.primeiro <= c.dia - 30 and cl.segundo <= cl.primeiro + 30) as clientes_voltaram,
       (select count(*) from validos where disputa) as pagos_com_disputa;

-- =============================================================================
-- Q17. RECRUTAMENTO POR CANAL (plano LO-07; O02, adendo de 21/12/2026): cadastros criados de
--   desde a ate, por origem do link (?origem= do cartão com QR ou da mensagem).
--   Origem: provider_signup_sources (tabela privada; gravada uma vez, no cadastro). Sem origem:
--     "nao-registrada" (o cadastro não veio por link com origem).
--   Enviado: saiu do rascunho (em análise, aprovado ou suspenso). Aprovado: status 'approved'
--     hoje. Na célula: aprovado com diarista ou passadeira aprovada.
--   Custo por aprovado em horas do dono = horas do canal (planilha, O02 seção 13) ÷ aprovados.
--   Meta do plano: origem preenchida em 90% dos cadastros novos.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
cadastros as (
  select p.id, p.status, coalesce(s.source, 'nao-registrada') as origem,
         exists (select from provider_occupations po where po.provider_id = p.id and po.approved
                  and po.occupation_slug in ('diarista', 'passadeira')) as na_celula
    from providers p
    left join provider_signup_sources s on s.provider_id = p.id
   cross join teste t
   cross join periodo pr
   where p.created_at >= pr.ini and p.created_at < pr.fim
     and not coalesce(p.id = any (t.ids), false)
)
select origem,
       count(*) as cadastros,
       count(*) filter (where status::text in ('pending_review', 'approved', 'suspended')) as enviados,
       count(*) filter (where status::text = 'approved') as aprovados,
       count(*) filter (where status::text = 'approved' and na_celula) as aprovados_na_celula
  from cadastros
 group by origem
 order by (origem = 'nao-registrada'), aprovados desc, origem;

-- =============================================================================
-- Q18. LIQUIDEZ DO PEDIDO (plano SC-14): por semana ISO da criação do pedido.
--   Pedido válido = não cancelado, sem contas de teste, criado de desde a ate.
--   Resposta = proposta de prestador fora de contas_teste, contada da criação do pedido.
--     As duas parcelas só contam pedido que já teve o tempo todo para ser respondido
--     (30 minutos ou 24 horas), para o pedido de agora não baixar o número.
--   Primeira resposta = mediana em minutos, só entre os pedidos respondidos.
--   Concluído = atendimento do pedido em 'completed' ou 'released'. Pago pelo app = concluído com
--     pagamento recebido (received, confirmed, held, released). Avaliado = concluído com avaliação.
--   Meta do plano: 70% com proposta em 2 h (Q14) e 80% dos concluídos pagos no app.
-- =============================================================================
with teste as (
  select :'contas_teste'::uuid[] as ids, :'pagamentos_teste'::uuid[] as pagamentos
),
periodo as (
  select ((:'desde')::date::timestamp at time zone 'America/Sao_Paulo') as ini,
         (((:'ate')::date + 1)::timestamp at time zone 'America/Sao_Paulo') as fim
),
pedidos as (
  select r.id, r.created_at,
         date_trunc('week', r.created_at at time zone 'America/Sao_Paulo')::date as semana,
         (select min(p.created_at) from proposals p
           where p.request_id = r.id and p.created_at >= r.created_at
             and not coalesce(p.provider_id = any (t.ids), false)) as primeira,
         (select count(*) from proposals p
           where p.request_id = r.id and p.created_at between r.created_at and r.created_at + interval '24 hours'
             and not coalesce(p.provider_id = any (t.ids), false)) as em_24h
    from requests r cross join teste t cross join periodo pr
   where r.status::text <> 'canceled'
     and not coalesce(r.client_id = any (t.ids), false)
     and r.created_at >= pr.ini and r.created_at < pr.fim
),
concluidos as (
  select p.semana,
         exists (select from payments pay where pay.booking_id = b.id
                  and pay.status::text in ('received', 'confirmed', 'held', 'released')
                  and not (pay.id = any (t.pagamentos))) as pago,
         exists (select from reviews v where v.booking_id = b.id) as avaliado
    from bookings b join pedidos p on p.id = b.request_id cross join teste t
   where b.status::text in ('completed', 'released')
     and not coalesce(b.provider_id = any (t.ids), false)
),
por_semana as (
  select semana,
         count(*) as pedidos,
         round(100.0 * count(*) filter (where primeira <= created_at + interval '30 minutes' and created_at <= now() - interval '30 minutes')
               / nullif(count(*) filter (where created_at <= now() - interval '30 minutes'), 0), 1) as pct_1_resposta_30min,
         round(100.0 * count(*) filter (where em_24h >= 3 and created_at <= now() - interval '24 hours')
               / nullif(count(*) filter (where created_at <= now() - interval '24 hours'), 0), 1) as pct_3_respostas_24h,
         round((percentile_cont(0.5) within group (order by extract(epoch from primeira - created_at) / 60)
                filter (where primeira is not null))::numeric, 1) as min_ate_primeira
    from pedidos group by semana
)
select s.*,
       (select count(*) from concluidos c where c.semana = s.semana) as concluidos,
       (select round(100.0 * count(*) filter (where c.pago) / nullif(count(*), 0), 1) from concluidos c where c.semana = s.semana) as pct_pago_no_app,
       (select round(100.0 * count(*) filter (where c.avaliado) / nullif(count(*), 0), 1) from concluidos c where c.semana = s.semana) as pct_avaliado
  from por_semana s
 order by s.semana;

rollback;
