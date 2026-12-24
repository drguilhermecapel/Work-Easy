"""Provision the dedicated mobility scheduler credential in WorkEasy production."""

import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request

from supabase_management import OPENER, PRODUCTION_PROJECT, management_request

SECRET = "RIDE_CRON_SECRET"
FUNCTIONS = ("ride-alerts", "ride-dossier-purge", "ride-live-route")


def sql(token, query, *, read_response=True):
    return management_request(token, "POST", "database/query", {"query": query}, read_response=read_response)


def status(function, credential=None):
    headers = {"Authorization": f"Bearer {credential}"} if credential else {}
    request = Request(
        f"https://{PRODUCTION_PROJECT}.supabase.co/functions/v1/{function}",
        headers=headers, method="HEAD",
    )
    try:
        with OPENER.open(request, timeout=8) as response:
            return response.status
    except HTTPError as error:
        return error.code
    except (URLError, TimeoutError):
        return None


def provision(token):
    # Only versions with the authenticated, read-only HEAD check may be configured.
    for function in FUNCTIONS:
        if status(function) != 401:
            raise SystemExit(f"{function} ainda não está pronta para conferir a autenticação.")

    entries = management_request(token, "GET", "secrets")
    edge_exists = any(entry["name"] == SECRET for entry in entries)
    vault_exists = sql(token, "select exists(select from vault.secrets where name='ride_cron_secret') as present")
    if not vault_exists[0]["present"]:
        if edge_exists:
            raise SystemExit("A credencial de mobilidade já existe no Edge e falta no Vault. Confira os dois cofres.")
        # Generate in Postgres. The query and its result contain no plaintext credential.
        sql(token, """select vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),
                 'ride_cron_secret', 'Agendadores de mobilidade WorkEasy')
                 where not exists(select from vault.secrets where name='ride_cron_secret')""",
            read_response=False)

    rows = sql(token, "select decrypted_secret from vault.decrypted_secrets where name='ride_cron_secret'")
    if len(rows) != 1 or not re.fullmatch(r"[a-f0-9]{64}", rows[0].get("decrypted_secret") or ""):
        raise SystemExit("A credencial de mobilidade do Vault está ausente ou tem formato inesperado.")
    credential = rows[0]["decrypted_secret"]
    if not edge_exists:
        management_request(token, "POST", "secrets", [{"name": SECRET, "value": credential}])

    for delay in (0, 2, 5, 10, 20):
        time.sleep(delay)
        if all(status(function, credential) == 204 for function in FUNCTIONS):
            print("Credencial de mobilidade confirmada no Vault e nas Edge Functions.")
            return
    raise SystemExit("Os cofres ainda não foram confirmados pelas funções. Confira a propagação e o estado antes de repetir.")


if __name__ == "__main__":
    if os.environ.get("SUPABASE_PROJECT_ID") != PRODUCTION_PROJECT:
        raise SystemExit("Projeto incompatível com a produção do WorkEasy.")
    access_token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not access_token:
        raise SystemExit("Configure SUPABASE_ACCESS_TOKEN no ambiente protegido.")
    provision(access_token)
