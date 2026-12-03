"""Public export privacy and acceptance accounting; synthetic test inputs only."""

from __future__ import annotations

import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "export_recorded", ROOT / "scripts/export_recorded.py"
)
assert spec and spec.loader
exporter = importlib.util.module_from_spec(spec)
spec.loader.exec_module(exporter)


class RecordedExportTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        (self.root / "configs").mkdir()
        shutil.copyfile(ROOT / "configs/click.toml", self.root / "configs/click.toml")
        self.run_file = self.root / "evidence/runs/test-run/run.json"
        self.run_file.parent.mkdir(parents=True)
        self.run = {
            "run_id": "test-run",
            "status": "cancelled",
            "requested": 1,
            "accepted": 0,
            "mock": False,
            "dry_run": False,
            "duration_seconds": 10,
            "started_at": "2026-12-03T14:00:00Z",
            "finished_at": "2026-12-03T14:00:10Z",
            "private_log": "DO-NOT-PUBLISH",
            "config": {"repository_path": "D:/private/path"},
        }

    def export(self):
        self.run_file.write_text(json.dumps(self.run), encoding="utf-8")
        return exporter.export_snapshot(self.root, self.root / "public/snapshot.json")

    def test_preserves_actual_cancellation_and_omits_private_fields(self):
        result = self.export()
        self.assertEqual(result["summary"]["accepted"], 0)
        self.assertEqual(result["summary"]["active"], 0)
        self.assertEqual(result["runs"][0]["status"], "cancelled")
        self.assertEqual(result["runs"][0]["finished_at"], self.run["finished_at"])
        self.assertNotIn("DO-NOT-PUBLISH", json.dumps(result))
        self.assertNotIn("D:/private", json.dumps(result))
        self.assertFalse(result["environment"]["ready"])

    def test_active_run_is_not_exported_as_completed(self):
        self.run["status"] = "running"
        with self.assertRaisesRegex(ValueError, "active"):
            self.export()

    def test_unsubstantiated_accepted_count_is_rejected(self):
        self.run["accepted"] = 1
        with self.assertRaisesRegex(ValueError, "Accepted count"):
            self.export()

    def test_manual_rewards_remain_separate(self):
        path = self.root / "jobs/manual-smoke-live/harbor_results.json"
        path.parent.mkdir(parents=True)
        path.write_text(
            json.dumps(
                {
                    "trials": {
                        agent: {
                            "reward": reward,
                            "trial": {
                                "started_at": self.run["started_at"],
                                "finished_at": self.run["finished_at"],
                                "exception_info": None,
                                "private_solution": "DO-NOT-PUBLISH",
                            },
                        }
                        for agent, reward in (("oracle", 1.0), ("nop", 0.0))
                    }
                }
            ),
            encoding="utf-8",
        )
        result = self.export()
        self.assertEqual(result["summary"]["accepted"], 0)
        self.assertEqual(len(result["recording"]["manual_harbor_trials"]), 2)
        self.assertNotIn("DO-NOT-PUBLISH", json.dumps(result))
