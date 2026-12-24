"""Exercise the e-mail secrets for the Edge Functions offline."""

import contextlib
import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import supabase_email_secrets as email

KEY = "re_testkey_123456"
ENV = {"SUPABASE_AUTH_RESEND_KEY": KEY, "SUPABASE_AUTH_EMAIL_FROM": "nao-responda@workeasy.ia.br"}


class ProvisionTests(unittest.TestCase):
    def run_provision(self, existing, environ=ENV, check=False):
        names = set(existing)
        posts = []

        def api(_token, method, path, payload=None, *, read_response=False):
            self.assertEqual(path, "secrets")
            if method == "GET":
                return [{"name": name} for name in sorted(names)]
            self.assertEqual(method, "POST")
            posts.append(payload)
            names.update(entry["name"] for entry in payload)
            return None

        output = io.StringIO()
        with patch.object(email, "management_request", side_effect=api), contextlib.redirect_stdout(output):
            written = email.provision("token", environ, check=check)
        self.assertNotIn(KEY, output.getvalue())
        return written, posts

    def test_writes_both_when_missing(self):
        written, posts = self.run_provision({"CRON_SECRET"})
        self.assertEqual(written, ["RESEND_API_KEY", "EMAIL_FROM"])
        self.assertEqual(posts, [[{"name": "RESEND_API_KEY", "value": KEY},
                                  {"name": "EMAIL_FROM", "value": "WorkEasy <nao-responda@workeasy.ia.br>"}]])

    def test_never_replaces_an_existing_secret(self):
        written, posts = self.run_provision({"RESEND_API_KEY"})
        self.assertEqual(written, ["EMAIL_FROM"])
        self.assertEqual([entry["name"] for entry in posts[0]], ["EMAIL_FROM"])
        self.assertEqual(self.run_provision({"RESEND_API_KEY", "EMAIL_FROM"}), ([], []))

    def test_check_writes_nothing(self):
        self.assertEqual(self.run_provision(set(), check=True), ([], []))

    def test_check_refuses_what_the_real_run_would_refuse(self):
        with self.assertRaises(SystemExit):
            self.run_provision(set(), {"SUPABASE_AUTH_EMAIL_FROM": "nao-responda@workeasy.ia.br"}, check=True)
        with self.assertRaises(SystemExit):
            self.run_provision(set(), {**ENV, "SUPABASE_AUTH_EMAIL_FROM": "onboarding@resend.dev"}, check=True)

    def test_refuses_a_missing_key_or_a_test_sender(self):
        with self.assertRaises(SystemExit):
            self.run_provision(set(), {"SUPABASE_AUTH_EMAIL_FROM": "nao-responda@workeasy.ia.br"})
        with self.assertRaises(SystemExit):
            self.run_provision({"RESEND_API_KEY"}, {"SUPABASE_AUTH_EMAIL_FROM": "onboarding@resend.dev"})


if __name__ == "__main__":
    unittest.main()
