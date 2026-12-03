"""Actual loopback HTTP checks with explicitly simulated Ollama metadata; no inference calls."""

import copy
import http.client
import json
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from taskforge.config import Config, load_local_ai_config
from taskforge.evidence import write_json
from taskforge.server import LocalAIService, make_server


def simulated_ollama(config):
    return {
        "backend": "ollama",
        "reachable": True,
        "ready": True,
        "version": "simulated",
        "selected_model": {
            "name": config.model,
            "installed": True,
            "loaded": False,
            "size_bytes": 123,
            "digest": "simulated-digest",
            "details": {},
        },
        "installed_models": [
            {"name": config.model, "size_bytes": 123, "digest": "simulated-digest", "details": {}}
        ],
        "active_models": [],
        "hardware": {"detected": False, "gpus": [], "recommendation": "Simulated test metadata"},
        "errors": [],
        "checked_at": "2026-12-02T00:00:00Z",
    }


class LocalAIHTTPTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="taskforge-local-ai-tests-")
        self.root = Path(self.temp.name)
        self.config = Config(output=str(self.root), provider="ollama", model="qwen2.5-coder:7b")
        self.server = make_server(
            self.config, 0, lambda _: {"ready": False, "checks": {}}, local_probe=simulated_ollama
        )
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.origin = f"http://127.0.0.1:{self.server.server_port}"
        self.connection = http.client.HTTPConnection(
            "127.0.0.1", self.server.server_port, timeout=5
        )
        code, data, _ = self.request("GET", "/api/local-ai")
        self.assertEqual(code, 200)
        self.token = data["csrf_token"]
        self.settings = data["settings"]

    def tearDown(self):
        self.connection.close()
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)
        self.temp.cleanup()

    def request(self, method, path, value=None, headers=None, raw=None):
        body = raw if raw is not None else json.dumps(value).encode() if value is not None else None
        self.connection.request(method, path, body=body, headers=headers or {})
        response = self.connection.getresponse()
        data = response.read()
        try:
            decoded = json.loads(data)
        except ValueError:
            decoded = data.decode()
        return response.status, decoded, response.headers

    def authorized(self):
        return {
            "Origin": self.origin,
            "X-TaskForge-Token": self.token,
            "Content-Type": "application/json",
        }

    def test_get_reports_local_settings_and_no_fabricated_usage(self):
        code, data, headers = self.request("GET", "/api/local-ai")
        self.assertEqual(code, 200)
        self.assertEqual(data["settings"]["provider"], "ollama")
        self.assertFalse(data["stats"]["available"])
        self.assertIsNone(data["stats"]["tokens_per_second"])
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertNotIn("Access-Control-Allow-Origin", headers)

    def test_save_settings_persists_for_subsequent_config_load(self):
        value = copy.deepcopy(self.settings)
        value["model"] = "qwen2.5-coder:14b"
        value["ollama"]["concurrency"] = 2
        value["policy"]["request_timeout"] = 180
        code, data, _ = self.request("POST", "/api/local-ai/settings", value, self.authorized())
        self.assertEqual(code, 200)
        self.assertEqual(data["settings"]["model"], value["model"])
        loaded = load_local_ai_config(self.config)
        self.assertEqual(loaded.model, value["model"])
        self.assertEqual(loaded.ollama.concurrency, 2)
        self.assertEqual(loaded.policy.max_repairs, self.config.policy.max_repairs)
        code, state, _ = self.request("GET", "/api/state")
        self.assertEqual(state["project"]["model"], value["model"])
        self.assertEqual(self.config.model, "qwen2.5-coder:7b")

    def test_test_connection_returns_state_without_generation(self):
        code, data, _ = self.request("POST", "/api/local-ai/test", {}, self.authorized())
        self.assertEqual(code, 200)
        self.assertIn("checking", data)
        self.assertEqual(data["stats"]["requests"], 0)
        self.assertFalse((self.root / "local-ai-settings.json").exists())

    def test_post_requires_csrf_token(self):
        headers = self.authorized()
        headers.pop("X-TaskForge-Token")
        code, _, _ = self.request("POST", "/api/local-ai/settings", self.settings, headers)
        self.assertEqual(code, 403)
        self.assertFalse((self.root / "local-ai-settings.json").exists())

    def test_post_rejects_wrong_csrf_token(self):
        headers = self.authorized() | {"X-TaskForge-Token": "invalid"}
        self.assertEqual(self.request("POST", "/api/local-ai/test", {}, headers)[0], 403)

    def test_post_requires_exact_origin(self):
        for origin in (None, "https://evil.example", f"http://localhost:{self.server.server_port}"):
            headers = self.authorized()
            if origin is None:
                headers.pop("Origin")
            else:
                headers["Origin"] = origin
            self.assertEqual(self.request("POST", "/api/local-ai/test", {}, headers)[0], 403)

    def test_post_rejects_untrusted_host(self):
        headers = self.authorized() | {"Host": "evil.example"}
        self.assertEqual(self.request("POST", "/api/local-ai/test", {}, headers)[0], 403)

    def test_get_rejects_cross_site_token_fetch(self):
        self.assertEqual(
            self.request("GET", "/api/local-ai", headers={"Sec-Fetch-Site": "cross-site"})[0], 403
        )

    def test_post_rejects_wrong_content_type(self):
        headers = self.authorized() | {"Content-Type": "text/plain"}
        self.assertEqual(self.request("POST", "/api/local-ai/test", {}, headers)[0], 415)

    def test_post_rejects_large_body(self):
        # A declared oversize request must be rejected before its body is sent/read.
        headers = self.authorized() | {"Content-Length": "16385"}
        self.assertEqual(
            self.request("POST", "/api/local-ai/test", headers=headers, raw=b"")[0], 413
        )

    def test_post_rejects_duplicate_fields(self):
        self.assertEqual(
            self.request(
                "POST",
                "/api/local-ai/test",
                headers=self.authorized(),
                raw=b'{"model":"a","model":"b"}',
            )[0],
            400,
        )

    def test_post_rejects_nonfinite_json_and_nonobject(self):
        for body in (b'{"value":NaN}', b"[]", b"not-json"):
            self.assertEqual(
                self.request("POST", "/api/local-ai/test", headers=self.authorized(), raw=body)[0],
                400,
            )

    def test_settings_cannot_change_validation_policy(self):
        value = copy.deepcopy(self.settings)
        value["policy"]["min_mutants"] = 0
        self.assertEqual(
            self.request("POST", "/api/local-ai/settings", value, self.authorized())[0], 400
        )

    def test_settings_reject_remote_endpoint(self):
        value = copy.deepcopy(self.settings)
        value["ollama"]["endpoint"] = "http://external.example:11434"
        self.assertEqual(
            self.request("POST", "/api/local-ai/settings", value, self.authorized())[0], 400
        )

    def test_settings_cannot_switch_to_cloud_provider(self):
        value = copy.deepcopy(self.settings)
        value["provider"] = "http"
        self.assertEqual(
            self.request("POST", "/api/local-ai/settings", value, self.authorized())[0], 400
        )

    def test_settings_reject_unknown_top_level_fields(self):
        value = copy.deepcopy(self.settings) | {"api_key": "DO_NOT_STORE"}
        code, data, _ = self.request("POST", "/api/local-ai/settings", value, self.authorized())
        self.assertEqual(code, 400)
        self.assertNotIn("DO_NOT_STORE", json.dumps(data))

    def test_model_pulls_are_not_exposed(self):
        self.assertEqual(self.request("POST", "/api/local-ai/pull", {}, self.authorized())[0], 405)

    def test_stats_exclude_raw_errors_prompts_and_private_artifacts(self):
        write_json(
            self.root / "inference/status.json",
            {
                "requests": 4,
                "failures": 1,
                "completion_tokens": 30,
                "tokens_per_second": 12.5,
                "scope": "current_provider_session",
                "session_id": "session-1",
                "raw_error": "PRIVATE_ERROR",
                "prompt": "PRIVATE_PROMPT",
                "patch": "PRIVATE_PATCH",
            },
        )
        code, data, _ = self.request("GET", "/api/local-ai")
        self.assertEqual(code, 200)
        self.assertTrue(data["stats"]["available"])
        self.assertEqual(data["stats"]["requests"], 4)
        self.assertIsNone(data["stats"]["prompt_tokens"])
        self.assertNotIn("PRIVATE_", json.dumps(data))


