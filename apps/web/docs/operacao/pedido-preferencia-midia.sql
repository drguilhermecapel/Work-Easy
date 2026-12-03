-- IA-04. Preferências válidas registradas pela coorte. Consulta agregada.
-- psql "$PGURL" -X --csv -v "contas_teste={<uuid>}" -f pedido-preferencia-midia.sql
\if :{?contas_teste}
\else
\set contas_teste '{}'
\endif
\set ON_ERROR_STOP on
begin read only;

with opcoes(escolha) as (
  values ('text'), ('audio'), ('photo'), ('both')
), respostas as (
  select choice, count(*) as total
    from public.request_media_preferences
   where recorded_at >= now() - interval '30 days' and recorded_at <= now()
     and not account_id = any(:'contas_teste'::uuid[])
   group by choice
)
select now() as observado_em, o.escolha,
       coalesce(r.total, 0) as respostas,
       sum(coalesce(r.total, 0)) over () as respostas_validas,
       round(100.0 * coalesce(r.total, 0) / nullif(sum(coalesce(r.total, 0)) over (), 0), 2) as percentual_das_respostas
  from opcoes o left join respostas r on r.choice = o.escolha
 order by o.escolha;

rollback;
