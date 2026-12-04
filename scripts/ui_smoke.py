"""Real-browser UI smoke checks against a temporary, explicitly synthetic workspace.

Run with PYTHONPATH=src after installing Playwright and its Chromium browser.
No provider, Docker, Harbor, production evidence, or API key is used.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
from pathlib import Path
from typing import Any

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import Page, expect, sync_playwright

from taskforge.config import Config
from taskforge.evidence import write_json
from taskforge.models import Candidate, Status, Validation
from taskforge.server import make_server

ARTIFACTS = Path(".taskforge/ui-artifacts")
BASELINE = "a" * 40
TITLE = "UI TEST ONLY: option behavior <script>window.__uiXss=true</script>"
VIEWS = {
    "overview": "Workspace overview",
    "runs": "Generation runs",
    "candidates": "Feature candidates",
    "gates": "Quality gates",
    "mutations": "Mutation testing",
    "harbor": "Harbor evaluations",
    "provenance": "Reproducibility & provenance",
    "local-ai": "Local AI",
}


def test_probe(config: Config) -> dict[str, Any]:
    """A deterministic test double; never calls host prerequisite commands."""
    return {
        "ready": False,
        "checks": {
            "python": {"ok": True, "version": "UI test fixture"},
            "baseline": {"ok": False, "status": config.baseline_status},
            "provider": {"ok": True, "mode": "mock — UI test only"},
            "docker": {"ok": False, "detail": "Not executed in this UI smoke test"},
            "harbor": {"ok": False, "detail": "Not executed in this UI smoke test"},
        },
    }


def write_fixture(root: Path) -> Candidate:
    candidate = Candidate(
        title=TITLE,
        family="ui-test-options",
        current_behavior="Synthetic UI fixture only; no repository behavior was evaluated.",
        proposed_behavior="Exercise dashboard filtering and rejected-candidate inspection.",
        evidence=["src/click/core.py"],
        scores=dict(testability=.5, usefulness=.5, feasibility=.5, compatibility=.5, diversity=.5),
        rationale="Explicitly mocked UI test data. Not a generated or accepted benchmark task.",
    )
    run_id = "ui-smoke-test-only"
    directory = root / "runs" / run_id
    write_json(directory / "run.json", {
        "run_id": run_id,
        "status": "shortfall",
        "requested": 1,
        "accepted": 0,
        "mock": True,
        "dry_run": False,
        "duration_seconds": 0.0,
        "candidate_count": 1,
        "baseline": BASELINE,
        "started_at": "2026-12-02T00:00:00Z",
    })
    write_json(directory / "candidates.json", [candidate])
    report = Validation(candidate.id, "b" * 64, BASELINE, True)
    report.set_gate("G02", Status.FAIL, "live novelty evidence", "synthetic UI fixture",
                    "UI TEST ONLY: mock artifacts cannot be accepted")
    write_json(directory / f"{candidate.id}-attempt-0" / "validation.json", report)
    return candidate


def navigate(page: Page, view: str, mobile: bool = False) -> None:
    if mobile:
        page.get_by_role("button", name="Toggle navigation").click()
        expect(page.locator("#menu-button")).to_have_attribute("aria-expanded", "true")
    page.locator(f'a[data-view="{view}"]').click()
    expect(page.locator("#page-title")).to_have_text(VIEWS[view])
    expect(page.locator(f'a[data-view="{view}"]')).to_have_attribute("aria-current", "page")
    if mobile:
        expect(page.locator("#menu-button")).to_have_attribute("aria-expanded", "false")


def no_page_overflow(page: Page, view: str) -> None:
    dimensions = page.evaluate("""() => {
        const viewport = document.documentElement.clientWidth;
        const selector = node => node.tagName.toLowerCase() +
            (node.id ? '#' + node.id : '') +
            [...node.classList].map(name => '.' + name).join('');
        const clippingAncestor = node => {
            for (let parent = node.parentElement; parent; parent = parent.parentElement) {
                if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(parent).overflowX)) {
                    return selector(parent);
                }
            }
            return null;
        };
        return {
            viewport,
            document: document.documentElement.scrollWidth,
            hash: location.hash,
            title: document.querySelector('#page-title').textContent,
            overflowing: [...document.body.querySelectorAll('*')].map(node => {
                const rect = node.getBoundingClientRect();
                const style = getComputedStyle(node);
                return {
                    selector: selector(node), left: rect.left, right: rect.right,
                    width: rect.width, clientWidth: node.clientWidth,
                    scrollWidth: node.scrollWidth, display: style.display,
                    overflowX: style.overflowX, minWidth: style.minWidth,
                    gridTemplateColumns: style.gridTemplateColumns,
                    clippingAncestor: clippingAncestor(node),
                    parent: node.parentElement ? selector(node.parentElement) : null
                };
            }).filter(node => node.width > 0 && node.right > viewport + 1).slice(0, 30)
        };
    }""")
    dimensions["checked_view"] = view
    if dimensions["document"] > dimensions["viewport"] + 1:
        (ARTIFACTS / f"mobile-overflow-{view}.json").write_text(
            json.dumps(dimensions, indent=2), encoding="utf-8")
        raise AssertionError("Page overflow: " + json.dumps(dimensions, indent=2))


def _launch_chromium(playwright: Any):
    try:
        return playwright.chromium.launch(headless=True)
    except PlaywrightError as exc:
        if "Executable doesn't exist" not in str(exc):
            raise
        local = os.environ.get("LOCALAPPDATA")
        roots = [
            Path(local) / "ms-playwright" if local else Path.home() / ".cache" / "ms-playwright",
            Path.home() / ".cache" / "ms-playwright",
        ]
        patterns = (
            "chromium_headless_shell-*/chrome-headless-shell-win64/chrome-headless-shell.exe",
            "chromium_headless_shell-*/chrome-linux/headless_shell",
            "chromium-*/chrome-win64/chrome.exe",
            "chromium-*/chrome-linux/chrome",
        )
        for root in roots:
            if not root.is_dir():
                continue
            for pattern in patterns:
                matches = sorted(root.glob(pattern), reverse=True)
                if matches:
                    return playwright.chromium.launch(headless=True, executable_path=str(matches[0]))
        raise


def main() -> None:
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    browser_errors: list[str] = []
    completed: list[str] = []
    with tempfile.TemporaryDirectory(prefix="taskforge-ui-test-") as temporary:
        evidence = Path(temporary) / "evidence"
        local_fixture = {"online": True}

        def local_probe(config: Config) -> dict[str, Any]:
            """Explicit UI test double, never contacts Ollama or inspects host hardware."""
            online = local_fixture["online"]
            models = [{"name": name, "size_bytes": 1024, "digest": f"ui-test-only-{size}",
                       "details": {"parameter_size": size, "quantization_level": "UI_FIXTURE"}}
                      for name, size in (("gemma4:12b", "12B"), ("qwen2.5-coder:14b", "14B"))]
            installed = online and any(model["name"] == config.model for model in models)
            return {
                "backend": "ollama", "endpoint": config.ollama.endpoint,
                "reachable": online, "ready": installed,
                "version": "ui-test-fixture" if online else None,
                "selected_model": {"name": config.model, "installed": installed,
                                   "loaded": False, "size_bytes": 1024 if installed else None,
                                   "digest": "ui-test-only-selected" if installed else None,
                                   "details": {}},
                "installed_models": models if online else [], "active_models": [],
                "hardware": {"detected": False, "ram_total_bytes": None,
                             "ram_available_bytes": None, "gpus": [],
                             "recommendation": "UI TEST ONLY: hardware detection was not executed."},
                "errors": [] if online else [{"code": "ui_test_offline",
                                               "message": "UI TEST ONLY: simulated disconnected runtime."}],
                "checked_at": "2026-12-02T00:00:00Z",
            }

        server = make_server(Config(output=str(evidence)), 0, test_probe, local_probe=local_probe)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        page: Page | None = None
        try:
            with sync_playwright() as playwright:
                browser = _launch_chromium(playwright)
                context = browser.new_context(viewport={"width": 1440, "height": 1000},
                                              reduced_motion="reduce", locale="en-US")
                page = context.new_page()
                page.set_default_timeout(10000)
                page.on("pageerror", lambda error: browser_errors.append(str(error)))
                page.on("console", lambda message: browser_errors.append(message.text)
                        if message.type == "error" else None)
                try:
                    page.goto(f"http://127.0.0.1:{server.server_port}", wait_until="networkidle")
                    expect(page.locator("#workspace-content")).to_have_attribute("aria-busy", "false")
                    expect(page.get_by_role("heading", name="Your first run starts here")).to_be_visible()
                    expect(page.get_by_role("heading", name="No candidates evaluated yet")).to_be_visible()
                    expect(page.locator("#connection-banner")).to_be_hidden()
                    page.get_by_role("button", name="Pause updates").click()
                    expect(page.locator("#poll-button")).to_have_attribute("aria-pressed", "true")
                    page.screenshot(path=str(ARTIFACTS / "desktop-empty.png"), full_page=True)
                    completed.append("Actual empty state and pause control")

                    for view in VIEWS:
                        navigate(page, view)
                    navigate(page, "provenance")
                    expect(page.get_by_role("heading", name="No artifact identities yet")).to_be_visible()
                    completed.append("All eight desktop navigation views")

                    candidate = write_fixture(evidence)
                    with page.expect_response(lambda response: response.url.endswith("/api/state")):
                        page.get_by_role("button", name="Refresh evidence").click()
                    expect(page.locator("#nav-candidate-count")).to_have_text("1")
                    navigate(page, "candidates")
                    candidate_button = page.get_by_role("button", name=TITLE, exact=True)
                    expect(candidate_button).to_be_visible()
                    expect(page.locator("#workspace-content .status-badge.rejected")).to_have_text("Rejected")
                    expect(page.locator("#workspace-content .chip").filter(has_text="Mock")).to_be_visible()
                    assert page.evaluate("() => window.__uiXss") is None
                    assert page.locator("#workspace-content script").count() == 0
                    completed.append("Live evidence refresh and escaped mock fixture content")

                    search = page.locator("#candidate-search")
                    search.fill("not-a-candidate")
                    expect(page.get_by_role("heading", name="No matching candidates")).to_be_visible()
                    search.fill(candidate.id)
                    expect(candidate_button).to_be_visible()
                    page.locator("#candidate-status").select_option("accepted")
                    expect(page.get_by_role("heading", name="No matching candidates")).to_be_visible()
                    page.locator("#candidate-status").select_option("rejected")
                    expect(candidate_button).to_be_visible()
                    search.fill("")
                    page.screenshot(path=str(ARTIFACTS / "desktop-candidates.png"), full_page=True)
                    completed.append("Candidate search and outcome filters")

                    candidate_button.click()
                    detail = page.get_by_role("dialog", name=TITLE, exact=True)
                    expect(detail).to_be_visible()
                    expect(detail.get_by_text("Mock generation", exact=True)).to_be_visible()
                    expect(detail.get_by_role("heading", name="Quality gate evidence")).to_be_visible()
                    expect(detail.get_by_text(candidate.id, exact=True)).to_be_visible()
                    page.keyboard.press("Tab")
                    assert page.evaluate("() => document.querySelector('#candidate-dialog').contains(document.activeElement)")
                    page.keyboard.press("Escape")
                    expect(detail).to_be_hidden()
                    expect(candidate_button).to_be_focused()
                    completed.append("Candidate dialog, keyboard containment, Escape and focus return")

                    workflow_button = page.get_by_role("button", name="Run workflow", exact=True)
                    workflow_button.click()
                    workflow = page.get_by_role("dialog", name="Start with real evidence.", exact=True)
                    expect(workflow).to_be_visible()
                    expect(workflow.locator("code")).to_have_count(3)
                    expect(workflow.locator("code").first).to_have_text("uv run --no-sync taskforge doctor --json")
                    page.keyboard.press("Escape")
                    expect(workflow).to_be_hidden()
                    expect(workflow_button).to_be_focused()
                    completed.append("Workflow guide and keyboard dismissal")

                    navigate(page, "local-ai")
                    # Resume polling so asynchronous model probes can update naturally.
                    page.get_by_role("button", name="Resume updates", exact=True).click()
                    expect(page.get_by_text("Ready for inference", exact=True)).to_be_visible()
                    expect(page.get_by_label("Model for next run", exact=True)).to_have_value("gemma4:12b")
                    expect(page.get_by_role("heading", name="Machine profile", exact=True)).to_be_visible()
                    expect(page.locator('input[type="password"]')).to_have_count(0)
                    expect(page.get_by_text("No actual inference statistics yet", exact=True)).to_be_visible()
                    model_row = page.get_by_role("row").filter(has_text="qwen2.5-coder:14b")
                    model_row.get_by_role("button", name="Use this model", exact=True).click()
                    expect(page.get_by_label("Model for next run", exact=True)).to_have_value("qwen2.5-coder:14b")
                    expect(page.locator("#local-pending")).to_have_text("Unsaved changes")
                    page.get_by_label("Request timeout (seconds)", exact=True).fill("360")
                    with page.expect_response(lambda response: response.url.endswith("/api/local-ai/settings")) as saved:
                        page.get_by_role("button", name="Save for next run", exact=True).click()
                    assert saved.value.status == 200
                    assert saved.value.request.headers.get("x-taskforge-token"), "Settings write must include CSRF token"
                    expect(page.get_by_text("Settings saved for subsequent CLI runs. Ongoing generation is unchanged.", exact=True)).to_be_visible()
                    saved_settings = json.loads((evidence / "local-ai-settings.json").read_text(encoding="utf-8"))
                    assert saved_settings["model"] == "qwen2.5-coder:14b"
                    assert saved_settings["policy"]["request_timeout"] == 360
                    # Saving invalidates health; the next five-second poll collects
                    # the asynchronous probe. Allow two poll cycles, retaining the assertion.
                    expect(page.get_by_text("Ready for inference", exact=True)).to_be_visible(timeout=15000)
                    page.screenshot(path=str(ARTIFACTS / "desktop-local-ai.png"), full_page=True)
                    completed.append("Local AI inventory, honest unavailable stats, model switching, settings persistence and CSRF header")

                    endpoint = f"http://127.0.0.1:{server.server_port}"
                    denied = page.request.post(endpoint + "/api/local-ai/test", data={},
                                               headers={"Origin": endpoint, "Content-Type": "application/json"})
                    assert denied.status == 403, "Missing CSRF token must be rejected"
                    local_fixture["online"] = False
                    with page.expect_response(lambda response: response.url.endswith("/api/local-ai/test")) as tested:
                        page.get_by_role("button", name="Test connection", exact=True).click()
                    assert tested.value.status == 200
                    expect(page.get_by_text("Ollama is not connected", exact=True)).to_be_visible(timeout=15000)
                    expect(page.get_by_role("heading", name="Model inventory unavailable", exact=True)).to_be_visible()
                    page.screenshot(path=str(ARTIFACTS / "desktop-local-ai-offline.png"), full_page=True)
                    local_fixture["online"] = True
                    page.get_by_role("button", name="Test connection", exact=True).click()
                    expect(page.get_by_text("Ready for inference", exact=True)).to_be_visible(timeout=15000)
                    page.get_by_role("button", name="Pause updates", exact=True).click()
                    completed.append("Local AI connection test, offline/recovered states and missing-token rejection")

                    page.set_viewport_size({"width": 375, "height": 812})
                    for view in VIEWS:
                        navigate(page, view, mobile=True)
                        no_page_overflow(page, view)
                    navigate(page, "overview", mobile=True)
                    page.screenshot(path=str(ARTIFACTS / "mobile-overview.png"), full_page=True)
                    navigate(page, "local-ai", mobile=True)
                    expect(page.get_by_label("Concurrent requests", exact=True)).to_have_value("1")
                    no_page_overflow(page, "local-ai-form")
                    page.screenshot(path=str(ARTIFACTS / "mobile-local-ai.png"), full_page=True)
                    navigate(page, "candidates", mobile=True)
                    candidate_button.click()
                    expect(detail).to_be_visible()
                    no_page_overflow(page, "candidate-dialog")
                    page.screenshot(path=str(ARTIFACTS / "mobile-candidate-detail.png"), full_page=True)
                    page.keyboard.press("Escape")
                    completed.append("375px mobile navigation, all-eight-view overflow, Local AI form, and candidate dialog")

                    assert not browser_errors, "Browser errors: " + "\n".join(browser_errors)
                    completed.append("No JavaScript page errors or console errors")
                except Exception:
                    try:
                        page.screenshot(path=str(ARTIFACTS / "failure.png"), full_page=True)
                    except PlaywrightError as screenshot_error:
                        print(f"Failure screenshot could not be captured: {screenshot_error}")
                    raise
                finally:
                    (ARTIFACTS / "browser-errors.json").write_text(
                        json.dumps(browser_errors, indent=2), encoding="utf-8")
                    (ARTIFACTS / "completed-checks.json").write_text(
                        json.dumps({"fixture_only": True, "checks": completed}, indent=2),
                        encoding="utf-8")
                    context.close()
                    browser.close()
        finally:
            server.shutdown()
            server.server_close()
            thread.join(timeout=5)
    print(f"UI smoke checks passed ({len(completed)} groups). All evidence was temporary UI test data.")


if __name__ == "__main__":
    main()
