"""Connect WorkEasy production to the platform's own Asaas account (DD230).

The owner saves one secret, ASAAS_API_KEY, in the protected GitHub environment. This script checks the
key against Asaas, gives it to the Edge Functions with ASAAS_BASE_URL and ASAAS_WEBHOOK_TOKEN, and
registers the payment webhook of the root account. The token is generated here and never printed.

Safe to repeat: with the webhook and the token in place only the key is written again. A new token is
refused while providers have receiving accounts, because the token of each one derives from it.
With --check nothing is written. No charge is created and no money moves.
"""

import json
import os
import re
import secrets
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request

from supabase_management import OPENER, PRODUCTION_PROJECT, management_request

ASAAS = "https://api.asaas.com/v3"
WEBHOOK_URL = f"https://{PRODUCTION_PROJECT}.supabase.co/functions/v1/asaas-webhook"
KEY, BASE, TOKEN = "ASAAS_API_KEY", "ASAAS_BASE_URL", "ASAAS_WEBHOOK_TOKEN"
WITHDRAWAL = "ASAAS_WITHDRAWAL_TOKEN"
# Every name comes from the Asaas page of payment events and has an effect in _shared/asaas-events.ts
EVENTS = [
    "PAYMENT_CONFIRMED", "PAYMENT_RECEIVED", "PAYMENT_OVERDUE", "PAYMENT_DELETED", "PAYMENT_RESTORED",
    "PAYMENT_REFUNDED", "PAYMENT_PARTIALLY_REFUNDED", "PAYMENT_REFUND_IN_PROGRESS",
    "PAYMENT_RECEIVED_IN_CASH_UNDONE", "PAYMENT_CHARGEBACK_REQUESTED", "PAYMENT_REPROVED_BY_RISK_ANALYSIS",
    "PAYMENT_CREDIT_CARD_CAPTURE_REFUSED", "PAYMENT_SPLIT_CANCELLED", "PAYMENT_SPLIT_DIVERGENCE_BLOCK",
    "PAYMENT_SPLIT_DIVERGENCE_BLOCK_FINISHED",
]


def asaas_request(key, method, path, payload=None):
    request = Request(
        f"{ASAAS}/{path}",
        data=json.dumps(payload).encode("utf-8") if payload is not None else None,
        headers={"access_token": key, "Accept": "application/json", "Content-Type": "application/json",
                 "User-Agent": "WorkEasy-Release/1.0"},
        method=method,
    )
    try:
        with OPENER.open(request, timeout=20) as response:
            return json.load(response)
    except HTTPError as error:
        # The body may repeat account data: only the status goes out
        if error.code == 401:
            raise SystemExit("O Asaas recusou a chave. Gere outra na conta real e atualize ASAAS_API_KEY no ambiente protegido.") from None
        if error.code == 403:
            raise SystemExit("O Asaas bloqueou o acesso (HTTP 403). Confira se a conta limita os endereços IP que usam a API.") from None
        raise SystemExit(f"O Asaas recusou {method} {path.split('?')[0]}: HTTP {error.code}.") from None
    except (URLError, TimeoutError, ValueError):
        raise SystemExit(f"Falha ao falar com o Asaas em {method} {path.split('?')[0]}.") from None


def api_key(environ):
    key = (environ.get(KEY) or "").strip()
    if not key:
        raise SystemExit("Falta o segredo ASAAS_API_KEY no ambiente production do GitHub. Nada foi alterado.")
    if "_hmlg_" in key:
        raise SystemExit("ASAAS_API_KEY é de teste (Sandbox). Use a chave da conta real. Nada foi alterado.")
    if not key.startswith("$aact_") or re.search(r"\s", key):
        raise SystemExit("ASAAS_API_KEY não parece uma chave do Asaas (começa com $aact_). Nada foi alterado.")
    return key


def withdrawal_token(environ, key):
    """The password the owner also types in the Asaas panel, for the question asked before each withdrawal (DD232)."""
    value = (environ.get(WITHDRAWAL) or "").strip()
    if value and (not re.fullmatch(r"\S{32,255}", value) or value == key):
        raise SystemExit("ASAAS_WITHDRAWAL_TOKEN precisa ter de 32 a 255 caracteres, sem espaço, e ser diferente da chave. Nada foi alterado.")
    return value


def new_token():
    """64 hex characters; Asaas asks for 32 to 255 and refuses simple sequences."""
    while True:
        token = secrets.token_hex(32)
        if not re.search(r"(.)\1\1|012|123|234|345|456|567|678|789|abc|bcd|cde|def", token):
            return token


def account_ready(key):
    """Report the registration of the account; pending items do not stop the connection."""
    status = asaas_request(key, "GET", "myAccount/status")
    general = status.get("general")
    if general == "APPROVED":
        print("Conta Asaas: chave aceita e cadastro aprovado.")
    else:
        print("Conta Asaas: chave aceita, mas o cadastro ainda não está aprovado. Termine o cadastro no painel do Asaas antes de cobrar.")
    return general == "APPROVED"


