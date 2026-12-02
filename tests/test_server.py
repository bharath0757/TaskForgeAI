"""Real loopback HTTP tests; no fabricated generation or benchmark results."""

import http.client
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from taskforge.config import Config
from taskforge.evidence import write_json
from taskforge.models import Gate, Status, Validation
from taskforge.server import StateService, make_server, public_state


class DashboardTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory(prefix="taskforge-web-tests-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.config = Config(output=str(self.root))

    def test_empty_evidence_returns_zero_counts(self) -> None:
        data = public_state(self.config, {"ready": False, "checks": {}})
        self.assertEqual(data["summary"]["accepted"], 0)
        self.assertEqual(data["project"]["team"], "GB Solutions")
        self.assertNotIn("repository_path", data["project"])

    def test_private_bundle_is_never_returned(self) -> None:
        report = Validation("tf-one", "hash", "a" * 40, True)
        report.gates[1] = Gate("G02", Status.FAIL, reason="Mock output")
        write_json(self.root / "runs/r1/tf-one/validation.json", report)
        write_json(self.root / "runs/r1/tf-one/bundle.json", {"patch": "PRIVATE_SOLUTION"})
        data = public_state(self.config, {})
        self.assertNotIn("PRIVATE_SOLUTION", json.dumps(data))
        self.assertEqual(data["candidates"][0]["status"], "rejected")

    def test_configured_secret_is_redacted_from_evidence(self) -> None:
        report = Validation("tf-one", "hash", "a" * 40, True)
        report.gates[1] = Gate("G02", Status.FAIL, reason="oops private-key-value")
        write_json(self.root / "runs/r1/tf-one/validation.json", report)
        with patch.dict(os.environ, {"TASKFORGE_API_KEY": "private-key-value"}):
            self.assertNotIn("private-key-value", json.dumps(public_state(self.config, {})))

    def test_corrupt_report_is_warning_not_fake_success(self) -> None:
        file = self.root / "runs/r1/candidate/validation.json"
        file.parent.mkdir(parents=True)
        file.write_text("not-json")
        data = public_state(self.config, {})
        self.assertEqual(data["summary"]["accepted"], 0)
        self.assertTrue(data["warnings"])

    def test_review_details_do_not_leak_through_dashboard(self) -> None:
        report = Validation("tf-one", "hash", "a" * 40, True)
        report.gates[9] = Gate("G10", Status.FAIL, actual="PRIVATE_PATCH_DETAILS",
                               reason="PRIVATE_TEST_DETAILS")
        write_json(self.root / "runs/r1/tf-one/validation.json", report)
        data = json.dumps(public_state(self.config, {}))
        self.assertNotIn("PRIVATE_PATCH_DETAILS", data)
        self.assertNotIn("PRIVATE_TEST_DETAILS", data)

    def test_in_progress_validation_remains_pending(self) -> None:
        report = Validation("tf-one", "hash", "a" * 40, False)
        report.gates[0] = Gate("G01", Status.PASS)
        write_json(self.root / "runs/r1/tf-one/validation.json", report)
        data = public_state(self.config, {})
        self.assertEqual(data["candidates"][0]["status"], "pending")
        self.assertEqual(data["summary"]["rejected"], 0)

    def test_environment_probe_does_not_block_evidence_response(self) -> None:
        release = threading.Event()
        def probe(_):
            release.wait(timeout=5)
            return {"ready": True, "checks": {}}
        service = StateService(self.config, probe)
        try:
            data = service.get()
            self.assertTrue(data["environment"]["checking"])
            self.assertEqual(data["summary"]["candidates"], 0)
        finally:
            release.set()

    def test_http_state_and_private_path_denial(self) -> None:
        server = make_server(self.config, 0, lambda _: {"ready": False, "checks": {}})
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            connection = http.client.HTTPConnection("127.0.0.1", server.server_port, timeout=5)
            connection.request("GET", "/api/state")
            response = connection.getresponse()
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.read())["project"]["name"], "TaskForge AI")
            self.assertIn("frame-ancestors 'none'", response.headers["Content-Security-Policy"])
            connection.request("GET", "/../configs/click.toml")
            response = connection.getresponse()
            self.assertEqual(response.status, 404)
            response.read()
            connection.request("POST", "/api/generate")
            response = connection.getresponse()
            self.assertEqual(response.status, 405)
            response.read()
            connection.request("GET", "/api/state", headers={"Host": "evil.example"})
            response = connection.getresponse()
            self.assertEqual(response.status, 403)
            response.read()
            connection.request("GET", "/api/state", headers={"Origin": "https://evil.example"})
            response = connection.getresponse()
            self.assertEqual(response.status, 403)
            response.read()
            connection.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)


if __name__ == "__main__":
    unittest.main()
