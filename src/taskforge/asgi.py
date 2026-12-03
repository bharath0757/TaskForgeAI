"""FastAPI adapter over the same tested local API services and security policy."""

from __future__ import annotations

import asyncio
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncIterator

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from starlette.concurrency import run_in_threadpool
from starlette.middleware.base import RequestResponseEndpoint

from taskforge.api_contract import openapi
from taskforge.config import Config
from taskforge.http_api import BackendAPI
from taskforge.models import ContractError, parse
from taskforge.ollama import strict_json
from taskforge.run_service import APIError, RunRequest, RunService
from taskforge.server import StateService
from taskforge.studio_api import StudioAPI


def create_app(
    config: Config, port: int = 8765, probe: Any = None, local_probe: Any = None, runner: Any = None
) -> FastAPI:
    from taskforge.cli import doctor

    state = StateService(config, probe or doctor, local_probe)
    runs = RunService(state.local_ai.config_snapshot, runner)
    api = BackendAPI(state, runs)
    studio = StudioAPI(api)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        yield
        runs.close()

    app = FastAPI(
        title="TaskForge AI", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )
    app.openapi = openapi  # type: ignore[method-assign]
    app.state.runs = runs

    def error(
        request: Request, code: int, message: str, kind: str = "invalid_request"
    ) -> JSONResponse:
        value: Any = (
            {"code": kind, "message": message}
            if request.url.path.startswith("/api/v1/")
            else message
        )
        return JSONResponse({"error": value}, status_code=code)

    @app.middleware("http")
    async def local_access(request: Request, call_next: RequestResponseEndpoint) -> Response:
        host = request.headers.get("host", "")
        expected = {f"127.0.0.1:{port}", f"localhost:{port}"}
        origins = request.headers.getlist("origin")
        if (
            host not in expected
            or len(request.headers.getlist("host")) != 1
            or len(origins) > 1
            or (origins and origins[0] != "http://" + host)
            or request.headers.get("sec-fetch-site") not in (None, "same-origin", "none")
        ):
            return error(request, 403, "Untrusted local origin or host", "forbidden")
        if request.method == "POST":
            tokens = request.headers.getlist("x-taskforge-token")
            if (
                not origins
                or len(tokens) != 1
                or not secrets.compare_digest(tokens[0], state.local_ai.csrf_token)
            ):
                return error(request, 403, "Missing local origin or token", "forbidden")
            if (
                request.headers.get("content-type", "").split(";", 1)[0].strip().lower()
                != "application/json"
            ):
                return error(request, 415, "Content-Type must be application/json")
            lengths = request.headers.getlist("content-length")
            if (
                len(lengths) != 1
                or not lengths[0].isdigit()
                or request.headers.get("transfer-encoding")
            ):
                return error(request, 411, "One Content-Length is required")
            if not 0 < int(lengths[0]) <= 16384:
                return error(request, 413, "Request must be 1..16384 bytes")
            body = bytearray()
            try:
                async with asyncio.timeout(5):
                    async for chunk in request.stream():
                        body.extend(chunk)
                        if len(body) > int(lengths[0]):
                            return error(request, 413, "Request body exceeds declared length")
            except TimeoutError:
                return error(request, 408, "Request body timed out")
            try:
                value = strict_json(bytes(body))
                if not isinstance(value, dict) or len(body) != int(lengths[0]):
                    raise ValueError("Invalid object")
            except (ValueError, UnicodeError):
                return error(request, 400, "Invalid JSON object")
            request.state.value = value
        try:
            response = await call_next(request)
        except APIError as exc:
            return error(request, exc.status, exc.message, exc.code)
        except ContractError:
            return error(request, 400, "Request violates the API contract")
        except (ValueError, OSError, TypeError):
            return error(request, 503, "Evidence is unavailable", "unavailable")
        response.headers.update(
            {
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
            }
        )
        return response

    @app.api_route("/api/v1/{route:path}", methods=["GET", "POST"])
    @app.api_route("/api/runs", methods=["GET", "POST"])
    @app.api_route("/api/runs/{route:path}", methods=["GET", "POST"])
    @app.api_route("/api/tasks/{route:path}", methods=["GET"])
    @app.api_route("/api/repository", methods=["GET"])
    @app.api_route("/api/logs", methods=["GET"])
    async def versioned(request: Request, route: str = "") -> Response:
        value = getattr(request.state, "value", None)
        if request.method == "POST" and request.url.path == "/api/v1/runs":
            try:
                from taskforge.models import jsonable

                value = jsonable(parse(RunRequest, value))
            except ValueError:
                return error(request, 400, "Invalid generation request")
        target = studio if studio.matches(request.url.path) else api
        status, body, mime = await run_in_threadpool(
            target.dispatch,
            request.method,
            request.url.path + ("?" + request.url.query if request.url.query else ""),
            value,
            request.headers.get("last-event-id"),
        )
        if mime == "text/event-stream":
            return StreamingResponse(body, media_type=mime, headers={"Cache-Control": "no-store"})
        if isinstance(body, bytes):
            return Response(body, status_code=status, media_type=mime)
        return JSONResponse(body, status_code=status)

    @app.get("/api/state")
    def legacy_state() -> Any:
        return state.get()

    @app.get("/api/local-ai")
    def local_ai() -> Any:
        return state.local_ai.get()

    @app.post("/api/local-ai/test")
    def local_test(request: Request) -> Any:
        if request.state.value:
            raise ContractError("Expected empty object")
        return state.local_ai.get(force=True)

    @app.post("/api/local-ai/settings")
    def local_settings(request: Request) -> Any:
        return state.local_ai.save(request.state.value)

    @app.get("/{asset:path}")
    def asset_file(asset: str) -> Response:
        names = {
            "": ("index.html", "text/html"),
            "index.html": ("index.html", "text/html"),
            "app.js": ("app.js", "text/javascript"),
            "app.css": ("app.css", "text/css"),
        }
        if asset not in names:
            return Response("Not found", status_code=404)
        name, mime = names[asset]
        return Response((Path(__file__).parent / "web" / name).read_bytes(), media_type=mime)

    return app