def our_webhook(key):
    """The webhook of the root account: our address without `?acct=`, which belongs to subaccounts."""
    page = asaas_request(key, "GET", "webhooks?offset=0&limit=100")
    found = [item for item in page.get("data") or [] if (item.get("url") or "").rstrip("/").lower() == WEBHOOK_URL]
    if len(found) > 1:
        raise SystemExit("Há mais de um webhook do WorkEasy nesta conta Asaas. Apague os repetidos no painel e rode de novo.")
    return found[0] if found else None


def alert_email(key, environ):
    """Asaas writes to this address when deliveries fail."""
    email = (environ.get("ASAAS_ALERT_EMAIL") or "").strip()
    if not email:
        email = (asaas_request(key, "GET", "myAccount/commercialInfo").get("email") or "").strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise SystemExit("Crie a variável ASAAS_ALERT_EMAIL no ambiente production, com um e-mail que você lê. Nada foi alterado.")
    return email


def receiving_accounts(token):
    rows = management_request(token, "POST", "database/query",
                              {"query": "select count(*)::int as n from public.provider_payment_accounts"}, read_response=True)
    return rows[0]["n"]


def confirm(webhook_token):
    """An empty body with the right token is acknowledged and ignored: it proves the token and the key arrived."""
    request = Request(WEBHOOK_URL, data=b"{}", method="POST",
                      headers={"asaas-access-token": webhook_token, "Content-Type": "application/json"})
    for delay in (0, 3, 5, 10, 20):
        time.sleep(delay)
        try:
            with OPENER.open(request, timeout=10) as response:
                if response.status == 200:
                    return
        except (HTTPError, URLError, TimeoutError):
            continue
    raise SystemExit("As funções ainda não confirmaram a configuração do Asaas. Espere 5 minutos e rode de novo.")


def provision(token, environ, *, check=False):
    key = api_key(environ)
    withdrawal = withdrawal_token(environ, key)
    account_ready(key)
    names = {entry["name"] for entry in management_request(token, "GET", "secrets")}
    webhook = our_webhook(key)
    healthy = bool(webhook and webhook.get("enabled") and not webhook.get("interrupted"))
    missing_events = set(EVENTS) - set((webhook or {}).get("events") or [])
    connected = TOKEN in names and healthy and not missing_events
    if check:
        missing = [name for name in (KEY, BASE, TOKEN) if name not in names]
        print(f"Segredos que faltam nas funções: {', '.join(missing) or 'nenhum'}.")
        print("Aviso de pagamento no Asaas: " + ("ativo." if healthy and not missing_events else
              "existe, mas precisa ser refeito." if webhook else "ainda não existe."))
        print("Senha da autorização de saques: " + ("pronta para gravar." if withdrawal else "não informada (ASAAS_WITHDRAWAL_TOKEN)."))
        if not webhook:
            alert_email(key, environ)
        if not connected and TOKEN in names and receiving_accounts(token) > 0:
            print("Atenção: já há profissionais com conta de recebimento. Sem --check, a execução vai parar. Siga docs/RUNBOOKS.md, item 1.")
        print("Conferência apenas: nada foi alterado.")
        return

    values = [{"name": KEY, "value": key}, {"name": BASE, "value": ASAAS}]
    if withdrawal:
        values.append({"name": WITHDRAWAL, "value": withdrawal})
    if connected:
        management_request(token, "POST", "secrets", values)
        print("Asaas já estava ligado: a chave foi regravada e o aviso de pagamento foi mantido.")
        return

    # The current token cannot be read back, so a missing or broken webhook needs a new one
    if TOKEN in names and receiving_accounts(token) > 0:
        raise SystemExit("O aviso de pagamento precisa ser refeito, mas já há profissionais com conta de recebimento. "
                         "Trocar o token agora pararia os avisos deles. Siga docs/RUNBOOKS.md, item 1. Nada foi alterado.")
    body = {
        "name": "WorkEasy pagamentos", "url": WEBHOOK_URL, "enabled": True, "interrupted": False,
        "sendType": "SEQUENTIALLY", "events": EVENTS, "authToken": new_token(),
    }
    if not webhook:
        body |= {"email": alert_email(key, environ), "apiVersion": 3}
    if webhook:
        # Off until the new token is in both places: a run that stops halfway is seen as unfinished by the next one
        asaas_request(key, "PUT", f"webhooks/{webhook['id']}", {**body, "enabled": False})
    management_request(token, "POST", "secrets", [*values, {"name": TOKEN, "value": body["authToken"]}])
    asaas_request(key, "PUT" if webhook else "POST", f"webhooks/{webhook['id']}" if webhook else "webhooks", body)
    confirm(body["authToken"])
    print("Asaas ligado: chave gravada nas funções, aviso de pagamento criado e resposta confirmada.")


if __name__ == "__main__":
    if os.environ.get("SUPABASE_PROJECT_ID") != PRODUCTION_PROJECT:
        raise SystemExit("Projeto incompatível com a produção do WorkEasy.")
    access_token = os.environ.get("SUPABASE_ACCESS_TOKEN")
    if not access_token:
        raise SystemExit("Configure SUPABASE_ACCESS_TOKEN no ambiente protegido.")
    provision(access_token, os.environ, check="--check" in sys.argv[1:])
