"""Auth of the ensaio (rehearsal) Supabase project, plan EN-01. Run only by .github/workflows/ensaio.yml.

- Closes public sign-up, points the login links to the preview and sends the login code from the
  rehearsal's own sender (Resend over SMTP), so people outside the team receive it.
- Keeps the list of authorized e-mails: creates (or unblocks) the listed accounts and blocks every
  other account. The list comes from the secret ENSAIO_EMAILS of the "ensaio" environment, one
  "papel:email" per line (papel: admin, motorista, passageiro or leigo); it never reaches the log.
- Refuses the production project before any request.

Without --apply nothing is changed: the summary says what would be (counts only, no e-mail).
"""

import argparse
import json
import os
import sys
from urllib.error import HTTPError, URLError
from urllib.request import Request

from supabase_management import OPENER, PRODUCTION_PROJECT

ROLES = ("admin", "motorista", "passageiro", "leigo")
BLOCK = "876000h"  # about 100 years: Supabase has no "blocked" flag, only a ban duration


def fail(message):
    raise SystemExit(message)


def project_ref(environ):
    ref = (environ.get("SUPABASE_PROJECT_ID") or "").strip()
    if not ref:
        fail("Configure SUPABASE_PROJECT_ID no ambiente ensaio.")
    if ref == PRODUCTION_PROJECT:
        fail("Este é o projeto de produção. O ensaio nunca roda nele.")
    return ref


