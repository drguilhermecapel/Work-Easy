-- IA-07. Fotografia agregada dos planos atuais de dois ou mais serviços.
-- Execute com acesso operacional de leitura. Use as listas do recorte aprovado:
-- psql "$PGURL" -X --csv -v "contas_piloto={<uuid>}" -v "contas_teste={<uuid>}" -f projetos-indicadores.sql
-- Uma lista de piloto vazia inclui todos os planos elegíveis; contas de teste
-- vazias não excluem nenhuma conta. A saída não inclui identificadores.
\if :{?contas_piloto}
\else
\set contas_piloto '{}'
\endif
\if :{?contas_teste}
\else
\set contas_teste '{}'
\endif
\set ON_ERROR_STOP on

begin read only;

with parametros as (
  select now() as corte, :'contas_piloto'::uuid[] as piloto, :'contas_teste'::uuid[] as teste
),
etapas as (
  select p.client_id, s.id as etapa, r.id as pedido
    from service_project_plans p
   cross join parametros t
   cross join lateral jsonb_to_recordset(p.steps) as s(id int, occupation text, "requestId" uuid)
    left join requests r on r.id = s."requestId" and r.client_id = p.client_id and r.occupation_slug = s.occupation
   where jsonb_array_length(p.steps) >= 2
     and (cardinality(t.piloto) = 0 or p.client_id = any(t.piloto))
     and not p.client_id = any(t.teste)
),
vinculos as (
  select e.client_id, e.etapa, b.id as atendimento, b.provider_id, b.period, b.status, b.created_at
    from etapas e
    join bookings b on b.request_id = e.pedido and b.client_id = e.client_id and b.origin = 'platform'
),
planos_de_ensaio as (
  select distinct v.client_id
    from vinculos v cross join parametros t
   where v.provider_id = any(t.teste)
),
estados as (
  select e.client_id, e.etapa, e.pedido,
         count(*) filter (where v.status <> 'canceled') as vigentes,
         count(*) filter (where v.status = 'canceled') as cancelados,
         bool_or(v.status in ('completed', 'released')) as concluida,
         bool_or(v.status in ('requested', 'accepted', 'paid', 'in_progress') and upper(v.period) < t.corte) as vencida,
         bool_or(exists (
           select from booking_events ev where ev.booking_id = v.atendimento
             and ev.to_status = 'accepted' and ev.at < t.corte
         )) as teve_aceite,
         bool_or(v.status <> 'canceled' and exists (
           select from vinculos anterior
            join booking_events ev on ev.booking_id = anterior.atendimento and ev.to_status = 'canceled'
            where anterior.client_id = v.client_id and anterior.etapa = v.etapa
              and anterior.status = 'canceled' and ev.at <= v.created_at
         ) and exists (
           select from booking_events ev where ev.booking_id = v.atendimento
             and ev.to_status = 'accepted' and ev.at < t.corte
         )) as substituida
    from etapas e
   cross join parametros t
    left join vinculos v on v.client_id = e.client_id and v.etapa = e.etapa
   where not exists (select from planos_de_ensaio x where x.client_id = e.client_id)
   group by e.client_id, e.etapa, e.pedido
),
por_plano as (
  select client_id, count(*) as etapas,
         count(pedido) as vinculadas,
         count(*) filter (where teve_aceite) as com_aceite,
         count(*) filter (where vigentes = 1 and concluida) as concluidas,
         count(*) filter (where vigentes = 1 and vencida) as vencidas,
         count(*) filter (where vigentes = 0 and cancelados > 0) as canceladas,
         count(*) filter (where vigentes > 1) as ambiguas,
         count(*) filter (where vigentes = 1 and substituida) as substituidas
    from estados
   group by client_id
)
select (select corte from parametros) as observado_em,
       count(*) as planos_salvos_de_varios_servicos,
       count(*) filter (where com_aceite > 0) as planos_com_aceite,
       coalesce(sum(etapas), 0) as etapas_planejadas,
       coalesce(sum(vinculadas), 0) as etapas_com_pedido,
       coalesce(sum(com_aceite), 0) as etapas_com_aceite_registrado,
       round(avg(com_aceite), 2) as media_etapas_com_aceite_por_plano,
       count(*) filter (where concluidas = etapas) as planos_integralmente_concluidos,
       coalesce(sum(vencidas), 0) as etapas_com_horario_vencido_e_ainda_abertas,
       coalesce(sum(canceladas), 0) as etapas_com_apenas_atendimentos_cancelados,
       coalesce(sum(ambiguas), 0) as etapas_com_mais_de_um_atendimento_vigente,
       coalesce(sum(substituidas), 0) as etapas_com_substituicao_no_mesmo_pedido
  from por_plano;

rollback;
