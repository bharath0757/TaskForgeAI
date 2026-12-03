# TaskForge AI submission readiness

**GB Solutions | Team leader: G Bharath | TaskForge Studio | Track 1**

Updated 3 December 2026. **Recorded demo deployed; benchmark submission remains blocked.**
Automatically generated accepted tasks: **0**. No generated-task gate, mutant or Harbor success is claimed.

## Deployment and code identity

- Recorded site: https://taskforge-studio.vercel.app
- Repository: https://github.com/bharath0757/TaskForgeAI
- Branch: `integration/submission`
- Deployed implementation: `d43ec8bc3804921bc7deff27ad146ab500f6306b`
- Preserved source checkpoint: `0895d6b8a062d9de6fba261595c0656e641f2571`
- Shared baseline: `4ec36ca670081fc5d0557ead0a8b5a22b02614f1`
- Deployment: `dpl_5MymVbRNno3Vhyz7EbusteXvJT4v`, READY, production.
- Run `git rev-parse HEAD` for the report-containing final commit; it follows the deployed code commit.

The original D:/workspace/taskforge-submission remains unchanged. This session's
writable continuation is C:/Users/BHARATH/Documents/Codex/2026-12-03/new-chat-2/taskforge-submission.
Commits have not been merged into main. See docs/REPRODUCIBILITY.md for safe synchronization.
The normal push to origin integration/submission failed because this session
could not resolve github.com. The continuation commits are local; the Vercel
deployment was uploaded directly through authenticated tooling.

The first deployment was explicitly requested as preview, but Vercel classified it
as production. It was paused immediately after detecting that outcome. The owner
then explicitly approved unpausing, HTTPS verification and keeping the recorded
site available. No successfully verified separate preview is claimed.

Only standalone frontend source and an allowlisted evidence snapshot were uploaded.
Vercel performed clean `npm ci` (346 packages) and a successful Vite recorded build.
The hosted application needs no Python, Windows paths, Ollama or Docker.
Generation and runtime controls are disabled. The local engine remains available
in source but cannot execute validated tasks until Docker's Linux engine works.
Deployment protection was retained. Authenticated connector/browser access passed;
anonymous access has not been certified.

## Actual generation evidence

| Item | Measured result |
|---|---|
| Accepted generated tasks / examples | 0 / none |
| Latest persisted run | 20261203T143842-c9076a84, cancelled, 607.854 seconds |
| Candidate attempts in that run | Empty; no accepted package |
| G01-G12 generated-task results | Not completed; no pass claims |
| Valid generated mutants | No evidence; not counted |
| Generated-task Harbor Oracle / NOP | No completed trials |
| Manual Harbor fixture only | Oracle 1.0; NOP 0.0; no trial exceptions |
| Snapshot exported | 2026-12-03T15:28:37.909858+00:00 |
| Current Docker availability | Owner's normal PowerShell reports engine HTTP 500; restricted session pipe denied |
| Selected inference | Local Ollama 0.40.19 / gemma4:12b; no API key |
| Existing structured adapter evidence | 53.19 seconds; 285 prompt / 102 output tokens; about 4.65 output tokens/second |

The stale inference status belongs to the cancelled run and is not proof of an
active request. The owner's latest guarded retry did not start generation because
`docker info` failed. No overlapping generation was started. Docker failure is
infrastructure failure, not a candidate rejection or legitimate fail-before.
Manual trials completed at 2026-12-03T14:36:41.883292Z (Oracle) and
2026-12-03T14:38:25.544013Z (NOP); they never contribute to the accepted count.

The Click baseline remains configurable and provisional:
`b2e30a175449cfda909ee4fbf4a29a6a071cad53`. Organizer approval is unconfirmed.
Inference thinking is disabled; live timeout is 1200 seconds, validation timeout
180 seconds. The helper now stops before installation or inference when Docker's
reported server version is absent or invalid.

## Fresh verification

These results supersede historical 161/166-test compatibility results.

