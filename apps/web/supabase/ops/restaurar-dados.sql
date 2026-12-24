-- Prepara um projeto NOVO para receber os dados de uma cópia (docs/operacao/29-copia-e-restauracao.md).
-- As migrações já criaram a estrutura e as linhas de partida (catálogo, chaves): elas saem para dar lugar às da cópia.
-- Rode na MESMA transação que carrega a cópia (psql --single-transaction): se a carga falhar, nada muda.
-- Para sozinho em um banco que já tem alguma conta. Produção em uso nunca passa daqui.
-- Sem gatilhos até o fim da transação: a cópia já traz o que eles gravariam.
set local session_replication_role = replica;

do $$
declare
  v_tables text;
begin
  if exists (select 1 from auth.users) then
    raise exception 'este banco já tem contas: a cópia só entra em um projeto novo';
  end if;
  select string_agg(format('%I.%I', n.nspname, c.relname), ', ') into v_tables
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relispartition;
  if v_tables is null then
    raise exception 'este banco não tem a estrutura do WorkEasy: publique as migrações antes';
  end if;
  execute 'truncate ' || v_tables;
end
$$;
