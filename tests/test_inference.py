"""Telemetry privacy and actual-usage accounting."""

import json
import tempfile
import unittest
from pathlib import Path

from taskforge.inference import InferenceTelemetry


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


if __name__ == "__main__":
    unittest.main()