| Check | Actual result |
|---|---|
| Full backend suite, installed pinned dependencies | 174 passed, 55 subtests passed; 36.42 seconds; no failed, errored or skipped tests |
| Pytest warnings | 1 collection warning |
| Statement coverage | 79.21% (2534 / 3199); below 85% target |
| Ruff 0.14.8 lint / formatting | Passed |
| mypy 1.19 strict | Failed: 35 errors in 12 files |
| Bandit 1.9.2 | 5 low and 1 medium finding; no clean scan claim |
| Secret scan | Repository heuristic passed; not a comprehensive credential audit |
| Dependency vulnerability audit | Blocked by package-index DNS; no clean or transitive audit claim |
| Python package build | Blocked: pinned setuptools 80.9.0 unavailable from offline cache |
| Frontend TypeScript / ESLint | Passed |
| Vitest | 12 passed across 3 files |
| Split, embedded and recorded Vite builds | All passed |
| Local clean npm installation | Blocked by registry DNS; local checks used existing installed dependencies |
| Vercel clean frontend installation / build | Passed using package lock and standalone frontend |
| Original Playwright suite | 3 passed; 12.5 seconds |
| Local recorded browser verification | 71 checks passed; 22 axe audits across 11 views and both themes; zero violations / browser errors |
| Recorded responsive checks | All 11 views at widths 1440, 768 and 375 |
| Deployed automated Playwright | Blocked by shell DNS (ERR_NAME_NOT_RESOLVED), not passed |
| Deployed connected browser smoke | All 11 views opened; palette keyboard, hash refresh, light/mobile and dark views inspected; zero console errors observed |
| Deployed HTTPS / artifact isolation | Root, snapshot and SPA fallback 200; API and tested private artifact paths 404; CSP and secure headers present |

Backend tests exercise run creation, cancellation, recovery, SSE replay, CSRF,
origin restrictions and artifact access. Local browser tests cover XSS-safe text
rendering, workflow dialogs, error states and keyboard interactions. These tests
do not substitute for real Docker/Harbor acceptance. Automated accessibility
findings apply to the tested local states; screen-reader testing and a deployed
axe suite remain unexecuted.

Bandit findings include bounded subprocess use, an enum string flagged as a
password, an assertion, and ElementTree parsing. The existing parser rejects DTD
and ENTITY declarations and oversized input, but the medium XML finding remains
reported. No sandbox security certification is claimed. Optional tool transitive
dependencies are not fully locked. The embedded build retains its expected
approximately 732 kB chunk-size warning.

Evidence files: docs/fresh-verification.json, docs/fresh-coverage.json,
docs/fresh-bandit.json, docs/recorded-browser-verification.json,
docs/deployed-browser-verification.json and docs/vercel-deployment-verification.json.
Existing Ollama/manual Harbor files remain historical evidence, labeled separately.

## Remaining work before benchmark submission

1. Restore Docker Desktop's Linux engine in normal Windows. Require successful
   server output from `docker info`; do not disable security or validation.
2. Run `.\scripts\run-live.ps1 -Count 1 -CandidateBudget 3` with the existing
   Gemma model. Inspect rejected candidates and preserve all evidence.
3. Accept only after every mandatory G01-G12 passes, including complete original
   regression, behavioral fail-before, patch/pass-after, post-patch regression,
   3-5 meaningful valid mutants, independent requirements alignment, leakage
   review, repeatability, Oracle 1.0 and NOP 0.0 without exceptions, and atomic
   package publication. Explicitly account for upstream skips/expected failures.
4. After the first accepted task, target three diverse tasks, then five if resources
   permit; reject duplicates and malformed mutants.
5. Resolve typing failures, close the coverage gap, complete dependency audit and
   Python package build in an environment with approved package access.
6. Export the new genuine evidence, verify the recorded build and a preview before
   updating the published site. Preserve private tests, solutions and raw logs locally.
7. Obtain organizer baseline approval and final submission sign-off.

The site is a usable recorded demonstration. It is not evidence that the required
automatically generated benchmark tasks have been completed.
