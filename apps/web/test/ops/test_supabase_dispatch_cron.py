"""Exercise dispatcher credential provisioning and interrupted-run recovery offline."""

import contextlib
import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import supabase_dispatch_cron as cron


class ProvisionTests(unittest.TestCase):
    def run_provision(self, vault, edge, url=True, unauthenticated=503):
        secret = "b" * 64
        writes = []

        def api(_token, method, path, payload=None, *, read_response=False):
            nonlocal vault, edge, url
            if path == "secrets":
                if method == "GET":
                    return [{"name": cron.SECRET}] if edge else [{"name": "RIDE_CRON_SECRET"}]
                self.assertEqual(payload, [{"name": cron.SECRET, "value": secret}])
                edge = True
                writes.append("edge")
                return None
            self.assertEqual(path, "database/query")
            query = payload["query"]
            if "vault.create_secret" in query:
                self.assertFalse(read_response)
                self.assertNotIn(secret, query)
                if "notify_dispatch_url" in query:
                    self.assertIn(f"https://{cron.PRODUCTION_PROJECT}.supabase.co/functions/v1/notify-dispatch", query)
                    url = True
                    writes.append("url")
                    return None
                vault = True
                writes.append("vault")
                return None
            self.assertTrue(read_response)
            if "decrypted_secret" in query:
                return [{"decrypted_secret": secret}] if vault else []
            if "notify_dispatch_url" in query:
                return [{"present": url}]
            self.assertIn("exists", query)
            return [{"present": vault}]

        def status(credential=None):
            if credential is None:
                return unauthenticated
            return 204 if edge and credential == secret else 401

        output = io.StringIO()
        with patch.object(cron, "management_request", side_effect=api), \
                patch.object(cron, "status", side_effect=status), \
                patch.object(cron.time, "sleep"), \
                contextlib.redirect_stdout(output):
            cron.provision("token")
        self.assertNotIn(secret, output.getvalue())
        return writes

    def test_creates_both(self):
        self.assertEqual(self.run_provision(vault=False, edge=False), ["vault", "edge"])

    def test_accepts_function_that_already_has_a_secret(self):
        self.assertEqual(self.run_provision(vault=True, edge=True, unauthenticated=401), [])

    def test_resumes_when_vault_was_created(self):
        self.assertEqual(self.run_provision(vault=True, edge=False), ["edge"])

    def test_rejects_edge_only_state(self):
        with self.assertRaisesRegex(SystemExit, "falta no Vault"):
            self.run_provision(vault=False, edge=True)

    def test_registers_the_address_only_after_the_credential_works(self):
        self.assertEqual(self.run_provision(vault=False, edge=False, url=False), ["vault", "edge", "url"])

    def test_a_refused_state_never_starts_the_dispatcher(self):
        with self.assertRaisesRegex(SystemExit, "falta no Vault"):
            self.run_provision(vault=False, edge=True, url=False)

    def test_rejects_old_function_before_reaching_management_api(self):
        with patch.object(cron, "status", return_value=405), patch.object(cron, "management_request") as api:
            with self.assertRaisesRegex(SystemExit, "ainda não está pronta"):
                cron.provision("token")
            api.assert_not_called()


if __name__ == "__main__":
    unittest.main()
