"""Real loopback HTTP tests with a simulated Ollama daemon; not model-quality evidence."""

from __future__ import annotations

import dataclasses
import json
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from taskforge.config import Config, OllamaSettings, Policy, load_local_ai_config
from taskforge.local_context import fit_context, focused_source, stage_schema
from taskforge.models import ContractError
from taskforge.ollama import OllamaClient, OllamaError, OllamaProvider, strict_json
from taskforge.providers import SYSTEM

REVIEW = {
    "approved": False,
    "novelty_reason": "Simulated transport fixture",
    "leakage_reason": "Fixture only",
    "alignment_reason": "No benchmark evidence",
    "concerns": ["Synthetic test response"],
}
MODEL = "qwen2.5-coder:7b"


class FakeHandler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def send_data(self, body, status=200, content_type="application/json"):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/api/version":
            self.send_data({"version": "0.35.0"})
        elif self.path == "/api/tags":
            self.send_data(
                {
                    "models": [
                        {
                            "name": MODEL,
                            "size": 123456,
                            "digest": "a" * 64,
                            "details": {"quantization_level": "Q4_K_M"},
                        }
                    ]
                }
            )
        elif self.path == "/api/ps":
            self.send_data({"models": []})
        else:
            self.send_data({}, 404)

    def do_POST(self):
        payload = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        server = self.server
        if self.path == "/api/show":
            self.send_data(server.show)
            return
        if self.path != "/api/chat":
            self.send_data({}, 404)
            return
        with server.lock:
            server.calls.append(payload)
            server.active += 1
            server.peak = max(server.peak, server.active)
            response = server.responses.pop(0) if server.responses else json.dumps(REVIEW)
        try:
            time.sleep(server.delay)
            if isinstance(response, int):
                self.send_data({}, response)
                return
            final = {
                "model": MODEL,
                "done": True,
                "done_reason": server.done_reason,
                "prompt_eval_count": 120,
                "eval_count": 45,
                "total_duration": 200000000,
                "load_duration": 10000000,
                "prompt_eval_duration": 20000000,
                "eval_duration": 100000000,
            }
            if payload.get("stream"):
                fragments = [
                    {
                        "model": MODEL,
                        "message": {"role": "assistant", "content": response[:12]},
                        "done": False,
                    },
                    {
                        "model": MODEL,
                        "message": {"role": "assistant", "content": response[12:]},
                        "done": False,
                    },
                ]
                if not server.omit_final:
                    fragments.append({**final, "message": {"role": "assistant", "content": ""}})
                self.send_data(
                    b"".join(json.dumps(item).encode() + b"\n" for item in fragments),
                    content_type="application/x-ndjson",
                )
            else:
                self.send_data({**final, "message": {"role": "assistant", "content": response}})
        finally:
            with server.lock:
                server.active -= 1


class OllamaTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), FakeHandler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.endpoint = f"http://127.0.0.1:{cls.server.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=5)

    def setUp(self):
        self.server.calls, self.server.responses = [], []
        self.server.lock = threading.Lock()
        self.server.active = self.server.peak = 0
        self.server.delay = 0
        self.server.omit_final = False
        self.server.done_reason = "stop"
        self.server.show = {
            "details": {"parameter_size": "7B"},
            "model_info": {"qwen2.context_length": 32768},
            "capabilities": ["completion"],
        }
        self.settings = OllamaSettings(endpoint=self.endpoint, context_window=4096)
        self.policy = Policy(max_output_tokens=512, request_timeout=5, request_retries=1)
        self.hardware = patch(
            "taskforge.ollama.hardware_status",
            return_value={
                "detected": False,
                "ram_total_bytes": None,
                "ram_available_bytes": None,
                "gpus": [],
                "recommendation": "Unknown test hardware",
            },
        )
        self.hardware.start()
        self.addCleanup(self.hardware.stop)

    def provider(self, **kwargs):
        return OllamaProvider(MODEL, self.policy, kwargs.pop("settings", self.settings), **kwargs)

    def test_loopback_only_configuration(self):
        for endpoint in (
            "https://api.example.com",
            "http://0.0.0.0:11434",
            "http://127.0.0.1@evil.test",
            "http://localhost:11434/api",
            "http://localhost?x=y",
            "http://localhost#fragment",
            "http://localhost:99999",
            "http://2130706433:11434",
            "http://[::1%25lo]:11434",
        ):
            with self.subTest(endpoint=endpoint), self.assertRaises(ContractError):
                OllamaSettings(endpoint=endpoint)
        self.assertEqual(
            OllamaSettings(endpoint="http://localhost:11434").base_url, "http://127.0.0.1:11434"
        )
        self.assertEqual(
            OllamaSettings(endpoint="http://[::1]:11434").base_url, "http://[::1]:11434"
        )

    def test_status_reports_real_simulated_daemon_metadata(self):
        result = OllamaClient(self.settings).status(MODEL)
        self.assertTrue(result["ready"])
        self.assertFalse(result["selected_model"]["loaded"])
        self.assertEqual(result["version"], "0.35.0")
        self.assertEqual(result["selected_model"]["digest"], "a" * 64)
        self.assertEqual(result["installed_models"][0]["size_bytes"], 123456)

    def test_missing_model_is_status_not_exception(self):
        result = OllamaClient(self.settings).status("missing:7b")
        self.assertTrue(result["reachable"])
        self.assertFalse(result["ready"])
        self.assertEqual(result["errors"][-1]["code"], "model_missing")

    def test_offline_daemon_is_status_not_exception(self):
        client = OllamaClient(self.settings)
        with patch.object(client, "request", side_effect=OllamaError("unreachable", "offline")):
            result = client.status(MODEL)
        self.assertFalse(result["reachable"])
        self.assertFalse(result["ready"])

    def test_cloud_alias_cannot_infer(self):
        self.server.show["remote_host"] = "https://ollama.com"
        with self.assertRaisesRegex(ContractError, "remote service"):
            self.provider().complete("review", {"instruction": "Return a rejected fixture"})
        self.assertEqual(self.server.calls, [])

    def test_bad_show_schema_is_unavailable(self):
        self.server.show["details"] = "malformed"
        result = OllamaClient(self.settings).status(MODEL)
        self.assertFalse(result["ready"])
        self.assertEqual(result["errors"][-1]["code"], "invalid_response")

    def test_streaming_schema_and_metadata(self):
        events = []
        provider = self.provider(event_sink=events.append)
        result = provider.complete("review", {"instruction": "Return a rejected fixture"})
        self.assertEqual(result, REVIEW)
        request = self.server.calls[0]
        self.assertEqual(request["format"]["additionalProperties"], False)
        self.assertEqual(request["options"]["num_predict"], 512)
        self.assertNotIn("think", request)
        self.assertEqual(len(request["messages"]), 2)
        self.assertEqual(events[-1]["event"], "completed")
        self.assertEqual(events[-1]["prompt_tokens"], 120)
        self.assertEqual(events[-1]["completion_tokens"], 45)
        self.assertEqual(provider.history[0]["model_digest"], "a" * 64)
        self.assertEqual(provider.history[0]["usage"]["tokens_per_second"], 450)
        self.assertNotIn("Synthetic test response", json.dumps(events))

    def test_explicit_thinking_setting_reaches_local_runtime(self):
        for think in (False, True):
            with self.subTest(think=think):
                self.provider(settings=dataclasses.replace(self.settings, think=think)).complete(
                    "review", {}
                )
                self.assertIs(self.server.calls[-1]["think"], think)

    def test_thinking_setting_rejects_type_coercion(self):
        for think in (0, 1, "false", [], {}):
            with self.subTest(think=think), self.assertRaises(ContractError):
                OllamaSettings(think=think)

    def test_nonstreaming_schema_validation(self):
        result = self.provider(settings=dataclasses.replace(self.settings, stream=False)).complete(
            "review", {}
        )
        self.assertEqual(result, REVIEW)

    def test_invalid_json_regenerates_same_stage_without_echoing_private_output(self):
        self.server.responses = ["PRIVATE BROKEN OUTPUT", json.dumps(REVIEW)]
        events = []
        provider = self.provider(event_sink=events.append)
        result = provider.complete("review", {"instruction": "Original instruction"})
        self.assertEqual(result, REVIEW)
        self.assertEqual(len(provider.history), 2)
        self.assertEqual(provider.history[0]["error_code"], "schema_invalid")
        self.assertIn("schema_error", provider.history[0])
        self.assertEqual(len(provider.history[0]["invalid_output_hash"]), 64)
        self.assertNotIn("schema_error", json.dumps(events))
        second = self.server.calls[1]
        self.assertNotIn("PRIVATE BROKEN OUTPUT", json.dumps(second))
        self.assertEqual(len(second["messages"]), 2)

    def test_missing_completion_fails_closed(self):
        self.server.omit_final = True
        self.policy = dataclasses.replace(self.policy, request_retries=0)
        with self.assertRaises(OllamaError) as error:
            self.provider().complete("review", {})
        self.assertEqual(error.exception.code, "incomplete_response")

    def test_length_finish_is_not_success(self):
        self.server.done_reason = "length"
        with self.assertRaises(OllamaError) as error:
            self.provider().complete("review", {})
        self.assertEqual(error.exception.code, "truncated_output")

    def test_redirects_are_never_followed(self):
        self.server.responses = [302]
        with self.assertRaises(OllamaError) as error:
            self.provider().complete("review", {})
        self.assertEqual(error.exception.code, "redirect_rejected")
        self.assertEqual(len(self.server.calls), 1)

    def test_environment_proxy_is_ignored(self):
        with patch.dict(
            "os.environ",
            {
                "HTTP_PROXY": "http://127.0.0.1:1",
                "HTTPS_PROXY": "http://127.0.0.1:1",
                "NO_PROXY": "",
            },
        ):
            self.assertTrue(OllamaClient(self.settings).status(MODEL)["ready"])

    def test_model_context_cap_is_enforced_before_chat(self):
        self.server.show["model_info"] = {"qwen.context_length": 2048}
        with self.assertRaises(OllamaError) as error:
            self.provider().complete("review", {})
        self.assertEqual(error.exception.code, "context_unsupported")
        self.assertEqual(self.server.calls, [])

    def test_concurrency_is_bounded(self):
        self.server.delay = 0.1
        provider = self.provider(settings=dataclasses.replace(self.settings, concurrency=2))
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: provider.complete("review", {}), range(4)))
        self.assertEqual(len(results), 4)
        self.assertLessEqual(self.server.peak, 2)
        self.assertEqual(provider.calls, 4)

    def test_total_request_budget_is_thread_safe(self):
        self.policy = dataclasses.replace(self.policy, max_requests=1)
        provider = self.provider(settings=dataclasses.replace(self.settings, concurrency=2))

        def attempt(_):
            try:
                provider.complete("review", {})
                return True
            except ContractError:
                return False

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(attempt, range(2)))
        self.assertEqual(sum(results), 1)
        self.assertEqual(len(self.server.calls), 1)

    def test_required_specification_is_never_trimmed(self):
        with self.assertRaisesRegex(ContractError, "Required specification"):
            fit_context(
                "tests",
                {"specification": {"required_behavior": "x" * 10000}},
                SYSTEM,
                stage_schema("tests"),
                4096,
                512,
            )

    def test_context_budget_uses_labeled_relevant_method_excerpt(self):
        source = (
            "import click\n"
            + "# unrelated padding\n" * 1000
            + "def target_feature(value):\n    return value.strip()\n"
        )
        snippet = focused_source(
            source, 1200, "target_feature", [{"name": "target_feature", "line": 1002}]
        )
        self.assertIn("def target_feature", snippet)
        self.assertIn("original line", snippet)
        self.assertIn("not the complete file", snippet)

    def test_json_rejects_duplicates_and_nonfinite_values(self):
        for source in ('{"x":1,"x":2}', '{"x":NaN}', '{"x":Infinity}'):
            with self.subTest(source=source), self.assertRaises(ValueError):
                strict_json(source)

    def test_local_settings_cannot_weaken_gates(self):
        with tempfile.TemporaryDirectory() as temp:
            config = Config(output=temp)
            path = Path(temp) / "local-ai-settings.json"
            path.write_text(json.dumps({"policy": {"min_mutants": 0}}))
            with self.assertRaises(ContractError):
                load_local_ai_config(config)

    def test_local_settings_merge_valid_inference_options(self):
        with tempfile.TemporaryDirectory() as temp:
            config = Config(output=temp)
            path = Path(temp) / "local-ai-settings.json"
            path.write_text(
                json.dumps(
                    {
                        "model": "local:7b",
                        "ollama": {"temperature": 0.3},
                        "policy": {"request_timeout": 600},
                    }
                )
            )
            actual = load_local_ai_config(config)
            self.assertEqual(actual.model, "local:7b")
            self.assertEqual(actual.ollama.temperature, 0.3)
            self.assertEqual(actual.policy.request_timeout, 600)
            self.assertEqual(actual.policy.min_mutants, 3)


if __name__ == "__main__":
    unittest.main()
