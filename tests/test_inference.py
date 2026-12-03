"""Telemetry privacy and actual-usage accounting."""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from taskforge.config import OllamaSettings, Policy
from taskforge.control import Cancelled
from taskforge.inference import InferenceTelemetry
from taskforge.ollama import OllamaProvider


class InferenceTests(unittest.TestCase):
    def test_usage_counts_once_and_excludes_model_text(self):
        with tempfile.TemporaryDirectory() as root:
            sink = InferenceTelemetry(Path(root), "local-model")
            sink({"event": "started", "request_id": "one", "stage": "tests"})
            self.assertIsNone(sink.state["completion_tokens"])
            event = {
                "event": "completed",
                "request_id": "one",
                "stage": "tests",
                "prompt_tokens": 12,
                "completion_tokens": 3,
                "duration_seconds": 2,
                "tokens_per_second": 1.5,
                "content": "PRIVATE SOLUTION",
                "prompt": "PRIVATE PROMPT",
            }
            sink(event)
            sink(event)
            value = json.loads(sink.path.read_text())
            self.assertEqual(value["completion_tokens"], 3)
            self.assertEqual(value["requests"], 1)
            self.assertEqual(value["active_requests"], 0)
            self.assertNotIn("PRIVATE", sink.path.read_text())

    def test_concurrent_request_failure_keeps_other_request_running(self):
        with tempfile.TemporaryDirectory() as root:
            sink = InferenceTelemetry(Path(root), "local-model")
            for request_id in ("one", "two"):
                sink({"event": "started", "request_id": request_id})
            sink({"event": "failed", "request_id": "one", "error_code": "timeout"})
            self.assertEqual(sink.state["state"], "running")
            self.assertEqual(sink.state["active_requests"], 1)
            self.assertEqual(sink.state["failures"], 1)

    def test_cancelled_inference_clears_active_state_without_retry(self):
        for exception in (Cancelled(), KeyboardInterrupt()):
            with (
                self.subTest(exception=type(exception).__name__),
                tempfile.TemporaryDirectory() as root,
            ):
                sink = InferenceTelemetry(Path(root), "local-model")
                provider = OllamaProvider(
                    "local-model",
                    Policy(max_output_tokens=512),
                    OllamaSettings(context_window=4096),
                    event_sink=sink,
                )
                status = {
                    "ready": True,
                    "selected_model": {"digest": "test-digest", "model_info": {}},
                    "version": "test-version",
                }
                with (
                    patch.object(provider.client, "status", return_value=status),
                    patch.object(provider.client, "chat", side_effect=exception),
                    self.assertRaises(type(exception)),
                ):
                    provider.complete("review", {})
                self.assertEqual(provider.calls, 1)
                self.assertEqual(provider.history[0]["status"], "cancelled")
                self.assertEqual(sink.state["active_requests"], 0)
                self.assertEqual(sink.state["state"], "idle")
                self.assertEqual(sink.state["failures"], 0)
                self.assertEqual(sink.state["last_error_code"], "cancelled")


if __name__ == "__main__":
    unittest.main()
