"""Offline checks of scripts/supabase_ensaio.py (plan EN-01)."""

import contextlib
import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import supabase_ensaio as ensaio
from supabase_management import PRODUCTION_PROJECT

LIST = "admin:a@example.test\nadmin:b@example.test\n# comentário\nmotorista:c@example.test\n\nleigo:D@Example.test\n"
ENV = {
    "SUPABASE_PROJECT_ID": "abcdefghijklmnopqrst",
    "SUPABASE_ACCESS_TOKEN": "sbp_token",
    "ENSAIO_EMAILS": LIST,
    "ENSAIO_SITE_URL": "https://previa.example.test/",
    "ENSAIO_EMAIL_FROM": "ensaio@example.test",
    "ENSAIO_RESEND_API_KEY": "re_secret_key",
}


class GuardTests(unittest.TestCase):
    def test_refuses_production_before_any_request(self):
        with patch.object(ensaio, "http") as http, self.assertRaises(SystemExit) as raised:
            ensaio.main([], {**ENV, "SUPABASE_PROJECT_ID": PRODUCTION_PROJECT})
        self.assertIn("produção", str(raised.exception))
        http.assert_not_called()

    def test_needs_two_admins_and_valid_lines(self):
        with self.assertRaises(SystemExit):
            ensaio.parse_accounts("admin:a@example.test\nmotorista:c@example.test")
        with self.assertRaises(SystemExit):
            ensaio.parse_accounts("admin:a@example.test\nadmin:b@example.test\nchefe:c@example.test")
        with self.assertRaises(SystemExit):
            ensaio.parse_accounts("admin:a@example.test\nadmin:A@example.test")

    def test_parses_roles_and_normalizes_emails(self):
        self.assertEqual(
            ensaio.parse_accounts(LIST),
            [("admin", "a@example.test"), ("admin", "b@example.test"), ("motorista", "c@example.test"), ("leigo", "d@example.test")],
        )

    def test_auth_closes_signup_and_uses_own_sender(self):
        desired = ensaio.desired_auth(ENV)
        self.assertTrue(desired["disable_signup"])
        self.assertEqual(desired["site_url"], "https://previa.example.test")
        self.assertEqual(desired["smtp_host"], "smtp.resend.com")
        self.assertEqual(ensaio.auth_changes({**desired, "smtp_pass": None}, desired), ["smtp_pass"])


class AccountsSqlTests(unittest.TestCase):
    def test_quotes_and_lists_every_account(self):
        sql = ensaio.accounts_sql([("admin", "o'neil@example.test"), ("leigo", "d@example.test")])
        self.assertIn("create temp table ensaio_contas", sql)
        self.assertIn("('admin', 'o''neil@example.test')", sql)
        self.assertIn("('leigo', 'd@example.test')", sql)


class UsersTests(unittest.TestCase):
    def test_only_listed_emails_can_sign_in(self):
        existing = [
            {"id": "1", "email": "a@example.test"},
            {"id": "2", "email": "b@example.test", "banned_until": "2126-01-01"},
            {"id": "3", "email": "old@example.test"},
            {"id": "4", "email": "gone@example.test", "banned_until": "2126-01-01"},
        ]
        create, unblock, block = ensaio.plan_users(existing, ensaio.parse_accounts(LIST))
        self.assertEqual(create, ["c@example.test", "d@example.test"])
        self.assertEqual(unblock, ["b@example.test"])
        self.assertEqual(block, ["3"])

    def test_dry_run_changes_nothing_and_prints_no_email_or_key(self):
        calls = []

        def fake_http(method, url, token, payload=None, *, accept_status=()):
            calls.append(method)
            if url.endswith("config/auth"):
                return {}
            if "api-keys" in url:
                return [{"name": "service_role", "api_key": "service_secret"}]
            return {"users": [{"id": "9", "email": "a@example.test"}]}

        output = io.StringIO()
        with patch.object(ensaio, "http", side_effect=fake_http), contextlib.redirect_stdout(output):
            self.assertEqual(ensaio.main([], ENV), 0)
        self.assertEqual(set(calls), {"GET"})
        text = output.getvalue()
        for secret in ("a@example.test", "re_secret_key", "service_secret", "sbp_token"):
            self.assertNotIn(secret, text)
        self.assertIn("criar 3", text)


if __name__ == "__main__":
    unittest.main()
