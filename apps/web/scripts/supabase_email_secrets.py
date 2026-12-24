"""Give the Edge Functions the Resend key and sender that Auth already uses.

notify-dispatch sends e-mail only when the Edge secrets RESEND_API_KEY and EMAIL_FROM
exist; without them every e-mail is marked skipped (email_not_configured), including the
operations alerts to the administrators. The values come from the same GitHub secret and
variable as the Auth SMTP (SUPABASE_AUTH_RESEND_KEY, SUPABASE_AUTH_EMAIL_FROM).

Only a missing secret is written: one that already exists is never replaced. With
--check nothing is written. Neither the requests' log nor the output carries the key.
"""

import os
import re
import sys
from email.errors import HeaderParseError
from email.headerregistry import Address

from supabase_management import PRODUCTION_PROJECT, management_request

KEY = "RESEND_API_KEY"
SENDER = "EMAIL_FROM"


def sender_value(raw):
    try:
        address = Address(addr_spec=(raw or "").strip())
        if not address.username or "." not in address.domain or address.domain.lower() == "resend.dev":
            raise ValueError
    except (ValueError, HeaderParseError):
        raise SystemExit("Use em SUPABASE_AUTH_EMAIL_FROM um endereço do domínio de envio verificado.") from None
    return f"WorkEasy <{address.addr_spec}>"


def provision(token, environ, *, check=False):
    names = {entry["name"] for entry in management_request(token, "GET", "secrets")}
    missing = [name for name in (KEY, SENDER) if name not in names]
    if not missing:
        print("As funções já têm RESEND_API_KEY e EMAIL_FROM. Nada foi alterado.")
        return []
    writes = []
    if KEY in missing:
        key = (environ.get("SUPABASE_AUTH_RESEND_KEY") or "").strip()
        if not re.fullmatch(r"re_[A-Za-z0-9_]{8,}", key):
            raise SystemExit("Configure o segredo SUPABASE_AUTH_RESEND_KEY (chave do Resend, começa com re_) no ambiente protegido.")
        writes.append({"name": KEY, "value": key})
    if SENDER in missing:
        writes.append({"name": SENDER, "value": sender_value(environ.get("SUPABASE_AUTH_EMAIL_FROM"))})
    # The rehearsal reads the values too: a missing or test one stops here, not halfway through the publication
    if check:
        print(f"Faltam nas funções: {', '.join(missing)}. Os valores do Auth servem. Sem --check, a execução os copia.")
        return []
    management_request(token, "POST", "secrets", writes)

    names = {entry["name"] for entry in management_request(token, "GET", "secrets")}
    if not all(entry["name"] in names for entry in writes):
        raise SystemExit("O Supabase não confirmou os segredos de e-mail. Confira o painel antes de repetir.")
    print(f"Segredos de e-mail criados nas funções: {', '.join(entry['name'] for entry in writes)}.")
    return [entry["name"] for entry in writes]


if __name__ == "__main__":
    if os.environ.get("SUPABASE_PROJECT_ID") != PRODUCTION_PROJECT:
        raise SystemExit("Projeto incompatível com a produção do WorkEasy.")
    access_token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not access_token:
        raise SystemExit("Configure SUPABASE_ACCESS_TOKEN no ambiente protegido.")
    provision(access_token, os.environ, check="--check" in sys.argv[1:])
