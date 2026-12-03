# TaskForge Studio — Frontend Integration Handoff

## Final handoff - 3 December 2026

Generation was stopped at the owner's request. No run is active. Genuine accepted
tasks: **0**. The last real run discovered three candidates and was cancelled
during specification; no mandatory validation gates or generated-task Harbor
trials completed. Manual Harbor rewards remain Oracle **1.0**, NOP **0.0**.

Verified code checkpoint: **1dcc72cc1a577b0873410de989704823764b74f9** on
integration/submission. All four verification workflows pass (core, extended
quality, legacy browser smoke, integrated Studio). The conditional cloud Ollama
workflow is skipped, not counted as a pass. Fresh local suite: **194 passed**,
**86.19% coverage**, 87.33 seconds; one collection warning. Dependency audit,
Ruff, strict mypy, Bandit with five documented narrow suppressions, secret-pattern
scan and package build pass. Frontend: 12 unit tests, 3 Playwright tests,
71 recorded browser checks, 22 dark/light axe audits with zero violations.

Production: https://taskforge-studio.vercel.app (previously approved snapshot).
Verified Git preview: https://taskforge-studio-fxf0eo17l-bharath0757s-projects.vercel.app
(three terminal recorded runs, zero accepted tasks, execution offline).
HTTPS document, SPA route and snapshot return 200; tested API/private artifact
paths return 404. Protection remains enabled. Interactive preview verification
requires authorized access; temporary sharing was not approved. No backend is
publicly exposed. The preview has not been promoted to production.

The demo records the actual local recorded-mode build of the same source, with
captions and no fabricated results. Reproduce it with
`npm --prefix frontend run build:recorded`, then `node scripts/record-demo.cjs`.
It requires the installed Playwright Chromium browser. The video demonstrates
the working interface, not completed generation. This is an interface/demo
handoff; the benchmark challenge is **not complete**. Earlier checkpoints below
remain historical. Do not resume generation unless the owner asks.

## Latest preview verification - 3 December 2026

The current export contains three terminal real runs and zero accepted tasks;
manual trials remain separate. Its recorded build and all 71 local browser
checks pass, including 22 dark/light axe audits with zero violations.
GitHub f19dc0e contains the export. Vercel now selects frontend as the Git build
root and Node 22; the deprecated public field was removed from vercel.json after
the preview rejected it. Source privacy stays disabled for publication through
the project publicSource=false setting. A new preview is required before
promotion. Production still serves the previously approved recorded snapshot.

## Approved recorded deployment handoff - 3 December 2026

The owner approved narrow frontend changes for Vercel and then approved unpausing
the recorded production site: https://taskforge-studio.vercel.app.
Code commit `d43ec8bc3804921bc7deff27ad146ab500f6306b` is on
`integration/submission`. Historical branch/worktree references below describe
the original frontend handoff; the integration was preserved.

Recorded mode fetches only /recorded-evidence.json, labels its timestamp, blocks
runtime requests and disables generation/cancellation/settings controls. It shows
zero accepted tasks, the cancelled run, manual trials separately, source digests
and Gemma branding. The cancelled pipeline no longer implies completed discovery.
No redesign was performed. Existing local embedded and split builds remain.

Fresh checks: TypeScript/ESLint pass, Vitest 12/12, three Vite builds pass, original
Playwright 3/3. Local recorded verification: 71 checks, 22 dark/light axe audits
over all 11 views, no violations; widths 1440/768/375. Local npm ci was DNS-blocked;
Vercel independently completed clean npm ci and the recorded build. Deployed
automated Playwright was DNS-blocked; connected browser smoke inspected all views,
palette keyboard operation, hash refresh, dark/light and mobile rendering.
This is not comprehensive accessibility certification.

Frontend deployment root: frontend. Build: npm run build:recorded. Output: dist.
No secret/frontend API environment variables. vercel.json restricts connections
to the same origin and keeps private/API paths 404. Source maps are disabled.
Deployment protection remains enabled; anonymous access is not certified.
See vercel-deployment-verification.json and ../FINAL_SUBMISSION_REPORT.md.

## Historical frontend integration handoff



**Project:** TaskForge AI (`TaskForge Studio`)
**Team:** GB Solutions · **Team Leader:** G Bharath
**Branch:** `feat/gemini-studio` (branched from `integration-base` commit `4ec36ca670081fc5d0557ead0a8b5a22b02614f1`, ancestor `6aed78b3e005369bfffeb75ac75a9a7a1a4f1808`)
**Worktree:** `D:\workspace\taskforge-studio`

---

## 1. Completed Frontend Features

- **Design System & Shell (`frontend/src/index.css`, `frontend/src/components/shell/`)**:
  - Restrained graphite dark theme (`#09090B` canvas, `#101014` sidebar, `#18181E` surface, `#292932` border, `#818CF8` primary accent, `#38BDF8` secondary accent) plus WCAG 2.2 AA verified light theme switcher.
  - Collapsible desktop sidebar, responsive mobile drawer (`#menu-button`), sticky topbar with breadcrumbs, global search, `Ctrl+K` / `Cmd+K` command palette, backend/Ollama status indicators, repository SHA badge, live/pause toggle, JSON evidence file import, and accessible toast notifications (`ToastRegion`).
