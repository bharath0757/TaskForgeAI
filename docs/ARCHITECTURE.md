# Implementation design

Prompt version taskforge-3 preserves exact source citation paths when discovery
context is narrowed and retains rejected candidates in private run artifacts.
The previous taskforge-2 change aligns structured Candidate score keys/bounds,
nonempty specification collections and criterion IDs with existing strict
validators. Failed response diagnostics and hashes stay in private provider
history; independent stage conversations remain isolated.

## Hosted recorded mode

The local architecture below is preserved. The Vercel site is a separate static
Vite build from frontend with no Python functions or execution proxy. A trusted
offline exporter reads local evidence and emits a small allowlisted JSON snapshot.
The browser reads it from the same origin, displays export/run timestamps and
never probes the user's localhost. Runtime actions are disabled in recorded mode.

The exporter rejects active runs and inconsistent acceptance. Accepted records
must have all G01-G12 passes, 3-5 valid mutants, completed Oracle/NOP results and
matching package integrity. Manual fixtures are exported only as explicitly
separate historical trials. It omits generated free text, tests, solutions,
filesystem paths and raw logs. Source hashes support comparison to retained
private local evidence; they are provenance references, not an independent
attestation. Current exported accepted count is zero.

Local scripts and default builds remain unchanged in architecture. The live
helper now validates Docker server output before setup and accepts a configurable
provisional baseline. Source deployment commit:
d43ec8bc3804921bc7deff27ad146ab500f6306b.



The application has a local backend process, filesystem evidence, a provider
protocol and a restricted Docker sandbox. No external database or queue service
is required. TaskForge Studio is the React client, served as an embedded bundle
from the same numeric-loopback origin by default.

`models.py` contains strict recursive decoding and typed artifact contracts. `config.py` resolves paths relative to configuration. `repository.py` reads the exact Git commit and indexes public APIs using AST. `generation.py` isolates stage payloads. `providers.py` supplies deterministic mock fixtures and a bounded HTTPS JSON adapter. `security.py` rejects unsafe artifacts before execution.

`validation.py` records all twelve mandatory gates and stops on failure. `sandbox.py` executes tests and classifies JUnit outcomes. `harbor.py` stages a private package, runs Oracle/NOP, and promotes only matching validated artifacts. `pipeline.py` handles candidate budgets, regeneration and resumption. `evidence.py` writes JSON atomically and generates a static HTML dashboard. `cli.py` exposes the workflow.

Source code, configuration, provider/model identifiers, prompt version, artifact hashes, baseline SHA and image ID bind provenance. Cached analysis keys include baseline, source directory and generator version. Validation results are never reused from cache.

The core uses standard-library dataclasses, argparse and unittest for offline
operation. pytest runs generated tests inside containers. FastAPI is an optional
transport in asgi.py over the same BackendAPI/RunService implementation, not a
second pipeline. Its pinned dependencies are requirements-api.txt.

`run_service.py` owns durable queued/running/terminal records and sequence-numbered
event journals. `control.py` supplies cooperative cancellation checkpoints, stage
events and an OS-held generation lease. Server restarts mark interrupted managed
runs blocked. The lease prevents API and CLI generation from sharing an evidence
directory concurrently. Independent test/patch requests may overlap only when
the operator explicitly enables inference concurrency; the default is one.

`http_api.py` implements the canonical v1 contract. `studio_api.py` projects the
same real services through Gemini's existing endpoint names. Studio SSE uses
default messages; v1 uses named events. Both share persistent event IDs. Public
artifact access permits accepted instructions and sanitized validation only.
Filesystem packages and raw evidence remain operator-controlled.

```mermaid
flowchart TD
    R["Pinned Git objects"] --> I["Cached AST index"]
    I --> D["Candidate discovery and ranking"]
    D --> S["Structured specification"]
    S --> T["Independent feature tests"]
    S --> P["Independent reference patch"]
    P --> M["Behavioral mutants"]
    T --> V["Fail-closed gates"]
    P --> V
    M --> V
    V --> H["Harbor Oracle and NOP"]
    H --> A["Atomic accepted publication"]
    V --> E["Rejection evidence"]
```

Tests do not receive the patch; patch generation does not receive hidden tests.
The reviewer receives baseline/specification and both artifacts for novelty,
alignment and leakage checks. Validation always reruns stored artifacts; cached
analysis never substitutes for current execution. Alternative-correct-reference
checking and parallel validation workers remain unimplemented.
