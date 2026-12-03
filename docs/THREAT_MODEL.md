# Threat model

Current review: strict validation and public/private boundaries are retained.
See SOURCE_SECURITY_REVIEW.md for five narrow Bandit annotations with compensating
controls and hostile-input tests; the assert was replaced with an explicit error.
Current scan has zero remaining findings, not zero reviewed rule instances.
Private schema diagnostics are persisted only in provider history and excluded
from public events and recorded exports. No sibling-stage feedback was added.
Rejected discovery payloads are now retained in private rejection files for
diagnosis. Public APIs continue to return a generic rejection reason only;
the recorded exporter omits those payloads entirely.

## Recorded hosting boundary - 3 December 2026

The hosted site is static and has no mutation API. It cannot invoke the local
engine. Same-origin CSP excludes public Ollama, Docker and unauthenticated
generation access. No frontend secrets or cloud inference dependency are used.
Known SPA routes rewrite to the document; private artifacts and API paths remain
404. The export includes only allowlisted evidence summaries and source digests,
never hidden tests, reference solutions, raw logs or model-generated free text.
Exporter refusal on active/inconsistent records is fail-closed. Source maps are
disabled for the recorded build. Vercel deployment protection was not weakened.

Verified HTTPS headers include self-only scripts/styles/connections, no framing,
no form actions, nosniff, no-referrer and disabled camera/microphone/geolocation.
The published recorded snapshot has zero accepted tasks. Its integrity does not
prove absent tasks have passed validation.

Fresh security verification: secret-pattern heuristic passed; Bandit 5 low/1 medium
findings remain reported. Existing DTD/ENTITY and size guards mitigate the XML
parse surface but do not erase the medium finding. Dependency audit was blocked
by package-index DNS. Container restrictions have not been freshly runtime-audited
because Docker is unavailable. Do not claim hostile-code sandbox certification.
Automated local axe checks and XSS/CSRF/browser assertions passed within their
tested scope; see ../FINAL_SUBMISSION_REPORT.md.



## Boundaries

Repository content, provider responses, Python tests, patches and mutants are untrusted. Operator configuration and TaskForge source are trusted. Generated Python is never executed on the host by TaskForge. Host commands use argument arrays without a shell and exclude provider credentials from their environment.

Pinned Git objects are read without checking out the original repository. Binary fixtures are preserved through a validated Git archive. Symlinks, submodules, path traversal, ambiguous paths, oversized files and archives are rejected. Patches can change existing Python files only inside the configured source directory. They cannot change tests, dependencies, CI, file modes or verifier files. Local disposable Git metadata prevents parent repositories from influencing patch path handling. Declared files must actually change.

Docker validation runs non-root, without network, with dropped capabilities, no-new-privileges, a read-only root, read-only repository/verifier mounts, CPU/memory/PID limits, bounded execution and forced cleanup. The result directory is the only writable host mount. No API keys or Docker socket enter generated workloads.

The default provider is local Ollama. Endpoint validation permits numeric loopback
or localhost, normalizes localhost to numeric loopback, rejects redirects and
cloud-backed aliases, and does not inherit HTTP proxy settings. Bounded requests,
context fitting, schema validation and model digests constrain and identify
inference. An optional HTTPS provider exists but is not needed or configured.
No inference endpoint or provider credentials enter untrusted workloads.

Evidence bundles contain private tests and solutions. The public API uses explicit
projections and a small artifact allowlist, rejects traversal/symlinks/junctions,
and checks accepted package integrity. Static reports are escaped and script-free.
Studio renders code as text and uses same-origin CSP. Mutating HTTP requests need
an exact allowed Host/Origin and per-process CSRF token; ambiguous headers,
duplicate JSON fields, non-finite numbers and oversized bodies are rejected.
The API is local single-operator software, not internet-facing authentication.

Harbor packages now use a root-owned trusted verifier parent, root-protected
reward/verifier files and unprivileged pytest child processes. Generated imports
no longer run as the reward-writing root process. Child groups are terminated
before parsing reports. Trusted Compose overrides add no-new-privileges, a bounded
PID count, a temporary filesystem and a reduced capability set. The parent still
needs CHOWN/DAC_OVERRIDE/FOWNER/SETUID/SETGID/KILL for verification setup; the
unprivileged child does not retain those capabilities. These changes have source
and fixture coverage, but actual Linux container enforcement remains unverified.

## Known limitations requiring further work

- Python code can monkeypatch pytest or otherwise forge in-process test evidence. AST restrictions and a model review do not prove the absence of malicious behavior. For hostile evaluations, use a disposable VM and independently trusted verification.
- Imported source code can inspect writable container state and potentially forge
  its pytest/JUnit output. Privilege separation protects the trusted reward writer
  but does not establish an independent semantic test oracle. Harbor resource
  enforcement and isolation still require runtime auditing.
- Shell-client timeouts trigger forced cleanup for TaskForge's direct Docker runs. Harbor owns its trial lifecycle; interruption/timeout cleanup of Harbor jobs is not yet proven.
- Non-root users and read-only mounts do not protect against Docker/runtime/kernel vulnerabilities.
- Local evidence JSON is not signed or tamper-proof. Only runs from a trusted operator workspace should be considered evidence.
- Local model responses and repository documentation may contain prompt injection.
  They are treated as data. Review is heuristic, not a proof that all malicious
  behavior or solution leakage is excluded. Default operation incurs no paid API cost.
- Development image tags, apt repositories and optional tool transitive dependencies are not fully pinned. Record immutable image provenance and lock all dependencies before submission.
- Secret scanning is heuristic; no completed Gitleaks audit is claimed. Never put actual secrets in fixture inputs or prompts.
- HTTP logs redact configured keys and common token shapes, but arbitrary sensitive business content cannot be automatically identified.

These limits are release blockers for hostile-code claims. The project is currently intended for controlled benchmark research in disposable environments.