class LocalAIServiceTests(unittest.TestCase):
    def test_probe_runs_asynchronously_and_ignores_stale_model_result(self):
        with tempfile.TemporaryDirectory(prefix="taskforge-probe-test-") as temp:
            release = threading.Event()

            def probe(config):
                release.wait(timeout=5)
                return simulated_ollama(config)

            config = Config(output=temp, provider="ollama", model="qwen2.5-coder:7b")
            service = LocalAIService(config, probe)
            try:
                state = service.get()
                self.assertTrue(state["checking"])
                value = copy.deepcopy(state["settings"])
                value["model"] = "qwen2.5-coder:14b"
                state = service.save(value)
                self.assertEqual(state["settings"]["model"], "qwen2.5-coder:14b")
                release.set()
                deadline = time.monotonic() + 2
                while service.probe_running and time.monotonic() < deadline:
                    time.sleep(0.01)
                self.assertEqual(service.status["selected_model"]["name"], "qwen2.5-coder:14b")
            finally:
                release.set()

    def test_status_is_an_explicit_public_projection(self):
        with tempfile.TemporaryDirectory(prefix="taskforge-projection-test-") as temp:
            config = Config(output=temp, provider="ollama")
            service = LocalAIService(config, simulated_ollama)
            raw = simulated_ollama(config) | {"prompt": "PRIVATE_PROMPT", "api_key": "PRIVATE_KEY"}
            raw["selected_model"]["details"]["system_prompt"] = "PRIVATE_SYSTEM"
            public = service.project_status(config, raw)
            self.assertNotIn("PRIVATE_", json.dumps(public))

    def test_oversized_backend_counters_do_not_break_public_status(self):
        with tempfile.TemporaryDirectory(prefix="taskforge-counter-test-") as temp:
            config = Config(output=temp, provider="ollama")
            service = LocalAIService(config, simulated_ollama)
            raw = simulated_ollama(config)
            raw["selected_model"]["size_bytes"] = 10**400
            public = service.project_status(config, raw)
            self.assertIsNone(public["selected_model"]["size_bytes"])
            write_json(Path(temp) / "inference/status.json", {"requests": 10**400})
            self.assertEqual(service.stats(config)["requests"], 0)

    def test_local_csrf_token_is_not_mistaken_for_provider_secret(self):
        with tempfile.TemporaryDirectory(prefix="taskforge-token-test-") as temp:
            with patch(
                "taskforge.server.secrets.token_urlsafe", return_value="sk-local-csrf-test-token"
            ):
                service = LocalAIService(Config(output=temp), simulated_ollama)
            service.last_probe = time.monotonic()
            self.assertEqual(service.get()["csrf_token"], "sk-local-csrf-test-token")


if __name__ == "__main__":
    unittest.main()
