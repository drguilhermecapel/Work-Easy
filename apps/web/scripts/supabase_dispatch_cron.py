"""Provision the notification dispatcher credential in WorkEasy production.

The value is generated inside Postgres, stored in the Vault as `cron_secret` and copied
to the Edge Function secret `CRON_SECRET`. Neither the queries nor the output carry the
plaintext value. The check is the authenticated HEAD of `notify-dispatch`, which claims
no notification. Notices left in the queue for more than a day are closed before the first
dispatch, so nobody gets old news. With --check nothing is written.
"""

import os
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request

from supabase_management import OPENER, PRODUCTION_PROJECT, management_request

SECRET = "CRON_SECRET"
VAULT_NAME = "cron_secret"
URL_NAME = "notify_dispatch_url"
FUNCTION = "notify-dispatch"
# 503 cron_not_configured and 401 both come from the version that answers HEAD.
READY_WITHOUT_CREDENTIAL = (401, 503)


def sql(token, query, *, read_response=True):
    return management_request(token, "POST", "database/query", {"query": query}, read_response=read_response)


def status(credential=None):
    headers = {"x-cron-secret": credential} if credential else {}
    request = Request(
        f"https://{PRODUCTION_PROJECT}.supabase.co/functions/v1/{FUNCTION}",
        headers=headers, method="HEAD",
    )
    try:
        with OPENER.open(request, timeout=8) as response:
            return response.status
    except HTTPError as error:
        return error.code
    except (URLError, TimeoutError):
        return None


def register_url(token):
    """The scheduler stays idle without this public address, so it goes in last, once the credential works."""
    present = sql(token, f"select exists(select from vault.secrets where name='{URL_NAME}') as present")
    if present[0]["present"]:
        return
    expire_old_notices(token)
    sql(token, f"""select vault.create_secret('https://{PRODUCTION_PROJECT}.supabase.co/functions/v1/{FUNCTION}',
             '{URL_NAME}', 'Endereço do despachante de notificações WorkEasy')
             where not exists(select from vault.secrets where name='{URL_NAME}')""", read_response=False)
    print("Endereço do despachante gravado no Vault: os avisos da fila começam a sair em até 1 minuto.")


def expire_old_notices(token):
    """Whatever waited for a dispatcher that did not exist is no longer news."""
    sql(token, """update public.notifications set status = 'skipped', error = 'expired_before_first_dispatch'
             where status = 'queued' and scheduled_for < now() - interval '1 day'""", read_response=False)


def report(token):
    edge = any(entry["name"] == SECRET for entry in management_request(token, "GET", "secrets"))
    rows = sql(token, f"""select exists(select from vault.secrets where name='{VAULT_NAME}') as credential,
             exists(select from vault.secrets where name='{URL_NAME}') as address,
             (select count(*)::int from public.notifications
               where status = 'queued' and scheduled_for < now() - interval '1 day') as old""")[0]
    if edge and not rows["credential"]:
        raise SystemExit("CRON_SECRET já existe no Edge e falta no Vault. Confira os dois cofres.")
    missing = [name for name, there in ((SECRET, edge), (VAULT_NAME, rows["credential"]), (URL_NAME, rows["address"])) if not there]
    print(f"Despachante de avisos, o que falta: {', '.join(missing) or 'nada'}.")
    if missing and rows["old"]:
        print(f"Avisos com mais de 1 dia na fila, que não serão enviados: {rows['old']}.")
    print("Conferência apenas: nada foi alterado.")


def provision(token, *, check=False):
    if check:
        report(token)
        return
    if status() not in READY_WITHOUT_CREDENTIAL:
        raise SystemExit(f"{FUNCTION} ainda não está pronta para conferir a autenticação.")

    entries = management_request(token, "GET", "secrets")
    edge_exists = any(entry["name"] == SECRET for entry in entries)
    vault_exists = sql(token, f"select exists(select from vault.secrets where name='{VAULT_NAME}') as present")
    if not vault_exists[0]["present"]:
        if edge_exists:
            raise SystemExit("CRON_SECRET já existe no Edge e falta no Vault. Confira os dois cofres.")
        # Generate in Postgres. The query and its result contain no plaintext credential.
        sql(token, f"""select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),
                 '{VAULT_NAME}', 'Despachante de notificações WorkEasy')
                 where not exists(select from vault.secrets where name='{VAULT_NAME}')""",
            read_response=False)

    rows = sql(token, f"select decrypted_secret from vault.decrypted_secrets where name='{VAULT_NAME}'")
    # One saved by hand may have another format; it goes in a header, so blanks around it would not match
    value = (rows[0].get("decrypted_secret") or "") if len(rows) == 1 else ""
    if len(value) < 32 or any(not "!" <= char <= "~" for char in value):
        raise SystemExit("A credencial do despachante no Vault está ausente ou tem formato inesperado.")
    credential = value
    if not edge_exists:
        expire_old_notices(token)
        management_request(token, "POST", "secrets", [{"name": SECRET, "value": credential}])

    for delay in (0, 2, 5, 10, 20):
        time.sleep(delay)
        if status(credential) == 204:
            print("Credencial do despachante confirmada no Vault e em notify-dispatch.")
            register_url(token)
            return
    raise SystemExit("Os cofres ainda não foram confirmados por notify-dispatch. Confira a propagação e o estado antes de repetir.")


if __name__ == "__main__":
    if os.environ.get("SUPABASE_PROJECT_ID") != PRODUCTION_PROJECT:
        raise SystemExit("Projeto incompatível com a produção do WorkEasy.")
    access_token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not access_token:
        raise SystemExit("Configure SUPABASE_ACCESS_TOKEN no ambiente protegido.")
    provision(access_token, check="--check" in sys.argv[1:])
