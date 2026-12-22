"""Create the key pair that signs the browser notices (plan FD-10).

The pair is generated here, on the runner. The private half goes to the Edge Function secret
`WEB_PUSH_VAPID_PRIVATE` (a JWK) and the public half to the public setting `web_push_public_key`,
which the site reads. Nothing is printed but the outcome. A complete pair is kept: a new one makes
every browser that already receives notices sign up again.

Production by default; `--ensaio` works on the rehearsal project and refuses the production one.
"""

import argparse
import base64
import json
import os
import re
import subprocess

import supabase_ensaio as ensaio
from supabase_management import PRODUCTION_PROJECT, management_request

SECRET = "WEB_PUSH_VAPID_PRIVATE"
SETTING = "web_push_public_key"
GENERATE = (
    "const {generateKeyPairSync} = require('node:crypto');"
    "process.stdout.write(JSON.stringify(generateKeyPairSync('ec', {namedCurve: 'P-256'}).privateKey.export({format: 'jwk'})))"
)


def new_pair():
    """(private JWK as text, public point in base64url)."""
    out = subprocess.run(["node", "-e", GENERATE], check=True, capture_output=True, text=True).stdout
    jwk = json.loads(out)
    point = b"\x04" + b"".join(base64.urlsafe_b64decode(jwk[part] + "=" * (-len(jwk[part]) % 4)) for part in ("x", "y"))
    public = base64.urlsafe_b64encode(point).decode().rstrip("=")
    if not re.fullmatch(r"B[A-Za-z0-9_-]{86}", public):
        raise SystemExit("O par de chaves gerado tem formato inesperado. Nada foi gravado.")
    return json.dumps({name: jwk[name] for name in ("kty", "crv", "x", "y", "d")}), public


def provision(request):
    """`request(method, path, payload)` calls the Management API of the project and returns the answer."""
    rows = request("POST", "database/query", {
        "query": f"select value #>> '{{}}' as public from public.platform_settings where key = '{SETTING}'"})
    if not rows:
        raise SystemExit(f"Falta a configuração {SETTING}. Aplique as migrações antes das chaves de aviso.")
    has_secret = any(entry["name"] == SECRET for entry in request("GET", "secrets", None))
    if has_secret and rows[0]["public"]:
        print("Chaves do aviso no navegador: já existem e foram mantidas.")
        return
    private, public = new_pair()
    request("POST", "secrets", [{"name": SECRET, "value": private}])
    # The addresses made with an older pair stop receiving: the browsers sign up again when the site opens
    request("POST", "database/query", {
        "query": f"with gone as (delete from private.user_devices where transport = 'web') "
                 f"update public.platform_settings set value = to_jsonb('{public}'::text) where key = '{SETTING}'"})
    print("Chaves do aviso no navegador: par novo gravado nas funções e no site.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--ensaio", action="store_true")
    rehearsal = parser.parse_args().ensaio
    token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not token:
        raise SystemExit("Configure SUPABASE_ACCESS_TOKEN no ambiente protegido.")
    if rehearsal:
        ref = ensaio.project_ref(os.environ)
        provision(lambda method, path, payload: ensaio.management(token, ref, method, path, payload))
    else:
        if os.environ.get("SUPABASE_PROJECT_ID") != PRODUCTION_PROJECT:
            raise SystemExit("Projeto incompatível com a produção do WorkEasy.")
        provision(lambda method, path, payload: management_request(
            token, method, path, payload, read_response=path == "database/query"))
