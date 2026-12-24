#!/usr/bin/env bash
# Cópia diária do banco, criptografada (docs/operacao/29-copia-e-restauracao.md, DD233).
# Roda no repositório PRIVADO das cópias. Os dados só tocam o disco já criptografados; o registro mostra só contagens.
# Uso: copiar.sh <arquivo.sql.gz.gpg>, com DB_SENHA e SENHA_DA_COPIA no ambiente.
set -euo pipefail
umask 077

out=${1:?informe o arquivo de saída}
: "${DB_SENHA:?Falta o segredo DB_SENHA}" "${SENHA_DA_COPIA:?Falta o segredo SENHA_DA_COPIA}"
if [ "${#SENHA_DA_COPIA}" -lt 20 ]; then echo "SENHA_DA_COPIA precisa de 20 caracteres ou mais." >&2; exit 1; fi

export PGPASSWORD="$DB_SENHA" PGDATABASE=postgres PGCONNECT_TIMEOUT=20
export PGUSER="${DB_USUARIO:-workeasy_copia.hlzdgbxygtaklqaoihlq}" PGPORT="${DB_PORTA:-5432}"
# Só conversa com quem prova ser o Supabase: supabase-ca.crt traz as 2 raízes de produção que acompanham a CLI oficial
here=$(cd "$(dirname "$0")" && pwd)
export PGSSLMODE="${DB_SSL:-verify-full}" PGSSLROOTCERT="$here/supabase-ca.crt"
# DB_FERRAMENTAS vazio usa os programas instalados; no GitHub, a mesma versão do servidor vem de uma imagem
tool() {
  if [ -n "${DB_FERRAMENTAS:-}" ]; then
    docker run --rm -e PGPASSWORD -e PGDATABASE -e PGCONNECT_TIMEOUT -e PGUSER -e PGPORT -e PGSSLMODE -e PGHOST \
      -e PGSSLROOTCERT=/ca.crt -v "$PGSSLROOTCERT:/ca.crt:ro" "$DB_FERRAMENTAS" "$@"
  else
    "$@"
  fi
}

# O Supabase atende a região por mais de um endereço, e o projeto vive em um só deles
found=
for host in ${DB_ENDERECOS:-aws-0-sa-east-1.pooler.supabase.com aws-1-sa-east-1.pooler.supabase.com}; do
  export PGHOST="$host"
  if tool psql -XAtqc 'select 1' >/dev/null 2>&1; then found=1; break; fi
done
if [ -z "$found" ]; then echo "O banco não aceitou o acesso. Confira DB_SENHA ou rode criar-acesso.sql de novo." >&2; exit 1; fi

version=$(tool psql -XAtqc 'select max(version) from supabase_migrations.schema_migrations')
users=$(tool psql -XAtqc 'select count(*) from auth.users')

seal() { gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 "$@" 3<<<"$SENHA_DA_COPIA"; }

# As mesmas opções de `supabase db dump --data-only --use-copy -s public,private,auth`
{
  echo 'SET session_replication_role = replica;'
  tool pg_dump --data-only --quote-all-identifier --exclude-table auth.schema_migrations -n public -n private -n auth |
    sed -E 's/^\\(un)?restrict .*$/-- &/'
  echo 'RESET ALL;'
} | gzip -9 | seal --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 --compress-algo none -o "$out"

# Abre a cópia pronta com a mesma senha e confere o que há dentro. Contas criadas durante a cópia podem somar
read -r tables rows last < <(seal --decrypt "$out" | gunzip | awk '
  /^COPY "/ { tables++; in_users = ($2 == "\"auth\".\"users\""); next }
  /^\\\.$/ { in_users = 0; next }
  in_users { rows++ }
  { last = $0 }
  END { print tables + 0, rows + 0, (last == "RESET ALL;" ? "completa" : "cortada") }')
if [ "$last" != completa ] || [ "$tables" -lt 300 ] || [ "$rows" -lt "$users" ]; then
  rm -f "$out"
  echo "Cópia recusada: $last, $tables tabelas, $rows de $users contas." >&2
  exit 1
fi
echo "Cópia conferida: $tables tabelas, $rows contas, versão do banco $version, $(du -h "$out" | cut -f1)."
