# TaskForge AI submission readiness

## Current readiness checkpoint - 3 December 2026, 22:00 IST

GitHub contains integration/submission through
5ea43bc92d88eaf179423002535e4c169872c554. The subsequent working checkpoint fixes
discovery citation context and prepares audited dependency updates; inspect Git HEAD
for its exact identity. No generated task is accepted yet.

Real run 20261203T161937-07a17087 completed with shortfall in 93.17 seconds.
Gemma returned valid JSON in one call (3310 prompt tokens, 215 output tokens,
4.13 output tokens/second), but its candidate referenced a nonexistent file.
No candidate reached G01-G12. The original rejected candidate was not retained by
that version, so its exact citation cannot be reconstructed. Prompt taskforge-3
now preserves exact paths during context trimming, specifies citation syntax,
and retains rejected candidates privately. Validation strictness is unchanged.
Manual Harbor trials again completed Oracle 1.0 and NOP 0.0 at 16:18:31Z and
16:19:24Z (21:48:31 and 21:49:24 IST), excluded from accepted-task counts.

At 5ea43bc, fresh core CI passed on Ubuntu/Windows and Python 3.12/3.13.
Extended CI passed lint, format, strict types, coverage, source security and
package build. Dependency audit failed: pytest 9.0.2 and Starlette 0.50.0 have
reported advisories. Updated pins are pytest 9.0.3, FastAPI 0.137.2 and Starlette 1.3.1, including
the trusted validation image. All seven extended CI jobs now pass at f19dc0e,
including the dependency audit. The fresh installed-pin local suite passes
194 tests in 87.33 seconds with 86.19% coverage (2784/3230 statements).
One pre-existing collection warning remains; no failures, errors or skips.
The older UI smoke passed its first health check but timed out after saving
model settings; its five-second assertion raced the five-second polling cycle.
That assertion passed on the next CI run, which then reached the same timeout
on the offline probe. All three asynchronous health-transition assertions now
allow two polling cycles plus scheduling time (15 seconds); none were removed.

Integrated Studio CI passed locked installation, typecheck, lint, 12 Vitest
tests, production build, 3 Playwright tests and all 71 recorded browser checks
with zero reported accessibility violations or browser errors. Local backend
verification at 5ea43bc was 193 tests and 94 subtests, 86.17% coverage; this is
not a result for the new dependency pins. The discovery change passed 38 focused
tests and 54 subtests plus Ruff and strict mypy using the previous installed pins.
The wheel and source archive also built successfully offline from the existing
cache; the independent CI package build passed. Bandit has five documented
narrow suppressions and no remaining findings; the original scan is preserved.

https://taskforge-studio.vercel.app remains the approved recorded deployment,
with execution disabled and zero accepted tasks. The export in this checkout
contains the latest terminal runs and manual trial timestamps. Git-triggered
previews failed because the build root was the repository root; the Vercel
project is now configured for frontend, Node 22 and build:recorded. A new preview
must verify that correction. The new Git preview confirmed frontend was selected, then rejected the obsolete
public field in vercel.json. That field is removed; source privacy is configured
with publicSource=false in the project. Production was not changed. The updated
three-run recorded export passed 71 local browser checks without violations.
The latest genuine run 20261203T163106-62de533a is active; it is not an acceptance.

Verdict: demonstrable recorded interface, not a completed benchmark submission.
Remaining blockers: accepted genuine tasks through every mandatory gate, corrected legacy browser CI and a verified new preview.
The Click baseline remains provisional. Older sections below are historical
checkpoints and must not override these current results.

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
