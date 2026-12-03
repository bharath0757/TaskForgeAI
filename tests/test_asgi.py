"""FastAPI HTTP checks; optional API dependencies are required."""

from __future__ import annotations

import importlib.util
import tempfile
import unittest


@unittest.skipUnless(
    importlib.util.find_spec("fastapi") and importlib.util.find_spec("httpx"),
    "Optional FastAPI/httpx dependencies are not installed",
)
class FastAPIHTTPTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        import httpx

        from taskforge.asgi import create_app
        from taskforge.config import Config

        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(
            Config(output=self.temp.name, provider="mock"),
            probe=lambda config: {"ready": False},
            local_probe=lambda config: {},
            runner=lambda *args, **kwargs: {"status": "dry_run", "accepted": 0},
        )
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=self.app), base_url="http://127.0.0.1:8765"
        )

    async def asyncTearDown(self):
        await self.client.aclose()
        self.app.state.runs.close()
        self.temp.cleanup()

    async def credentials(self):
        response = await self.client.get("/api/v1/health")
        self.assertEqual(response.status_code, 200)
        return {
            "Origin": "http://127.0.0.1:8765",
            "X-TaskForge-Token": response.json()["csrf_token"],
        }

    async def test_create_and_replay_through_fastapi(self):
        response = await self.client.post(
            "/api/v1/runs", json={"dry_run": True}, headers=await self.credentials()
        )
        self.assertEqual(response.status_code, 202)
        events = await self.client.get(f"/api/v1/runs/{response.json()['run_id']}/events")
        self.assertEqual(events.status_code, 200)
        self.assertIn("event: run.finished", events.text)

    async def test_rejects_wrong_origin_and_missing_csrf(self):
        response = await self.client.get(
            "/api/v1/health", headers={"Origin": "http://evil.example"}
        )
        self.assertEqual(response.status_code, 403)
        response = await self.client.post("/api/v1/runs", json={})
        self.assertEqual(response.status_code, 403)

    async def test_rejects_duplicate_json_and_bool_count(self):
        headers = {**await self.credentials(), "Content-Type": "application/json"}
        response = await self.client.post(
            "/api/v1/runs", content='{"count":1,"count":2}', headers=headers
        )
        self.assertEqual(response.status_code, 400)
        response = await self.client.post(
            "/api/v1/runs", json={"count": True}, headers=await self.credentials()
        )
        self.assertEqual(response.status_code, 400)

    async def test_not_found_has_contract_error_shape(self):
        response = await self.client.get("/api/v1/runs/missing")
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["error"]["code"], "not_found")

    async def test_private_artifact_is_denied(self):
        response = await self.client.get("/api/v1/runs/x/tasks/y/artifacts/reference.patch")
        self.assertNotEqual(response.status_code, 200)

    async def test_legacy_state_is_preserved(self):
        response = await self.client.get("/api/state")
        self.assertEqual(response.json()["summary"]["accepted"], 0)
        response = await self.client.get("/api/local-ai")
        self.assertIn("csrf_token", response.json())


if __name__ == "__main__":
    unittest.main()
