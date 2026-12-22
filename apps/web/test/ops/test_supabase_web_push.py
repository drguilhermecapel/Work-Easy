"""Exercise the creation of the browser notice keys offline."""

import contextlib
import io
import json
import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "scripts"))
import supabase_web_push as web_push


class ProvisionTests(unittest.TestCase):
    def run_provision(self, public, secret, migrated=True):
        writes = []

        def request(method, path, payload):
            if path == "secrets" and method == "GET":
                return [{"name": web_push.SECRET}] if secret else [{"name": "CRON_SECRET"}]
            if path == "secrets":
                writes.append(("secret", payload[0]))
                return None
            if payload["query"].startswith("select"):
                return [{"public": public}] if migrated else []
            writes.append(("sql", payload["query"]))
            return []

        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            web_push.provision(request)
        return writes, output.getvalue()

    def test_creates_a_matching_pair_and_prints_neither_half(self):
        writes, output = self.run_provision(public="", secret=False)
        self.assertEqual([kind for kind, _ in writes], ["secret", "sql"])
        jwk = json.loads(writes[0][1]["value"])
        self.assertEqual((writes[0][1]["name"], sorted(jwk)), (web_push.SECRET, ["crv", "d", "kty", "x", "y"]))
        public = re.search(r"to_jsonb\('([^']+)'", writes[1][1]).group(1)
        self.assertRegex(public, r"^B[A-Za-z0-9_-]{86}$")
        self.assertNotIn(jwk["d"], writes[1][1] + output)
        self.assertNotIn(public, output)

    def test_keeps_a_complete_pair(self):
        self.assertEqual(self.run_provision(public="B" * 87, secret=True)[0], [])

    def test_half_a_pair_is_replaced_as_a_whole(self):
        # A rebuilt rehearsal database loses the setting and keeps the secret of the functions
        for public, secret in (("", True), ("B" * 87, False)):
            self.assertEqual([kind for kind, _ in self.run_provision(public, secret)[0]], ["secret", "sql"])

    def test_requires_the_migration(self):
        with self.assertRaisesRegex(SystemExit, "Aplique as migrações"):
            self.run_provision(public="", secret=False, migrated=False)


if __name__ == "__main__":
    unittest.main()