def parse_accounts(text):
    """'papel:email' per line; blank lines and # comments are ignored. Returns [(papel, email)]."""
    accounts = []
    for number, raw in enumerate((text or "").splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        role, sep, email = line.partition(":")
        role, email = role.strip().lower(), email.strip().lower()
        if not sep or role not in ROLES or "@" not in email or " " in email:
            fail(f"ENSAIO_EMAILS, linha {number}: use papel:email com papel em {', '.join(ROLES)}.")
        accounts.append((role, email))
    if len([1 for role, _ in accounts if role == "admin"]) < 2:
        fail("ENSAIO_EMAILS precisa de 2 contas admin (plantão e quatro olhos).")
    if len({email for _, email in accounts}) != len(accounts):
        fail("ENSAIO_EMAILS tem e-mail repetido.")
    return accounts


def http(method, url, token, payload=None, *, accept_status=()):
    request = Request(
        url,
        data=json.dumps(payload).encode("utf-8") if payload is not None else None,
        headers={
            "Authorization": f"Bearer {token}",
            "apikey": token,
            "Accept": "application/json",
            "Content-Type": "application/json",
            "User-Agent": "WorkEasy-Ensaio/1.0",
        },
        method=method,
    )
    try:
        with OPENER.open(request, timeout=20) as response:
            body = response.read()
            return json.loads(body) if body else None
    except HTTPError as error:
        if error.code in accept_status:
            return None
        # Only the method and the status: a response may echo configuration or e-mails
        fail(f"Supabase recusou {method} ({url.split('/v1/')[-1].split('?')[0]}): HTTP {error.code}.")
    except (URLError, TimeoutError, ValueError):
        fail(f"Falha de rede em {method}.")


def management(token, ref, method, path, payload=None):
    return http(method, f"https://api.supabase.com/v1/projects/{ref}/{path}", token, payload)


def desired_auth(environ):
    site = (environ.get("ENSAIO_SITE_URL") or "").strip().rstrip("/")
    sender = (environ.get("ENSAIO_EMAIL_FROM") or "").strip()
    key = environ.get("ENSAIO_RESEND_API_KEY") or ""
    if not site.startswith("https://"):
        fail("Configure ENSAIO_SITE_URL (endereço https da prévia) no ambiente ensaio.")
    if "@" not in sender or not key:
        fail("Configure ENSAIO_EMAIL_FROM e o segredo ENSAIO_RESEND_API_KEY no ambiente ensaio.")
    return {
        "disable_signup": True,
        "external_email_enabled": True,
        "site_url": site,
        "uri_allow_list": f"{site}/**",
        "smtp_admin_email": sender,
        "smtp_host": "smtp.resend.com",
        "smtp_port": "465",
        "smtp_user": "resend",
        "smtp_pass": key,
        "smtp_sender_name": "Work Easy (ensaio)",
    }


def auth_changes(current, desired):
    """Names of the fields that differ. smtp_pass is never returned by the API: always rewritten."""
    return sorted(name for name, value in desired.items() if name == "smtp_pass" or (current or {}).get(name) != value)


def service_key(token, ref):
    keys = management(token, ref, "GET", "api-keys?reveal=true") or []
    for entry in keys:
        if entry.get("name") == "service_role" or entry.get("type") == "secret":
            if entry.get("api_key"):
                return entry["api_key"]
    fail("Não foi possível obter a chave de serviço do projeto de ensaio.")


def list_users(base, key):
    users, page = [], 1
    while True:
        data = http("GET", f"{base}/auth/v1/admin/users?page={page}&per_page=200", key) or {}
        batch = data.get("users", [])
        users.extend(batch)
        if len(batch) < 200:
            return users
        page += 1


def plan_users(existing, accounts):
    """What to do so that exactly the listed e-mails can sign in. Returns (create, unblock, block)."""
    listed = {email for _, email in accounts}
    by_email = {(user.get("email") or "").lower(): user for user in existing}
    create = sorted(listed - set(by_email))
    unblock = sorted(email for email in listed & set(by_email) if by_email[email].get("banned_until"))
    block = sorted(
        user["id"] for email, user in by_email.items() if email not in listed and not user.get("banned_until")
    )
    return create, unblock, block


def accounts_sql(accounts):
    """The temporary table that supabase/ops/ensaio-janela.sql reads (written to a runner file, never logged)."""
    quote = lambda text: "'" + text.replace("'", "''") + "'"
    rows = ", ".join(f"({quote(role)}, {quote(email)})" for role, email in accounts)
    return f"create temp table ensaio_contas (papel text, email text);\ninsert into ensaio_contas values {rows};\n"


def main(argv=None, environ=os.environ):
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--contas-sql", metavar="ARQUIVO", help="só escreve a tabela de contas para o roteiro da janela")
    args = parser.parse_args(argv)

    ref = project_ref(environ)
    if args.contas_sql:
        with open(args.contas_sql, "w", encoding="utf-8") as handle:
            handle.write(accounts_sql(parse_accounts(environ.get("ENSAIO_EMAILS"))))
        print("Tabela de contas do ensaio escrita (o conteúdo não vai ao registro).")
        return 0
    token = environ.get("SUPABASE_ACCESS_TOKEN") or fail("Configure SUPABASE_ACCESS_TOKEN no ambiente ensaio.")
    accounts = parse_accounts(environ.get("ENSAIO_EMAILS"))
    desired = desired_auth(environ)

    current = management(token, ref, "GET", "config/auth")
    changes = auth_changes(current, desired)
    base = f"https://{ref}.supabase.co"
    key = service_key(token, ref)
    create, unblock, block = plan_users(list_users(base, key), accounts)

    mode = "aplicado" if args.apply else "ensaio seco, nada alterado"
    print(f"Auth do ensaio ({mode}): campos a ajustar = {', '.join(changes) or 'nenhum'}.")
    print(f"Contas: {len(accounts)} na lista; criar {len(create)}, desbloquear {len(unblock)}, bloquear {len(block)}.")
    if not args.apply:
        return 0

    management(token, ref, "PATCH", "config/auth", desired)
    for email in create:
        http("POST", f"{base}/auth/v1/admin/users", key, {"email": email, "email_confirm": True}, accept_status=(422,))
    by_email = {(u.get("email") or "").lower(): u for u in list_users(base, key)}
    for email in unblock:
        http("PUT", f"{base}/auth/v1/admin/users/{by_email[email]['id']}", key, {"ban_duration": "none"})
    for user_id in block:
        http("PUT", f"{base}/auth/v1/admin/users/{user_id}", key, {"ban_duration": BLOCK})
    return 0


if __name__ == "__main__":
    sys.exit(main())