- **Workspace Overview (`frontend/src/features/overview/OverviewView.tsx`)**:
  - Live metric cards (discovered candidates, accepted tasks, rejected/blocked candidates, Harbor Oracle/NOP trials), G01–G12 summary matrix, environment readiness checklist, repository & local AI context, recent runs, candidate outcomes, latest gate errors, and honest empty onboarding states.
- **Pipeline Studio (`frontend/src/features/pipeline/PipelineStudioView.tsx`)**:
  - Interactive 10-stage React Flow DAG (`@xyflow/react`) displaying independent `Test Generation` and `Reference Patch Generation` branches, all 8 stage statuses (`pending`, `running`, `completed`, `failed`, `rejected`, `blocked`, `cancelled`, `skipped`), stage inspector (duration, repair attempts, logs, errors, metadata), keyboard-accessible stage breakdown list, and SSE reconnect (`useRunEventStream`).
- **Generation Run Configuration (`frontend/src/components/shell/RunConfigDialog.tsx` & `RunsView.tsx`)**:
  - Validated run configuration modal (repository URL, 40-char baseline SHA, model, requested tasks, candidate budget, max repairs, validation workers, dry-run), duplicate-submission guard, run cancellation button, and explicit read-only backend fallback CLI preview when `POST /api/runs` returns `404`/`405`.
- **Repository Explorer (`frontend/src/features/repository/RepositoryExplorerView.tsx`)**:
  - Pinned repository URL, baseline SHA, provisional vs. organizer-approved status, analyzed modules, feature families, testing conventions, public AST symbols (when exposed), and clickable discovery evidence references.
- **Task Explorer & Artifact Inspector (`frontend/src/features/tasks/`)**:
  - TanStack Table with search, status tabs/select, run filter, column sorting (`aria-sort`), pagination, expandable rows, and lifecycle separation (`Generated candidate` vs. `Validated` vs. `Exported package`).
  - Artifact Inspector tab in `CandidateDetailDialog` with XSS-safe `CodeViewer` (copy/download, diff line highlighting, zero HTML/script execution) for instructions, acceptance criteria, authorized test/patch previews, and SHA-256 checksums.
- **Validation Lab (`frontend/src/features/validation/ValidationLabView.tsx`)**:
  - Full G01–G12 contract grid and per-candidate trace table explicitly separating `infrastructure_error` from behavioral `fail`, never marking `not_run`/missing gates as passed, plus rejected/blocked candidate breakdown.
- **Mutation Testing & Harbor Benchmark Arena (`MutationView.tsx`, `HarborView.tsx`)**:
  - Clear separation between mutation scores and Harbor 0.25.0 Oracle (`1.0` target) / NOP (`0.0` target) trials, trial statuses, durations, and verification errors.
- **Execution Console (`frontend/src/features/console/ExecutionConsoleView.tsx`)**:
  - Virtualized (`@tanstack/react-virtual`) structured log console with severity/stage filters, search, pause/resume, auto-scroll, and copy action.
- **Local AI Configuration (`frontend/src/features/local-ai/LocalAIView.tsx`)**:
  - Full Ollama integration (`qwen2.5-coder:7b`, `qwen2.5-coder:14b`, `qwen3-coder:30b`), endpoint/concurrency/context/policy settings, hardware profile, installed model inventory, live inference stats, and `X-TaskForge-Token` CSRF protection.

---

## 2. Frontend Directories & Build Commands

- **Primary React + TypeScript Workspace:** `frontend/`
- **Embedded Server Assets (synced by `npm run build`):** `src/taskforge/web/` (`index.html`, `app.css`, `app.js`)

Commands (run inside `frontend/`):

```powershell
npm install
npm run dev           # Vite dev server on http://127.0.0.1:5173 (proxies /api -> http://127.0.0.1:8765)
npm run typecheck     # tsc -b --noEmit
npm run lint          # eslint src tests
npm test              # vitest run (unit & component tests)
npm run build         # builds code-split frontend/dist/ AND CSP-clean src/taskforge/web/
npm run test:e2e      # Playwright Chromium E2E + axe-core WCAG 2.2 AA + Python server CSP test
```

### Environment Variables

| Variable | Purpose | Default |
|---|---|---|
| `VITE_DISABLE_DEMO` | Set `'true'` in strict production builds to disable opt-in Demo Preview mode | unset (opt-in demo toggle available when user clicks it; never auto-enabled) |

---

## 3. API Contract & Event Integration Status

- **Contract files expected:** `contracts/openapi.json`, `contracts/events.schema.json`, `contracts/API_CONTRACT.md` (not yet published on `integration-base`; frontend is typed against `src/taskforge/server.py`, `src/taskforge/models.py`, and `docs/API.md`).
- **Contract version consumed:** Current `taskforge.server` loopback API + Harbor `0.25.0` schema `1.4`.

