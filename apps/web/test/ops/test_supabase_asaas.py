"""Exercise the connection with the platform's Asaas account offline."""

import contextlib
import io
import re
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import supabase_asaas as asaas

KEY = "$aact_prod_exemplo000"
ALL = {"ASAAS_API_KEY", "ASAAS_BASE_URL", "ASAAS_WEBHOOK_TOKEN"}
HOOK = {"id": "wh_1", "url": asaas.WEBHOOK_URL, "enabled": True, "interrupted": False, "events": asaas.EVENTS}


class ProvisionTests(unittest.TestCase):
    def run_provision(self, names=(), hooks=(), accounts=0, general="APPROVED", email="conta@exemplo.com", check=False, environ=None, fails=None):
        self.writes, self.calls, self.confirmed = [], [], []

        def management(_token, method, path, payload=None, *, read_response=False):
            if path == "database/query":
                self.assertTrue(payload["query"].startswith("select "))
                return [{"n": accounts}]
            if method == "GET":
                return [{"name": name} for name in names]
            self.writes.append({entry["name"]: entry["value"] for entry in payload})
            self.calls.append("secrets")
            return None

        def remote(key, method, path, payload=None):
            self.assertEqual(key, KEY)
            if method == "GET":
                return {"myAccount/status": {"general": general},
                        "myAccount/commercialInfo": {"email": email}}.get(path, {"data": list(hooks)})
            self.calls.append((method, path, payload))
            return {"id": "wh_1"}

        self.output = io.StringIO()
        with patch.object(asaas, "management_request", side_effect=management), \
             patch.object(asaas, "asaas_request", side_effect=remote), \
             patch.object(asaas, "confirm", side_effect=self.confirmed.append), \
             contextlib.redirect_stdout(self.output):
            try:
                asaas.provision("token", environ or {"ASAAS_API_KEY": KEY}, check=check)
            finally:
                shown = self.output.getvalue()
                self.assertNotIn(KEY, shown)
                for write in self.writes:
                    self.assertNotIn(write.get("ASAAS_WEBHOOK_TOKEN", "\0"), shown)

    def test_first_connection_writes_the_secrets_then_creates_the_webhook(self):
        self.run_provision()
        written = self.writes[0]
        self.assertEqual(set(written), ALL)
        self.assertEqual(written["ASAAS_BASE_URL"], "https://api.asaas.com/v3")
        self.assertRegex(written["ASAAS_WEBHOOK_TOKEN"], r"^[0-9a-f]{64}$")
        self.assertEqual(self.calls[0], "secrets")
        method, path, body = self.calls[1]
        self.assertEqual((method, path), ("POST", "webhooks"))
        self.assertEqual(body["authToken"], written["ASAAS_WEBHOOK_TOKEN"])
        self.assertEqual(body["email"], "conta@exemplo.com")
        self.assertEqual(self.confirmed, [body["authToken"]])

    def test_repeating_keeps_the_token_and_the_webhook(self):
        self.run_provision(ALL, [HOOK], accounts=3)
        self.assertEqual([set(w) for w in self.writes], [{"ASAAS_API_KEY", "ASAAS_BASE_URL"}])
        self.assertEqual(self.calls, ["secrets"])

    def test_an_interrupted_webhook_is_redone_while_nobody_receives(self):
        self.run_provision(ALL, [{**HOOK, "interrupted": True}])
        # Off first, then the token on both sides, then on: a run that stops halfway leaves it seen as broken
        self.assertEqual([c if c == "secrets" else (*c[:2], c[2]["enabled"]) for c in self.calls],
                         [("PUT", "webhooks/wh_1", False), "secrets", ("PUT", "webhooks/wh_1", True)])
        self.assertFalse(self.calls[2][2]["interrupted"])
        self.assertEqual(self.calls[2][2]["authToken"], self.writes[0]["ASAAS_WEBHOOK_TOKEN"])

    def test_never_changes_the_token_of_providers_already_receiving(self):
        with self.assertRaises(SystemExit):
            self.run_provision(ALL, [], accounts=1)
        self.assertEqual(self.calls, [])

    def test_the_webhook_of_a_subaccount_is_not_ours(self):
        self.run_provision(hooks=[{**HOOK, "url": f"{asaas.WEBHOOK_URL}?acct=1"}])
        self.assertEqual(self.calls[1][:2], ("POST", "webhooks"))

    def test_two_webhooks_of_ours_stop_everything(self):
        with self.assertRaises(SystemExit):
            self.run_provision(hooks=[HOOK, HOOK])
        self.assertEqual(self.calls, [])

    def test_check_writes_nothing_and_says_what_is_missing(self):
        self.run_provision({"ASAAS_API_KEY"}, general="PENDING", check=True)
        self.assertEqual(self.calls, [])
        for text in ("ASAAS_BASE_URL, ASAAS_WEBHOOK_TOKEN", "ainda não está aprovado", "ainda não existe"):
            self.assertIn(text, self.output.getvalue())

    def test_check_warns_what_would_stop_the_real_run(self):
        with self.assertRaisesRegex(SystemExit, "ASAAS_ALERT_EMAIL"):
            self.run_provision(email="", check=True)
        self.run_provision(ALL, [{**HOOK, "enabled": False}], accounts=2, check=True)
        self.assertIn("a execução vai parar", self.output.getvalue())
        self.assertEqual(self.calls, [])

    def test_refuses_a_missing_test_or_malformed_key(self):
        for key in ("", "$aact_hmlg_exemplo", "outra-coisa", "$aact_prod_a b"):
            with self.assertRaises(SystemExit) as stop:
                self.run_provision(environ={"ASAAS_API_KEY": key})
            self.assertEqual(self.calls, [])
            if key:
                self.assertNotIn(key, str(stop.exception))

    def test_the_withdrawal_password_goes_along_and_is_never_shown(self):
        password = "p4" * 20
        for connected in (False, True):
            self.run_provision(names=ALL if connected else (), hooks=[HOOK] if connected else (),
                               environ={"ASAAS_API_KEY": KEY, "ASAAS_WITHDRAWAL_TOKEN": password})
            self.assertEqual(self.writes[0]["ASAAS_WITHDRAWAL_TOKEN"], password)
            self.assertNotIn(password, self.output.getvalue())

    def test_refuses_a_weak_withdrawal_password(self):
        for value in ("curta", "com espaço " * 4):
            with self.assertRaisesRegex(SystemExit, "32 a 255"):
                self.run_provision(environ={"ASAAS_API_KEY": KEY, "ASAAS_WITHDRAWAL_TOKEN": value})
            self.assertEqual(self.writes, [])

    def test_every_event_is_known_by_the_function(self):
        source = (Path(__file__).resolve().parents[2] / "supabase/functions/_shared/asaas-events.ts").read_text()
        for event in asaas.EVENTS:
            self.assertRegex(source, rf"(?m)^  {re.escape(event)}: ")


if __name__ == "__main__":
    unittest.main()
