"""Real local HTTP lifecycle tests; injected runners are not live task evidence."""

from __future__ import annotations

import dataclasses
import http.client
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path

from taskforge.api_contract import event_schema, openapi
from taskforge.config import Config
from taskforge.control import Cancelled, Control, activated, checkpoint, generation_lease, stage
from taskforge.evidence import write_json
from taskforge.models import Bundle, ContractError
from taskforge.run_service import APIError, RunService, page
from taskforge.server import make_server


class RunServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.config = Config(output=self.temp.name, provider="mock")
        self.release = threading.Event()

        def runner(config, count, dry_run, *, run_id):
            with stage("discovery"):
                self.release.wait(2)
                checkpoint()
            return {"status": "dry_run" if dry_run else "shortfall", "accepted": 0}

        self.service = RunService(lambda: self.config, runner)
        self.addCleanup(self.service.close)
        self.addCleanup(self.release.set)

    def terminal(self, run_id):
        deadline = time.monotonic() + 5
        while time.monotonic() < deadline:
            result = self.service.get(run_id)
            if result["status"] not in ("queued", "running"):
                return result
            time.sleep(0.01)
        self.fail("Run did not finish")

    def test_run_lifecycle_events_and_replay(self):
        initial = self.service.create({"dry_run": True})
        self.assertEqual(initial["status"], "queued")
        self.release.set()
        final = self.terminal(initial["run_id"])
        self.assertEqual(final["status"], "skipped")
        events = self.service.events(initial["run_id"])
        self.assertEqual(events[0]["event_type"], "run.queued")
        self.assertEqual(events[-1]["event_type"], "run.finished")
        self.assertEqual([e["sequence"] for e in events], list(range(1, len(events) + 1)))
        self.assertEqual(self.service.events(initial["run_id"], 1), events[1:])
        self.assertEqual(self.service.list_runs()["items"][0], final)
        self.assertIn(b"event: run.finished", b"".join(self.service.stream(initial["run_id"])))

    def test_concurrency_and_cancellation_are_fail_closed(self):
        run = self.service.create({})
        with self.assertRaises(APIError) as error:
            self.service.create({})
        self.assertEqual(error.exception.status, 409)
        self.service.cancel(run["run_id"])
        self.release.set()
        final = self.terminal(run["run_id"])
        self.assertEqual(final["status"], "cancelled")
        self.assertEqual(final["accepted"], 0)
        with self.assertRaises(APIError):
            self.service.cancel(run["run_id"])

    def test_rejects_unsafe_inputs(self):
        for value in (
            {"count": True},
            {"count": 0},
            {"count": 21},
            {"dry_run": 1},
            {"repository_path": "C:/"},
            {"endpoint": "http://evil"},
        ):
            with self.subTest(value=value), self.assertRaises(ContractError):
                self.service.create(value)
        for value in ("../outside", "x/y", "C:secret", "x\\y", "%2e%2e"):
            with self.assertRaises(APIError):
                self.service.get(value)

    def test_infrastructure_failure_is_blocked_without_private_error(self):
        def fail(*args, **kwargs):
            raise OSError("PRIVATE_SOURCE_SECRET")

        self.service.runner = fail
        run = self.service.create({})
        final = self.terminal(run["run_id"])
        self.assertEqual(final["status"], "blocked")
        self.assertNotIn("PRIVATE_SOURCE_SECRET", json.dumps(final))

    def test_restart_does_not_invent_success(self):
        directory = Path(self.temp.name) / "runs/interrupted"
        write_json(directory / "api_run.json", {"run_id": "interrupted", "status": "running"})
        recovered = RunService(lambda: self.config)
        self.addCleanup(recovered.close)
        self.assertEqual(recovered.get("interrupted")["status"], "blocked")
        self.assertEqual(recovered.events("interrupted")[-1]["payload"]["status"], "blocked")

    def test_bad_cursor_and_corrupt_journal_are_not_progress(self):
        run = self.service.create({})
        with self.assertRaises(APIError):
            self.service.events(run["run_id"], 1000)
        self.release.set()
        self.terminal(run["run_id"])
        write_json(self.service.directory(run["run_id"]) / "events.json", [{"sequence": 6}])
        with self.assertRaises(APIError):
            self.service.events(run["run_id"])

    def test_absent_task_and_private_artifact_are_denied(self):
        run = self.service.create({})
        with self.assertRaises(APIError):
            self.service.task(run["run_id"], "missing")
        with self.assertRaises(APIError):
            self.service.artifact(run["run_id"], "missing", "reference.patch")

    def test_pagination(self):
        self.assertEqual(page([1, 2, 3], 1, 1), {"items": [2], "next_offset": 2})
        for offset, limit in ((-1, 1), (0, 101), (0, 0), (True, 10)):
            with self.assertRaises(APIError):
                page([], offset, limit)

    def test_os_generation_lease_prevents_overlapping_runs(self):
        with generation_lease(Path(self.temp.name)):
            with self.assertRaises(ContractError):
                with generation_lease(Path(self.temp.name)):
                    self.fail("Overlapping lease")
        with generation_lease(Path(self.temp.name)):
            pass

    def test_cancelled_stage_cannot_finish_passed(self):
        events = []
        control = Control(lambda *args, **kwargs: events.append((args, kwargs)))
        with activated(control), self.assertRaises(Cancelled):
            with stage("tests"):
                control.cancelled.set()
        self.assertEqual(events[-1][1]["status"], "cancelled")

    def test_ollama_artifact_identity_is_supported(self):
        # Other fields are irrelevant to provider-name validation in __post_init__.
        bundle = Bundle(
            None, None, None, None, [], None, "a" * 40, "ollama", "qwen2.5-coder:7b", False
        )
        self.assertFalse(bundle.mock)
        with self.assertRaises(ContractError):
            dataclasses.replace(bundle, provider="mock")


class APIHTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        config = Config(output=self.temp.name, provider="mock")
        self.server = make_server(config, 0, lambda config: {"ready": False}, lambda config: {})
        self.server.runs.runner = lambda config, count, dry_run, **kwargs: {
            "status": "dry_run",
            "accepted": 0,
        }
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = "http://127.0.0.1:" + str(self.server.server_port)

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(5)
        self.temp.cleanup()

    def request(self, method, path, value=None, headers=None, raw=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=5)
        payload = raw if raw is not None else json.dumps(value) if value is not None else None
        connection.request(method, path, body=payload, headers=headers or {})
        response = connection.getresponse()
        data = response.read()
        result = response.status, response.getheader("Content-Type"), data
        connection.close()
        return result

    def credentials(self):
        _, _, body = self.request("GET", "/api/v1/health")
        return {
            "Origin": self.origin,
            "Content-Type": "application/json",
            "X-TaskForge-Token": json.loads(body)["csrf_token"],
        }

    def test_http_create_then_replay_actual_events(self):
        code, _, body = self.request("POST", "/api/v1/runs", {"dry_run": True}, self.credentials())
        self.assertEqual(code, 202)
        run_id = json.loads(body)["run_id"]
        code, mime, body = self.request("GET", f"/api/v1/runs/{run_id}/events")
        self.assertEqual(code, 200)
        self.assertEqual(mime, "text/event-stream")
        self.assertIn(b"run.finished", body)
        code, _, body = self.request("GET", f"/api/v1/runs/{run_id}/tasks")
        self.assertEqual(json.loads(body), {"items": [], "next_offset": None})

    def test_http_rejects_missing_token_unknown_fields_and_duplicate_json(self):
        self.assertEqual(self.request("POST", "/api/v1/runs", {})[0], 403)
        self.assertEqual(
            self.request("POST", "/api/v1/runs", {"image": "evil"}, self.credentials())[0], 400
        )
        self.assertEqual(
            self.request(
                "POST", "/api/v1/runs", headers=self.credentials(), raw='{"count":1,"count":2}'
            )[0],
            400,
        )

    def test_untrusted_origin_cannot_read_health_token(self):
        self.assertEqual(
            self.request("GET", "/api/v1/health", headers={"Origin": "https://evil.example"})[0],
            403,
        )

    def test_missing_run_and_invalid_pagination(self):
        code, _, body = self.request("GET", "/api/v1/runs/missing")
        self.assertEqual(code, 404)
        self.assertEqual(json.loads(body)["error"]["code"], "not_found")
        self.assertEqual(self.request("GET", "/api/v1/runs?limit=0")[0], 400)
        self.assertEqual(self.request("GET", "/api/v1/runs?limit=1&limit=2")[0], 400)

    def test_studio_launch_and_event_adapter(self):
        payload = {
            "repository_url": "https://github.com/pallets/click.git",
            "baseline": "",
            "model": "qwen2.5-coder:7b",
            "requested_tasks": 1,
            "candidate_budget": 3,
            "max_repairs": 2,
            "validation_workers": 1,
            "dry_run": True,
        }
        code, _, body = self.request("POST", "/api/runs", payload, self.credentials())
        self.assertEqual(code, 202)
        run_id = json.loads(body)["run_id"]
        code, _, body = self.request("GET", f"/api/runs/{run_id}/events")
        self.assertEqual(code, 200)
        self.assertIn(b"data: ", body)
        self.assertNotIn(b"event: ", body)
        self.assertEqual(self.request("GET", f"/api/logs?run_id={run_id}")[0], 200)

    def test_studio_launch_rejects_untrusted_repository_and_extra_workers(self):
        payload = {
            "repository_url": "https://evil.example/repo",
            "baseline": "",
            "model": "qwen2.5-coder:7b",
            "requested_tasks": 1,
            "candidate_budget": 3,
            "max_repairs": 2,
            "validation_workers": 1,
            "dry_run": True,
        }
        self.assertEqual(self.request("POST", "/api/runs", payload, self.credentials())[0], 400)
        payload.update(repository_url="https://github.com/pallets/click.git", validation_workers=4)
        self.assertEqual(self.request("POST", "/api/runs", payload, self.credentials())[0], 400)

    def test_published_contract_matches_export(self):
        root = Path(__file__).resolve().parents[1] / "contracts"
        self.assertEqual(json.loads((root / "openapi.json").read_text()), openapi())
        schema = json.loads((root / "events.schema.json").read_text())
        schema.pop("$schema")
        self.assertEqual(schema, event_schema())


if __name__ == "__main__":
    unittest.main()