### Live Endpoints Currently Consumed

1. `GET /api/state` — Workspace project metadata, environment checks, runs, candidates, G01–G12 gates, mutation/Harbor summary, warnings.
2. `GET /api/local-ai` — Ollama settings, connection status, installed/active models, hardware profile, inference stats, CSRF token.
3. `POST /api/local-ai/settings` — Persists local Ollama & policy overrides (`X-TaskForge-Token` required).
4. `POST /api/local-ai/test` — Triggers asynchronous local Ollama probe (`X-TaskForge-Token` required).

### Extended Backend Endpoints Needed from Codex (Currently Handled Gracefully)

| Endpoint | Expected Behavior | Current Frontend Behavior on `404`/`405` |
|---|---|---|
| `POST /api/runs` | Launch generation run (`GenerationLaunchPayload`) | Surfaces honest read-only server message + copyable CLI command |
| `POST /api/runs/{run_id}/cancel` | Cancel active generation run | Displays toast explaining endpoint is unavailable; suggests terminal `Ctrl+C` |
| `GET /api/runs/{run_id}/events` | SSE stream of 10-stage `PipelineEvent` updates | Falls back cleanly to 5s `/api/state` polling after 3 reconnect attempts |
| `GET /api/repository` | Return full `analysis.json` (`files`, `symbols`, `documents`, `tests`) | Requested only on Repository Explorer; derives module/family summary from `/api/state` if unavailable |
| `GET /api/tasks/{candidate_id}/artifacts` | Return authorized `instruction.md`, `Specification`, traceability, permitted test/patch previews, checksums | Displays honest privacy/read-only server notice + recorded `artifact_sha256` |
| `GET /api/logs` | Return structured `ExecutionLogEntry[]` logs | Derives sanitized audit log entries from `/api/state` runs, gates, and warnings |

### Opt-In Demo / Fixture Features

- Opt-in **Preview Demo Fixture** button (shown in the connection error banner, labeled `DEMO / MOCK PREVIEW ACTIVE`). **Never activated automatically in live mode.**

---

## 4. Verification Results (Actual Executed Outputs)

- **TypeScript (`npm run typecheck`)**: Passed (0 errors).
- **ESLint (`npm run lint`)**: Passed (0 errors, 0 warnings).
- **Vitest (`npm test`)**: Passed — **2 test files, 9/9 tests passed** (`tests/unit/fixturesAndFormat.test.ts`, `tests/unit/studioComponents.test.tsx`).
- **Production Builds (`npm run build`)**: Passed — both code-split `frontend/dist/` and CSP-compliant `src/taskforge/web/{index.html, app.css, app.js}` built cleanly with zero inline scripts/styles.
- **Playwright + `axe-core` (`npx playwright test`)**: Passed — **3/3 tests passed** in headless Chromium:
  - `tests/e2e/server-csp.spec.ts`: Embedded `src/taskforge/web/` served by real Python `taskforge.server.make_server` passed strict CSP (`script-src 'self'`, `style-src 'self'`), empty-state rendering, Local AI `POST /api/local-ai/settings` CSRF save, and 0 console/page errors.
  - `tests/e2e/studio.spec.ts`: Tested all 11 views, Artifact Inspector, XSS payload neutralization (`<script>` in candidate title & logs), `Ctrl+K` command palette + `Escape`, Dark & Light `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) with **0 violations**, and zero horizontal overflow at `1440px`, `768px`, and `375px`.
  - Backend-unavailable test verified error banner visibility and zero silent demo fallback.
- **Python Backend Regression (`py -3.13 -m unittest tests.test_server tests.test_local_ai_server -v`)**: Passed — **30/30 tests passed**.

---

## 5. Accessibility, Performance & Known Limitations

- **Accessibility:** Zero `axe-core` WCAG 2.2 AA violations on tested Overview (dark + light) states, keyboard-accessible Pipeline stage breakdown, native `<dialog>` focus return, `aria-sort` table headers, status badges with icons + labels, and `prefers-reduced-motion` support. Full screen-reader testing with NVDA/JAWS and formal multi-view Lighthouse CLI scoring remain unexecuted in this environment.
- **Performance:** Code-split lazy routes (`PipelineStudioView` `3.34 kB` gzip, `RepositoryExplorerView` `2.74 kB` gzip, `ExecutionConsoleView` `2.28 kB` gzip) and `@tanstack/react-virtual` log virtualization. Note: in single-file embedded mode (`src/taskforge/web/app.js`), all routes bundle into one `214.34 kB` gzipped file (`729.96 kB` minified) to satisfy `server.py`'s 4-asset route allowlist until Codex's backend serves `frontend/dist/assets/*`.
- **Known Limitations:** `scripts/ui_smoke.py` was not executed directly via Python because `playwright` is not installed in the host `py -3.13` environment (covered via Node `@playwright/test` against real `taskforge.server.make_server` instead). Live generation/Harbor execution remains pending backend API expansion and Linux Docker/Harbor availability.
