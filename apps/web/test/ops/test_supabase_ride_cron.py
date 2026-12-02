"""Exercise scheduler provisioning and interrupted-run recovery offline."""

import contextlib
import io
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import supabase_ride_cron as cron


class ProvisionTests(unittest.TestCase):
    def run_provision(self, vault, edge):
        secret = "a" * 64
        writes = []

        def api(_token, method, path, payload=None, *, read_response=False):
            nonlocal vault, edge
            if path == "secrets":
                if method == "GET":
                    return [{"name": cron.SECRET}] if edge else []
                self.assertEqual(payload, [{"name": cron.SECRET, "value": secret}])
                edge = True
                writes.append("edge")
                return None
            self.assertEqual(path, "database/query")
            query = payload["query"]
            if "vault.create_secret" in query:
                self.assertFalse(read_response)
                vault = True
                writes.append("vault")
                return None
            self.assertTrue(read_response)
            if "decrypted_secret" in query:
                return [{"decrypted_secret": secret}] if vault else []
            self.assertIn("exists", query)
            return [{"present": vault}]

        def status(_function, credential=None):
            return 204 if edge and credential == secret else 401

        output = io.StringIO()
        with patch.object(cron, "management_request", side_effect=api), \
                patch.object(cron, "status", side_effect=status), \
                contextlib.redirect_stdout(output):
            cron.provision("token")
        self.assertNotIn(secret, output.getvalue())
        return writes

    def test_creates_both(self):
        self.assertEqual(self.run_provision(vault=False, edge=False), ["vault", "edge"])

    def test_resumes_when_vault_was_created(self):
        self.assertEqual(self.run_provision(vault=True, edge=False), ["edge"])

    def test_keeps_existing_pair(self):
        self.assertEqual(self.run_provision(vault=True, edge=True), [])

    def test_rejects_edge_only_state(self):
        with self.assertRaisesRegex(SystemExit, "falta no Vault"):
            self.run_provision(vault=False, edge=True)

    def test_rejects_old_function_before_reaching_management_api(self):
        with patch.object(cron, "status", return_value=405), patch.object(cron, "management_request") as api:
            with self.assertRaisesRegex(SystemExit, "ainda não está pronta"):
                cron.provision("token")
            api.assert_not_called()


if __name__ == "__main__":
    unittest.main()
