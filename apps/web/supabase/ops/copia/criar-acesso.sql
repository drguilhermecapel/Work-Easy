-- Acesso só de leitura para a cópia diária (docs/operacao/29-copia-e-restauracao.md, DD233).
-- O dono roda no editor SQL do Supabase e guarda o resultado no segredo DB_SENHA do repositório privado das cópias.
-- Rodar de novo troca a senha e derruba a antiga. O acesso não grava nada e não abre o cofre de segredos (vault).
do $$
declare
  v_password text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if to_regrole('workeasy_copia') is null then
    create role workeasy_copia;
  end if;
  execute format('alter role workeasy_copia with login bypassrls connection limit 3 password %L', v_password);
  grant pg_read_all_data to workeasy_copia;
  alter role workeasy_copia set default_transaction_read_only = on;
  alter role workeasy_copia set statement_timeout = '5min';
  perform set_config('copia.senha', v_password, false);
end
$$;
select current_setting('copia.senha') as "DB_SENHA";
